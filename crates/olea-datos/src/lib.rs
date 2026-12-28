//! Valida los datos científicos que publica GitHub Pages.
//!
//! Es el mismo método de `scripts/validate_public_data.py`, con la misma salida
//! línea por línea y el mismo `scientific_products.json` byte a byte cuando se
//! registra. Dos comprobaciones:
//!
//! 1. Mapas de calor: `heatmaps/index.json` y los `*_heatmap.json` coinciden en
//!    tamaño, SHA-256, número de registros y procedencia.
//! 2. Registro: cada archivo de `apps/web/public/data` versionado en el
//!    repositorio (salvo el propio registro y los directorios importados) está en
//!    `science/scientific_products.json` con su tamaño y SHA-256 exactos, y el
//!    registro no tiene entradas sobrantes.
//!
//! La lectura y el SHA-256 de los archivos se reparten entre los núcleos; los
//! mensajes y el orden de salida no cambian por eso.

use serde_json::{Map, Value};
use std::{
    fmt, fs,
    io::Write,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
    thread,
};

/// Ruta de los datos públicos dentro del repositorio.
pub const PUBLICOS: &str = "apps/web/public/data";
/// Registro de productos científicos, relativo a [`PUBLICOS`].
pub const REGISTRO: &str = "science/scientific_products.json";
/// Directorios que se importan al compilar desde la rama `pb124-pages` o que
/// refrescan los workflows: no forman parte del registro.
pub const IMPORTADOS: [&str; 3] = ["web/", "catalog/", "live/"];
/// Tamaño máximo (exclusivo) de un mapa de calor.
pub const MAX_BYTES_MAPA: u64 = 5_000_000;

/// Fallo de validación. El texto es el mismo que el `ValueError` del script de Python.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fallo(pub String);

impl fmt::Display for Fallo {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Fallo {}

fn fallo(texto: impl Into<String>) -> Fallo {
    Fallo(texto.into())
}

fn leer(ruta: &Path) -> Result<Vec<u8>, Fallo> {
    fs::read(ruta).map_err(|e| fallo(format!("{}: {e}", ruta.display())))
}

fn json(bytes: &[u8], ruta: &Path) -> Result<Value, Fallo> {
    serde_json::from_slice(bytes)
        .map_err(|e| fallo(format!("{}: JSON no válido: {e}", ruta.display())))
}

/// SHA-256 en hexadecimal (minúsculas), como `hashlib.sha256(...).hexdigest()`.
pub fn sha256_hex(bytes: &[u8]) -> String {
    let resumen = ring::digest::digest(&ring::digest::SHA256, bytes);
    let mut texto = String::with_capacity(64);
    for b in resumen.as_ref() {
        texto.push_str(&format!("{b:02x}"));
    }
    texto
}

/// Aplica `f` a cada elemento repartiendo el trabajo entre los núcleos y
/// devuelve los resultados en el mismo orden de entrada. Cada hilo toma el
/// siguiente elemento libre, así un archivo grande no frena a los demás.
pub fn en_paralelo<T: Sync, R: Send>(elementos: &[T], f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let hilos = thread::available_parallelism()
        .map_or(1, |n| n.get())
        .min(elementos.len());
    if hilos <= 1 {
        return elementos.iter().map(&f).collect();
    }
    let siguiente = AtomicUsize::new(0);
    let mut hechos: Vec<(usize, R)> = thread::scope(|s| {
        let tareas: Vec<_> = (0..hilos)
            .map(|_| {
                let (f, siguiente) = (&f, &siguiente);
                s.spawn(move || {
                    let mut propios = Vec::new();
                    loop {
                        let i = siguiente.fetch_add(1, Ordering::Relaxed);
                        let Some(elemento) = elementos.get(i) else {
                            break propios;
                        };
                        propios.push((i, f(elemento)));
                    }
                })
            })
            .collect();
        tareas
            .into_iter()
            .flat_map(|t| t.join().expect("hilo de validación"))
            .collect()
    });
    hechos.sort_unstable_by_key(|(i, _)| *i);
    hechos.into_iter().map(|(_, r)| r).collect()
}

/// Verdad de Python: `None`, `False`, `0`, `""`, `[]` y `{}` son falsos.
fn verdadero(valor: Option<&Value>) -> bool {
    match valor {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0),
        Some(Value::String(s)) => !s.is_empty(),
        Some(Value::Array(a)) => !a.is_empty(),
        Some(Value::Object(o)) => !o.is_empty(),
    }
}

