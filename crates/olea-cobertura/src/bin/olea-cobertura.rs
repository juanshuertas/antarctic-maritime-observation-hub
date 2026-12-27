//! Línea de comandos: analiza el panel del cuaderno sin abrir el navegador.
//!
//! ```text
//! olea-cobertura panel_celda_semana.csv [--congelados parametros_congelados.json] [--salida analisis.json]
//! ```

use std::{env, fs, process::ExitCode};

fn uso() -> ExitCode {
    eprintln!(
        "Uso: olea-cobertura <panel_celda_semana.csv> [--congelados parametros_congelados.json] [--salida analisis.json]"
    );
    ExitCode::from(2)
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let mut panel = None;
    let mut congelados = None;
    let mut salida = None;
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--congelados" => {
                congelados = args.get(i + 1).cloned();
                i += 1;
            }
            "--salida" => {
                salida = args.get(i + 1).cloned();
                i += 1;
            }
            "-h" | "--help" => return uso(),
            otro if panel.is_none() => panel = Some(otro.to_string()),
            _ => return uso(),
        }
        i += 1;
    }
    let Some(panel) = panel else { return uso() };
    let leer =
        |ruta: &str| fs::read_to_string(ruta).map_err(|e| format!("No pude leer {ruta}: {e}"));
    let resultado = (|| {
        let csv = leer(&panel)?;
        let cong = congelados.as_deref().map(leer).transpose()?;
        olea_cobertura::analizar_texto(&csv, "", cong.as_deref())
    })();
    match resultado {
        Ok(json) => {
            let v: serde_json::Value = serde_json::from_str(&json).expect("JSON propio");
            eprintln!(
                "Cobertura suficiente: {} · método congelado: {}",
                if v["cobertura_suficiente"] == true {
                    "sí"
                } else {
                    "no"
                },
                if v["metodo_congelado"] == true {
                    "sí"
                } else {
                    "no"
                }
            );
            for c in v["cobertura"].as_array().into_iter().flatten() {
                let motivos = c["motivos"].as_array().map(|m| m.len()).unwrap_or(0);
                eprintln!(
                    "  {}: {:.0} % de celda-semanas con radar, {} comparables, {} motivo(s) en contra",
                    c["verano"].as_str().unwrap_or("?"),
                    c["fraccion_celda_semanas_con_radar"].as_f64().unwrap_or(0.0) * 100.0,
                    c["celda_semanas_comparables"],
                    motivos
                );
            }
            match salida {
                Some(ruta) => {
                    if let Err(e) = fs::write(&ruta, json) {
                        eprintln!("No pude escribir {ruta}: {e}");
                        return ExitCode::FAILURE;
                    }
                    eprintln!("Análisis guardado en {ruta}");
                }
                None => println!("{json}"),
            }
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
