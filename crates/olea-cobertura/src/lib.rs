//! # olea-cobertura
//!
//! Núcleo en Rust del cuaderno de Colab `OLEA_AIS_vs_radar_Livingston`: dónde se
//! puede confiar en el mapa de tráfico alrededor de Isla Livingston.
//!
//! Recibe el panel celda-semana que escribe el cuaderno con datos reales de
//! Global Fishing Watch y Copernicus, y devuelve:
//!
//! 1. la prueba de cobertura de cada verano (si no alcanza, solo el estudio de vacíos);
//! 2. la comparación AIS solo frente a AIS + radar del verano de desarrollo;
//! 3. el verano reservado, **solo** si el método ya se congeló en el cuaderno;
//! 4. una capa GeoJSON por verano con el mapa de tres estados, también semana a semana.
//!
//! Se compila a WebAssembly para el mapa de OLEA y como biblioteca nativa para
//! la línea de comandos `olea-cobertura`. No descarga nada ni trae datos propios.

pub mod metodo;
pub mod panel;

#[cfg(target_arch = "wasm32")]
mod wasm;

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub use metodo::{Categoria, Cobertura, Estado, Metricas, Parametros, Sensibilidad, Umbrales};
pub use panel::{leer_panel, ErrorPanel, Fila};

/// Versión del formato de salida. Súbela si cambia la forma del JSON.
pub const VERSION_SALIDA: u32 = 1;

/// Rol de un verano en el diseño del cuaderno.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rol {
    Desarrollo,
    Reservado,
}

/// Opciones del análisis.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Opciones {
    pub parametros: Parametros,
    pub umbrales: Umbrales,
    /// Verano de desarrollo. Si falta: «2023-24» si existe, si no el primero.
    pub verano_desarrollo: Option<String>,
    /// `true` solo cuando los parámetros vienen de `parametros_congelados.json`
    /// del cuaderno. Sin eso no se muestra el verano reservado.
    pub metodo_congelado: bool,
}

/// Archivo `olea_salidas/parametros_congelados.json` del cuaderno (sección 3).
#[derive(Debug, Clone, Deserialize)]
struct Congelados {
    huella: String,
    verano_desarrollo: String,
    parametros: Parametros,
}

impl Opciones {
    /// Toma los parámetros y el verano de desarrollo del archivo de parámetros
    /// congelados del cuaderno y habilita el verano reservado.
    pub fn con_congelados(mut self, json_congelados: &str) -> Result<Self, String> {
        let c: Congelados = serde_json::from_str(json_congelados).map_err(|e| {
            format!("parametros_congelados.json no tiene la forma del cuaderno OLEA: {e}")
        })?;
        if c.huella.trim().is_empty() {
            return Err("parametros_congelados.json no trae la huella del método.".into());
        }
        self.parametros = c.parametros;
        self.verano_desarrollo = Some(c.verano_desarrollo);
        self.metodo_congelado = true;
        Ok(self)
    }
}

