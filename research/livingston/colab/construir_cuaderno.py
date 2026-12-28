"""Genera el cuaderno de Colab de O.L.E.A.: AIS frente a radar (SAR) alrededor de Isla Livingston."""
import sys
import nbformat as nbf
from nbformat.v4 import new_notebook, new_markdown_cell, new_code_cell

from pathlib import Path
SALIDA = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).with_name("OLEA_AIS_vs_radar_Livingston.ipynb"))
celdas = []
md = lambda s: celdas.append(new_markdown_cell(s.strip("\n")))
code = lambda s: celdas.append(new_code_cell(s.strip("\n")))

# ---------------------------------------------------------------------------
md(r'''
# O.L.E.A. · ¿Dónde podemos confiar en el mapa de tráfico?
## AIS frente a AIS + radar (SAR) alrededor de Isla Livingston, Shetland del Sur

**Qué mide este cuaderno.** Presencia **observada** de buques: dónde y cuándo las señales de identificación de buques (AIS) y las detecciones de radar de apertura sintética (SAR, satélites Sentinel-1) muestran tráfico, y dónde ninguna fuente pudo observar. **No mide daño ambiental**, ni impacto, ni riesgo: solo qué vieron las fuentes.

**Punto de partida.** McCarthy, Peck y Aldridge (2022) ya publicaron un mapa del tráfico de buques que conecta la Antártida con el resto del mundo: *Ship traffic connects Antarctica's fragile coasts to worldwide ecosystems*, PNAS 119(3), e2110303118 ([artículo](https://pmc.ncbi.nlm.nih.gov/articles/PMC8784123/)). La pregunta aquí es otra: **cuándo un mapa basado solo en AIS se queda corto** y cuánto aporta contrastarlo con radar.

**Regla de lectura del mapa:** «sin observación» **no** significa «sin tráfico».

### Diseño
1. **Cobertura primero.** Antes de comparar nada, el cuaderno revisa si AIS y radar se cruzan lo suficiente en la zona y en los dos veranos. Si no, lo dice claramente y **se detiene**; en ese caso la salida útil es un estudio de vacíos de observación (o ampliar la zona), no una conclusión forzada.
2. **Dos veranos australes cerrados.** Uno para **desarrollar** el método (por defecto nov 2023–mar 2024) y otro **reservado** (nov 2024–mar 2025) que no se mira hasta congelar el método.
3. **Comparación por celda (0,1°) y semana:** AIS solo frente a AIS + radar. Se reporta cuántas veces coinciden, cuántas detecciones de radar quedan sin corroborar por AIS y qué parte del área no tuvo cobertura útil de radar.
4. **Mapa de tres estados:** tráfico observado · sin tráfico observado con cobertura · sin observación.
5. **Muestra aleatoria (con semilla)** de detecciones para revisión manual, exportada a una plantilla CSV.
6. **Sección opcional de IA** al final: solo se usa si supera a la regla simple en el verano reservado.

### Datos
- **Global Fishing Watch, API 4Wings v3:** presencia de buques por AIS (`public-global-presence`) y detecciones de buques por SAR (`public-global-sar-presence`). Necesitas un token gratuito de GFW. Sus términos piden dar crédito a Global Fishing Watch en todo lo que publiques.
- **Catálogo Copernicus Data Space (Sentinel-1):** fechas y huellas de las escenas de radar, para saber **cuándo hubo paso del satélite** sobre cada celda. La búsqueda en el catálogo no pide token.

> **Advertencia de la propia GFW:** no clasifican detecciones SAR en buena parte del Ártico y la Antártida porque el hielo marino genera demasiados falsos positivos, y Sentinel-1 no muestrea la mayor parte del mar abierto. Por eso la sección 1 existe: es posible que la cobertura alrededor de Livingston no alcance.

### Cómo correrlo en Colab
1. Abre este archivo con **Google Colaboratory**.
2. En el panel izquierdo, abre **Secrets** (ícono de llave), añade `GFW_TOKEN` con tu token y activa el acceso del cuaderno.
3. **Entorno de ejecución → Ejecutar todo.** Todo, salvo la última sección opcional, corre bien en **CPU**.
4. Solo para la sección opcional de IA: **Entorno de ejecución → Cambiar tipo de entorno → T4 GPU**. La GPU gratuita de Colab tiene límites de tiempo y no siempre está disponible.

Para probar el cuaderno sin token, cambia `MODO = "demo"` en la configuración: usa **datos sintéticos** y sus números **no son resultados**.
''')

# ---------------------------------------------------------------------------
md(r'''## 0. Preparación''')
code(r'''
# 0.1 Instala las librerías que falten (Colab ya trae casi todas)
import importlib.util, subprocess, sys

NECESARIAS = {"pandas": "pandas", "numpy": "numpy", "geopandas": "geopandas", "shapely": "shapely",
              "matplotlib": "matplotlib", "requests": "requests", "pyproj": "pyproj"}
faltan = [pip for modulo, pip in NECESARIAS.items() if importlib.util.find_spec(modulo) is None]
if faltan:
    print("Instalando:", ", ".join(faltan))
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *faltan])
else:
    print("Todas las librerías necesarias ya están instaladas.")
''')

code(r'''
# 0.2 CONFIGURACIÓN: todo lo que se ajusta está en esta celda
MODO = "real"   # "real" descarga datos de GFW y Copernicus. "demo" usa datos SINTÉTICOS (sin token), solo para probar.

# Zona de estudio alrededor de Isla Livingston (Shetland del Sur). Vértices (longitud, latitud) en grados WGS84.
# Cubre la isla, bahía Sur, el estrecho McFarlane y parte del estrecho de Bransfield. Cámbiala aquí si amplías la zona.
NOMBRE_ZONA = "Isla Livingston"
POLIGONO_ZONA = [
    (-61.50, -63.00),
    (-59.50, -63.00),
    (-59.50, -62.20),
    (-61.50, -62.20),
    (-61.50, -63.00),
]

# Opcional: ruta a research/livingston/estudio.json del repositorio. Si se da (aquí o en la variable de entorno
# OLEA_ESTUDIO_JSON), la zona, los veranos, la celda, la semilla y el tamaño de la muestra se leen de ese archivo.
ARCHIVO_ESTUDIO = ""

# Dos veranos australes cerrados: uno para DESARROLLAR el método y otro RESERVADO hasta congelarlo.
VERANOS = {
    "2023-24": {"inicio": "2023-11-01", "fin": "2024-03-31", "rol": "desarrollo"},
    "2024-25": {"inicio": "2024-11-01", "fin": "2025-03-31", "rol": "reservado"},
}

RESOLUCION_GRADOS = 0.1            # celda de 0,1°, igual a la resolución "LOW" de GFW 4Wings
URL_API_GFW = "https://gateway.api.globalfishingwatch.org/v3"
VERSION_API_GFW = "v3"
DATASET_AIS = "public-global-presence:latest"
DATASET_SAR = "public-global-sar-presence:latest"
URL_CATALOGO_S1 = "https://catalogue.dataspace.copernicus.eu/odata/v1/Products"
S1_TIPOS_PRODUCTO = ["IW_GRDH_1S"]  # GFW detecta buques en escenas Sentinel-1 IW GRD
DATASET_S2 = "public-global-sentinel2-presence:latest"  # solo para el diagnóstico de 0.6b (no entra en el método)

# Zona de control para el diagnóstico de 0.6b: aguas con mucho tráfico donde GFW sí publica detecciones SAR.
# Sirve para saber si "cero detecciones" en la zona de estudio es falta de cobertura o un error de la petición.
NOMBRE_ZONA_CONTROL = "Río de la Plata"
POLIGONO_ZONA_CONTROL = [(-58.0, -35.5), (-56.0, -35.5), (-56.0, -34.4), (-58.0, -34.4), (-58.0, -35.5)]
MES_CONTROL = "2024-01"

# Sección 1: prueba de cobertura
UMBRAL_FRACCION_CUBIERTA = 0.20     # fracción mínima de celda-semanas marinas con paso de Sentinel-1
MIN_CELDA_SEMANAS_COMPARABLES = 30  # mínimo de celda-semanas con radar Y con presencia AIS
CONTINUAR_SIN_COBERTURA = False     # déjalo en False: sin cobertura suficiente el cuaderno se detiene

# Parámetros del método: se ajustan SOLO mirando el verano de desarrollo y luego se congelan (sección 3)
UMBRAL_HORAS_AIS = 0.0              # una celda-semana tiene "presencia AIS" si sus horas AIS superan este valor
MIN_DETECCIONES_SAR = 1             # detecciones SAR mínimas para "presencia radar" en la celda-semana

TAMANO_MUESTRA_REVISION = 60        # registros para revisión manual
SEMILLA = 2027                      # semilla fija: la muestra se puede reproducir

ENMASCARAR_TIERRA = True            # quita celdas mayormente terrestres (Natural Earth, 1:10 m)
FRACCION_TIERRA_MAX = 0.5
FORZAR_DESCARGA = False             # True vuelve a descargar aunque ya existan respuestas guardadas
GUARDAR_EN_DRIVE = False            # True copia la carpeta de resultados a tu Google Drive al final
CARPETA_DRIVE = "/content/drive/MyDrive/OLEA_colab"

EJECUTAR_MODELO_IA = False          # sección opcional final (ver instrucciones allí)
''')