/// Igualdad numérica de Python entre un entero y un número JSON (`1 == 1.0`).
fn igual_numero(valor: Option<&Value>, n: u64) -> bool {
    match valor {
        Some(Value::Number(x)) => match (x.as_u64(), x.as_f64()) {
            (Some(u), _) => u == n,
            (None, Some(f)) => f == n as f64,
            _ => false,
        },
        Some(Value::Bool(b)) => u64::from(*b) == n,
        _ => false,
    }
}

/// Representación de una lista de textos como la escribe Python (`repr`).
fn repr_lista(textos: &[String]) -> String {
    let partes: Vec<String> = textos
        .iter()
        .map(|t| {
            let (comilla, otra) = if t.contains('\'') && !t.contains('"') {
                ('"', '\'')
            } else {
                ('\'', '"')
            };
            let mut s = String::from(comilla);
            for c in t.chars() {
                match c {
                    '\\' => s.push_str("\\\\"),
                    '\n' => s.push_str("\\n"),
                    '\r' => s.push_str("\\r"),
                    '\t' => s.push_str("\\t"),
                    c if c == comilla => {
                        s.push('\\');
                        s.push(c);
                    }
                    c if c == otra => s.push(c),
                    c if (c as u32) < 0x20 || c as u32 == 0x7f => {
                        s.push_str(&format!("\\x{:02x}", c as u32))
                    }
                    c => s.push(c),
                }
            }
            s.push(comilla);
            s
        })
        .collect();
    format!("[{}]", partes.join(", "))
}

/// Texto JSON de una cadena como `json.dumps(..., ensure_ascii=False)`.
pub fn cadena_json(texto: &str) -> String {
    let mut s = String::with_capacity(texto.len() + 2);
    s.push('"');
    for c in texto.chars() {
        match c {
            '"' => s.push_str("\\\""),
            '\\' => s.push_str("\\\\"),
            '\n' => s.push_str("\\n"),
            '\r' => s.push_str("\\r"),
            '\t' => s.push_str("\\t"),
            '\u{08}' => s.push_str("\\b"),
            '\u{0c}' => s.push_str("\\f"),
            c if (c as u32) < 0x20 => s.push_str(&format!("\\u{:04x}", c as u32)),
            c => s.push(c),
        }
    }
    s.push('"');
    s
}

/// Datos públicos de un repositorio.
#[derive(Debug, Clone)]
pub struct Datos {
    /// Raíz del repositorio (donde se ejecuta `git ls-files`).
    pub repo: PathBuf,
}

impl Datos {
    pub fn new(repo: impl Into<PathBuf>) -> Self {
        Self { repo: repo.into() }
    }

    pub fn publicos(&self) -> PathBuf {
        self.repo.join(PUBLICOS)
    }

    pub fn registro(&self) -> PathBuf {
        self.publicos().join(REGISTRO)
    }

    /// Comprobación 1: mapas de calor. Escribe una línea por mapa
    /// (`nombre celdas sha256`) y se detiene en el primer fallo, como el script.
    pub fn validar_mapas_calor(&self, salida: &mut impl Write) -> Result<(), Fallo> {
        let raiz = self.publicos().join("heatmaps");
        let indice_ruta = raiz.join("index.json");
        let indice = json(&leer(&indice_ruta)?, &indice_ruta)?;
        let catalogo = indice
            .as_object()
            .ok_or_else(|| fallo("Heatmap manifest and files differ"))?;

        let mut archivos: Vec<String> = fs::read_dir(&raiz)
            .map_err(|e| fallo(format!("{}: {e}", raiz.display())))?
            .filter_map(|e| e.ok())
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| n.ends_with("_heatmap.json"))
            .map(|n| n.trim_end_matches(".json").to_owned())
            .collect();
        archivos.sort();
        archivos.dedup();
        let mut nombres: Vec<String> = catalogo.keys().cloned().collect();
        nombres.sort();
        if archivos.is_empty() || archivos != nombres {
            return Err(fallo("Heatmap manifest and files differ"));
        }

