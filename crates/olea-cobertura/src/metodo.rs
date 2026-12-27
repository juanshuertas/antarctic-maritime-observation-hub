//! Método del cuaderno, secciones 1, 2 y 5: prueba de cobertura, comparación
//! AIS solo frente a AIS + radar por celda-semana y mapa de tres estados.
//!
//! Mide presencia OBSERVADA de buques. No mide daño ambiental, impacto ni riesgo.
//! «Sin observación» no significa «sin tráfico».

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::panel::Fila;

/// Parámetros del método. Se ajustan solo con el verano de desarrollo y luego se congelan.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Parametros {
    /// Una celda-semana tiene presencia AIS si sus horas AIS superan este valor.
    pub umbral_horas_ais: f64,
    /// Detecciones SAR mínimas para presencia radar en la celda-semana.
    pub min_detecciones_sar: f64,
    /// Tamaño de la celda en grados (0,1° = resolución LOW de GFW 4Wings).
    pub resolucion_grados: f64,
}

impl Default for Parametros {
    fn default() -> Self {
        Parametros {
            umbral_horas_ais: 0.0,
            min_detecciones_sar: 1.0,
            resolucion_grados: 0.1,
        }
    }
}

/// Umbrales de la prueba de cobertura (sección 1 del cuaderno).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Umbrales {
    /// Fracción mínima de celda-semanas marinas con radar, en cada verano.
    pub fraccion_cubierta: f64,
    /// Mínimo de celda-semanas con radar y con presencia AIS, en cada verano.
    pub min_celda_semanas_comparables: u32,
}

impl Default for Umbrales {
    fn default() -> Self {
        Umbrales {
            fraccion_cubierta: 0.20,
            min_celda_semanas_comparables: 30,
        }
    }
}

/// Categoría de una celda-semana (tabla de la sección 2 del cuaderno).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Categoria {
    AmbosVenTrafico,
    NingunoVeTrafico,
    SoloAis,
    SoloRadar,
    AisSinVerificacionDeRadar,
    SinObservacion,
}

impl Categoria {
    pub const TODAS: [Categoria; 6] = [
        Categoria::AmbosVenTrafico,
        Categoria::NingunoVeTrafico,
        Categoria::SoloAis,
        Categoria::SoloRadar,
        Categoria::AisSinVerificacionDeRadar,
        Categoria::SinObservacion,
    ];

    /// El mismo texto que usa el cuaderno.
    pub fn etiqueta(self) -> &'static str {
        match self {
            Categoria::AmbosVenTrafico => "coinciden: ambos ven tráfico",
            Categoria::NingunoVeTrafico => "coinciden: ninguno ve tráfico",
            Categoria::SoloAis => "solo AIS",
            Categoria::SoloRadar => "solo radar (sin corroboración AIS)",
            Categoria::AisSinVerificacionDeRadar => "AIS sin verificación de radar",
            Categoria::SinObservacion => "sin observación",
        }
    }
}

/// Estado de una celda en el mapa de tres estados (sección 5 del cuaderno).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Estado {
    TraficoObservado,
    SinTraficoConCobertura,
    SinObservacion,
}

impl Estado {
    pub fn codigo(self) -> u8 {
        match self {
            Estado::TraficoObservado => 0,
            Estado::SinTraficoConCobertura => 1,
            Estado::SinObservacion => 2,
        }
    }

    pub fn etiqueta(self) -> &'static str {
        match self {
            Estado::TraficoObservado => "Tráfico observado",
            Estado::SinTraficoConCobertura => "Sin tráfico observado, con cobertura de radar",
            Estado::SinObservacion => "Sin observación (no significa sin tráfico)",
        }
    }
}

/// Celda-semana ya evaluada con unos parámetros.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Evaluacion {
    pub ais_pos: bool,
    pub sar_pos: bool,
    pub radar_cubre: bool,
    pub categoria: Categoria,
}