code(r'''
# 0.3 Librerías, carpetas y utilidades
import os, io, re, json, html, time, zipfile, hashlib, shutil, warnings, datetime as dt
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import geopandas as gpd
from shapely.geometry import Polygon, box, shape, mapping
from shapely import wkt as shapely_wkt
import matplotlib.pyplot as plt
from matplotlib.patches import Patch
from IPython.display import display, Markdown

pd.set_option("display.width", 160)
pd.set_option("display.max_columns", 30)

BASE = Path("olea_salidas")
CRUDOS, TABLAS, FIGURAS = BASE / "crudos", BASE / "tablas", BASE / "figuras"
for carpeta in (CRUDOS, TABLAS, FIGURAS):
    carpeta.mkdir(parents=True, exist_ok=True)

assert MODO in ("real", "demo"), 'MODO debe ser "real" o "demo"'
RUTA_ESTUDIO = os.environ.get("OLEA_ESTUDIO_JSON") or ARCHIVO_ESTUDIO
HUELLA_ESTUDIO = None
if RUTA_ESTUDIO:
    _bytes_estudio = Path(RUTA_ESTUDIO).read_bytes()
    HUELLA_ESTUDIO = hashlib.sha256(_bytes_estudio).hexdigest()
    _est = json.loads(_bytes_estudio.decode("utf-8"))
    POLIGONO_ZONA = [tuple(map(float, v)) for v in _est["area"]["coordinates"][0]]
    VERANOS = {}
    for _rol_archivo, _rol in (("desarrollo", "desarrollo"), ("reserva", "reservado")):
        _ini, _fin_excl = _est["veranos_utc"][_rol_archivo]
        _fin = (pd.Timestamp(_fin_excl) - pd.Timedelta(days=1)).strftime("%Y-%m-%d")
        VERANOS[f"{_ini[:4]}-{_fin_excl[2:4]}"] = {"inicio": _ini, "fin": _fin, "rol": _rol}
    RESOLUCION_GRADOS = float(_est["celda_grados"])
    SEMILLA = int(_est["semilla_revision"])
    TAMANO_MUESTRA_REVISION = int(_est["tamano_muestra"])
    print(f"Configuración leída de {RUTA_ESTUDIO} (SHA-256 {HUELLA_ESTUDIO[:16]}…)")
ZONA = Polygon(POLIGONO_ZONA)
assert ZONA.is_valid and ZONA.area > 0, "El polígono de la zona no es válido: revisa POLIGONO_ZONA"
ROL = {v["rol"]: k for k, v in VERANOS.items()}
assert set(ROL) == {"desarrollo", "reservado"}, "Debe haber exactamente un verano 'desarrollo' y uno 'reservado'"
VERANO_DES, VERANO_RES = ROL["desarrollo"], ROL["reservado"]

class CoberturaInsuficiente(Exception):
    """Se lanza a propósito para detener 'Ejecutar todo' cuando no hay cobertura suficiente."""

def requiere(*nombres):
    """Detiene una celda con un mensaje claro si faltan resultados de celdas anteriores."""
    faltan = [n for n in nombres if n not in globals()]
    if faltan:
        raise RuntimeError("Esta celda necesita que antes corran sin error las celdas anteriores "
                           f"(falta: {', '.join(faltan)}). Si la sección 1 se detuvo por falta de cobertura, "
                           "las secciones 2 a 8 no aplican a esta zona.")

def guardar_salidas():
    """Empaqueta olea_salidas en un zip y, si GUARDAR_EN_DRIVE = True, lo copia a tu Drive."""
    archivo = shutil.make_archive("olea_resultados", "zip", BASE)
    print(f"Resultados empaquetados en {archivo} (panel izquierdo de Colab → Archivos para descargarlo).")
    if GUARDAR_EN_DRIVE:
        from google.colab import drive
        drive.mount("/content/drive")
        destino = Path(CARPETA_DRIVE) / dt.datetime.now().strftime("%Y%m%d_%H%M")
        shutil.copytree(BASE, destino)
        print(f"Copiado a {destino}")
    return archivo

def ahora_utc():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

def generar_informe(etapa):
    """Escribe olea_salidas/informe.html. Cada hallazgo enlaza el archivo del que sale, con su SHA-256.
    Se rehace desde cero con lo que haya en olea_salidas/, así que se puede volver a generar en cualquier momento."""
    def enlace(ruta):
        ruta = Path(ruta)
        if not ruta.exists():
            return "<em>no generado en esta ejecución</em>"
        rel = html.escape(ruta.relative_to(BASE).as_posix())
        return f'<a href="{rel}"><code>{rel}</code></a> · SHA-256 <code>{sha256_archivo(ruta)}</code>'

    def tabla(ruta, **kw):
        ruta = Path(ruta)
        return pd.read_csv(ruta, **kw).to_html(border=0, na_rep="—") if ruta.exists() else ""

    secciones = []
    def hallazgo(titulo, texto, rutas, cuerpo=""):
        lista = "".join(f"<li>{enlace(r)}</li>" for r in rutas)
        secciones.append(f"<section><h2>{html.escape(titulo)}</h2><p>{texto}</p>{cuerpo}"
                         f"<p class='datos'>Sale de:</p><ul>{lista}</ul></section>")

    # 1. Escenas Sentinel-1 y polarización
    r_pol, r_esc = TABLAS / "0_escenas_por_polarizacion.csv", TABLAS / "0_escenas_sentinel1.csv"
    if r_pol.exists():
        pol = pd.read_csv(r_pol, index_col=0)
        total = int(pol.values.sum())
        vvvh = int(pol["VV+VH"].sum()) if "VV+VH" in pol.columns else 0
        texto = (f"El catálogo Copernicus lista {total} escenas Sentinel-1 {'/'.join(S1_TIPOS_PRODUCTO)} sobre la zona en los dos veranos. "
                 f"{vvvh} tienen polarización VV+VH.")
        if total and vvvh == 0:
            texto += (" El código publicado por GFW para su detector selecciona escenas IW con VV y VH; ninguna escena de la "
                      "zona cumple ese criterio. Esto no prueba qué procesa la versión vigente de GFW.")
        hallazgo("Pasos de radar sobre la zona", html.escape(texto), [r_pol, r_esc], tabla(r_pol, index_col=0))

    # 2. Diagnóstico si el radar llegó vacío
    r_diag = TABLAS / "0_diagnostico_radar.json"
    if r_diag.exists():
        d = json.loads(r_diag.read_text())
        textos = {"sin_cobertura_gfw": "GFW no publica detecciones SAR en la zona de estudio: la misma petición sí devuelve detecciones en la zona de control.",
                  "error_de_lectura": "El cuaderno no pudo leer la respuesta de GFW.",
                  "detecciones_fuera_de_celdas": "GFW devolvió detecciones que el cuaderno dejó fuera al pasarlas a celdas.",
                  "posible_error_de_peticion": "Tampoco hubo detecciones en la zona de control: probable fallo de la petición o del servicio.",
                  "sin_control": "No se pudo consultar la zona de control."}
        cifras = (f"Detecciones SAR en la zona de estudio: {d.get('detecciones_sar_crudas_en_fechas')}. "
                  f"En la zona de control ({d.get('zona_control')}, {d.get('mes_control')}): {d.get('detecciones_sar_zona_control')}. "
                  f"Detecciones ópticas Sentinel-2 en la zona de estudio ({d.get('mes_sentinel2')}): {d.get('detecciones_sentinel2_zona_estudio')}.")
        controles = sorted(CRUDOS.glob("control_sar_*")) + sorted(CRUDOS.glob("diagnostico_s2_*"))
        hallazgo("Por qué el radar llegó vacío",
                 f"<strong>{html.escape(textos.get(d.get('veredicto'), str(d.get('veredicto'))))}</strong> {html.escape(cifras)}",
                 [r_diag] + controles)

    # 3. Cobertura por verano y estudio de vacíos
    r_cob = TABLAS / "1_cobertura_por_verano.csv"
    if r_cob.exists():
        figs = "".join(f'<img src="figuras/{n}" alt="{n}">' for n in ("1_cobertura_radar_mapa.png", "1_cobertura_radar_semanal.png")
                       if (FIGURAS / n).exists())
        hallazgo("Cobertura de radar por verano",
                 "Fracción de celda-semanas marinas con paso de Sentinel-1 y área que nunca tuvo radar útil. "
                 "Del verano reservado solo se miran metadatos de paso; sus datos de buques siguen cerrados hasta congelar el método.",
                 [r_cob, TABLAS / "1_cobertura_semanal.csv", FIGURAS / "1_cobertura_radar_mapa.png",
                  FIGURAS / "1_cobertura_radar_semanal.png"], tabla(r_cob, index_col=0) + figs)

    r_conc = BASE / "1_conclusion_cobertura.md"
    if r_conc.exists():
        hallazgo("Conclusión y alternativas", "La comparación AIS y radar no se hace en esta zona. Opciones para decidir:",
                 [r_conc, r_cob], f"<div class='md'>{html.escape(r_conc.read_text())}</div>")

    # 4. Resultados del método, si se llegó a ellos
    for nombre, titulo in (("2_metricas_desarrollo.csv", "Métricas del verano de desarrollo"),
                           ("4_metricas_desarrollo_vs_reservado.csv", "Método congelado: desarrollo frente a reservado")):
        r = TABLAS / nombre
        if r.exists():
            hallazgo(titulo, "Valores calculados por el cuaderno con los parámetros indicados.",
                     [r, BASE / "parametros_congelados.json"], tabla(r, index_col=0))
    otras = [f for f in sorted(FIGURAS.glob("*.png")) if not f.name.startswith("1_cobertura")]
    if otras:
        hallazgo("Otras figuras", "Figuras generadas en esta ejecución.", otras,
                 "".join(f'<img src="figuras/{f.name}" alt="{f.name}">' for f in otras))

    # 5. Respuestas originales
    filas = []
    for f in sorted(p for p in CRUDOS.iterdir() if p.is_file() and not p.name.endswith(".meta.json")):
        meta = f.parent / (f.name.rsplit(".", 1)[0] + ".meta.json")
        esperado = json.loads(meta.read_text()).get("sha256") if meta.exists() else None
        real = sha256_archivo(f)
        filas.append(f"<tr><td>{enlace(f)}</td><td>{f.stat().st_size:,}</td><td>"
                     f"{'coincide con .meta.json' if esperado == real else ('sin .meta.json' if esperado is None else 'NO COINCIDE')}</td></tr>")
    crudos = (f"<table><tr><th>Archivo</th><th>Bytes</th><th>Integridad</th></tr>{''.join(filas)}</table>" if filas
              else "<p>No hay respuestas guardadas.</p>")

    aviso_demo = ("<p class='demo'>MODO DEMO: datos sintéticos. Ningún número de este informe es un resultado real.</p>"
                  if MODO == "demo" else "")
    titulo = ("Estudio de vacíos de observación" if r_conc.exists() else "Comparación de AIS y radar") + f" · {NOMBRE_ZONA}"
    documento = f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>{html.escape(titulo)}</title>
<style>body{{font-family:system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem;line-height:1.5;color:#1d2430}}
code{{font-size:.85em;word-break:break-all}} table{{border-collapse:collapse;margin:.5rem 0;font-size:.9em}}
td,th{{border-bottom:1px solid #d5dbe3;padding:.25rem .6rem;text-align:left}} img{{max-width:100%;margin:.5rem 0}}
.limite{{background:#eef4fb;padding:.6rem 1rem;border-left:4px solid #3b6ea8}} .demo{{background:#fde8e8;padding:.6rem 1rem;font-weight:600}}
.md{{white-space:pre-wrap;background:#f6f8fa;padding:.8rem 1rem}} .datos{{margin-bottom:0;font-size:.9em;color:#4a5568}}</style></head>
<body>
<h1>{html.escape(titulo)}</h1>
{aviso_demo}
<p class="limite"><strong>Mide presencia observada de buques, no daño ambiental.</strong> Una celda sin registros puede deberse a falta de
observación y no a falta de tráfico. Las detecciones sin AIS no identifican buques.</p>
<p>Generado {ahora_utc()} · modo {MODO} · etapa: {html.escape(etapa)} · registro de la ejecución: {enlace(BASE / "registro_ejecucion.json")}</p>
{''.join(secciones)}
<section><h2>Respuestas originales de las fuentes</h2>
<p>Cada archivo se guardó tal como lo entregó la fuente, con su petición en el <code>.meta.json</code> de al lado (sin el token).</p>{crudos}</section>
<section><h2>Licencias</h2><p>Este informe y las tablas y figuras que produce el cuaderno: CC BY 4.0. Los datos de Global Fishing Watch y
de Copernicus Sentinel conservan sus propias condiciones de uso y atribución.</p></section>
</body></html>"""
    ruta = BASE / "informe.html"
    ruta.write_text(documento, encoding="utf-8")
    print(f"Informe escrito en {ruta}")
    return ruta

_POLARIZACIONES = {"SH": "HH", "SV": "VV", "DH": "HH+HV", "DV": "VV+VH"}

def polarizacion(nombre):
    """Polarización de una escena Sentinel-1 leída de su nombre de producto (p. ej. ..._1SDV_... = VV+VH)."""
    m = re.search(r"_1[SA](SH|SV|DH|DV)_", str(nombre))
    return _POLARIZACIONES[m.group(1)] if m else "desconocida"

def sha256_archivo(ruta):
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            h.update(bloque)
    return h.hexdigest()

def indice_celda(valor):
    """Índice entero de la celda de RESOLUCION_GRADOS que contiene el valor (el redondeo evita errores de coma flotante)."""
    return np.floor(np.round(np.asarray(valor, dtype=float) / RESOLUCION_GRADOS, 6)).astype(int)

def lunes(fechas):
    """Fecha del lunes de la semana de cada fecha."""
    f = pd.to_datetime(fechas)
    return (f - pd.to_timedelta(f.dt.weekday, unit="D")).dt.normalize()

# Registro de la ejecución (para poder reproducirla)
registro = {"ejecutado_utc": ahora_utc(), "modo": MODO, "zona": NOMBRE_ZONA, "zona_wkt": ZONA.wkt,
            "estudio_json": RUTA_ESTUDIO or None, "estudio_json_sha256": HUELLA_ESTUDIO,
            "veranos": VERANOS, "resolucion_grados": RESOLUCION_GRADOS,
            "datasets": {"ais": DATASET_AIS, "sar": DATASET_SAR}, "version_api_gfw": VERSION_API_GFW,
            "versiones": {"pandas": pd.__version__, "numpy": np.__version__, "geopandas": gpd.__version__}}
(BASE / "registro_ejecucion.json").write_text(json.dumps(registro, indent=2, ensure_ascii=False))
print(f"Modo: {MODO} · Zona: {NOMBRE_ZONA} · Desarrollo: {VERANO_DES} · Reservado: {VERANO_RES}")
if MODO == "demo":
    display(Markdown("**MODO DEMO: datos sintéticos. Ningún número de este cuaderno es un resultado real.**"))
''')

code(r'''
# 0.4 Token de Global Fishing Watch: se lee de los Secrets de Colab y nunca se escribe en el cuaderno
TOKEN_GFW = None
if MODO == "real":
    try:
        from google.colab import userdata
        TOKEN_GFW = userdata.get("GFW_TOKEN")
    except Exception:
        TOKEN_GFW = os.environ.get("GFW_TOKEN")
    if not TOKEN_GFW:
        from getpass import getpass
        TOKEN_GFW = getpass("No encontré GFW_TOKEN en Secrets. Pega tu token de GFW (no se muestra ni se guarda): ").strip()
    if not TOKEN_GFW:
        raise RuntimeError("Falta el token de GFW. Añádelo en Secrets como GFW_TOKEN, o usa MODO = 'demo' para probar.")
    print("Token de GFW cargado (no se muestra).")
else:
    print("Modo demo: no se usa token.")
''')

