//! Lectura del panel celda-semana que escribe el cuaderno de Colab
//! (`olea_salidas/tablas/panel_celda_semana.csv`, sección 0.7).
//!
//! Cada fila es una celda marina de 0,1° en una semana (lunes a domingo) de un
//! verano austral. El lector busca las columnas por nombre, así que el orden no
//! importa, y acepta los booleanos como los escribe pandas (`True`/`False`).

use std::collections::HashMap;
use std::fmt;

/// Una celda marina en una semana de un verano.
#[derive(Debug, Clone, PartialEq)]
pub struct Fila {
    pub verano: String,
    pub celda_id: String,
    /// Lunes de la semana, `AAAA-MM-DD`.
    pub semana: String,
    pub ix: i32,
    pub iy: i32,
    pub horas_ais: f64,
    pub det_sar: f64,
    /// Detecciones SAR que GFW no emparejó con AIS. `None` si el panel no trae la columna.
    pub det_sar_sin_emparejar: Option<f64>,
    pub dias_con_paso_s1: f64,
    /// Hubo radar útil: paso de Sentinel-1 o al menos una detección SAR (regla del cuaderno).
    pub radar_cubre: bool,
}

/// Error al leer el panel. Los mensajes están en español porque los ve la persona en el mapa.
#[derive(Debug, Clone, PartialEq)]
pub enum ErrorPanel {
    Vacio,
    FaltaColumna(&'static str),
    Csv(String),
    Valor {
        fila: usize,
        columna: String,
        valor: String,
    },
}

impl fmt::Display for ErrorPanel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ErrorPanel::Vacio => write!(f, "El panel no tiene filas."),
            ErrorPanel::FaltaColumna(c) => write!(
                f,
                "Al panel le falta la columna «{c}». Usa panel_celda_semana.csv del cuaderno OLEA."
            ),
            ErrorPanel::Csv(e) => write!(f, "No pude leer el CSV: {e}"),
            ErrorPanel::Valor {
                fila,
                columna,
                valor,
            } => write!(
                f,
                "Fila {fila}: el valor «{valor}» de la columna «{columna}» no es válido."
            ),
        }
    }
}

impl std::error::Error for ErrorPanel {}

fn numero(texto: &str, fila: usize, columna: &str) -> Result<f64, ErrorPanel> {
    let t = texto.trim();
    if t.is_empty() || t.eq_ignore_ascii_case("nan") {
        return Ok(0.0); // el cuaderno rellena los vacíos con 0 (fillna(0))
    }
    t.parse::<f64>().map_err(|_| ErrorPanel::Valor {
        fila,
        columna: columna.to_string(),
        valor: t.to_string(),
    })
}

fn booleano(texto: &str, fila: usize, columna: &str) -> Result<bool, ErrorPanel> {
    match texto.trim().to_ascii_lowercase().as_str() {
        "true" | "1" | "1.0" | "si" | "sí" => Ok(true),
        "false" | "0" | "0.0" | "no" | "" => Ok(false),
        otro => Err(ErrorPanel::Valor {
            fila,
            columna: columna.to_string(),
            valor: otro.to_string(),
        }),
    }
}

fn indices_desde_id(celda_id: &str) -> Option<(i32, i32)> {
    let (a, b) = celda_id.split_once('_')?;
    Some((a.trim().parse().ok()?, b.trim().parse().ok()?))
}

