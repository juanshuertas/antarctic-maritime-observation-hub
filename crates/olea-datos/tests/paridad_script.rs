//! Paridad con `scripts/validate_public_data.py`.
//!
//! Cada caso arma un repositorio temporal con datos **sintéticos** (solo para
//! prueba, nunca se publican), copia el script de Python y ejecuta los dos
//! validadores. Deben dar la misma salida, el mismo mensaje de error y el mismo
//! código de salida; con `--register`, el mismo `scientific_products.json` byte a byte.
//! Si no hay `python3`, la prueba de paridad se omite y solo se comprueba Rust.

use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
};

const SCRIPT: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../scripts/validate_public_data.py"
);
const BINARIO: &str = env!("CARGO_BIN_EXE_olea-validar");
static CONTADOR: AtomicUsize = AtomicUsize::new(0);

fn sha(bytes: &[u8]) -> String {
    olea_datos::sha256_hex(bytes)
}

struct Repo {
    raiz: PathBuf,
}

impl Drop for Repo {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.raiz);
    }
}

impl Repo {
    fn datos(&self) -> PathBuf {
        self.raiz.join("apps/web/public/data")
    }

    fn escribir(&self, rel: &str, contenido: &[u8]) {
        let ruta = self.datos().join(rel);
        fs::create_dir_all(ruta.parent().unwrap()).unwrap();
        fs::write(ruta, contenido).unwrap();
    }

