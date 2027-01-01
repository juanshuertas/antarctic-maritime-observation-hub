//! Valida los datos científicos que publica GitHub Pages.
//!
//! ```text
//! olea-validar [--raiz RUTA_DEL_REPO] [--register]
//! ```
//!
//! Misma salida y mismo código de salida que `python scripts/validate_public_data.py`.
//! `--register` reescribe `scientific_products.json` desde el disco: úsalo solo
//! después de regenerar un producto con su propio script, nunca para tapar una
//! diferencia.

use olea_datos::Datos;
use std::{env, io, path::PathBuf, process::ExitCode};

fn uso() -> ExitCode {
    eprintln!("Uso: olea-validar [--raiz RUTA_DEL_REPO] [--register]");
    ExitCode::from(2)
}

fn main() -> ExitCode {
    let mut raiz = PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../.."));
    let mut registrar = false;
    let mut args = env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--register" => registrar = true,
            "--raiz" => match args.next() {
                Some(ruta) => raiz = PathBuf::from(ruta),
                None => return uso(),
            },
            "-h" | "--help" => {
                println!("Valida los datos científicos de apps/web/public/data.");
                println!("Uso: olea-validar [--raiz RUTA_DEL_REPO] [--register]");
                return ExitCode::SUCCESS;
            }
            _ => return uso(),
        }
    }

    let datos = Datos::new(raiz);
    let mut salida = io::stdout().lock();
    let resultado = (if registrar {
        datos.registrar(&mut salida)
    } else {
        Ok(())
    })
    .and_then(|()| datos.validar_mapas_calor(&mut salida))
    .and_then(|()| datos.validar_registro(&mut salida));
    match resultado {
        Ok(()) => ExitCode::SUCCESS,
        Err(fallo) => {
            eprintln!("ValueError: {fallo}");
            ExitCode::FAILURE
        }
    }
}