/// Resultado completo, listo para el mapa.
#[derive(Debug, Clone, Serialize)]
pub struct Analisis {
    pub version: u32,
    pub parametros: Parametros,
    pub umbrales: Umbrales,
    pub metodo_congelado: bool,
    pub cobertura_suficiente: bool,
    pub cobertura: Vec<Cobertura>,
    pub veranos: Vec<VeranoAnalizado>,
    /// Sensibilidad de parámetros, solo con el verano de desarrollo.
    pub sensibilidad: Option<Vec<Sensibilidad>>,
    pub avisos: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct VeranoAnalizado {
    pub verano: String,
    pub rol: Rol,
    /// Lunes de cada semana, en orden.
    pub semanas: Vec<String>,
    /// `true` si la comparación y el mapa de tres estados de este verano se pueden mirar.
    pub comparacion_visible: bool,
    /// Por qué no se muestra la comparación, si no se muestra.
    pub motivo_oculto: Option<String>,
    pub metricas: Option<Metricas>,
    /// Celdas de 0,1° en GeoJSON (EPSG:4326).
    pub capa: Value,
}

fn asignar_roles(
    veranos: &BTreeSet<String>,
    pedido: Option<&str>,
) -> Result<Vec<(String, Rol)>, String> {
    if veranos.len() > 2 {
        return Err(format!(
            "El panel trae {} veranos ({}); el método usa dos: uno de desarrollo y uno reservado.",
            veranos.len(),
            veranos.iter().cloned().collect::<Vec<_>>().join(", ")
        ));
    }
    let desarrollo = match pedido {
        Some(v) if veranos.contains(v) => v.to_string(),
        Some(v) => {
            return Err(format!(
                "El verano de desarrollo «{v}» no está en el panel ({}).",
                veranos.iter().cloned().collect::<Vec<_>>().join(", ")
            ))
        }
        None if veranos.contains("2023-24") => "2023-24".to_string(),
        None => veranos.iter().next().cloned().unwrap_or_default(),
    };
    Ok(veranos
        .iter()
        .map(|v| {
            let rol = if *v == desarrollo {
                Rol::Desarrollo
            } else {
                Rol::Reservado
            };
            (v.clone(), rol)
        })
        .collect())
}

fn redondear(x: f64) -> f64 {
    (x * 1e6).round() / 1e6
}

fn poligono(ix: i32, iy: i32, r: f64) -> Value {
    let (x0, y0) = (redondear(ix as f64 * r), redondear(iy as f64 * r));
    let (x1, y1) = (
        redondear((ix + 1) as f64 * r),
        redondear((iy + 1) as f64 * r),
    );
    json!({"type": "Polygon", "coordinates": [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]})
}

/// Construye la capa de un verano. Con `comparacion` en `false` solo lleva la
/// cobertura de radar (estudio de vacíos), sin nada que hable de tráfico.
fn capa(filas: &[&Fila], semanas: &[String], p: &Parametros, comparacion: bool) -> Value {
    let posicion: BTreeMap<&str, usize> = semanas
        .iter()
        .enumerate()
        .map(|(i, s)| (s.as_str(), i))
        .collect();
    let mut celdas: BTreeMap<&str, Vec<&Fila>> = BTreeMap::new();
    for f in filas {
        celdas.entry(f.celda_id.as_str()).or_default().push(f);
    }
    let mut features = Vec::with_capacity(celdas.len());
    for (id, fs) in celdas {
        let (ix, iy) = (fs[0].ix, fs[0].iy);
        let r = p.resolucion_grados;
        let n = fs.len();
        let con_radar = fs.iter().filter(|f| f.radar_cubre).count();
        let mut props = json!({
            "celda_id": id,
            "lon_c": redondear((ix as f64 + 0.5) * r),
            "lat_c": redondear((iy as f64 + 0.5) * r),
            "semanas_totales": n,
            "semanas_con_radar": con_radar,
            "fraccion_semanas_con_radar": con_radar as f64 / n as f64,
        });
        if comparacion {
            let ev: Vec<metodo::Evaluacion> = fs.iter().map(|f| metodo::evaluar(f, p)).collect();
            let trafico = ev.iter().any(|e| e.ais_pos || e.sar_pos);
            let cubierta = ev.iter().any(|e| e.radar_cubre);
            let estado = if trafico {
                Estado::TraficoObservado
            } else if cubierta {
                Estado::SinTraficoConCobertura
            } else {
                Estado::SinObservacion
            };
            // Semana a semana; 255 = la celda no tiene fila esa semana.
            let mut semanal = vec![255u8; semanas.len()];
            for (f, e) in fs.iter().zip(&ev) {
                if let Some(i) = posicion.get(f.semana.as_str()) {
                    semanal[*i] = e.estado().codigo();
                }
            }
            let sin_obs = ev
                .iter()
                .filter(|e| e.categoria == Categoria::SinObservacion)
                .count();
            let o = props.as_object_mut().expect("objeto");
            o.insert("estado".into(), json!(estado.codigo()));
            o.insert("estado_texto".into(), json!(estado.etiqueta()));
            o.insert(
                "semanas_con_trafico".into(),
                json!(ev.iter().filter(|e| e.ais_pos || e.sar_pos).count()),
            );
            o.insert(
                "semanas_solo_radar".into(),
                json!(ev
                    .iter()
                    .filter(|e| e.categoria == Categoria::SoloRadar)
                    .count()),
            );
            o.insert(
                "fraccion_semanas_sin_observacion".into(),
                json!(sin_obs as f64 / n as f64),
            );
            o.insert(
                "horas_ais".into(),
                json!(redondear(fs.iter().map(|f| f.horas_ais).sum())),
            );
            o.insert(
                "detecciones_sar".into(),
                json!(fs.iter().map(|f| f.det_sar).sum::<f64>()),
            );
            o.insert("estados_semanales".into(), json!(semanal));
        }
        features.push(json!({"type": "Feature", "id": id, "properties": props, "geometry": poligono(ix, iy, r)}));
    }
    json!({"type": "FeatureCollection", "features": features})
}

/// Analiza un panel ya leído.
pub fn analizar(filas: &[Fila], opciones: &Opciones) -> Result<Analisis, String> {
    if filas.is_empty() {
        return Err(ErrorPanel::Vacio.to_string());
    }
    let p = opciones.parametros;
    if p.resolucion_grados.is_nan() || p.resolucion_grados <= 0.0 {
        return Err("La resolución de la celda debe ser mayor que cero.".into());
    }
    let nombres: BTreeSet<String> = filas.iter().map(|f| f.verano.clone()).collect();
    let roles = asignar_roles(&nombres, opciones.verano_desarrollo.as_deref())?;

    let mut avisos = vec![
        "Mide presencia observada de buques, no daño ambiental, impacto ni riesgo.".to_string(),
        "«Sin observación» no significa «sin tráfico».".to_string(),
        "El acuerdo «el mismo día del paso» y las celdas sospechosas de no estar procesadas necesitan las tablas diarias; míralos en el cuaderno.".to_string(),
    ];
    if roles.len() < 2 {
        avisos.push(
            "El panel trae un solo verano: no hay verano reservado para probar el método.".into(),
        );
    }
    if filas.iter().any(|f| f.det_sar_sin_emparejar.is_none()) {
        avisos.push("El panel no trae las detecciones SAR sin emparejar de GFW.".into());
    }

    let por_verano = |v: &str| -> Vec<&Fila> { filas.iter().filter(|f| f.verano == v).collect() };
    let cobertura: Vec<Cobertura> = roles
        .iter()
        .map(|(v, _)| metodo::cobertura(v, &por_verano(v), &opciones.umbrales))
        .collect();
    let suficiente = cobertura.iter().all(|c| c.motivos.is_empty());
    if !suficiente {
        avisos.push(
            "La cobertura no alcanza para comparar AIS y radar: se muestra solo el estudio de vacíos de observación, sin conclusiones sobre tráfico."
                .into(),
        );
    }

    let mut veranos = Vec::new();
    let mut sens = None;
    for (v, rol) in &roles {
        let fs = por_verano(v);
        let semanas: Vec<String> = fs
            .iter()
            .map(|f| f.semana.clone())
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        let motivo_oculto = if !suficiente {
            Some("La cobertura de radar no alcanza (sección 1 del cuaderno).".to_string())
        } else if *rol == Rol::Reservado && !opciones.metodo_congelado {
            Some(
                "Verano reservado: se mira solo después de congelar el método. Carga parametros_congelados.json del cuaderno."
                    .to_string(),
            )
        } else {
            None
        };
        let visible = motivo_oculto.is_none();
        if visible && *rol == Rol::Desarrollo {
            sens = Some(metodo::sensibilidad(&fs, p.resolucion_grados));
        }
        veranos.push(VeranoAnalizado {
            verano: v.clone(),
            rol: *rol,
            capa: capa(&fs, &semanas, &p, visible),
            metricas: visible.then(|| metodo::metricas(&fs, &p)),
            semanas,
            comparacion_visible: visible,
            motivo_oculto,
        });
    }

    Ok(Analisis {
        version: VERSION_SALIDA,
        parametros: p,
        umbrales: opciones.umbrales,
        metodo_congelado: opciones.metodo_congelado,
        cobertura_suficiente: suficiente,
        cobertura,
        veranos,
        sensibilidad: sens,
        avisos,
    })
}

/// Atajo de punta a punta: CSV del panel, opciones en JSON (puede ir vacío) y,
/// si existe, `parametros_congelados.json`. Devuelve el análisis en JSON.
pub fn analizar_texto(
    csv_panel: &str,
    opciones_json: &str,
    congelados_json: Option<&str>,
) -> Result<String, String> {
    let mut opciones: Opciones = if opciones_json.trim().is_empty() {
        Opciones::default()
    } else {
        serde_json::from_str(opciones_json).map_err(|e| format!("Opciones no válidas: {e}"))?
    };
    if let Some(c) = congelados_json.filter(|c| !c.trim().is_empty()) {
        opciones = opciones.con_congelados(c)?;
    } else {
        // Sin el archivo del cuaderno, el método no está congelado, diga lo que diga la petición.
        opciones.metodo_congelado = false;
    }
    let filas = leer_panel(csv_panel).map_err(|e| e.to_string())?;
    let a = analizar(&filas, &opciones)?;
    serde_json::to_string(&a).map_err(|e| e.to_string())
}