# ---------------------------------------------------------------------------
md(r'''
## 0.5 Grilla de la zona

Celdas de 0,1° (unos 11 km norte-sur y 5 km este-oeste a esta latitud). Se conservan las celdas que caen al menos en un 50 % dentro de la zona y, si es posible, se quitan las que son mayormente tierra.
''')
code(r'''
def construir_grilla(zona):
    minx, miny, maxx, maxy = zona.bounds
    filas = []
    for ix in range(int(indice_celda(minx)), int(indice_celda(maxx - 1e-9)) + 1):
        for iy in range(int(indice_celda(miny)), int(indice_celda(maxy - 1e-9)) + 1):
            celda = box(ix * RESOLUCION_GRADOS, iy * RESOLUCION_GRADOS,
                        (ix + 1) * RESOLUCION_GRADOS, (iy + 1) * RESOLUCION_GRADOS)
            if celda.intersection(zona).area >= 0.5 * celda.area:
                filas.append({"celda_id": f"{ix}_{iy}", "ix": ix, "iy": iy,
                              "lon_c": round((ix + 0.5) * RESOLUCION_GRADOS, 4),
                              "lat_c": round((iy + 0.5) * RESOLUCION_GRADOS, 4), "geometry": celda})
    return gpd.GeoDataFrame(filas, geometry="geometry", crs="EPSG:4326")

def cargar_tierra():
    """Costas de Natural Earth 1:10 m. Si no se puede descargar, se sigue sin máscara y se avisa."""
    ruta = CRUDOS / "ne_10m_land.zip"
    try:
        if not ruta.exists():
            r = requests.get("https://naciscdn.org/naturalearth/10m/physical/ne_10m_land.zip", timeout=120)
            r.raise_for_status()
            ruta.write_bytes(r.content)
        tierra = gpd.read_file(f"zip://{ruta.resolve()}")
        return tierra.to_crs("EPSG:4326").clip(box(*ZONA.buffer(0.5).bounds))
    except Exception as e:
        warnings.warn(f"No pude cargar la línea de costa ({e}). Sigo sin máscara de tierra.")
        return None

GRILLA = construir_grilla(ZONA)
TIERRA = cargar_tierra() if ENMASCARAR_TIERRA else None
if TIERRA is not None and len(TIERRA):
    union_tierra = TIERRA.geometry.union_all() if hasattr(TIERRA.geometry, "union_all") else TIERRA.unary_union
    GRILLA["fraccion_tierra"] = [g.intersection(union_tierra).area / g.area for g in GRILLA.geometry]
else:
    GRILLA["fraccion_tierra"] = np.nan
GRILLA["es_mar"] = ~(GRILLA["fraccion_tierra"] > FRACCION_TIERRA_MAX)
CELDAS = GRILLA[GRILLA.es_mar].reset_index(drop=True)
CELDAS_MAR = set(CELDAS.celda_id)
print(f"Celdas en la zona: {len(GRILLA)} · marinas: {len(CELDAS)} · terrestres excluidas: {(~GRILLA.es_mar).sum()}")

fig, ax = plt.subplots(figsize=(8, 4))
GRILLA.plot(ax=ax, column="es_mar", cmap="Blues", edgecolor="white", linewidth=0.3)
if TIERRA is not None:
    TIERRA.plot(ax=ax, color="#d9c9a3", edgecolor="#7a6a4f", linewidth=0.4)
gpd.GeoSeries([ZONA], crs="EPSG:4326").boundary.plot(ax=ax, color="black", linewidth=1)
ax.set_title(f"Grilla de 0,1° · {NOMBRE_ZONA} (azul = celdas marinas analizadas)")
ax.set_xlabel("Longitud"); ax.set_ylabel("Latitud")
plt.tight_layout(); plt.savefig(FIGURAS / "00_grilla.png", dpi=150); plt.show()
''')

# ---------------------------------------------------------------------------
md(r'''
## 0.6 Descarga de datos

- **GFW 4Wings:** un reporte por mes y por conjunto de datos, a resolución diaria y celda de 0,1°, con la zona enviada como polígono. Se piden tres conjuntos: presencia AIS (horas), detecciones SAR (todas) y detecciones SAR que GFW **no** emparejó con AIS (`matched='false'`).
- **Copernicus:** lista de escenas Sentinel-1 IW GRD que tocan la zona, con su fecha y huella.
- Cada respuesta cruda se guarda en `olea_salidas/crudos/` junto a un archivo `.meta.json` con la fecha de descarga (UTC), la versión de la API, los parámetros y el hash SHA-256. Si la respuesta ya existe, no se vuelve a descargar (salvo `FORZAR_DESCARGA = True`).
- GFW permite **un reporte a la vez por usuario**; la descarga es secuencial y puede tardar varios minutos.
''')
code(r'''
# ---------- Global Fishing Watch 4Wings ----------
_FORMATO_CUERPO = None   # recuerda qué forma de enviar el polígono aceptó la API

def _cabeceras():
    return {"Authorization": f"Bearer {TOKEN_GFW}", "Content-Type": "application/json"}

def _cuerpos_geojson(zona):
    geom = json.loads(json.dumps(mapping(zona)))
    fc = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": geom}]}
    # La documentación muestra el GeoJSON a veces como objeto y a veces como texto: se prueban en orden.
    return [("FeatureCollection", {"geojson": fc}), ("Polygon", {"geojson": geom}),
            ("FeatureCollection como texto", {"geojson": json.dumps(fc)})]

def _esperar_ultimo_reporte(max_espera_s=1200):
    """Cuando el reporte tarda más de ~100 s la pasarela corta (524): se recoge con /4wings/last-report."""
    t0 = time.time()
    while time.time() - t0 < max_espera_s:
        r = requests.get(f"{URL_API_GFW}/4wings/last-report", headers=_cabeceras(), timeout=300)
        if r.status_code == 200 and "json" in r.headers.get("Content-Type", ""):
            try:
                j = r.json()
            except ValueError:
                j = None
            if isinstance(j, dict) and j.get("status") == "running":
                print("   … GFW sigue preparando el reporte; espero 20 s"); time.sleep(20); continue
            if isinstance(j, dict) and "entries" not in j and ("message" in j or "error" in j):
                raise RuntimeError(f"GFW terminó el reporte con error: {str(j)[:300]}")
        if r.status_code == 200:
            return r
        if r.status_code == 404:
            raise RuntimeError("GFW ya no tiene el último reporte (lo guarda 30 min). Vuelve a ejecutar la celda.")
        time.sleep(20)
    raise TimeoutError("GFW no terminó el reporte a tiempo. Vuelve a ejecutar la celda más tarde.")

def pedir_reporte_gfw(dataset, inicio, fin_excl, filtro=None, etiqueta="", zona=None):
    global _FORMATO_CUERPO
    params = {"spatial-resolution": "LOW", "temporal-resolution": "DAILY", "group-by": "FLAG",
              "datasets[0]": dataset, "date-range": f"{inicio},{fin_excl}", "format": "CSV"}
    if filtro:
        params["filters[0]"] = filtro
    cuerpos = _cuerpos_geojson(ZONA if zona is None else zona)
    if _FORMATO_CUERPO:
        cuerpos = [c for c in cuerpos if c[0] == _FORMATO_CUERPO]
    ultimo_error = None
    for nombre, cuerpo in cuerpos:
        for intento in range(6):
            try:
                r = requests.post(f"{URL_API_GFW}/4wings/report", params=params, headers=_cabeceras(),
                                  json=cuerpo, timeout=300)
            except requests.exceptions.Timeout:
                r = _esperar_ultimo_reporte()
            if r.status_code == 429:   # ya hay otro reporte en curso para este usuario
                espera = 30 * (intento + 1)
                print(f"   GFW ocupado con otro reporte (429); espero {espera} s"); time.sleep(espera); continue
            if r.status_code in (502, 503, 504, 524):
                print(f"   La pasarela cortó ({r.status_code}); recojo el reporte cuando termine")
                r = _esperar_ultimo_reporte()
            if r.status_code == 200:
                _FORMATO_CUERPO = nombre
                return r, params, nombre
            if r.status_code in (401, 403):
                raise PermissionError(f"GFW rechazó el token ({r.status_code}). Revisa el secreto GFW_TOKEN. {r.text[:200]}")
            ultimo_error = f"{r.status_code} con polígono como '{nombre}': {r.text[:300]}"
            break   # 422 u otro: probar la siguiente forma de enviar el polígono
    raise RuntimeError(f"No se pudo obtener el reporte {etiqueta}. Último error: {ultimo_error}")

def guardar_crudo(r, params, nombre_cuerpo, dataset, base, zona=None):
    contenido = r.content
    es_zip = contenido[:2] == b"PK"
    ruta = base.parent / (base.name + (".zip" if es_zip else ".json"))
    ruta.write_bytes(contenido)
    archivos_zip = zipfile.ZipFile(io.BytesIO(contenido)).namelist() if es_zip else []
    meta = {"descargado_utc": ahora_utc(), "version_api": VERSION_API_GFW,
            "endpoint": f"{URL_API_GFW}/4wings/report", "dataset_solicitado": dataset,
            "parametros": params, "poligono_enviado_como": nombre_cuerpo, "zona_wkt": (ZONA if zona is None else zona).wkt,
            "archivos_en_zip": archivos_zip, "bytes": len(contenido),
            "sha256": hashlib.sha256(contenido).hexdigest(),
            "cabeceras_respuesta": {k: v for k, v in r.headers.items()
                                    if k.lower() in ("content-type", "date", "etag", "x-api-version")}}
    (base.parent / (base.name + ".meta.json")).write_text(json.dumps(meta, indent=2, ensure_ascii=False))
    return ruta

def _json_a_tabla(obj):
    filas = []
    def recorrer(o):
        if isinstance(o, dict):
            if {"lat", "lon"} <= {str(k).lower() for k in o}:
                filas.append(o); return
            for v in o.values():
                recorrer(v)
        elif isinstance(o, list):
            for v in o:
                recorrer(v)
    recorrer(obj)
    return pd.DataFrame(filas)

def leer_reporte(ruta):
    datos = Path(ruta).read_bytes()
    tablas = []
    if datos[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(datos)) as z:
            for n in z.namelist():
                if n.lower().endswith(".csv"):
                    tablas.append(pd.read_csv(z.open(n)))
                elif n.lower().endswith(".json"):
                    tablas.append(_json_a_tabla(json.load(z.open(n))))
    else:
        tablas.append(_json_a_tabla(json.loads(datos)))
    tablas = [t for t in tablas if t is not None and len(t)]
    return pd.concat(tablas, ignore_index=True) if tablas else pd.DataFrame()

def normalizar(df, preferidas):
    """Deja columnas lat, lon, fecha, valor. Los nombres de columnas de GFW pueden variar; se buscan varias opciones."""
    vacia = pd.DataFrame({"lat": pd.Series(dtype=float), "lon": pd.Series(dtype=float),
                          "fecha": pd.Series(dtype="datetime64[ns]"), "valor": pd.Series(dtype=float)})
    if df.empty:
        return vacia
    df = df.rename(columns={c: str(c).strip().lower().replace(" ", "_") for c in df.columns})
    col_fecha = next((c for c in ["time_range", "date", "fecha"] if c in df.columns), None)
    col_valor = next((c for c in preferidas if c in df.columns), None)
    if col_valor is None:
        numericas = [c for c in df.columns if c not in ("lat", "lon") and pd.api.types.is_numeric_dtype(df[c])
                     and "id" not in c and "mmsi" not in c and "imo" not in c]
        if len(numericas) == 1:
            col_valor = numericas[0]
            warnings.warn(f"Uso la columna '{col_valor}' como valor (no encontré {preferidas}).")
    if col_fecha is None or col_valor is None or "lat" not in df.columns or "lon" not in df.columns:
        raise ValueError(f"Columnas inesperadas en el reporte de GFW: {list(df.columns)}. Ajusta 'preferidas'.")
    out = pd.DataFrame({"lat": pd.to_numeric(df["lat"], errors="coerce"),
                        "lon": pd.to_numeric(df["lon"], errors="coerce"),
                        "fecha": pd.to_datetime(df[col_fecha].astype(str).str[:10], errors="coerce"),
                        "valor": pd.to_numeric(df[col_valor], errors="coerce").fillna(0.0)})
    return out.dropna(subset=["lat", "lon", "fecha"])

def tramos_mensuales(inicio, fin):
    inicio, fin_excl = pd.Timestamp(inicio), pd.Timestamp(fin) + pd.Timedelta(days=1)
    tramos, a = [], inicio
    while a < fin_excl:
        b = min(a + pd.offsets.MonthBegin(1), fin_excl)
        tramos.append((a, b)); a = b
    return tramos

def descargar_gfw(clave, dataset, filtro, preferidas, veranos=None):
    frames = []
    for verano, v in VERANOS.items():
        if veranos is not None and verano not in veranos:
            continue
        for ini, fin_excl in tramos_mensuales(v["inicio"], v["fin"]):
            base = CRUDOS / f"{clave}_{verano}_{ini:%Y-%m}"
            existentes = [p for p in (base.parent / (base.name + ".zip"), base.parent / (base.name + ".json")) if p.exists()]
            if existentes and not FORZAR_DESCARGA:
                ruta = existentes[0]
            else:
                print(f"Descargando {clave} {verano} {ini:%Y-%m} …")
                r, params, nombre = pedir_reporte_gfw(dataset, f"{ini:%Y-%m-%d}", f"{fin_excl:%Y-%m-%d}", filtro, base.name)
                ruta = guardar_crudo(r, params, nombre, dataset, base)
            df = normalizar(leer_reporte(ruta), preferidas)
            df = df[(df.fecha >= ini) & (df.fecha < fin_excl)].copy()
            df["verano"] = verano
            frames.append(df)
    return pd.concat(frames, ignore_index=True)
''')