impl Evaluacion {
    /// Estado de la celda-semana para el mapa semanal de tres estados.
    pub fn estado(&self) -> Estado {
        if self.ais_pos || self.sar_pos {
            Estado::TraficoObservado
        } else if self.radar_cubre {
            Estado::SinTraficoConCobertura
        } else {
            Estado::SinObservacion
        }
    }
}

/// Clasifica una celda-semana exactamente como `clasificar()` del cuaderno.
pub fn evaluar(f: &Fila, p: &Parametros) -> Evaluacion {
    let ais = f.horas_ais > p.umbral_horas_ais;
    let sar = f.det_sar >= p.min_detecciones_sar;
    let cub = f.radar_cubre;
    let categoria = match (cub, ais, sar) {
        (true, true, true) => Categoria::AmbosVenTrafico,
        (true, false, false) => Categoria::NingunoVeTrafico,
        (true, true, false) => Categoria::SoloAis,
        (true, false, true) => Categoria::SoloRadar,
        (false, true, _) => Categoria::AisSinVerificacionDeRadar,
        (false, false, _) => Categoria::SinObservacion,
    };
    Evaluacion {
        ais_pos: ais,
        sar_pos: sar,
        radar_cubre: cub,
        categoria,
    }
}

fn media(contados: usize, total: usize) -> Option<f64> {
    (total > 0).then(|| contados as f64 / total as f64)
}

/// Métricas de un verano (sección 2 del cuaderno). Falta el acuerdo «el mismo día
/// del paso», que necesita las tablas diarias y no sale del panel semanal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Metricas {
    pub celda_semanas_marinas: usize,
    pub celda_semanas_con_radar: usize,
    /// Acuerdo AIS-radar en las celda-semanas con radar. `None` si no hay ninguna.
    pub acuerdo: Option<f64>,
    pub kappa_cohen: Option<f64>,
    pub categorias: BTreeMap<Categoria, usize>,
    pub proporcion_radar_positivo_sin_ais: f64,
    pub celda_semanas_trafico_ais: usize,
    pub celda_semanas_trafico_ais_mas_radar: usize,
    pub aumento_relativo_al_sumar_radar: f64,
    pub proporcion_celda_semanas_sin_radar: Option<f64>,
    pub proporcion_area_sin_radar_en_el_verano: Option<f64>,
    pub detecciones_sar: f64,
    /// `None` si el panel no trae las detecciones sin emparejar de GFW.
    pub detecciones_sar_sin_emparejar_gfw: Option<f64>,
    pub proporcion_sin_emparejar_gfw: Option<f64>,
}