        let entradas: Vec<(&String, &Value)> = catalogo.iter().collect();
        let resultados = en_paralelo(&entradas, |(nombre, entrada)| {
            revisar_mapa(&raiz, nombre, entrada)
        });
        for resultado in resultados {
            let linea = resultado?;
            writeln!(salida, "{linea}").map_err(|e| fallo(e.to_string()))?;
        }
        Ok(())
    }

    /// Archivos de datos públicos versionados, relativos a [`PUBLICOS`], sin
    /// los directorios importados ni el registro, en orden.
    pub fn archivos_versionados(&self) -> Vec<String> {
        let publicos = self.publicos();
        let nombres = Command::new("git")
            .args(["ls-files", "-z", "--", PUBLICOS])
            .current_dir(&self.repo)
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| {
                String::from_utf8_lossy(&o.stdout)
                    .split('\0')
                    .filter(|l| !l.is_empty())
                    .filter_map(|l| l.strip_prefix(PUBLICOS).and_then(|r| r.strip_prefix('/')))
                    .map(str::to_owned)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_else(|| {
                let mut todos = Vec::new();
                recorrer(&publicos, &publicos, &mut todos);
                todos
            });
        let mut filtrados: Vec<String> = nombres
            .into_iter()
            .filter(|n| !IMPORTADOS.iter().any(|p| n.starts_with(p)) && n != REGISTRO)
            .collect();
        filtrados.sort();
        filtrados
    }

    fn entradas_en_disco(&self, nombres: &[String]) -> Vec<Result<(u64, String), Fallo>> {
        let publicos = self.publicos();
        en_paralelo(nombres, |nombre| {
            let bytes = leer(&publicos.join(nombre))?;
            Ok((bytes.len() as u64, sha256_hex(&bytes)))
        })
    }

    /// Comprobación 2: el registro coincide con los archivos en disco.
    pub fn validar_registro(&self, salida: &mut impl Write) -> Result<(), Fallo> {
        let nombres = self.archivos_versionados();
        let en_disco = self.entradas_en_disco(&nombres);
        self.comparar_registro(&nombres, en_disco, salida)
    }

    /// Las dos comprobaciones, con la misma salida y el mismo primer fallo que
    /// el script de Python. La lista de archivos y sus SHA-256 se calculan
    /// mientras se revisan los mapas de calor.
    pub fn validar(&self, salida: &mut impl Write) -> Result<(), Fallo> {
        thread::scope(|s| {
            let registro = s.spawn(|| {
                let nombres = self.archivos_versionados();
                let en_disco = self.entradas_en_disco(&nombres);
                (nombres, en_disco)
            });
            let mapas = self.validar_mapas_calor(salida);
            let (nombres, en_disco) = registro.join().expect("hilo del registro");
            mapas?;
            self.comparar_registro(&nombres, en_disco, salida)
        })
    }

    fn comparar_registro(
        &self,
        nombres: &[String],
        en_disco: Vec<Result<(u64, String), Fallo>>,
        salida: &mut impl Write,
    ) -> Result<(), Fallo> {
        let ruta = self.registro();
        let registro_valor = json(&leer(&ruta)?, &ruta)?;
        let vacio = Map::new();
        let registro = registro_valor.as_object().unwrap_or(&vacio);

        let claves: Vec<String> = nombres.iter().map(|n| clave_registro(n)).collect();
        let mut esperadas = claves.clone();
        esperadas.sort();
        esperadas.dedup();
        let mut faltan: Vec<String> = esperadas
            .iter()
            .filter(|c| !registro.contains_key(c.as_str()))
            .cloned()
            .collect();
        let mut sobran: Vec<String> = registro
            .keys()
            .filter(|c| esperadas.binary_search(c).is_err())
            .cloned()
            .collect();
        faltan.sort();
        sobran.sort();
        if !faltan.is_empty() || !sobran.is_empty() {
            return Err(fallo(format!(
                "Registry out of sync. Missing: {}. Stale: {}",
                repr_lista(&faltan),
                repr_lista(&sobran)
            )));
        }

        for (clave, en_disco) in claves.iter().zip(en_disco) {
            let (bytes, sha) = en_disco?;
            let coincide = registro
                .get(clave)
                .and_then(Value::as_object)
                .is_some_and(|e| {
                    e.len() == 2
                        && igual_numero(e.get("bytes"), bytes)
                        && e.get("sha256").and_then(Value::as_str) == Some(sha.as_str())
                });
            if !coincide {
                return Err(fallo(format!(
                    "{clave}: size or SHA-256 differs from scientific_products.json"
                )));
            }
        }
        writeln!(
            salida,
            "scientific_products.json {} files verified",
            registro.len()
        )
        .map_err(|e| fallo(e.to_string()))
    }

    /// Texto de `scientific_products.json` a partir de los archivos en disco,
    /// byte a byte igual al que escribe `--register` en Python.
    pub fn registro_desde_disco(&self) -> Result<(String, usize), Fallo> {
        let nombres = self.archivos_versionados();
        let mut partes = Vec::with_capacity(nombres.len());
        for (nombre, en_disco) in nombres.iter().zip(self.entradas_en_disco(&nombres)) {
            let (bytes, sha) = en_disco?;
            partes.push(format!(
                "{}:{{\"bytes\":{bytes},\"sha256\":{}}}",
                cadena_json(&clave_registro(nombre)),
                cadena_json(&sha)
            ));
        }
        Ok((format!("{{{}}}", partes.join(",")), partes.len()))
    }

    /// `--register`: reescribe el registro desde el disco.
    pub fn registrar(&self, salida: &mut impl Write) -> Result<(), Fallo> {
        let (texto, n) = self.registro_desde_disco()?;
        fs::write(self.registro(), texto)
            .map_err(|e| fallo(format!("{}: {e}", self.registro().display())))?;
        writeln!(salida, "registered {n} files").map_err(|e| fallo(e.to_string()))
    }
}