code(r'''
# ---------- Catálogo Copernicus: pasos de Sentinel-1 sobre la zona ----------
def _poligono_odata(zona):
    return "POLYGON((" + ",".join(f"{x} {y}" for x, y in zona.exterior.coords) + "))"

def buscar_escenas_s1(inicio, fin_excl):
    tipos = " or ".join(f"att/OData.CSC.StringAttribute/Value eq '{t}'" for t in S1_TIPOS_PRODUCTO)
    filtro = (f"Collection/Name eq 'SENTINEL-1' and "
              f"Attributes/OData.CSC.StringAttribute/any(att:att/Name eq 'productType' and ({tipos})) and "
              f"OData.CSC.Intersects(area=geography'SRID=4326;{_poligono_odata(ZONA)}') and "
              f"ContentDate/Start ge {inicio:%Y-%m-%d}T00:00:00.000Z and ContentDate/Start lt {fin_excl:%Y-%m-%d}T00:00:00.000Z")
    productos, salto = [], 0
    while True:
        r = requests.get(URL_CATALOGO_S1, params={"$filter": filtro, "$top": 100, "$skip": salto,
                                                  "$orderby": "ContentDate/Start asc"}, timeout=180)
        r.raise_for_status()
        lote = r.json().get("value", [])
        productos += lote
        if len(lote) < 100:
            break
        salto += 100
        if salto >= 10000:
            warnings.warn("Más de 10 000 escenas: corto la búsqueda."); break
    return productos, filtro

def _huella(producto):
    if producto.get("GeoFootprint"):
        return shape(producto["GeoFootprint"])
    texto = str(producto.get("Footprint", ""))
    if "POLYGON" in texto.upper():
        return shapely_wkt.loads(texto[texto.upper().index("POLYGON"):].rstrip("'"))
    return None

def descargar_escenas():
    filas = []
    for verano, v in VERANOS.items():
        ini, fin_excl = pd.Timestamp(v["inicio"]), pd.Timestamp(v["fin"]) + pd.Timedelta(days=1)
        ruta = CRUDOS / f"sentinel1_{verano}.json"
        if ruta.exists() and not FORZAR_DESCARGA:
            productos = json.loads(ruta.read_text())["productos"]
        else:
            print(f"Buscando escenas Sentinel-1 {verano} …")
            productos, filtro = buscar_escenas_s1(ini, fin_excl)
            ruta.write_text(json.dumps({"descargado_utc": ahora_utc(), "fuente": URL_CATALOGO_S1,
                                        "filtro": filtro, "productos": productos}, ensure_ascii=False))
        for p in productos:
            geom = _huella(p)
            if geom is None:
                continue
            fecha = pd.Timestamp(str(p.get("ContentDate", {}).get("Start", ""))[:10])
            if not (ini <= fecha < fin_excl):
                continue
            filas.append({"Name": str(p.get("Name", "")).replace(".SAFE", ""), "fecha": fecha, "verano": verano, "geometry": geom})
    esc = gpd.GeoDataFrame(filas, geometry="geometry", crs="EPSG:4326") if filas else \
        gpd.GeoDataFrame({"Name": [], "fecha": [], "verano": []}, geometry=[], crs="EPSG:4326")
    return esc.drop_duplicates(subset="Name").reset_index(drop=True)
''')

code(r'''
# ---------- Datos sintéticos (solo MODO = "demo") ----------
def generar_demo(celdas):
    rng = np.random.default_rng(SEMILLA)
    ais, sar, sar_ne, escenas = [], [], [], []
    minx, miny, maxx, maxy = ZONA.bounds
    # Intensidad de tráfico inventada: más alta cerca de bahía Sur
    distancia = np.hypot((celdas.lon_c.values + 60.4) * 0.46, celdas.lat_c.values + 62.65)
    intensidad = 0.6 * np.exp(-(distancia / 0.25) ** 2) + 0.04
    centroides = gpd.GeoSeries(gpd.points_from_xy(celdas.lon_c, celdas.lat_c), crs="EPSG:4326")
    for verano, v in VERANOS.items():
        for fecha in pd.date_range(v["inicio"], v["fin"], freq="D"):
            presentes = rng.random(len(celdas)) < intensidad * 0.5
            con_ais = presentes & (rng.random(len(celdas)) < 0.85)
            for i in np.where(con_ais)[0]:
                ais.append((celdas.lat_c[i], celdas.lon_c[i], fecha, float(rng.gamma(2, 3)), verano))
            if rng.random() < 1 / 5:
                x0 = rng.uniform(minx - 1.2, maxx - 0.8)
                franja = box(x0, miny - 0.2, x0 + 1.6, maxy + 0.2)
                escenas.append({"Name": f"DEMO_S1_{verano}_{fecha:%Y%m%d}", "fecha": fecha, "verano": verano, "geometry": franja})
                cubierta = centroides.within(franja).values
                verdaderas = presentes & cubierta & (rng.random(len(celdas)) < 0.7)
                falsas = cubierta & (rng.random(len(celdas)) < 0.01)
                for i in np.where(verdaderas | falsas)[0]:
                    sar.append((celdas.lat_c[i], celdas.lon_c[i], fecha, 1.0, verano))
                    if falsas[i] or not con_ais[i]:
                        sar_ne.append((celdas.lat_c[i], celdas.lon_c[i], fecha, 1.0, verano))
    cols = ["lat", "lon", "fecha", "valor", "verano"]
    return (pd.DataFrame(ais, columns=cols), pd.DataFrame(sar, columns=cols), pd.DataFrame(sar_ne, columns=cols),
            gpd.GeoDataFrame(escenas, geometry="geometry", crs="EPSG:4326"))
''')

code(r'''
# ---------- Ejecutar la descarga (o generar datos de prueba) ----------
COLS_AIS = ["hours", "vessel_presence_hours", "presence_hours", "presence", "vessel_presence"]
COLS_SAR = ["detections", "vessel_detections", "detecciones"]

# El verano reservado queda CERRADO: de él solo se miran los pasos de Sentinel-1 (metadatos del catálogo).
# Sus datos de buques (AIS y radar de GFW) se descargan en la sección 4, después de congelar el método.
VERANOS_ABIERTOS = [VERANO_DES]
SAR_SIN_EMPAREJAR_DISPONIBLE = True

def descargar_buques(veranos):
    """Descarga (o lee de la caché) AIS, detecciones SAR y detecciones SAR sin emparejar de los veranos indicados."""
    global SAR_SIN_EMPAREJAR_DISPONIBLE
    if MODO == "demo":
        filtro = lambda d: d[d.verano.isin(veranos)].reset_index(drop=True)
        return filtro(_DEMO[0]), filtro(_DEMO[1]), filtro(_DEMO[2])
    ais = descargar_gfw("ais_presencia", DATASET_AIS, None, COLS_AIS, veranos)
    sar = descargar_gfw("sar_detecciones", DATASET_SAR, None, COLS_SAR, veranos)
    try:
        sar_ne = descargar_gfw("sar_sin_emparejar", DATASET_SAR, "matched='false'", COLS_SAR, veranos)
    except Exception as e:
        warnings.warn(f"No pude descargar las detecciones SAR sin emparejar de GFW ({e}). Sigo sin ese dato.")
        sar_ne = sar.iloc[0:0].copy(); SAR_SIN_EMPAREJAR_DISPONIBLE = False
    return ais, sar, sar_ne

if MODO == "demo":
    _DEMO = generar_demo(CELDAS)
    ESCENAS = _DEMO[3]
else:
    ESCENAS = descargar_escenas()
AIS_RAW, SAR_RAW, SAR_NE_RAW = descargar_buques(VERANOS_ABIERTOS)

ESCENAS["polarizacion"] = ESCENAS["Name"].map(polarizacion) if len(ESCENAS) else pd.Series(dtype=str)
pd.DataFrame(ESCENAS.drop(columns="geometry")).sort_values(["verano", "fecha", "Name"]).to_csv(
    TABLAS / "0_escenas_sentinel1.csv", index=False)
POLARIZACION_ESCENAS = (pd.crosstab(ESCENAS.verano, ESCENAS.polarizacion) if len(ESCENAS)
                        else pd.DataFrame(index=list(VERANOS)))
POLARIZACION_ESCENAS = POLARIZACION_ESCENAS.reindex(list(VERANOS)).fillna(0).astype(int)
POLARIZACION_ESCENAS.to_csv(TABLAS / "0_escenas_por_polarizacion.csv")

def a_celda_dia(df):
    d = df.copy()
    d["celda_id"] = pd.Series(indice_celda(d.lon), index=d.index).astype(str) + "_" + \
                    pd.Series(indice_celda(d.lat), index=d.index).astype(str)
    d = d[d.celda_id.isin(CELDAS_MAR)]
    return d.groupby(["verano", "celda_id", "fecha"], as_index=False)["valor"].sum()

AIS_DIA, SAR_DIA, SAR_NE_DIA = a_celda_dia(AIS_RAW), a_celda_dia(SAR_RAW), a_celda_dia(SAR_NE_RAW)

# Paso de Sentinel-1 por celda y día: el centro de la celda queda dentro de la huella de la escena
centros = gpd.GeoDataFrame(CELDAS[["celda_id"]], geometry=gpd.points_from_xy(CELDAS.lon_c, CELDAS.lat_c), crs="EPSG:4326")
if len(ESCENAS):
    cruce = gpd.sjoin(centros, ESCENAS[["Name", "fecha", "verano", "geometry"]], predicate="within", how="inner")
    PASOS_DIA = cruce.groupby(["verano", "celda_id", "fecha"], as_index=False)["Name"].nunique().rename(columns={"Name": "escenas"})
else:
    PASOS_DIA = pd.DataFrame(columns=["verano", "celda_id", "fecha", "escenas"])

resumen_descarga = pd.DataFrame({
    "registros AIS celda-día": AIS_DIA.groupby("verano").size(),
    "horas AIS": AIS_DIA.groupby("verano").valor.sum().round(1),
    "detecciones SAR": SAR_DIA.groupby("verano").valor.sum(),
    "detecciones SAR sin emparejar (GFW)": SAR_NE_DIA.groupby("verano").valor.sum(),
    "escenas Sentinel-1": ESCENAS.groupby("verano").size() if len(ESCENAS) else pd.Series(dtype=int),
}).reindex(list(VERANOS)).fillna(0).astype(object)
for _v in VERANOS:
    if _v not in VERANOS_ABIERTOS:
        resumen_descarga.loc[_v, ["registros AIS celda-día", "horas AIS", "detecciones SAR",
                                  "detecciones SAR sin emparejar (GFW)"]] = "cerrado hasta la sección 4"
display(resumen_descarga)
print("Escenas Sentinel-1 IW por polarización:")
display(POLARIZACION_ESCENAS)
''')

