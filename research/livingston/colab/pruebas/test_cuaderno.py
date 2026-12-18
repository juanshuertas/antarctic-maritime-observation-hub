"""Pruebas del cuaderno de Colab con fuentes simuladas.

Ejecutan las celdas del cuaderno tal como están, sin red: Global Fishing Watch y Copernicus
se sustituyen por la simulación de simulacion.py. Cubren la descarga (respuestas crudas y su
registro), la comprobación de cobertura, la comparación por celda y semana, las métricas y el
informe enlazado a sus datos.
"""
import html.parser
import json
import os
import sys
from pathlib import Path

import matplotlib
import nbformat
import pytest

matplotlib.use("Agg")
sys.path.insert(0, str(Path(__file__).parent))
from simulacion import TOKEN_PRUEBA, Simulacion  # noqa: E402

CARPETA = Path(__file__).resolve().parents[1]
ESTUDIO = next(p for p in (CARPETA.parent / "estudio.json", CARPETA / "estudio.json") if p.exists())


def celdas_de_codigo():
    nb = nbformat.read(CARPETA / "OLEA_AIS_vs_radar_Livingston.ipynb", as_version=4)
    return [c.source for c in nb.cells if c.cell_type == "code"]


def ejecutar(celdas, espacio, hasta=None):
    for i, fuente in enumerate(celdas):
        if hasta is not None and i >= hasta:
            break
        exec(compile(fuente, f"<celda {i}>", "exec"), espacio)
        if "0.2 CONFIGURACIÓN" in fuente:
            espacio["ENMASCARAR_TIERRA"] = False      # sin descarga de Natural Earth en las pruebas
            espacio["ARCHIVO_ESTUDIO"] = str(ESTUDIO)  # misma zona y veranos que research/livingston
            espacio["MODO"] = espacio.get("_MODO_PRUEBA", "real")
    return espacio


def enlaces_rotos(ruta_html):
    class Lector(html.parser.HTMLParser):
        def __init__(self):
            super().__init__()
            self.rutas = []

        def handle_starttag(self, tag, attrs):
            a = dict(attrs)
            destino = a.get("href") if tag == "a" else a.get("src") if tag == "img" else None
            if destino and not destino.startswith(("http://", "https://", "#")):
                self.rutas.append(destino)

    lector = Lector()
    lector.feed(ruta_html.read_text(encoding="utf-8"))
    assert lector.rutas, "el informe no enlaza ningún archivo"
    return [r for r in lector.rutas if not (ruta_html.parent / r).exists()]


def sin_token(base):
    for f in base.rglob("*"):
        if f.is_file() and f.suffix in (".json", ".csv", ".md", ".html"):
            assert TOKEN_PRUEBA not in f.read_text(encoding="utf-8", errors="ignore"), f"token escrito en {f}"


@pytest.fixture
def entorno(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("OLEA_ESTUDIO_JSON", raising=False)
    return tmp_path


def test_sin_radar_se_detiene_y_deja_informe_de_vacios(entorno, monkeypatch):
    Simulacion(con_sar=False).instalar(monkeypatch)
    celdas = celdas_de_codigo()
    espacio = {"__name__": "__main__"}
    with pytest.raises(Exception) as fallo:
        ejecutar(celdas, espacio)
    assert type(fallo.value).__name__ == "CoberturaInsuficiente"

    base = entorno / "olea_salidas"
    diag = json.loads((base / "tablas" / "0_diagnostico_radar.json").read_text())
    assert diag["veredicto"] == "sin_cobertura_gfw"
    assert diag["detecciones_sar_zona_control"] > 0
    assert diag["escenas_vv_vh"] == 0

    # Configuración tomada de research/livingston/estudio.json
    registro = json.loads((base / "registro_ejecucion.json").read_text())
    assert registro["estudio_json_sha256"]
    assert set(registro["veranos"]) == {"2023-24", "2024-25"}

    # El verano reservado sigue cerrado: no se descargaron sus datos de buques
    crudos = {p.name for p in (base / "crudos").iterdir()}
    assert any(n.startswith("ais_presencia_2023-24") for n in crudos)
    assert not any(n.startswith(("ais_presencia_2024-25", "sar_detecciones_2024-25")) for n in crudos)

    informe = base / "informe.html"
    texto = informe.read_text(encoding="utf-8")
    assert "Estudio de vacíos de observación" in texto
    assert "no daño ambiental" in texto
    assert "Detectar buques tú mismo" in texto and "Cambiar la zona" in texto
    assert enlaces_rotos(informe) == []
    assert (entorno / "olea_resultados.zip").exists()
    sin_token(base)


def test_con_radar_descarga_compara_y_mide(entorno, monkeypatch):
    sim = Simulacion(con_sar=True)
    sim.instalar(monkeypatch)
    espacio = ejecutar(celdas_de_codigo(), {"__name__": "__main__"})
    base = entorno / "olea_salidas"

    # Descarga: cada respuesta cruda tiene su registro con SHA-256 correcto y sin cabeceras privadas
    metas = sorted((base / "crudos").glob("*.meta.json"))
    assert metas
    for m in metas:
        meta = json.loads(m.read_text())
        crudo = [p for p in m.parent.iterdir() if p.name.startswith(m.name[:-10]) and p != m][0]
        assert espacio["sha256_archivo"](crudo) == meta["sha256"]
        assert "authorization" not in json.dumps(meta).lower()

    # El verano reservado se abrió solo después de congelar el método
    congelado = json.loads((base / "parametros_congelados.json").read_text())
    assert congelado["verano_desarrollo"] == "2023-24"
    assert any(p["date-range"].startswith("2024-11") for p in sim.peticiones)

    # Comparación: cada celda-semana del verano de desarrollo cae en exactamente una categoría
    panel = espacio["PANEL"]
    des = espacio["clasificar"](panel[panel.verano == "2023-24"], espacio["PARAMETROS"])
    assert des.categoria.isin(espacio["CATEGORIAS"]).all()
    assert len(des) == espacio["M_DES"]["celda-semanas marinas"]

    # Métricas en los dos veranos, con valores en rango
    comparacion = espacio["COMPARACION"]
    assert list(comparacion.columns) == ["desarrollo 2023-24", "reservado 2024-25"]
    for col in comparacion.columns:
        acuerdo = comparacion.loc["acuerdo AIS-radar (celda-semanas con radar)", col]
        assert 0 <= acuerdo <= 1
        assert comparacion.loc["detecciones SAR (total)", col] > 0

    informe = base / "informe.html"
    texto = informe.read_text(encoding="utf-8")
    assert "Método congelado" in texto and "no daño ambiental" in texto
    assert enlaces_rotos(informe) == []
    sin_token(base)


def test_demo_marca_los_datos_como_sinteticos(entorno, monkeypatch):
    def sin_red(*a, **k):
        raise AssertionError("el modo demo no debe usar la red")
    import requests
    monkeypatch.setattr(requests, "post", sin_red)
    monkeypatch.setattr(requests, "get", sin_red)
    espacio = ejecutar(celdas_de_codigo(), {"__name__": "__main__", "_MODO_PRUEBA": "demo"})
    informe = (Path("olea_salidas") / "informe.html").read_text(encoding="utf-8")
    assert "MODO DEMO" in informe
    assert espacio["MODO"] == "demo"