/// Lee el panel en CSV. Columnas obligatorias: `verano`, `celda_id`, `semana`,
/// `horas_ais`, `det_sar`. Opcionales: `ix`, `iy` (si faltan se sacan de `celda_id`),
/// `dias_con_paso_s1`, `radar_cubre`, `det_sar_sin_emparejar_gfw`.
pub fn leer_panel(csv_texto: &str) -> Result<Vec<Fila>, ErrorPanel> {
    let texto = csv_texto.trim_start_matches('\u{feff}');
    let mut lector = csv::ReaderBuilder::new()
        .flexible(false)
        .from_reader(texto.as_bytes());
    let cabecera = lector
        .headers()
        .map_err(|e| ErrorPanel::Csv(e.to_string()))?
        .clone();
    let pos: HashMap<String, usize> = cabecera
        .iter()
        .enumerate()
        .map(|(i, c)| (c.trim().to_ascii_lowercase(), i))
        .collect();
    let col = |n: &'static str| pos.get(n).copied();
    let exigir = |n: &'static str| col(n).ok_or(ErrorPanel::FaltaColumna(n));

    let c_verano = exigir("verano")?;
    let c_celda = exigir("celda_id")?;
    let c_semana = exigir("semana")?;
    let c_ais = exigir("horas_ais")?;
    let c_sar = exigir("det_sar")?;
    let c_ne = col("det_sar_sin_emparejar_gfw");
    let c_dias = col("dias_con_paso_s1");
    let c_cubre = col("radar_cubre");
    let c_paso = col("paso_s1");
    let (c_ix, c_iy) = (col("ix"), col("iy"));
    if c_dias.is_none() && c_cubre.is_none() && c_paso.is_none() {
        return Err(ErrorPanel::FaltaColumna("dias_con_paso_s1"));
    }

    let mut filas = Vec::new();
    for (n, registro) in lector.records().enumerate() {
        let numero_fila = n + 2; // la fila 1 es la cabecera
        let r = registro.map_err(|e| ErrorPanel::Csv(e.to_string()))?;
        let campo = |i: usize| r.get(i).unwrap_or("");
        let celda_id = campo(c_celda).trim().to_string();
        let (ix, iy) = match (c_ix, c_iy) {
            (Some(a), Some(b)) => (
                numero(campo(a), numero_fila, "ix")? as i32,
                numero(campo(b), numero_fila, "iy")? as i32,
            ),
            _ => indices_desde_id(&celda_id).ok_or_else(|| ErrorPanel::Valor {
                fila: numero_fila,
                columna: "celda_id".into(),
                valor: celda_id.clone(),
            })?,
        };
        let horas_ais = numero(campo(c_ais), numero_fila, "horas_ais")?;
        let det_sar = numero(campo(c_sar), numero_fila, "det_sar")?;
        let dias = match c_dias {
            Some(i) => numero(campo(i), numero_fila, "dias_con_paso_s1")?,
            None => 0.0,
        };
        let paso = match c_paso {
            Some(i) => booleano(campo(i), numero_fila, "paso_s1")?,
            None => dias > 0.0,
        };
        let cubre_columna = match c_cubre {
            Some(i) => booleano(campo(i), numero_fila, "radar_cubre")?,
            None => false,
        };
        let semana: String = campo(c_semana).trim().chars().take(10).collect();
        filas.push(Fila {
            verano: campo(c_verano).trim().to_string(),
            celda_id,
            semana,
            ix,
            iy,
            horas_ais,
            det_sar,
            det_sar_sin_emparejar: match c_ne {
                Some(i) => Some(numero(campo(i), numero_fila, "det_sar_sin_emparejar_gfw")?),
                None => None,
            },
            dias_con_paso_s1: dias,
            // Regla del cuaderno: si GFW registró una detección SAR, hubo radar
            // aunque el catálogo no muestre la escena.
            radar_cubre: cubre_columna || paso || dias > 0.0 || det_sar > 0.0,
        });
    }
    if filas.is_empty() {
        return Err(ErrorPanel::Vacio);
    }
    Ok(filas)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn lee_el_formato_de_pandas_en_cualquier_orden() {
        let csv = "\u{feff}semana,verano,celda_id,horas_ais,det_sar,dias_con_paso_s1,paso_s1,radar_cubre,ix,iy\n\
                   2023-10-30,2023-24,-605_-627,1.5,0.0,0.0,False,False,-605,-627\n\
                   2023-11-06 00:00:00,2023-24,-605_-627,0.0,2.0,0.0,False,True,-605,-627\n";
        let f = leer_panel(csv).unwrap();
        assert_eq!(f.len(), 2);
        assert_eq!(f[0].ix, -605);
        assert!(!f[0].radar_cubre);
        assert_eq!(f[1].semana, "2023-11-06");
        assert!(f[1].radar_cubre);
        assert_eq!(f[1].det_sar_sin_emparejar, None);
    }

    #[test]
    fn una_deteccion_sar_cuenta_como_cobertura_aunque_falte_el_paso() {
        let csv = "verano,celda_id,semana,horas_ais,det_sar,dias_con_paso_s1\n2024-25,-600_-625,2024-11-04,0,1,0\n";
        let f = leer_panel(csv).unwrap();
        assert!(f[0].radar_cubre);
        assert_eq!((f[0].ix, f[0].iy), (-600, -625));
    }

    #[test]
    fn avisa_si_falta_una_columna_obligatoria() {
        let csv =
            "verano,celda_id,semana,det_sar,dias_con_paso_s1\n2024-25,-600_-625,2024-11-04,1,0\n";
        assert_eq!(
            leer_panel(csv).unwrap_err(),
            ErrorPanel::FaltaColumna("horas_ais")
        );
    }

    #[test]
    fn avisa_si_un_numero_no_es_valido() {
        let csv = "verano,celda_id,semana,horas_ais,det_sar,dias_con_paso_s1\n2024-25,-600_-625,2024-11-04,muchas,1,0\n";
        assert!(matches!(
            leer_panel(csv).unwrap_err(),
            ErrorPanel::Valor { fila: 2, .. }
        ));
    }

    #[test]
    fn un_panel_sin_filas_es_un_error() {
        let csv = "verano,celda_id,semana,horas_ais,det_sar,dias_con_paso_s1\n";
        assert_eq!(leer_panel(csv).unwrap_err(), ErrorPanel::Vacio);
    }
}