md(r'''
## 0.6b Diagnóstico si el radar llega vacío

Solo corre si GFW no devolvió **ninguna** detección SAR en la zona. Separa dos explicaciones:
- **Falta de cobertura:** GFW no publica detecciones SAR para esta zona. Su documentación advierte que no clasifica objetos en buena parte de la Antártida porque el hielo marino da demasiados falsos positivos.
- **Error del cuaderno:** la petición o la lectura de la respuesta fallan.

Para eso revisa las respuestas crudas y repite **la misma petición** (mismo conjunto de datos y formato) sobre una zona de control con mucho tráfico (`POLIGONO_ZONA_CONTROL`). También cuenta, solo como dato, las detecciones ópticas de Sentinel-2 que GFW publica en la zona de estudio. Nada de esto cambia el método.
''')
code(r'''
DIAGNOSTICO_RADAR = {"veredicto": "con_datos"}
if MODO == "real" and SAR_DIA.valor.sum() == 0:
    # 1) ¿GFW devolvió detecciones que el cuaderno perdió al leerlas o al pasarlas a celdas, o devolvió reportes vacíos?
    filas_crudas, det_crudas_en_fechas, columnas_crudas, fallo_lectura = 0, 0.0, set(), None
    for ruta in sorted(CRUDOS.glob("sar_detecciones_*.zip")) + sorted(CRUDOS.glob("sar_detecciones_*.json")):
        t = leer_reporte(ruta)
        filas_crudas += len(t)
        columnas_crudas |= {str(c) for c in t.columns}
        try:
            n = normalizar(t, COLS_SAR)
        except ValueError as e:
            fallo_lectura = str(e); continue
        meta = CRUDOS / (ruta.name.rsplit(".", 1)[0] + ".meta.json")
        if meta.exists() and len(n):
            a, b = json.loads(meta.read_text())["parametros"]["date-range"].split(",")
            n = n[(n.fecha >= pd.Timestamp(a)) & (n.fecha < pd.Timestamp(b))]
        det_crudas_en_fechas += float(n.valor.sum())

    # 2) La misma petición sobre la zona de control
    zona_control = Polygon(POLIGONO_ZONA_CONTROL)
    ini = pd.Timestamp(MES_CONTROL + "-01"); fin_excl = ini + pd.offsets.MonthBegin(1)
    base = CRUDOS / f"control_sar_{NOMBRE_ZONA_CONTROL.replace(' ', '_')}_{MES_CONTROL}"
    try:
        existentes = [p for p in (base.parent / (base.name + ".zip"), base.parent / (base.name + ".json")) if p.exists()]
        if existentes and not FORZAR_DESCARGA:
            ruta = existentes[0]
        else:
            print(f"Descargando detecciones SAR de control ({NOMBRE_ZONA_CONTROL}, {MES_CONTROL}) …")
            r, params, nombre = pedir_reporte_gfw(DATASET_SAR, f"{ini:%Y-%m-%d}", f"{fin_excl:%Y-%m-%d}",
                                                  None, base.name, zona=zona_control)
            ruta = guardar_crudo(r, params, nombre, DATASET_SAR, base, zona=zona_control)
        control = normalizar(leer_reporte(ruta), COLS_SAR)
        det_control = float(control.valor.sum())
    except Exception as e:
        warnings.warn(f"No pude descargar la zona de control ({e}).")
        det_control = None

    # 3) Solo como dato: detecciones ópticas de Sentinel-2 en la zona de estudio, un mes del verano de desarrollo
    mes_s2 = pd.Timestamp(year=pd.Timestamp(VERANOS[VERANO_DES]["inicio"]).year + 1, month=1, day=1)
    base = CRUDOS / f"diagnostico_s2_{mes_s2:%Y-%m}"
    try:
        existentes = [p for p in (base.parent / (base.name + ".zip"), base.parent / (base.name + ".json")) if p.exists()]
        if existentes and not FORZAR_DESCARGA:
            ruta = existentes[0]
        else:
            print(f"Descargando detecciones Sentinel-2 en {NOMBRE_ZONA} ({mes_s2:%Y-%m}) …")
            r, params, nombre = pedir_reporte_gfw(DATASET_S2, f"{mes_s2:%Y-%m-%d}",
                                                  f"{mes_s2 + pd.offsets.MonthBegin(1):%Y-%m-%d}", None, base.name)
            ruta = guardar_crudo(r, params, nombre, DATASET_S2, base)
        det_s2 = float(normalizar(leer_reporte(ruta), COLS_SAR).valor.sum())
    except Exception as e:
        warnings.warn(f"No pude consultar las detecciones de Sentinel-2 ({e}).")
        det_s2 = None

    if fallo_lectura:
        veredicto = "error_de_lectura"
    elif det_crudas_en_fechas > 0:
        veredicto = "detecciones_fuera_de_celdas"
    elif det_control is None:
        veredicto = "sin_control"
    elif det_control > 0:
        veredicto = "sin_cobertura_gfw"
    else:
        veredicto = "posible_error_de_peticion"
    DIAGNOSTICO_RADAR = {
        "veredicto": veredicto, "revisado_utc": ahora_utc(),
        "filas_crudas_sar_en_zona": filas_crudas, "detecciones_sar_crudas_en_fechas": det_crudas_en_fechas,
        "columnas_crudas_sar": sorted(columnas_crudas),
        "zona_control": NOMBRE_ZONA_CONTROL, "mes_control": MES_CONTROL, "detecciones_sar_zona_control": det_control,
        "detecciones_sentinel2_zona_estudio": det_s2, "mes_sentinel2": f"{mes_s2:%Y-%m}",
        "escenas_sentinel1_por_verano": {k: int(v) for k, v in resumen_descarga["escenas Sentinel-1"].items()},
        "escenas_sentinel1_por_polarizacion": {v: {k: int(n) for k, n in fila.items()}
                                               for v, fila in POLARIZACION_ESCENAS.iterrows()},
        "escenas_vv_vh": int(POLARIZACION_ESCENAS.get("VV+VH", pd.Series(0)).sum()),
    }
    explicacion = {
        "sin_cobertura_gfw": (f"**No es un error del cuaderno: GFW no publica detecciones SAR en {NOMBRE_ZONA}.** "
                              f"La misma petición devuelve {det_control:,.0f} detecciones en la zona de control "
                              f"({NOMBRE_ZONA_CONTROL}, {MES_CONTROL}), y en {NOMBRE_ZONA} GFW devolvió reportes vacíos. "
                              "Sentinel-1 sí pasa sobre la zona (ver escenas en la tabla de arriba): lo que falta es el "
                              "procesamiento de GFW, que deja fuera buena parte de la Antártida por el hielo marino."
                              + (" **Ninguna escena IW de la zona tiene polarización VV+VH**: todas son HH o HH+HV. "
                                 "El código publicado por GFW para su detector selecciona escenas IW con VV y VH, lo que "
                                 "explicaría la falta de detecciones. Esto no prueba qué procesa la versión vigente de GFW."
                                 if POLARIZACION_ESCENAS.get("VV+VH", pd.Series(0)).sum() == 0 and len(ESCENAS) else "")),
        "error_de_lectura": (f"**Error del cuaderno al leer la respuesta de GFW.** {fallo_lectura} "
                             "Ajusta COLS_SAR en la celda de descarga con el nombre correcto."),
        "detecciones_fuera_de_celdas": (f"**GFW sí devolvió {det_crudas_en_fechas:,.0f} detecciones SAR, pero el cuaderno las "
                                        "perdió al pasarlas a celdas:** caen en celdas que se quitan como tierra o fuera del "
                                        "borde de la zona. Prueba con ENMASCARAR_TIERRA = False o un FRACCION_TIERRA_MAX mayor."),
        "posible_error_de_peticion": ("**Tampoco hubo detecciones en la zona de control.** Lo más probable es un fallo de la "
                                      "petición o del servicio de GFW, no la cobertura. Vuelve a intentarlo más tarde con "
                                      "FORZAR_DESCARGA = True y revisa los archivos .meta.json en olea_salidas/crudos/."),
        "sin_control": ("**No pude consultar la zona de control**, así que no se puede separar falta de cobertura de "
                        "un error de la petición. Vuelve a ejecutar esta celda más tarde."),
    }[veredicto]
    (TABLAS / "0_diagnostico_radar.json").write_text(json.dumps(DIAGNOSTICO_RADAR, indent=2, ensure_ascii=False, default=str))
    display(pd.Series({k: v for k, v in DIAGNOSTICO_RADAR.items() if k != "columnas_crudas_sar"}, dtype=object).to_frame("valor"))
    display(Markdown(explicacion))
elif MODO == "real":
    print("GFW devolvió detecciones SAR en la zona: no hace falta el diagnóstico.")
else:
    print("Modo demo: diagnóstico omitido.")
''')

# ---------------------------------------------------------------------------
md(r'''
## 0.7 Panel celda-semana

Cada fila es una celda marina en una semana (lunes a domingo) de un verano: horas AIS, detecciones SAR, detecciones SAR sin emparejar según GFW y número de días con paso de Sentinel-1.
''')
code(r'''
def construir_panel():
    partes = []
    for verano, v in VERANOS.items():
        semanas = pd.date_range(lunes(pd.Series([pd.Timestamp(v["inicio"])]))[0], v["fin"], freq="7D")
        idx = pd.MultiIndex.from_product([[verano], sorted(CELDAS_MAR), semanas], names=["verano", "celda_id", "semana"])
        partes.append(pd.DataFrame(index=idx).reset_index())
    panel = pd.concat(partes, ignore_index=True)

    def por_semana(df, nombre, agregador="sum", columna="valor"):
        if df.empty:
            return pd.DataFrame(columns=["verano", "celda_id", "semana", nombre])
        d = df.assign(semana=lunes(df.fecha))
        return d.groupby(["verano", "celda_id", "semana"], as_index=False)[columna].agg(agregador).rename(columns={columna: nombre})

    panel = (panel.merge(por_semana(AIS_DIA, "horas_ais"), how="left")
                  .merge(por_semana(SAR_DIA, "det_sar"), how="left")
                  .merge(por_semana(SAR_NE_DIA, "det_sar_sin_emparejar_gfw"), how="left")
                  .merge(por_semana(PASOS_DIA, "dias_con_paso_s1", "nunique", "fecha"), how="left"))
    for c in ["horas_ais", "det_sar", "det_sar_sin_emparejar_gfw", "dias_con_paso_s1"]:
        panel[c] = pd.to_numeric(panel[c], errors="coerce").fillna(0)
    cerrado = ~panel.verano.isin(VERANOS_ABIERTOS)
    panel.loc[cerrado, ["horas_ais", "det_sar", "det_sar_sin_emparejar_gfw"]] = np.nan   # sin abrir, no "cero"
    panel["paso_s1"] = panel.dias_con_paso_s1 > 0
    # Si GFW registró una detección SAR, hubo radar aunque el catálogo no lo muestre: se cuenta como cubierta
    panel["radar_cubre"] = panel.paso_s1 | (panel.det_sar > 0)
    panel["semana_temporada"] = panel.groupby("verano").semana.rank(method="dense").astype(int)
    return panel.merge(CELDAS[["celda_id", "lon_c", "lat_c", "ix", "iy"]], on="celda_id")

PANEL = construir_panel()
inconsistentes = int(((PANEL.det_sar > 0) & ~PANEL.paso_s1).sum())
if inconsistentes:
    print(f"Aviso: {inconsistentes} celda-semanas tienen detecciones SAR sin escena en el catálogo; se cuentan como cubiertas.")
PANEL.to_csv(TABLAS / "panel_celda_semana.csv", index=False)
print(f"Panel: {len(PANEL)} celda-semanas ({PANEL.celda_id.nunique()} celdas × semanas de {len(VERANOS)} veranos)")
''')

