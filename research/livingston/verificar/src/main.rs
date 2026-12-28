//! Recuento independiente de metadatos Sentinel-1. No mide daño ambiental.
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::{env, fs};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn leer(dir: &Path, archivo: &str) -> Result<Value> {
    let bytes = fs::read(dir.join(archivo)).map_err(|e| format!("{archivo}: {e}"))?;
    Ok(serde_json::from_slice(&bytes)?)
}

// Día ordinal gregoriano. El primer bloque empieza en la fecha del estudio.
fn dia(fecha: &str) -> Result<usize> {
    if fecha.len() != 8 || !fecha.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Fecha inválida".into());
    }
    let y = fecha[..4].parse::<usize>()?;
    let m = fecha[4..6].parse::<usize>()?;
    let d = fecha[6..].parse::<usize>()?;
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let meses = [31, 28 + leap as usize, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if y == 0 || !(1..=12).contains(&m) || !(1..=meses[m - 1]).contains(&d) {
        return Err("Fecha inexistente".into());
    }
    let a = y - 1;
    Ok(365 * a + a / 4 - a / 100 + a / 400 + meses[..m - 1].iter().sum::<usize>() + d)
}

fn iso(valor: &Value) -> Result<usize> {
    let s = valor.as_str().ok_or("Falta fecha")?;
    if s.len() != 10 || s.get(4..5) != Some("-") || s.get(7..8) != Some("-") {
        return Err("Se requiere AAAA-MM-DD".into());
    }
    dia(&s.replace('-', ""))
}

fn inventario(raw: &Value, fuente: &str, inicio: usize, fin: usize) -> Result<BTreeSet<String>> {
    let (campo, ruta, limite) = match fuente {
        "ASF" => ("features", "/properties/sceneName", 5000),
        _ => ("value", "/Name", 1000),
    };
    let filas = raw[campo].as_array().ok_or("Catálogo ilegible")?;
    if filas.len() >= limite || !raw["@odata.nextLink"].is_null() {
        return Err(format!("{fuente} incompleto o paginado").into());
    }
    let mut ids = BTreeSet::new();
    for fila in filas {
        let nombre = fila.pointer(ruta).and_then(Value::as_str).ok_or("Falta identificador")?;
        // La suma de control puede variar entre SAFE y COG de la misma toma.
        let base = nombre.strip_suffix(".SAFE").unwrap_or(nombre);
        let base = base.strip_suffix("_COG").unwrap_or(base);
        let (id, crc) = base.rsplit_once('_').ok_or("Falta suma de control")?;
        let partes: Vec<_> = id.split('_').collect();
        if partes.len() != 8 || !partes[0].starts_with("S1") || !partes[2].starts_with("GRD")
            || partes[3].len() != 4 || !partes[3].is_ascii()
            || crc.len() != 4 || !crc.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err("Identificador Sentinel-1 GRD inválido".into());
        }
        let fecha = dia(partes[4].get(..8).ok_or("Inicio de escena inválido")?)?;
        if (inicio..fin).contains(&fecha) {
            ids.insert(id.to_owned());
        }
    }
    if ids.is_empty() {
        return Err(format!("Sin escenas de {fuente} en las fechas indicadas").into());
    }
    Ok(ids)
}

fn verificar(dir: &Path, periodo: &str, fechas: &Value, dias: usize, informe: &Value) -> Result<()> {
    let (inicio, fin) = (iso(&fechas[0])?, iso(&fechas[1])?);
    if inicio >= fin || dias == 0 {
        return Err("Intervalo o duración de bloque inválidos".into());
    }
    let cargar = |fuente| {
        let raw = leer(dir, &format!("{periodo}-{fuente}.json"))?;
        inventario(&raw, fuente, inicio, fin)
    };
    let asf = cargar("ASF")?;
    let cdse = cargar("CDSE")?;
    let mut modos = BTreeMap::<String, usize>::new();
    let mut bloques = vec![(0usize, 0usize); (fin - inicio).div_ceil(dias)];
    for id in asf.union(&cdse) {
        let partes: Vec<_> = id.split('_').collect();
        let modo = format!("{} {}", partes[1], &partes[3][2..]);
        let i = (dia(&partes[4][..8])? - inicio) / dias;
        bloques[i].0 += 1;
        bloques[i].1 += usize::from(modo == "IW DV");
        *modos.entry(modo).or_default() += 1;
    }
    let total = modos.values().sum::<usize>();
    let dv = modos.get("IW DV").copied().unwrap_or(0);
    let esperado = json!({
        "ASF": asf.len(), "CDSE": cdse.len(), "ambos_catalogos": asf.intersection(&cdse).count(),
        "solo_ASF": asf.difference(&cdse).collect::<Vec<_>>(),
        "solo_CDSE": cdse.difference(&asf).collect::<Vec<_>>(),
        "escenas": total, "modo_polarizacion": modos, "iw_dv": dv,
        "cobertura_util_sar": null, "recepcion_ais": null, "solapamiento_ais_sar": null
    });
    for (campo, valor) in esperado.as_object().unwrap() {
        if informe.get(campo) != Some(valor) {
            return Err(format!("{periodo}: discrepancia en {campo}").into());
        }
    }
    let semanas = informe["semanas"].as_array().ok_or("Faltan semanas")?;
    if semanas.len() != bloques.len() {
        return Err(format!("{periodo}: cantidad de bloques incorrecta").into());
    }
    for (i, (semana, (n, iw))) in semanas.iter().zip(bloques).enumerate() {
        let desde = inicio + i * dias;
        if iso(&semana["inicio"])? != desde
            || iso(&semana["fin_exclusivo"])? != fin.min(desde.saturating_add(dias))
            || semana["escenas"] != n || semana["iw_dv"] != iw
        {
            return Err(format!("{periodo}: discrepancia en bloque {}", i + 1).into());
        }
    }
    println!("{periodo}: {total} escenas únicas, {dv} IW DV, {} bloques verificados", semanas.len());
    Ok(())
}

fn main() -> Result<()> {
    let ruta = env::args_os().nth(1).ok_or("Indique el directorio de la ejecución")?;
    let dir = Path::new(&ruta);
    let config = leer(dir, "estudio.json")?;
    let informe = leer(dir, "diagnostico.json")?;
    if informe["comparacion_habilitada"] != false
        || informe["paso_9"] != "sin coincidencia verificable"
    {
        return Err("La comparación AIS y SAR debe permanecer bloqueada".into());
    }
    let dias = usize::try_from(config["dias_por_bloque"].as_u64().ok_or("Falta duración")?)?;
    let periodos = &config["veranos_utc"];
    if periodos.as_object().is_none_or(|obj| obj.len() != 2)
        || informe["veranos"].as_object().is_none_or(|obj| obj.len() != 2)
        || iso(&periodos["desarrollo"][1])? > iso(&periodos["reserva"][0])?
    {
        return Err("Se requieren dos veranos ordenados sin solapamiento".into());
    }
    for p in ["desarrollo", "reserva"] {
        verificar(dir, p, &periodos[p], dias, &informe["veranos"][p])?;
    }
    println!("Coincide el inventario. Solapamiento AIS y SAR sin verificar. No mide daño ambiental.");
    Ok(())
}