    fn mapa(&self, nombre: &str, puntos: &[(f64, f64)]) -> String {
        let rasgos: Vec<String> = puntos
            .iter()
            .map(|(lon, lat)| {
                format!(r#"{{"type":"Feature","geometry":{{"type":"Point","coordinates":[{lon},{lat}]}},"properties":{{"v":1}}}}"#)
            })
            .collect();
        let texto = format!(
            r#"{{"type":"FeatureCollection","reference":"sintético de prueba","source":"prueba","features":[{}]}}"#,
            rasgos.join(",")
        );
        self.escribir(&format!("heatmaps/{nombre}.json"), texto.as_bytes());
        format!(
            r#""{nombre}":{{"bytes":{},"sha256":"{}","cells":{}}}"#,
            texto.len(),
            sha(texto.as_bytes()),
            puntos.len()
        )
    }

    /// Repositorio válido: índice y dos mapas de calor, tres productos y un directorio importado (6 archivos registrados).
    fn nuevo() -> Repo {
        let n = CONTADOR.fetch_add(1, Ordering::SeqCst);
        let raiz =
            std::env::temp_dir().join(format!("olea-datos-paridad-{}-{n}", std::process::id()));
        let _ = fs::remove_dir_all(&raiz);
        fs::create_dir_all(raiz.join("scripts")).unwrap();
        fs::copy(SCRIPT, raiz.join("scripts/validate_public_data.py")).unwrap();
        let repo = Repo { raiz };
        let a = repo.mapa("alfa_heatmap", &[(-60.5, -62.1), (180.0, -90.0)]);
        let b = repo.mapa("beta_heatmap", &[(-58.0, -63.0)]);
        repo.escribir("heatmaps/index.json", format!("{{{a},{b}}}").as_bytes());
        repo.escribir("science/producto.json", br#"{"sintetico":true}"#);
        repo.escribir("science/sub/datos.bin", &[0, 1, 2, 3, 255]);
        repo.escribir(
            "verified_layers/capa ñandú.geojson",
            br#"{"type":"FeatureCollection","features":[]}"#,
        );
        repo.escribir("live/se_ignora.json", b"{}");
        repo.registrar();
        repo
    }

    /// Escribe el registro desde el disco, sin validar (como `--register` antes de las comprobaciones).
    fn registrar(&self) {
        olea_datos::Datos::new(&self.raiz)
            .registrar(&mut std::io::sink())
            .unwrap();
    }

    fn registro(&self) -> Vec<u8> {
        fs::read(self.datos().join("science/scientific_products.json")).unwrap()
    }
}

#[derive(Debug, PartialEq)]
struct Resultado {
    exito: bool,
    salida: String,
    error: String,
}

fn ultima_linea(texto: &[u8]) -> String {
    String::from_utf8_lossy(texto)
        .lines()
        .last()
        .unwrap_or("")
        .to_owned()
}

fn correr_rust(raiz: &Path, extra: &[&str]) -> Resultado {
    let s = Command::new(BINARIO)
        .arg("--raiz")
        .arg(raiz)
        .args(extra)
        .output()
        .unwrap();
    Resultado {
        exito: s.status.success(),
        salida: String::from_utf8_lossy(&s.stdout).into(),
        error: ultima_linea(&s.stderr),
    }
}

fn correr_python(raiz: &Path, extra: &[&str]) -> Option<Resultado> {
    let s = Command::new("python3")
        .arg("-I")
        .arg(raiz.join("scripts/validate_public_data.py"))
        .args(extra)
        .output()
        .ok()?;
    Some(Resultado {
        exito: s.status.success(),
        salida: String::from_utf8_lossy(&s.stdout).into(),
        error: ultima_linea(&s.stderr),
    })
}

/// Compara los dos validadores y devuelve el resultado de Rust.
fn comparar(repo: &Repo, extra: &[&str]) -> Resultado {
    let antes = repo.registro();
    let rust = correr_rust(&repo.raiz, extra);
    let registro_rust = repo.registro();
    if let Some(py) = {
        fs::write(
            repo.datos().join("science/scientific_products.json"),
            &antes,
        )
        .unwrap();
        correr_python(&repo.raiz, extra)
    } {
        assert_eq!(rust, py, "Rust y Python difieren");
        assert_eq!(
            registro_rust,
            repo.registro(),
            "el registro escrito difiere"
        );
    } else {
        eprintln!("python3 no disponible: se omite la comparación");
    }
    rust
}

fn falla_con(repo: &Repo, mensaje: &str) {
    let r = comparar(repo, &[]);
    assert!(!r.exito);
    assert_eq!(r.error, format!("ValueError: {mensaje}"));
}

#[test]
fn datos_validos() {
    let repo = Repo::nuevo();
    let r = comparar(&repo, &[]);
    assert!(r.exito, "{r:?}");
    assert!(r.salida.starts_with("alfa_heatmap 2 "));
    assert!(r
        .salida
        .ends_with("scientific_products.json 6 files verified\n"));
}

#[test]
fn registro_igual_byte_a_byte() {
    let repo = Repo::nuevo();
    let r = comparar(&repo, &["--register"]);
    assert!(r.exito);
    assert!(r.salida.starts_with("registered 6 files\n"));
    let texto = String::from_utf8(repo.registro()).unwrap();
    assert!(
        texto.starts_with(r#"{"../heatmaps/alfa_heatmap.json":{"bytes":"#),
        "{texto}"
    );
    assert!(texto.contains(r#""../verified_layers/capa ñandú.geojson""#));
    assert!(!texto.contains("live/"));
}

#[test]
fn mapa_con_sha_distinto() {
    let repo = Repo::nuevo();
    let indice = fs::read_to_string(repo.datos().join("heatmaps/index.json")).unwrap();
    let sha_beta = indice.rsplit("\"sha256\":\"").next().unwrap()[..64].to_owned();
    repo.escribir(
        "heatmaps/index.json",
        indice.replace(&sha_beta, &"0".repeat(64)).as_bytes(),
    );
    repo.registrar();
    falla_con(&repo, "beta_heatmap: size or SHA-256 mismatch");
    // El mapa válido anterior al fallo se imprime igual en los dos.
    assert!(correr_rust(&repo.raiz, &[])
        .salida
        .starts_with("alfa_heatmap 2 "));
}

#[test]
fn mapa_sin_entrada_en_indice() {
    let repo = Repo::nuevo();
    repo.mapa("gamma_heatmap", &[(0.0, 0.0)]);
    repo.registrar();
    falla_con(&repo, "Heatmap manifest and files differ");
}

#[test]
fn punto_fuera_de_rango() {
    let repo = Repo::nuevo();
    let a = repo.mapa("alfa_heatmap", &[(-60.5, -95.0)]);
    let b = repo.mapa("beta_heatmap", &[(-58.0, -63.0)]);
    repo.escribir("heatmaps/index.json", format!("{{{a},{b}}}").as_bytes());
    repo.registrar();
    falla_con(&repo, "alfa_heatmap: invalid geographic point");
}

#[test]
fn conteo_distinto() {
    let repo = Repo::nuevo();
    let a = repo.mapa("alfa_heatmap", &[(-60.5, -62.1)]);
    let b = repo.mapa("beta_heatmap", &[(-58.0, -63.0)]);
    repo.escribir(
        "heatmaps/index.json",
        format!("{{{},{b}}}", a.replace("\"cells\":1", "\"cells\":3")).as_bytes(),
    );
    repo.registrar();
    falla_con(&repo, "alfa_heatmap: inconsistent record count");
}

#[test]
fn sin_procedencia() {
    let repo = Repo::nuevo();
    let texto = r#"{"type":"FeatureCollection","reference":"","source":"prueba","features":[{"type":"Feature","geometry":{"type":"Point","coordinates":[1,2]}}]}"#;
    repo.escribir("heatmaps/alfa_heatmap.json", texto.as_bytes());
    let b = repo.mapa("beta_heatmap", &[(-58.0, -63.0)]);
    let a = format!(
        r#""alfa_heatmap":{{"bytes":{},"sha256":"{}","cells":1}}"#,
        texto.len(),
        sha(texto.as_bytes())
    );
    repo.escribir("heatmaps/index.json", format!("{{{a},{b}}}").as_bytes());
    repo.registrar();
    falla_con(&repo, "alfa_heatmap: missing collection or provenance");
}

#[test]
fn producto_sin_registrar_y_sobrante() {
    let repo = Repo::nuevo();
    repo.escribir("science/nuevo.json", b"[]");
    falla_con(
        &repo,
        "Registry out of sync. Missing: ['nuevo.json']. Stale: []",
    );
    fs::remove_file(repo.datos().join("science/nuevo.json")).unwrap();
    fs::remove_file(repo.datos().join("science/producto.json")).unwrap();
    falla_con(
        &repo,
        "Registry out of sync. Missing: []. Stale: ['producto.json']",
    );
}

#[test]
fn producto_modificado() {
    let repo = Repo::nuevo();
    repo.escribir("science/sub/datos.bin", &[9, 9, 9]);
    falla_con(
        &repo,
        "sub/datos.bin: size or SHA-256 differs from scientific_products.json",
    );
}