# ---------------------------------------------------------------------------
md(r'''
## 1. ¿Hay cobertura suficiente para comparar?

Esta prueba mira **solo cobertura**, no el acuerdo entre fuentes.

En el **verano de desarrollo** se exige:
- al menos `UMBRAL_FRACCION_CUBIERTA` de las celda-semanas marinas con paso de Sentinel-1;
- al menos `MIN_CELDA_SEMANAS_COMPARABLES` celda-semanas con radar **y** presencia AIS;
- al menos una escena de Sentinel-1 y una detección SAR de GFW en la zona.

Del **verano reservado** solo se miran los pasos de Sentinel-1 (metadatos del catálogo): escenas y fracción de celda-semanas con paso. Sus datos de buques siguen cerrados hasta la sección 4.

Si algo falla, el cuaderno guarda el **estudio de vacíos** (mapas y tabla de cobertura) y se detiene.
''')
code(r'''
def revisar_cobertura(panel):
    filas = []
    for verano, p in panel.groupby("verano"):
        por_celda = p.groupby("celda_id").agg(semanas_con_radar=("radar_cubre", "sum"))
        dias_paso = PASOS_DIA[PASOS_DIA.verano == verano]
        # Celdas con varios pasos y tráfico AIS el mismo día del paso, pero cero detecciones SAR en todo el verano:
        # señal de que GFW pudo no procesar esa zona (por ejemplo, por la máscara de hielo marino).
        mismo_dia = dias_paso.merge(AIS_DIA[AIS_DIA.verano == verano], on=["verano", "celda_id", "fecha"])
        celdas_ais_en_paso = set(mismo_dia.celda_id)
        celdas_con_sar = set(SAR_DIA[SAR_DIA.verano == verano].celda_id)
        sospechosas = celdas_ais_en_paso - celdas_con_sar
        abierto = verano in VERANOS_ABIERTOS
        filas.append({
            "verano": verano, "rol": VERANOS[verano]["rol"],
            "escenas_s1": int((ESCENAS.verano == verano).sum()) if len(ESCENAS) else 0,
            "semanas_con_algun_paso": int(p[p.paso_s1].semana.nunique()),
            "semanas_totales": int(p.semana.nunique()),
            "fraccion_celda_semanas_con_radar": round(p.radar_cubre.mean(), 3),
            "celda_semanas_comparables": int((p.radar_cubre & (p.horas_ais > 0)).sum()) if abierto else None,
            "detecciones_sar": int(p.det_sar.sum()) if abierto else None,
            "horas_ais": round(p.horas_ais.sum(), 1) if abierto else None,
            "fraccion_area_nunca_cubierta": round((por_celda.semanas_con_radar == 0).mean(), 3),
            "celdas_con_ais_en_dia_de_paso_sin_ninguna_deteccion_sar": len(sospechosas) if abierto else None,
        })
    tabla = pd.DataFrame(filas).set_index("verano")
    motivos = {}
    for verano, f in tabla.iterrows():
        m = []
        if f.escenas_s1 == 0:
            m.append("no hay escenas Sentinel-1 IW GRD sobre la zona")
        if f.fraccion_celda_semanas_con_radar < UMBRAL_FRACCION_CUBIERTA:
            m.append(f"solo {f.fraccion_celda_semanas_con_radar:.0%} de las celda-semanas tienen radar (mínimo {UMBRAL_FRACCION_CUBIERTA:.0%})")
        if verano not in VERANOS_ABIERTOS:
            if m:
                motivos[verano] = m
            continue
        if f.detecciones_sar == 0:
            if DIAGNOSTICO_RADAR["veredicto"] == "sin_cobertura_gfw":
                m.append("GFW no publica detecciones SAR en esta zona (confirmado con la zona de control en 0.6b)")
            else:
                m.append("GFW no registra ninguna detección SAR en la zona (ver el diagnóstico de 0.6b)")
        if f.celda_semanas_comparables < MIN_CELDA_SEMANAS_COMPARABLES:
            m.append(f"solo {f.celda_semanas_comparables} celda-semanas con radar y AIS (mínimo {MIN_CELDA_SEMANAS_COMPARABLES})")
        if m:
            motivos[verano] = m
    return tabla, motivos

COBERTURA, MOTIVOS = revisar_cobertura(PANEL)
COBERTURA.to_csv(TABLAS / "1_cobertura_por_verano.csv")
display(COBERTURA.T)

# Estudio de vacíos: fracción de semanas con radar por celda y serie semanal (se guarda pase lo que pase)
fig, ejes = plt.subplots(1, len(VERANOS), figsize=(6 * len(VERANOS), 3.8), squeeze=False)
for ax, verano in zip(ejes[0], VERANOS):
    frac = PANEL[PANEL.verano == verano].groupby("celda_id").radar_cubre.mean().rename("frac").reset_index()
    g = CELDAS.merge(frac, on="celda_id")
    g.plot(ax=ax, column="frac", cmap="viridis", vmin=0, vmax=1, legend=True, edgecolor="white", linewidth=0.2,
           legend_kwds={"label": "fracción de semanas con radar", "shrink": 0.7})
    if TIERRA is not None:
        TIERRA.plot(ax=ax, color="#d9c9a3", edgecolor="#7a6a4f", linewidth=0.3)
    ax.set_title(f"Cobertura de radar · verano {verano}"); ax.set_xlim(ZONA.bounds[0], ZONA.bounds[2]); ax.set_ylim(ZONA.bounds[1], ZONA.bounds[3])
plt.tight_layout(); plt.savefig(FIGURAS / "1_cobertura_radar_mapa.png", dpi=150); plt.show()

semanal = PANEL.groupby(["verano", "semana"]).agg(celdas_con_radar=("radar_cubre", "mean"),
                                                  det_sar=("det_sar", lambda x: x.sum(min_count=1)),
                                                  horas_ais=("horas_ais", lambda x: x.sum(min_count=1))).reset_index()
semanal.to_csv(TABLAS / "1_cobertura_semanal.csv", index=False)
fig, ejes = plt.subplots(1, len(VERANOS), figsize=(6 * len(VERANOS), 3), squeeze=False, sharey=True)
for ax, (verano, s) in zip(ejes[0], semanal.groupby("verano")):
    ax.bar(s.semana, s.celdas_con_radar, width=5, color="#4c72b0")
    ax.set_title(f"Fracción de celdas con radar por semana · {verano}"); ax.set_ylim(0, 1); ax.tick_params(axis="x", rotation=45)
plt.tight_layout(); plt.savefig(FIGURAS / "1_cobertura_radar_semanal.png", dpi=150); plt.show()

if MOTIVOS:
    texto = "\n".join(f"- **{v}:** " + "; ".join(m) for v, m in MOTIVOS.items())
    if DIAGNOSTICO_RADAR["veredicto"] == "sin_cobertura_gfw":
        d = DIAGNOSTICO_RADAR
        s2 = ("sin dato" if d["detecciones_sentinel2_zona_estudio"] is None
              else f'{d["detecciones_sentinel2_zona_estudio"]:,.0f} en {d["mes_sentinel2"]}')
        que_hacer = f"""**Qué significa:** con GFW no se puede contrastar el AIS de {NOMBRE_ZONA} con radar. No es un error del cuaderno
ni una señal de que no haya buques: GFW no publica detecciones SAR aquí. El resultado válido de esta corrida es el
**estudio de vacíos de observación** (mapas y tablas ya guardados en `olea_salidas/`) y la presencia AIS por sí sola.

**Alternativas** (ninguna se aplica sola, porque cambian el método; si eliges una, anótala como cambio de método antes de mirar el verano reservado):
1. **Detectar buques tú mismo en las escenas Sentinel-1 que sí existen** (hay {", ".join(f"{n} en {v}" for v, n in d["escenas_sentinel1_por_verano"].items())}). Se hace con un detector de umbral adaptativo (CFAR) sobre las imágenes IW GRD, por ejemplo con SNAP de la ESA. Es el camino más fiel al plan, pero el detector propio hay que validarlo contra AIS y contra hielo y rocas, y en polarización HH, que es la que hay sobre la zona.
2. **Usar las detecciones ópticas de Sentinel-2 que GFW sí publica** (`{DATASET_S2}`; en la zona: {s2}). Solo sirven con luz y sin nubes, y miden otra cosa que el radar.
3. **Cambiar la zona** a una donde GFW sí procese radar, por ejemplo las rutas de salida hacia la Antártida (Canal Beagle, Estrecho de Magallanes), y dejar Livingston como estudio de AIS y de vacíos. Comprueba primero la cobertura con este mismo cuaderno."""
    else:
        que_hacer = """**Qué hacer:** ampliar la zona (cambiar `POLIGONO_ZONA`) o tratar este resultado como un **estudio de vacíos de observación**:
los mapas y tablas de cobertura ya quedaron en `olea_salidas/`. No se fuerza ninguna conclusión sobre tráfico."""
    display(Markdown(f"""### La cobertura NO alcanza para comparar AIS y radar en {NOMBRE_ZONA}
{texto}

{que_hacer}"""))
    (BASE / "1_conclusion_cobertura.md").write_text(f"# Cobertura insuficiente en {NOMBRE_ZONA}\n\n{texto}\n\n{que_hacer}\n")
    if not CONTINUAR_SIN_COBERTURA:
        generar_informe("detenido en la comprobación de cobertura (paso 9)")
        guardar_salidas()
        raise CoberturaInsuficiente("Cobertura insuficiente: el cuaderno se detiene aquí a propósito. Lee el mensaje de arriba.")
    warnings.warn("CONTINUAR_SIN_COBERTURA = True: los resultados siguientes NO son confiables.")
    COBERTURA_OK = True
else:
    COBERTURA_OK = True
    display(Markdown(f"**La cobertura alcanza en los dos veranos.** Sigue la comparación con el verano de desarrollo ({VERANO_DES})."))
''')

# ---------------------------------------------------------------------------
md(r'''
## 2. Comparación AIS solo frente a AIS + radar (verano de desarrollo)

Cada celda-semana se clasifica así:

| Radar cubre | AIS ve tráfico | Radar ve tráfico | Categoría |
|---|---|---|---|
| sí | sí | sí | coinciden: ambos ven tráfico |
| sí | no | no | coinciden: ninguno ve tráfico |
| sí | sí | no | solo AIS (p. ej. buque fuera del momento del paso, o menor de ~15 m) |
| sí | no | sí | solo radar: detección **sin corroboración AIS** |
| no | sí | — | AIS sin verificación de radar |
| no | no | — | sin observación |

Además se mide el acuerdo **el mismo día del paso** del satélite (celda-día), que compara momentos más parecidos que la semana completa, y el dato de GFW de detecciones que su propio emparejamiento no asoció a ningún AIS.
''')
code(r'''
requiere("COBERTURA_OK")
CATEGORIAS = ["coinciden: ambos ven tráfico", "coinciden: ninguno ve tráfico", "solo AIS",
              "solo radar (sin corroboración AIS)", "AIS sin verificación de radar", "sin observación"]

def clasificar(panel, p):
    d = panel.copy()
    d["ais_pos"] = d.horas_ais > p["umbral_horas_ais"]
    d["sar_pos"] = d.det_sar >= p["min_detecciones_sar"]
    cub = d.radar_cubre
    d["categoria"] = np.select(
        [cub & d.ais_pos & d.sar_pos, cub & ~d.ais_pos & ~d.sar_pos, cub & d.ais_pos & ~d.sar_pos,
         cub & ~d.ais_pos & d.sar_pos, ~cub & d.ais_pos, ~cub & ~d.ais_pos], CATEGORIAS, default="sin observación")
    return d

def acuerdo_mismo_dia(verano, p):
    dias = PASOS_DIA[PASOS_DIA.verano == verano][["verano", "celda_id", "fecha"]].drop_duplicates()
    dias = pd.concat([dias, SAR_DIA[SAR_DIA.verano == verano][["verano", "celda_id", "fecha"]]]).drop_duplicates()
    if dias.empty:
        return np.nan, 0
    d = (dias.merge(AIS_DIA.rename(columns={"valor": "ais"}), how="left")
             .merge(SAR_DIA.rename(columns={"valor": "sar"}), how="left").fillna({"ais": 0, "sar": 0}))
    a, s = d.ais > p["umbral_horas_ais"], d.sar >= p["min_detecciones_sar"]
    return float((a == s).mean()), len(d)

def metricas(panel, verano, p):
    d = clasificar(panel[panel.verano == verano], p)
    cub = d[d.radar_cubre]
    n = len(cub)
    conteo = d.categoria.value_counts().reindex(CATEGORIAS, fill_value=0)
    po = (cub.ais_pos == cub.sar_pos).mean() if n else np.nan
    pa, ps = (cub.ais_pos.mean(), cub.sar_pos.mean()) if n else (np.nan, np.nan)
    pe = pa * ps + (1 - pa) * (1 - ps)
    kappa = (po - pe) / (1 - pe) if n and pe < 1 else np.nan
    trafico_ais, trafico_union = int(d.ais_pos.sum()), int((d.ais_pos | d.sar_pos).sum())
    por_celda = d.groupby("celda_id").radar_cubre.any()
    dia, n_dia = acuerdo_mismo_dia(verano, p)
    det, det_ne = d.det_sar.sum(), d.det_sar_sin_emparejar_gfw.sum()
    return {
        "celda-semanas marinas": len(d),
        "celda-semanas con radar": n,
        "acuerdo AIS-radar (celda-semanas con radar)": round(po, 3),
        "kappa de Cohen": round(kappa, 3),
        "celda-semanas donde ambos ven tráfico": int(conteo.iloc[0]),
        "celda-semanas donde ninguno ve tráfico": int(conteo.iloc[1]),
        "celda-semanas solo AIS": int(conteo.iloc[2]),
        "celda-semanas solo radar (sin corroboración AIS)": int(conteo.iloc[3]),
        "proporción de celda-semanas con radar positivo sin AIS": round(conteo.iloc[3] / max(1, cub.sar_pos.sum()), 3),
        "celda-semanas con tráfico (AIS solo)": trafico_ais,
        "celda-semanas con tráfico (AIS + radar)": trafico_union,
        "aumento relativo al sumar radar": round((trafico_union - trafico_ais) / max(1, trafico_ais), 3),
        "proporción de celda-semanas sin radar útil": round(1 - d.radar_cubre.mean(), 3),
        "proporción del área sin radar útil en todo el verano": round(1 - por_celda.mean(), 3),
        "acuerdo el mismo día del paso (celda-días)": round(dia, 3) if n_dia else np.nan,
        "celda-días con paso evaluados": n_dia,
        "detecciones SAR (total)": int(det),
        "detecciones SAR sin emparejar según GFW": int(det_ne) if SAR_SIN_EMPAREJAR_DISPONIBLE else np.nan,
        "proporción sin emparejar según GFW": round(det_ne / det, 3) if det and SAR_SIN_EMPAREJAR_DISPONIBLE else np.nan,
    }

PARAMETROS_ACTUALES = {"umbral_horas_ais": float(UMBRAL_HORAS_AIS), "min_detecciones_sar": int(MIN_DETECCIONES_SAR),
                       "resolucion_grados": RESOLUCION_GRADOS, "unidad_tiempo": "semana (lunes a domingo)",
                       "cobertura": "centro de la celda dentro de la huella de una escena Sentinel-1 " + "/".join(S1_TIPOS_PRODUCTO)}

M_DES = metricas(PANEL, VERANO_DES, PARAMETROS_ACTUALES)
tabla_des = pd.Series(M_DES, name=f"desarrollo {VERANO_DES}").to_frame()
tabla_des.to_csv(TABLAS / "2_metricas_desarrollo.csv")
display(tabla_des)

d_des = clasificar(PANEL[PANEL.verano == VERANO_DES], PARAMETROS_ACTUALES)
fig, ax = plt.subplots(figsize=(8, 3.2))
d_des.categoria.value_counts().reindex(CATEGORIAS, fill_value=0).plot.barh(ax=ax, color="#4c72b0")
ax.invert_yaxis(); ax.set_xlabel("celda-semanas"); ax.set_title(f"Categorías · verano de desarrollo {VERANO_DES}")
plt.tight_layout(); plt.savefig(FIGURAS / "2_categorias_desarrollo.png", dpi=150); plt.show()
''')

