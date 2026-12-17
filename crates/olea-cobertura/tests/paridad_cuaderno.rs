//! Paridad con el cuaderno de Colab: las funciones del propio cuaderno
//! (`generar_paridad.py`) calcularon `paridad_esperada.json` sobre un panel
//! SINTÉTICO de prueba. Rust debe dar lo mismo, salvo el redondeo a 3 decimales
//! que hace el cuaderno.

use olea_cobertura::{analizar, leer_panel, Categoria, Opciones, Parametros};
use serde_json::Value;

const PANEL: &str = include_str!("fixtures/panel_paridad_sintetico.csv");
const ESPERADO: &str = include_str!("fixtures/paridad_esperada.json");

fn cerca(rust: f64, cuaderno: &Value, que: &str) {
    let c = cuaderno
        .as_f64()
        .unwrap_or_else(|| panic!("{que}: el cuaderno no tiene número"));
    assert!(
        (rust - c).abs() <= 5.1e-4,
        "{que}: Rust {rust} frente al cuaderno {c}"
    );
}

fn congelado(p: Parametros) -> Opciones {
    Opciones {
        parametros: p,
        verano_desarrollo: Some("2023-24".into()),
        metodo_congelado: true,
        ..Opciones::default()
    }
}

#[test]
fn cobertura_igual_que_el_cuaderno() {
    let esperado: Value = serde_json::from_str(ESPERADO).unwrap();
    let filas = leer_panel(PANEL).unwrap();
    let a = analizar(&filas, &congelado(Parametros::default())).unwrap();
    assert!(a.cobertura_suficiente);
    for c in &a.cobertura {
        let e = &esperado["cobertura"][&c.verano];
        assert_eq!(
            c.semanas_totales as u64,
            e["semanas_totales"].as_u64().unwrap()
        );
        assert_eq!(
            c.celda_semanas_comparables as u64,
            e["celda_semanas_comparables"].as_u64().unwrap()
        );
        cerca(
            c.fraccion_celda_semanas_con_radar,
            &e["fraccion_celda_semanas_con_radar"],
            "fracción con radar",
        );
        cerca(c.detecciones_sar, &e["detecciones_sar"], "detecciones");
        // El cuaderno redondea las horas a un decimal.
        assert!((c.horas_ais - e["horas_ais"].as_f64().unwrap()).abs() <= 0.051);
        cerca(
            c.fraccion_area_nunca_cubierta,
            &e["fraccion_area_nunca_cubierta"],
            "área nunca cubierta",
        );
    }
}

#[test]
fn metricas_iguales_que_el_cuaderno_con_dos_juegos_de_parametros() {
    let esperado: Value = serde_json::from_str(ESPERADO).unwrap();
    let filas = leer_panel(PANEL).unwrap();
    for (u, k) in [(0.0, 1.0), (2.0, 2.0)] {
        let p = Parametros {
            umbral_horas_ais: u,
            min_detecciones_sar: k,
            ..Parametros::default()
        };
        let a = analizar(&filas, &congelado(p)).unwrap();
        let clave = format!("{u:.1}|{}", k as i64);
        for v in &a.veranos {
            let m = v.metricas.as_ref().expect("visible con método congelado");
            let e = &esperado["metricas"][&clave][&v.verano];
            let n = |campo: &str| e[campo].as_u64().unwrap_or_else(|| panic!("{campo}")) as usize;
            assert_eq!(m.celda_semanas_marinas, n("celda-semanas marinas"));
            assert_eq!(m.celda_semanas_con_radar, n("celda-semanas con radar"));
            assert_eq!(
                m.categorias[&Categoria::AmbosVenTrafico],
                n("celda-semanas donde ambos ven tráfico")
            );
            assert_eq!(
                m.categorias[&Categoria::NingunoVeTrafico],
                n("celda-semanas donde ninguno ve tráfico")
            );
            assert_eq!(
                m.categorias[&Categoria::SoloAis],
                n("celda-semanas solo AIS")
            );
            assert_eq!(
                m.categorias[&Categoria::SoloRadar],
                n("celda-semanas solo radar (sin corroboración AIS)")
            );
            assert_eq!(
                m.celda_semanas_trafico_ais,
                n("celda-semanas con tráfico (AIS solo)")
            );
            assert_eq!(
                m.celda_semanas_trafico_ais_mas_radar,
                n("celda-semanas con tráfico (AIS + radar)")
            );
            cerca(
                m.acuerdo.unwrap(),
                &e["acuerdo AIS-radar (celda-semanas con radar)"],
                "acuerdo",
            );
            cerca(m.kappa_cohen.unwrap(), &e["kappa de Cohen"], "kappa");
            cerca(
                m.proporcion_radar_positivo_sin_ais,
                &e["proporción de celda-semanas con radar positivo sin AIS"],
                "radar sin AIS",
            );
            cerca(
                m.aumento_relativo_al_sumar_radar,
                &e["aumento relativo al sumar radar"],
                "aumento",
            );
            cerca(
                m.proporcion_celda_semanas_sin_radar.unwrap(),
                &e["proporción de celda-semanas sin radar útil"],
                "sin radar",
            );
            cerca(
                m.proporcion_area_sin_radar_en_el_verano.unwrap(),
                &e["proporción del área sin radar útil en todo el verano"],
                "área sin radar",
            );
            cerca(m.detecciones_sar, &e["detecciones SAR (total)"], "det SAR");
            cerca(
                m.detecciones_sar_sin_emparejar_gfw.unwrap(),
                &e["detecciones SAR sin emparejar según GFW"],
                "sin emparejar",
            );
            cerca(
                m.proporcion_sin_emparejar_gfw.unwrap(),
                &e["proporción sin emparejar según GFW"],
                "prop sin emparejar",
            );
        }
    }
}