/// Calcula las métricas de las filas de UN verano.
pub fn metricas(filas: &[&Fila], p: &Parametros) -> Metricas {
    let ev: Vec<Evaluacion> = filas.iter().map(|f| evaluar(f, p)).collect();
    let cub: Vec<&Evaluacion> = ev.iter().filter(|e| e.radar_cubre).collect();
    let n = cub.len();
    let mut categorias: BTreeMap<Categoria, usize> =
        Categoria::TODAS.iter().map(|c| (*c, 0)).collect();
    for e in &ev {
        *categorias.entry(e.categoria).or_default() += 1;
    }
    let acuerdo = media(cub.iter().filter(|e| e.ais_pos == e.sar_pos).count(), n);
    let pa = media(cub.iter().filter(|e| e.ais_pos).count(), n);
    let ps = media(cub.iter().filter(|e| e.sar_pos).count(), n);
    let kappa = match (acuerdo, pa, ps) {
        (Some(po), Some(pa), Some(ps)) => {
            let pe = pa * ps + (1.0 - pa) * (1.0 - ps);
            (pe < 1.0).then(|| (po - pe) / (1.0 - pe))
        }
        _ => None,
    };
    let solo_radar = categorias[&Categoria::SoloRadar];
    let sar_pos_cub = cub.iter().filter(|e| e.sar_pos).count();
    let trafico_ais = ev.iter().filter(|e| e.ais_pos).count();
    let trafico_union = ev.iter().filter(|e| e.ais_pos || e.sar_pos).count();

    let mut celda_con_radar: BTreeMap<&str, bool> = BTreeMap::new();
    for (f, e) in filas.iter().zip(&ev) {
        *celda_con_radar.entry(f.celda_id.as_str()).or_default() |= e.radar_cubre;
    }
    let det: f64 = filas.iter().map(|f| f.det_sar).sum();
    let tiene_ne = filas.iter().all(|f| f.det_sar_sin_emparejar.is_some());
    let det_ne = tiene_ne.then(|| {
        filas
            .iter()
            .map(|f| f.det_sar_sin_emparejar.unwrap_or(0.0))
            .sum::<f64>()
    });

    Metricas {
        celda_semanas_marinas: ev.len(),
        celda_semanas_con_radar: n,
        acuerdo,
        kappa_cohen: kappa,
        proporcion_radar_positivo_sin_ais: solo_radar as f64 / sar_pos_cub.max(1) as f64,
        celda_semanas_trafico_ais: trafico_ais,
        celda_semanas_trafico_ais_mas_radar: trafico_union,
        aumento_relativo_al_sumar_radar: (trafico_union - trafico_ais) as f64
            / trafico_ais.max(1) as f64,
        proporcion_celda_semanas_sin_radar: media(
            ev.iter().filter(|e| !e.radar_cubre).count(),
            ev.len(),
        ),
        proporcion_area_sin_radar_en_el_verano: media(
            celda_con_radar.values().filter(|c| !**c).count(),
            celda_con_radar.len(),
        ),
        detecciones_sar: det,
        detecciones_sar_sin_emparejar_gfw: det_ne,
        proporcion_sin_emparejar_gfw: match det_ne {
            Some(ne) if det > 0.0 => Some(ne / det),
            _ => None,
        },
        categorias,
    }
}

/// Resultado de la prueba de cobertura de un verano (sección 1 del cuaderno).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Cobertura {
    pub verano: String,
    pub semanas_con_algun_paso: usize,
    pub semanas_totales: usize,
    pub celdas: usize,
    pub fraccion_celda_semanas_con_radar: f64,
    pub celda_semanas_comparables: usize,
    pub detecciones_sar: f64,
    pub horas_ais: f64,
    pub fraccion_area_nunca_cubierta: f64,
    /// Motivos por los que no alcanza. Vacío si alcanza.
    pub motivos: Vec<String>,
}

fn porcentaje(x: f64) -> String {
    format!("{:.0} %", x * 100.0)
}

/// Prueba de cobertura de las filas de UN verano. Solo mira cobertura, no el acuerdo
/// entre fuentes, así que puede incluir el verano reservado sin contaminar la prueba final.
pub fn cobertura(verano: &str, filas: &[&Fila], u: &Umbrales) -> Cobertura {
    let semanas: BTreeSet<&str> = filas.iter().map(|f| f.semana.as_str()).collect();
    let semanas_paso: BTreeSet<&str> = filas
        .iter()
        .filter(|f| f.dias_con_paso_s1 > 0.0)
        .map(|f| f.semana.as_str())
        .collect();
    let mut por_celda: BTreeMap<&str, bool> = BTreeMap::new();
    for f in filas {
        *por_celda.entry(f.celda_id.as_str()).or_default() |= f.radar_cubre;
    }
    let n = filas.len();
    let frac = media(filas.iter().filter(|f| f.radar_cubre).count(), n).unwrap_or(0.0);
    let comparables = filas
        .iter()
        .filter(|f| f.radar_cubre && f.horas_ais > 0.0)
        .count();
    let det: f64 = filas.iter().map(|f| f.det_sar).sum();
    let nunca = media(por_celda.values().filter(|c| !**c).count(), por_celda.len()).unwrap_or(1.0);

    let mut motivos = Vec::new();
    if semanas_paso.is_empty() {
        motivos.push("el panel no registra ningún paso de Sentinel-1 sobre la zona".to_string());
    }
    if det == 0.0 {
        motivos.push(
            "GFW no registra ninguna detección SAR en la zona (posible zona no procesada, p. ej. por hielo)"
                .to_string(),
        );
    }
    if frac < u.fraccion_cubierta {
        motivos.push(format!(
            "solo {} de las celda-semanas tienen radar (mínimo {})",
            porcentaje(frac),
            porcentaje(u.fraccion_cubierta)
        ));
    }
    if comparables < u.min_celda_semanas_comparables as usize {
        motivos.push(format!(
            "solo {comparables} celda-semanas con radar y AIS (mínimo {})",
            u.min_celda_semanas_comparables
        ));
    }
    Cobertura {
        verano: verano.to_string(),
        semanas_con_algun_paso: semanas_paso.len(),
        semanas_totales: semanas.len(),
        celdas: por_celda.len(),
        fraccion_celda_semanas_con_radar: frac,
        celda_semanas_comparables: comparables,
        detecciones_sar: det,
        horas_ais: filas.iter().map(|f| f.horas_ais).sum(),
        fraccion_area_nunca_cubierta: nunca,
        motivos,
    }
}