md(r'''
### 2.1 Sensibilidad de los parámetros (solo verano de desarrollo)

Sirve para escoger `UMBRAL_HORAS_AIS` y `MIN_DETECCIONES_SAR` **antes** de mirar el verano reservado. Si decides cambiarlos, hazlo en la celda de configuración y vuelve a ejecutar hasta aquí. Después se congelan.
''')
code(r'''
requiere("COBERTURA_OK")
sens = []
for u in [0.0, 0.5, 1.0, 2.0, 4.0]:
    for k in [1, 2]:
        m = metricas(PANEL, VERANO_DES, {"umbral_horas_ais": u, "min_detecciones_sar": k})
        sens.append({"umbral_horas_ais": u, "min_detecciones_sar": k,
                     "acuerdo": m["acuerdo AIS-radar (celda-semanas con radar)"], "kappa": m["kappa de Cohen"],
                     "solo radar": m["celda-semanas solo radar (sin corroboración AIS)"], "solo AIS": m["celda-semanas solo AIS"]})
SENSIBILIDAD = pd.DataFrame(sens)
SENSIBILIDAD.to_csv(TABLAS / "2_sensibilidad_desarrollo.csv", index=False)
display(SENSIBILIDAD)
''')

# ---------------------------------------------------------------------------
md(r'''
## 3. Congelar el método

Se guardan los parámetros en `olea_salidas/parametros_congelados.json` con fecha y huella. Si ya se evaluó el verano reservado con otros parámetros, el cuaderno se niega a seguir: cambiar el método después de ver el resultado reservado invalida la prueba.
''')
code(r'''
requiere("COBERTURA_OK")
RUTA_CONGELADOS = BASE / "parametros_congelados.json"
RUTA_RESULTADO_RES = TABLAS / "4_metricas_desarrollo_vs_reservado.csv"
huella = hashlib.sha256(json.dumps(PARAMETROS_ACTUALES, sort_keys=True).encode()).hexdigest()[:16]

if RUTA_CONGELADOS.exists():
    previo = json.loads(RUTA_CONGELADOS.read_text())
    if previo["huella"] != huella and RUTA_RESULTADO_RES.exists():
        raise RuntimeError("El método ya se congeló y ya se evaluó en el verano reservado con otros parámetros. "
                           "Cambiarlo ahora invalida la prueba. Si de verdad hace falta, borra la carpeta olea_salidas/tablas "
                           "y deja constancia del cambio y su motivo.")
    if previo["huella"] != huella:
        print("Los parámetros cambiaron antes de evaluar el verano reservado: se vuelven a congelar.")
PARAMETROS = dict(PARAMETROS_ACTUALES)
RUTA_CONGELADOS.write_text(json.dumps({"congelado_utc": ahora_utc(), "huella": huella, "verano_desarrollo": VERANO_DES,
                                       "parametros": PARAMETROS}, indent=2, ensure_ascii=False))
print(f"Método congelado (huella {huella}):"); print(json.dumps(PARAMETROS, indent=2, ensure_ascii=False))
''')

# ---------------------------------------------------------------------------
md(r'''
## 4. Prueba en el verano reservado

Se aplica el método congelado, sin cambios, al verano reservado. Si los números se parecen a los del verano de desarrollo, el método es estable; si cambian mucho, eso también es un hallazgo.
''')
code(r'''
requiere("COBERTURA_OK", "PARAMETROS")
assert RUTA_CONGELADOS.exists(), "Congela el método (sección 3) antes de abrir el verano reservado."
if VERANO_RES not in VERANOS_ABIERTOS:
    print(f"Abro el verano reservado {VERANO_RES} con el método congelado (huella {huella}).")
    _ais, _sar, _sar_ne = descargar_buques([VERANO_RES])
    AIS_RAW, SAR_RAW, SAR_NE_RAW = (pd.concat([AIS_RAW, _ais], ignore_index=True),
                                    pd.concat([SAR_RAW, _sar], ignore_index=True),
                                    pd.concat([SAR_NE_RAW, _sar_ne], ignore_index=True))
    AIS_DIA, SAR_DIA, SAR_NE_DIA = a_celda_dia(AIS_RAW), a_celda_dia(SAR_RAW), a_celda_dia(SAR_NE_RAW)
    VERANOS_ABIERTOS = VERANOS_ABIERTOS + [VERANO_RES]
    PANEL = construir_panel()
    PANEL.to_csv(TABLAS / "panel_celda_semana.csv", index=False)
M_RES = metricas(PANEL, VERANO_RES, PARAMETROS)
COMPARACION = pd.DataFrame({f"desarrollo {VERANO_DES}": pd.Series(metricas(PANEL, VERANO_DES, PARAMETROS)),
                            f"reservado {VERANO_RES}": pd.Series(M_RES)})
COMPARACION.to_csv(RUTA_RESULTADO_RES)
display(COMPARACION)
''')

# ---------------------------------------------------------------------------
md(r'''
## 5. Mapa de tres estados

Por celda y por verano completo:
- **Tráfico observado:** AIS o radar vieron tráfico al menos una semana.
- **Sin tráfico observado, con cobertura:** ninguna fuente vio tráfico y el radar pasó al menos una semana.
- **Sin observación:** ninguna fuente vio tráfico y el radar nunca pasó. **Esto no significa que no hubo tráfico.**

Como en un verano completo casi cualquier celda acaba con algo de tráfico, el segundo mapa muestra el mismo criterio semana a semana: qué fracción de las semanas quedó cada celda sin observación.
''')
code(r'''
requiere("COBERTURA_OK")
ESTADOS = ["Tráfico observado", "Sin tráfico observado, con cobertura de radar", "Sin observación (no significa sin tráfico)"]
COLORES = {ESTADOS[0]: "#d95f02", ESTADOS[1]: "#a6dba0", ESTADOS[2]: "#d9d9d9"}

def estados_por_celda(verano):
    d = clasificar(PANEL[PANEL.verano == verano], PARAMETROS)
    g = d.groupby("celda_id").agg(trafico=("ais_pos", "any"), trafico_sar=("sar_pos", "any"),
                                  cubierta=("radar_cubre", "any"), semanas_trafico=("ais_pos", "sum"))
    g["estado"] = np.where(g.trafico | g.trafico_sar, ESTADOS[0], np.where(g.cubierta, ESTADOS[1], ESTADOS[2]))
    return CELDAS.merge(g.reset_index(), on="celda_id")

fig, ejes = plt.subplots(1, len(VERANOS), figsize=(6.5 * len(VERANOS), 4.2), squeeze=False)
tablas_estado = []
# (Abajo, un segundo mapa muestra semana a semana qué parte del verano cada celda quedó sin observación.)
for ax, verano in zip(ejes[0], VERANOS):
    e = estados_por_celda(verano)
    tablas_estado.append(e.drop(columns="geometry").assign(verano=verano))
    for estado in ESTADOS:
        sub = e[e.estado == estado]
        if len(sub):
            sub.plot(ax=ax, color=COLORES[estado], edgecolor="white", linewidth=0.3,
                     hatch="///" if estado == ESTADOS[2] else None)
    if TIERRA is not None:
        TIERRA.plot(ax=ax, color="#bfae8a", edgecolor="#7a6a4f", linewidth=0.3)
    gpd.GeoSeries([ZONA], crs="EPSG:4326").boundary.plot(ax=ax, color="black", linewidth=0.8)
    ax.set_xlim(ZONA.bounds[0], ZONA.bounds[2]); ax.set_ylim(ZONA.bounds[1], ZONA.bounds[3])
    ax.set_title(f"{NOMBRE_ZONA} · verano {verano} ({VERANOS[verano]['rol']})")
    ax.set_xlabel("Longitud"); ax.set_ylabel("Latitud")
fig.legend(handles=[Patch(facecolor=COLORES[s], edgecolor="grey", hatch="///" if s == ESTADOS[2] else None, label=s) for s in ESTADOS],
           loc="lower center", ncol=3, frameon=False)
fig.suptitle("Presencia observada de buques (AIS + radar). No mide daño ambiental.", y=1.0)
plt.tight_layout(rect=(0, 0.08, 1, 0.97)); plt.savefig(FIGURAS / "5_mapa_tres_estados.png", dpi=180, bbox_inches="tight"); plt.show()

# Mismo criterio semana a semana: fracción de semanas en que cada celda quedó SIN OBSERVACIÓN (ni AIS ni radar)
fig, ejes = plt.subplots(1, len(VERANOS), figsize=(6.5 * len(VERANOS), 4.0), squeeze=False)
for ax, verano in zip(ejes[0], VERANOS):
    d = clasificar(PANEL[PANEL.verano == verano], PARAMETROS)
    frac = (d.categoria == "sin observación").groupby(d.celda_id).mean().rename("frac_sin_obs").reset_index()
    CELDAS.merge(frac, on="celda_id").plot(ax=ax, column="frac_sin_obs", cmap="Greys", vmin=0, vmax=1, legend=True,
                                          edgecolor="white", linewidth=0.2,
                                          legend_kwds={"label": "fracción de semanas sin observación", "shrink": 0.7})
    if TIERRA is not None:
        TIERRA.plot(ax=ax, color="#bfae8a", edgecolor="#7a6a4f", linewidth=0.3)
    ax.set_xlim(ZONA.bounds[0], ZONA.bounds[2]); ax.set_ylim(ZONA.bounds[1], ZONA.bounds[3])
    ax.set_title(f"Semanas sin observación · {verano} (no significa sin tráfico)")
plt.tight_layout(); plt.savefig(FIGURAS / "5_semanas_sin_observacion.png", dpi=150); plt.show()

ESTADOS_TABLA = pd.concat(tablas_estado, ignore_index=True)
ESTADOS_TABLA.to_csv(TABLAS / "5_estado_por_celda.csv", index=False)
display(ESTADOS_TABLA.groupby(["verano", "estado"]).size().unstack(fill_value=0))
''')

