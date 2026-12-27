"""Genera la prueba de paridad entre el cuaderno de Colab y el crate olea-cobertura.

QUÉ ES: un panel celda-semana SINTÉTICO, con semilla fija, que existe solo para
probar que el código Rust da los mismos números que las funciones del cuaderno.
NO es un dato, no se publica en el mapa y no describe tráfico real.

Cómo funciona: lee el cuaderno OLEA_AIS_vs_radar_Livingston.ipynb, ejecuta SUS
definiciones de `clasificar`, `metricas`, `revisar_cobertura` y
`estados_por_celda` (sin copiarlas a mano) sobre el panel sintético y guarda los
resultados en `paridad_esperada.json`. La prueba `tests/paridad_cuaderno.rs` los
compara con la salida de Rust.

Uso (necesita pandas y numpy):
    python -I generar_paridad.py RUTA/OLEA_AIS_vs_radar_Livingston.ipynb
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

AQUI = Path(__file__).resolve().parent
SEMILLA = 20271217
VERANOS = {
    "2023-24": {"inicio": "2023-11-01", "fin": "2024-03-31", "rol": "desarrollo"},
    "2024-25": {"inicio": "2024-11-01", "fin": "2025-03-31", "rol": "reservado"},
}


def panel_sintetico():
    rng = np.random.default_rng(SEMILLA)
    celdas = [(ix, iy) for ix in range(-616, -594, 2) for iy in range(-630, -622)]
    filas = []
    for verano, v in VERANOS.items():
        inicio = pd.Timestamp(v["inicio"])
        lunes0 = inicio - pd.Timedelta(days=inicio.weekday())
        semanas = pd.date_range(lunes0, v["fin"], freq="7D")
        for ix, iy in celdas:
            base = rng.uniform(0.02, 0.6)
            for s in semanas:
                paso = int(rng.random() < 0.45) * int(rng.integers(1, 3))
                trafico = rng.random() < base
                horas = float(np.round(rng.gamma(2, 3), 3)) if trafico and rng.random() < 0.85 else 0.0
                det = float(rng.integers(1, 4)) if (paso and trafico and rng.random() < 0.7) or rng.random() < 0.02 else 0.0
                ne = float(det if horas == 0 else (1.0 if det and rng.random() < 0.2 else 0.0))
                filas.append({"verano": verano, "celda_id": f"{ix}_{iy}", "semana": s, "horas_ais": horas,
                              "det_sar": det, "det_sar_sin_emparejar_gfw": ne, "dias_con_paso_s1": float(paso),
                              "ix": ix, "iy": iy})
    panel = pd.DataFrame(filas)
    panel["paso_s1"] = panel.dias_con_paso_s1 > 0
    panel["radar_cubre"] = panel.paso_s1 | (panel.det_sar > 0)
    panel["semana_temporada"] = panel.groupby("verano").semana.rank(method="dense").astype(int)
    panel["lon_c"] = ((panel.ix + 0.5) * 0.1).round(4)
    panel["lat_c"] = ((panel.iy + 0.5) * 0.1).round(4)
    return panel


def funciones_del_cuaderno(ruta_cuaderno, entorno):
    nb = json.loads(Path(ruta_cuaderno).read_text(encoding="utf-8"))
    fuentes = ["".join(c["source"]) for c in nb["cells"] if c["cell_type"] == "code"]

    def bloque(inicio, fin):
        src = next(s for s in fuentes if inicio in s)
        return src[src.index(inicio): src.index(fin)] if fin else src[src.index(inicio):]

    exec(bloque("def revisar_cobertura", "COBERTURA, MOTIVOS ="), entorno)
    exec(bloque("CATEGORIAS = [", "PARAMETROS_ACTUALES ="), entorno)
    exec(bloque("def estados_por_celda", "fig, ejes"), entorno)
    exec('ESTADOS = ["Tráfico observado", "Sin tráfico observado, con cobertura de radar", '
         '"Sin observación (no significa sin tráfico)"]', entorno)


def limpio(x):
    if isinstance(x, (np.floating, float)):
        return None if np.isnan(x) else float(x)
    if isinstance(x, (np.integer,)):
        return int(x)
    return x


def main():
    panel = panel_sintetico()
    ruta_csv = AQUI / "panel_paridad_sintetico.csv"
    panel.to_csv(ruta_csv, index=False)
    panel = pd.read_csv(ruta_csv, parse_dates=["semana"])  # lo mismo que verá Rust

    vacio = pd.DataFrame(columns=["verano", "celda_id", "fecha", "valor"])
    celdas = panel[["celda_id", "ix", "iy", "lon_c", "lat_c"]].drop_duplicates().reset_index(drop=True)
    entorno = {"pd": pd, "np": np, "PANEL": panel, "VERANOS": VERANOS, "CELDAS": celdas,
               "PASOS_DIA": vacio.rename(columns={"valor": "escenas"}), "AIS_DIA": vacio, "SAR_DIA": vacio,
               "ESCENAS": pd.DataFrame({"verano": list(VERANOS)}),
               "SAR_SIN_EMPAREJAR_DISPONIBLE": True,
               "UMBRAL_FRACCION_CUBIERTA": 0.20, "MIN_CELDA_SEMANAS_COMPARABLES": 30}
    funciones_del_cuaderno(sys.argv[1], entorno)

    tabla, _ = entorno["revisar_cobertura"](panel)
    esperado = {"aviso": "Datos SINTÉTICOS de prueba. No son resultados.", "cobertura": {}, "metricas": {},
                "sensibilidad": [], "estados": {}}
    for verano, f in tabla.iterrows():
        esperado["cobertura"][verano] = {k: limpio(f[k]) for k in [
            "semanas_totales", "fraccion_celda_semanas_con_radar", "celda_semanas_comparables",
            "detecciones_sar", "horas_ais", "fraccion_area_nunca_cubierta"]}
    for parametros in [{"umbral_horas_ais": 0.0, "min_detecciones_sar": 1},
                       {"umbral_horas_ais": 2.0, "min_detecciones_sar": 2}]:
        clave = f"{parametros['umbral_horas_ais']}|{parametros['min_detecciones_sar']}"
        esperado["metricas"][clave] = {v: {k: limpio(x) for k, x in entorno["metricas"](panel, v, parametros).items()}
                                       for v in VERANOS}
    entorno["PARAMETROS"] = {"umbral_horas_ais": 0.0, "min_detecciones_sar": 1}
    for v in VERANOS:
        e = entorno["estados_por_celda"](v)
        esperado["estados"][v] = dict(zip(e.celda_id, e.estado.map(entorno["ESTADOS"].index).astype(int).tolist()))
    (AQUI / "paridad_esperada.json").write_text(json.dumps(esperado, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(panel)} celda-semanas sintéticas; esperado guardado.")


if __name__ == "__main__":
    main()
