//! Puente WebAssembly para el mapa de OLEA (`apps/web/src/wasm/olea-cobertura/`).

use wasm_bindgen::prelude::*;

/// Analiza el panel del cuaderno en el navegador. `congelados_json` puede ir vacío.
#[wasm_bindgen]
pub fn analizar_panel(
    csv_panel: &str,
    opciones_json: &str,
    congelados_json: &str,
) -> Result<String, JsError> {
    crate::analizar_texto(csv_panel, opciones_json, Some(congelados_json))
        .map_err(|e| JsError::new(&e))
}

/// Versión del formato de salida.
#[wasm_bindgen]
pub fn version_salida() -> u32 {
    crate::VERSION_SALIDA
}