# ---------------------------------------------------------------------------
md(r'''
## 6. Muestra para revisión manual

Muestra aleatoria con semilla fija de registros con detección SAR (celda-día), repartida entre los dos veranos y, cuando hay dato, entre detecciones que GFW emparejó o no con AIS. Se exporta a `olea_salidas/tablas/6_muestra_revision_manual.csv` (se abre bien en Excel o Google Sheets). Las columnas de revisión quedan vacías para que las llenes.
''')
code(r'''
requiere("COBERTURA_OK")
def muestra_revision(n, semilla):
    if SAR_DIA.empty:
        return pd.DataFrame()
    d = SAR_DIA.rename(columns={"valor": "detecciones_sar"})
    d = d.merge(SAR_NE_DIA.rename(columns={"valor": "sin_emparejar_gfw"}), how="left")
    d["sin_emparejar_gfw"] = d.sin_emparejar_gfw.fillna(0)
    d = d.merge(AIS_DIA.rename(columns={"valor": "horas_ais_mismo_dia"}), how="left").fillna({"horas_ais_mismo_dia": 0})
    d["semana"] = lunes(d.fecha)
    cls = clasificar(PANEL, PARAMETROS)[["verano", "celda_id", "semana", "horas_ais", "categoria"]]
    d = d.merge(cls.rename(columns={"horas_ais": "horas_ais_semana", "categoria": "categoria_semana"}), how="left")
    d["estrato"] = d.verano + " · " + np.where(d.sin_emparejar_gfw > 0, "con detección sin emparejar", "emparejadas") \
        if SAR_SIN_EMPAREJAR_DISPONIBLE else d.verano
    rng = np.random.default_rng(semilla)
    estratos = sorted(d.estrato.unique())
    cuota = {e: max(1, n // len(estratos)) for e in estratos}
    partes = []
    for e in estratos:
        sub = d[d.estrato == e]
        k = min(cuota[e], len(sub))
        partes.append(sub.iloc[rng.choice(len(sub), size=k, replace=False)])
    m = pd.concat(partes).sort_values(["verano", "fecha", "celda_id"]).reset_index(drop=True)
    m = m.merge(CELDAS[["celda_id", "lat_c", "lon_c", "ix", "iy"]], on="celda_id")
    m["lat_min"], m["lat_max"] = m.iy * RESOLUCION_GRADOS, (m.iy + 1) * RESOLUCION_GRADOS
    m["lon_min"], m["lon_max"] = m.ix * RESOLUCION_GRADOS, (m.ix + 1) * RESOLUCION_GRADOS
    m.insert(0, "id_muestra", [f"OLEA-{i + 1:03d}" for i in range(len(m))])
    m["fecha"] = m.fecha.dt.strftime("%Y-%m-%d")
    for c in ["veredicto (buque confirmado / no es buque / no se puede saber)", "fuente usada para revisar",
              "revisor", "fecha_revision", "notas"]:
        m[c] = ""
    columnas = ["id_muestra", "verano", "fecha", "celda_id", "lat_c", "lon_c", "lat_min", "lat_max", "lon_min", "lon_max",
                "detecciones_sar", "sin_emparejar_gfw", "horas_ais_mismo_dia", "horas_ais_semana", "categoria_semana", "estrato"]
    return m[columnas + list(m.columns[-5:])]

MUESTRA = muestra_revision(TAMANO_MUESTRA_REVISION, SEMILLA)
MUESTRA.to_csv(TABLAS / "6_muestra_revision_manual.csv", index=False, encoding="utf-8-sig")
print(f"Muestra de {len(MUESTRA)} registros (semilla {SEMILLA}) guardada en {TABLAS / '6_muestra_revision_manual.csv'}")
display(MUESTRA.head(10))
''')

# ---------------------------------------------------------------------------
md(r'''
## 7. Conclusiones

Resumen automático con los números de esta ejecución.
''')
code(r'''
requiere("COBERTURA_OK")
def pct(x):
    return "sin dato" if pd.isna(x) else f"{x:.0%}"

aviso_demo = "**ATENCIÓN: MODO DEMO, datos sintéticos. Estos números no son resultados.**\n\n" if MODO == "demo" else ""
texto = f"""{aviso_demo}### Resultados · {NOMBRE_ZONA}

| | Desarrollo {VERANO_DES} | Reservado {VERANO_RES} |
|---|---|---|
| Acuerdo AIS-radar donde hubo radar | {pct(COMPARACION.iloc[2, 0])} | {pct(COMPARACION.iloc[2, 1])} |
| Celda-semanas con radar positivo sin corroboración AIS | {pct(COMPARACION.loc['proporción de celda-semanas con radar positivo sin AIS'].iloc[0])} | {pct(COMPARACION.loc['proporción de celda-semanas con radar positivo sin AIS'].iloc[1])} |
| Aumento de celda-semanas con tráfico al sumar radar | {pct(COMPARACION.loc['aumento relativo al sumar radar'].iloc[0])} | {pct(COMPARACION.loc['aumento relativo al sumar radar'].iloc[1])} |
| Área sin radar útil en todo el verano | {pct(COMPARACION.loc['proporción del área sin radar útil en todo el verano'].iloc[0])} | {pct(COMPARACION.loc['proporción del área sin radar útil en todo el verano'].iloc[1])} |
| Celda-semanas sin radar útil | {pct(COMPARACION.loc['proporción de celda-semanas sin radar útil'].iloc[0])} | {pct(COMPARACION.loc['proporción de celda-semanas sin radar útil'].iloc[1])} |

**Cómo leerlo**
- Esto mide **presencia observada de buques**, no daño ambiental, impacto ni riesgo.
- En el mapa, **«sin observación» no significa «sin tráfico»**.
- Una detección de radar sin AIS no prueba un buque «oscuro»: puede ser un falso positivo (hielo, roca) o un buque sin obligación de AIS. La muestra del punto 6 sirve para medirlo.
- El trabajo previo de referencia es McCarthy, Peck y Aldridge (2022), *PNAS* 119(3), e2110303118. Este cuaderno no repite ese mapa: mide dónde un mapa basado solo en AIS es confiable.
- Datos: Global Fishing Watch (crédito obligatorio en publicaciones) y Copernicus Sentinel-1 (ESA). Respuestas crudas con fecha de descarga y versión de la API en `olea_salidas/crudos/`.
"""
(BASE / "7_conclusiones.md").write_text(texto)
display(Markdown(texto))
''')

code(r'''
# Empaquetar resultados (y copiarlos a tu Drive si GUARDAR_EN_DRIVE = True)
requiere("COBERTURA_OK")
generar_informe("ejecución completa")
archivo_zip = guardar_salidas()
''')

# ---------------------------------------------------------------------------
md(r'''
## 8. (Opcional) Modelo de IA · solo si mejora la comparación en el verano reservado

**Todo lo anterior corre en CPU.** Esta sección es opcional y está apagada por defecto (`EJECUTAR_MODELO_IA = False`).

Qué hace: entrena una red neuronal pequeña que intenta anticipar, a partir del AIS de la celda, de sus vecinas y de la semana anterior, en qué celda-semanas con radar el radar ve tráfico. La compara con la **regla simple** (el radar ve tráfico donde el AIS lo ve) en el **verano reservado**. Si no la supera con claridad, **no se incorpora**.

Para usarla: pon `EJECUTAR_MODELO_IA = True` y, si quieres GPU, **Entorno de ejecución → Cambiar tipo de entorno → T4 GPU** (luego vuelve a ejecutar todo). La GPU gratuita de Colab tiene límites de tiempo y no siempre está disponible; con este tamaño de datos también corre en CPU.
''')
code(r'''
requiere("COBERTURA_OK")
if not EJECUTAR_MODELO_IA:
    print("Sección de IA omitida (EJECUTAR_MODELO_IA = False). El análisis principal está completo.")
else:
    import torch, torch.nn as nn
    dispositivo = "cuda" if torch.cuda.is_available() else "cpu"
    print("GPU detectada:" if dispositivo == "cuda" else "Sin GPU: corre en CPU.",
          torch.cuda.get_device_name(0) if dispositivo == "cuda" else "")
    torch.manual_seed(SEMILLA); np.random.seed(SEMILLA)

    def rasgos(panel):
        d = clasificar(panel, PARAMETROS).sort_values(["verano", "celda_id", "semana"]).copy()
        d["log_ais"] = np.log1p(d.horas_ais)
        d["log_ais_semana_previa"] = d.groupby(["verano", "celda_id"]).log_ais.shift(1).fillna(0)
        vecinos = []
        for (dx, dy) in [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]:
            v = d[["verano", "semana", "ix", "iy", "log_ais"]].copy()
            v["ix"], v["iy"] = v.ix - dx, v.iy - dy
            vecinos.append(v)
        vec = pd.concat(vecinos).groupby(["verano", "semana", "ix", "iy"], as_index=False).log_ais.mean().rename(columns={"log_ais": "log_ais_vecinos"})
        d = d.merge(vec, how="left").fillna({"log_ais_vecinos": 0})
        d = d[d.radar_cubre]
        X = d[["log_ais", "log_ais_vecinos", "log_ais_semana_previa", "dias_con_paso_s1", "semana_temporada", "lat_c", "lon_c"]].to_numpy(float)
        return d, X, d.sar_pos.to_numpy(float)

    d_des, X_des, y_des = rasgos(PANEL[PANEL.verano == VERANO_DES])
    d_res, X_res, y_res = rasgos(PANEL[PANEL.verano == VERANO_RES])
    media, desv = X_des.mean(0), X_des.std(0) + 1e-9
    a_t = lambda X: torch.tensor((X - media) / desv, dtype=torch.float32, device=dispositivo)

    rng = np.random.default_rng(SEMILLA)
    val = rng.random(len(X_des)) < 0.2
    modelo = nn.Sequential(nn.Linear(X_des.shape[1], 32), nn.ReLU(), nn.Linear(32, 16), nn.ReLU(), nn.Linear(16, 1)).to(dispositivo)
    peso = torch.tensor([(1 - y_des.mean()) / max(y_des.mean(), 1e-3)], device=dispositivo)
    perdida, opt = nn.BCEWithLogitsLoss(pos_weight=peso), torch.optim.Adam(modelo.parameters(), lr=1e-3, weight_decay=1e-4)
    Xt, yt = a_t(X_des[~val]), torch.tensor(y_des[~val], dtype=torch.float32, device=dispositivo)
    Xv, yv = a_t(X_des[val]), torch.tensor(y_des[val], dtype=torch.float32, device=dispositivo)
    mejor, estado, paciencia = np.inf, None, 0
    for epoca in range(500):
        modelo.train(); opt.zero_grad(); l = perdida(modelo(Xt).squeeze(1), yt); l.backward(); opt.step()
        modelo.eval()
        with torch.no_grad():
            lv = perdida(modelo(Xv).squeeze(1), yv).item()
        if lv < mejor - 1e-4:
            mejor, estado, paciencia = lv, {k: v.clone() for k, v in modelo.state_dict().items()}, 0
        else:
            paciencia += 1
            if paciencia > 30:
                break
    modelo.load_state_dict(estado)

    def evaluar(pred, y):
        tp, fp, fn, tn = ((pred == 1) & (y == 1)).sum(), ((pred == 1) & (y == 0)).sum(), ((pred == 0) & (y == 1)).sum(), ((pred == 0) & (y == 0)).sum()
        sens, esp = tp / max(tp + fn, 1), tn / max(tn + fp, 1)
        prec = tp / max(tp + fp, 1)
        return {"exactitud balanceada": round((sens + esp) / 2, 3), "F1": round(2 * prec * sens / max(prec + sens, 1e-9), 3)}

    with torch.no_grad():
        p_res = torch.sigmoid(modelo(a_t(X_res)).squeeze(1)).cpu().numpy()
    res_modelo = evaluar((p_res >= 0.5).astype(int), y_res.astype(int))
    res_regla = evaluar(d_res.ais_pos.to_numpy().astype(int), y_res.astype(int))
    tabla_ia = pd.DataFrame({"regla simple (AIS ⇒ radar)": res_regla, "red neuronal": res_modelo})
    tabla_ia.to_csv(TABLAS / "8_modelo_ia_vs_regla_reservado.csv")
    display(tabla_ia)
    mejora = res_modelo["F1"] - res_regla["F1"] >= 0.02 and res_modelo["exactitud balanceada"] > res_regla["exactitud balanceada"]
    display(Markdown("**El modelo mejora a la regla simple en el verano reservado:** puede incorporarse, citando esta tabla." if mejora else
                     "**El modelo NO mejora con claridad a la regla simple en el verano reservado: no se incorpora.**"))
''')

nb = new_notebook(cells=celdas)
nb.metadata = {
    "kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"},
    "language_info": {"name": "python"},
    "colab": {"provenance": [], "name": "OLEA_AIS_vs_radar_Livingston.ipynb", "toc_visible": True},
    "accelerator": "GPU",
}
nbf.validate(nb)
nbf.write(nb, SALIDA)
print("Escrito", SALIDA, "con", len(celdas), "celdas")