/// Claves del registro, relativas a `science/` como las escriben los scripts.
pub fn clave_registro(nombre: &str) -> String {
    match nombre.strip_prefix("science/") {
        Some(resto) => resto.to_owned(),
        None => format!("../{nombre}"),
    }
}

fn recorrer(base: &Path, dir: &Path, salida: &mut Vec<String>) {
    let Ok(entradas) = fs::read_dir(dir) else {
        return;
    };
    for entrada in entradas.flatten() {
        let ruta = entrada.path();
        if ruta.is_dir() {
            recorrer(base, &ruta, salida);
        } else if ruta.is_file() {
            if let Ok(rel) = ruta.strip_prefix(base) {
                let partes: Vec<String> = rel
                    .components()
                    .map(|c| c.as_os_str().to_string_lossy().into_owned())
                    .collect();
                salida.push(partes.join("/"));
            }
        }
    }
}

fn revisar_mapa(raiz: &Path, nombre: &str, entrada: &Value) -> Result<String, Fallo> {
    let ruta = raiz.join(format!("{nombre}.json"));
    let carga = leer(&ruta)?;
    let resumen = sha256_hex(&carga);
    let largo = carga.len() as u64;
    let sha_ok = entrada.get("sha256").and_then(Value::as_str) == Some(resumen.as_str());
    if !sha_ok
        || !(0 < largo && igual_numero(entrada.get("bytes"), largo) && largo < MAX_BYTES_MAPA)
    {
        return Err(fallo(format!("{nombre}: size or SHA-256 mismatch")));
    }
    let datos = json(&carga, &ruta)?;
    if datos.get("type").and_then(Value::as_str) != Some("FeatureCollection")
        || !verdadero(datos.get("reference"))
        || !verdadero(datos.get("source"))
    {
        return Err(fallo(format!("{nombre}: missing collection or provenance")));
    }
    let rasgos = datos.get("features").and_then(Value::as_array);
    let n = rasgos.map_or(0, Vec::len);
    if n == 0 || !igual_numero(entrada.get("cells"), n as u64) {
        return Err(fallo(format!("{nombre}: inconsistent record count")));
    }
    for rasgo in rasgos.into_iter().flatten() {
        let geometria = rasgo.get("geometry");
        let coordenadas = geometria
            .and_then(|g| g.get("coordinates"))
            .and_then(Value::as_array);
        let lon = coordenadas.and_then(|c| c.first()).and_then(Value::as_f64);
        let lat = coordenadas.and_then(|c| c.get(1)).and_then(Value::as_f64);
        let punto = geometria
            .and_then(|g| g.get("type"))
            .and_then(Value::as_str)
            == Some("Point");
        let valido = match (lon, lat) {
            (Some(lon), Some(lat)) => {
                punto && (-180.0..=180.0).contains(&lon) && (-90.0..=90.0).contains(&lat)
            }
            _ => false,
        };
        if !valido {
            return Err(fallo(format!("{nombre}: invalid geographic point")));
        }
    }
    let celdas = entrada
        .get("cells")
        .map(Value::to_string)
        .unwrap_or_default();
    Ok(format!("{nombre} {celdas} {resumen}"))
}