/// Una fila de la tabla de sensibilidad (sección 2.1, solo verano de desarrollo).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Sensibilidad {
    pub umbral_horas_ais: f64,
    pub min_detecciones_sar: f64,
    pub acuerdo: Option<f64>,
    pub kappa_cohen: Option<f64>,
    pub solo_radar: usize,
    pub solo_ais: usize,
}

/// La misma rejilla de parámetros que el cuaderno: 5 umbrales AIS × 2 mínimos SAR.
pub fn sensibilidad(filas: &[&Fila], resolucion_grados: f64) -> Vec<Sensibilidad> {
    let mut salida = Vec::new();
    for u in [0.0, 0.5, 1.0, 2.0, 4.0] {
        for k in [1.0, 2.0] {
            let p = Parametros {
                umbral_horas_ais: u,
                min_detecciones_sar: k,
                resolucion_grados,
            };
            let m = metricas(filas, &p);
            salida.push(Sensibilidad {
                umbral_horas_ais: u,
                min_detecciones_sar: k,
                acuerdo: m.acuerdo,
                kappa_cohen: m.kappa_cohen,
                solo_radar: m.categorias[&Categoria::SoloRadar],
                solo_ais: m.categorias[&Categoria::SoloAis],
            });
        }
    }
    salida
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn fila(celda: &str, semana: &str, ais: f64, sar: f64, paso: f64) -> Fila {
        let (a, b) = celda.split_once('_').unwrap();
        Fila {
            verano: "2023-24".into(),
            celda_id: celda.into(),
            semana: semana.into(),
            ix: a.parse().unwrap(),
            iy: b.parse().unwrap(),
            horas_ais: ais,
            det_sar: sar,
            det_sar_sin_emparejar: Some(if sar > 0.0 && ais == 0.0 { sar } else { 0.0 }),
            dias_con_paso_s1: paso,
            radar_cubre: paso > 0.0 || sar > 0.0,
        }
    }

    #[test]
    fn las_seis_categorias_siguen_la_tabla_del_cuaderno() {
        let p = Parametros::default();
        let casos = [
            (fila("1_1", "s", 3.0, 1.0, 1.0), Categoria::AmbosVenTrafico),
            (fila("1_1", "s", 0.0, 0.0, 1.0), Categoria::NingunoVeTrafico),
            (fila("1_1", "s", 3.0, 0.0, 1.0), Categoria::SoloAis),
            (fila("1_1", "s", 0.0, 2.0, 0.0), Categoria::SoloRadar),
            (
                fila("1_1", "s", 3.0, 0.0, 0.0),
                Categoria::AisSinVerificacionDeRadar,
            ),
            (fila("1_1", "s", 0.0, 0.0, 0.0), Categoria::SinObservacion),
        ];
        for (f, esperada) in casos {
            assert_eq!(evaluar(&f, &p).categoria, esperada, "{f:?}");
        }
    }

    #[test]
    fn sin_observacion_nunca_se_pinta_como_sin_trafico() {
        let p = Parametros::default();
        let e = evaluar(&fila("1_1", "s", 0.0, 0.0, 0.0), &p);
        assert_eq!(e.estado(), Estado::SinObservacion);
        let e = evaluar(&fila("1_1", "s", 0.0, 0.0, 2.0), &p);
        assert_eq!(e.estado(), Estado::SinTraficoConCobertura);
        let e = evaluar(&fila("1_1", "s", 1.0, 0.0, 0.0), &p);
        assert_eq!(e.estado(), Estado::TraficoObservado);
    }

    #[test]
    fn el_umbral_de_horas_es_estricto_y_el_de_detecciones_inclusivo() {
        let p = Parametros {
            umbral_horas_ais: 1.0,
            min_detecciones_sar: 2.0,
            ..Parametros::default()
        };
        let e = evaluar(&fila("1_1", "s", 1.0, 2.0, 1.0), &p);
        assert!(!e.ais_pos);
        assert!(e.sar_pos);
    }

    #[test]
    fn kappa_y_acuerdo_con_valores_calculados_a_mano() {
        // 4 celda-semanas con radar: ambos, ninguno, solo AIS, solo radar.
        let filas = [
            fila("1_1", "a", 2.0, 1.0, 1.0),
            fila("1_2", "a", 0.0, 0.0, 1.0),
            fila("1_3", "a", 2.0, 0.0, 1.0),
            fila("1_4", "a", 0.0, 1.0, 1.0),
            fila("1_5", "a", 2.0, 0.0, 0.0), // sin radar: fuera del acuerdo
        ];
        let refs: Vec<&Fila> = filas.iter().collect();
        let m = metricas(&refs, &Parametros::default());
        assert_eq!(m.celda_semanas_con_radar, 4);
        assert_eq!(m.acuerdo, Some(0.5));
        // pa = ps = 0,5 → pe = 0,5 → kappa = 0
        assert_eq!(m.kappa_cohen, Some(0.0));
        assert_eq!(m.categorias[&Categoria::SoloRadar], 1);
        assert_eq!(m.proporcion_radar_positivo_sin_ais, 0.5);
        assert_eq!(m.celda_semanas_trafico_ais, 3);
        assert_eq!(m.celda_semanas_trafico_ais_mas_radar, 4);
        assert!((m.aumento_relativo_al_sumar_radar - 1.0 / 3.0).abs() < 1e-12);
        assert_eq!(m.proporcion_area_sin_radar_en_el_verano, Some(0.2));
        assert_eq!(m.detecciones_sar, 2.0);
        assert_eq!(m.detecciones_sar_sin_emparejar_gfw, Some(1.0));
        assert_eq!(m.proporcion_sin_emparejar_gfw, Some(0.5));
    }

    #[test]
    fn sin_celdas_con_radar_no_hay_acuerdo_ni_kappa() {
        let filas = [fila("1_1", "a", 2.0, 0.0, 0.0)];
        let refs: Vec<&Fila> = filas.iter().collect();
        let m = metricas(&refs, &Parametros::default());
        assert_eq!(m.acuerdo, None);
        assert_eq!(m.kappa_cohen, None);
    }

    #[test]
    fn la_prueba_de_cobertura_explica_por_que_no_alcanza() {
        let filas = [
            fila("1_1", "a", 2.0, 0.0, 0.0),
            fila("1_2", "a", 0.0, 0.0, 0.0),
        ];
        let refs: Vec<&Fila> = filas.iter().collect();
        let c = cobertura("2023-24", &refs, &Umbrales::default());
        assert_eq!(c.motivos.len(), 4, "{:?}", c.motivos);
        assert_eq!(c.fraccion_area_nunca_cubierta, 1.0);
    }

    #[test]
    fn la_sensibilidad_recorre_diez_combinaciones() {
        let filas = [fila("1_1", "a", 2.0, 1.0, 1.0)];
        let refs: Vec<&Fila> = filas.iter().collect();
        assert_eq!(sensibilidad(&refs, 0.1).len(), 10);
    }
}