#[test]
fn mapa_de_tres_estados_igual_que_el_cuaderno() {
    let esperado: Value = serde_json::from_str(ESPERADO).unwrap();
    let filas = leer_panel(PANEL).unwrap();
    let a = analizar(&filas, &congelado(Parametros::default())).unwrap();
    for v in &a.veranos {
        let e = esperado["estados"][&v.verano].as_object().unwrap();
        let features = v.capa["features"].as_array().unwrap();
        assert_eq!(features.len(), e.len());
        for f in features {
            let id = f["properties"]["celda_id"].as_str().unwrap();
            assert_eq!(
                f["properties"]["estado"], e[id],
                "celda {id} en {}",
                v.verano
            );
        }
    }
}

#[test]
fn sin_congelar_el_verano_reservado_queda_oculto() {
    let filas = leer_panel(PANEL).unwrap();
    let a = analizar(&filas, &Opciones::default()).unwrap();
    let reservado = a.veranos.iter().find(|v| v.verano == "2024-25").unwrap();
    assert!(!reservado.comparacion_visible);
    assert!(reservado.metricas.is_none());
    // La capa del reservado solo trae cobertura, nada sobre tráfico.
    let props = &reservado.capa["features"][0]["properties"];
    assert!(props.get("estado").is_none());
    assert!(props.get("horas_ais").is_none());
    assert!(props.get("fraccion_semanas_con_radar").is_some());
    // El de desarrollo sí se ve, con su tabla de sensibilidad.
    assert!(a
        .veranos
        .iter()
        .any(|v| v.verano == "2023-24" && v.comparacion_visible));
    assert_eq!(a.sensibilidad.as_ref().map(Vec::len), Some(10));
}

#[test]
fn los_parametros_congelados_del_cuaderno_se_respetan() {
    let congelados = r#"{"congelado_utc":"2026-12-17T00:00:00+00:00","huella":"abc123","verano_desarrollo":"2023-24",
        "parametros":{"umbral_horas_ais":2.0,"min_detecciones_sar":2,"resolucion_grados":0.1,
        "unidad_tiempo":"semana (lunes a domingo)","cobertura":"centro de la celda"}}"#;
    let json =
        olea_cobertura::analizar_texto(PANEL, r#"{"metodo_congelado":true}"#, Some(congelados))
            .unwrap();
    let v: Value = serde_json::from_str(&json).unwrap();
    assert_eq!(v["metodo_congelado"], true);
    assert_eq!(v["parametros"]["umbral_horas_ais"], 2.0);
    assert_eq!(v["veranos"][1]["comparacion_visible"], true);
    // Pedir «congelado» sin el archivo del cuaderno no abre el verano reservado.
    let json = olea_cobertura::analizar_texto(PANEL, r#"{"metodo_congelado":true}"#, None).unwrap();
    let v: Value = serde_json::from_str(&json).unwrap();
    assert_eq!(v["metodo_congelado"], false);
    assert_eq!(v["veranos"][1]["comparacion_visible"], false);
}

#[test]
fn con_poca_cobertura_solo_queda_el_estudio_de_vacios() {
    let mut filas = leer_panel(PANEL).unwrap();
    for f in &mut filas {
        f.radar_cubre = false;
        f.det_sar = 0.0;
        f.dias_con_paso_s1 = 0.0;
    }
    let a = analizar(&filas, &congelado(Parametros::default())).unwrap();
    assert!(!a.cobertura_suficiente);
    assert!(a.sensibilidad.is_none());
    assert!(a
        .veranos
        .iter()
        .all(|v| !v.comparacion_visible && v.metricas.is_none()));
    assert!(a.cobertura.iter().all(|c| !c.motivos.is_empty()));
}

#[test]
fn las_celdas_son_cuadrados_de_un_decimo_de_grado() {
    let filas = leer_panel(PANEL).unwrap();
    let a = analizar(&filas, &Opciones::default()).unwrap();
    let celda = a.veranos[0].capa["features"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["properties"]["celda_id"] == "-616_-630")
        .unwrap();
    let anillo = &celda["geometry"]["coordinates"][0];
    assert_eq!(anillo[0], serde_json::json!([-61.6, -63.0]));
    assert_eq!(anillo[2], serde_json::json!([-61.5, -62.9]));
}
