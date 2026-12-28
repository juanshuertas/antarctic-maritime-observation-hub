"""Informe HTML local. Los enlaces de auditoría viajan con los archivos originales."""

from datetime import datetime
from html import escape

METODO = ("https://github.com/GlobalFishingWatch/paper-industrial-activity/blob/"
          "c5fd585fd4fef409d17a3a60c0d923a994777975/detector/core/gee.py#L54-L70")
HUELLAS = ("https://globalfishingwatch.org/platform-update/2024-may-data-download-portal-"
           "new-dataset-released-featuring-vessel-detections-from-sentinel-1-sar/")
GFW = "https://globalfishingwatch.org/our-apis/documentation/docs/v3/4wings"
S1 = "https://sentiwiki.copernicus.eu/web/s1-products"

CSS = """
*{box-sizing:border-box}body{margin:auto;background:#f1f5f6;color:#123447;font:17px/1.52 system-ui,sans-serif}
main{margin:auto;max-width:980px;padding:clamp(14px,4vw,46px);background:white}
header{border-top:5px solid #008074;padding-top:18px}small,figcaption{color:#476274;font-size:.88em}
h1{font-size:clamp(30px,5vw,50px);letter-spacing:-.035em;line-height:1.12;margin:16px 0}
h2{font-size:1.36em;margin:32px 0 10px}a{color:#006760;text-underline-offset:3px}
aside{background:#fff4db;border-left:4px solid #b36611;padding:16px;margin:22px 0}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:.93em}
th,td{padding:10px 7px;text-align:right;border-bottom:1px solid #dbe4e8}
th:first-child,td:first-child{text-align:left}thead{background:#e9f4f3}
section{overflow-x:auto}code{font-size:.84em;overflow-wrap:anywhere}figure{margin:18px 0}
img{width:100%;min-width:560px}
footer{border-top:2px solid #008074;margin-top:24px;padding-top:16px}
@media print{body{font-size:10pt;background:white}main{padding:0}figure,table,aside,li{break-inside:avoid}
img{min-width:0}h2{break-after:avoid}a{color:#123447}}
"""


def tabla(season, bounds, stats):
    start, end = bounds
    modes = " · ".join(f"{m} ({n})" for m, n in stats["modo_polarizacion"].items())
    return f"""<tr><th scope="row">{season.title()}<br><small>{start} a {end}</small></th>
    <td><a href="{season}-ASF.json">{stats['ASF']}</a></td>
    <td><a href="{season}-CDSE.json">{stats['CDSE']}</a></td>
    <td>{stats['ambos_catalogos']}</td><td><b>{stats['escenas']}</b></td>
    <td>{modes}</td><td>{stats['iw_dv']}</td></tr>"""


def detalle(periodos):
    lines = []
    for season, stats in periodos.items():
        for src in ("ASF", "CDSE"):
            for key in stats["solo_" + src]:
                lines.append(f'<li>{season.title()} · solo en <a href="{season}-{src}.json">{src}</a>'
                             f' · <code>{key}</code></li>')
    if not lines:
        return ""
    return "<p>Escenas presentes en un solo catálogo</p><ul>" + "".join(lines) + "</ul>"


def informe(config, manifest, diag):
    periods = diag["veranos"]
    bounds = config["veranos_utc"]
    stamp = manifest["ejecucion_utc"]
    total = sum(item["escenas"] for item in periods.values())
    eligible = sum(item["iw_dv"] for item in periods.values())
    rows = "".join(tabla(k, bounds[k], v) for k, v in periods.items())
    sources = "".join(
        f'<li><a href="{name}">{name}</a> · {info["api"]} · '
        f'<a href="{escape(info["url"], quote=True)}">Repetir consulta</a><br>'
        f'<small>Descarga UTC {datetime.strptime(info["descarga_utc"], "%Y%m%dT%H%M%S%fZ"):%Y-%m-%d %H:%M:%S} · SHA-256</small> '
        f'<code>{info["sha256"]}</code></li>'
        for name, info in manifest["fuentes"].items()
    )
    return f"""<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>O.L.E.A. · Cobertura de Livingston</title><style>{CSS}</style></head>
<body><main><header><small>O.L.E.A. &nbsp; / &nbsp; SHETLAND DEL SUR &nbsp; / &nbsp;
{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]} UTC</small>
<h1>¿Se puede contrastar AIS con radar en Livingston?</h1>
<p>Comprobación previa para planificar el monitoreo. {diag["alcance"]}</p></header>
<aside><b>Comparación detenida.</b> De <a href="#catalogos">{total} escenas únicas</a>,
{eligible} cumplen el <a href="{METODO}">criterio histórico de Global Fishing Watch</a>.
Falta demostrar que hubo recepción AIS y radar útil
en las mismas celdas y semanas. No se pueden priorizar zonas por tráfico a partir de este inventario.
<a href="diagnostico.json">Ver diagnóstico</a>.</aside>
<h2 id="catalogos">Qué registraron los catálogos</h2>
<p>Se cuentan escenas de Sentinel-1 que intersectan el <a href="estudio.json">polígono de estudio</a>.
Cada fila reúne los registros de Alaska (ASF) y Copernicus (CDSE). La columna «Comunes»
cuenta escenas compartidas por los catálogos de radar. No se han cruzado con AIS.</p>
<section><table><thead><tr><th>Verano UTC</th><th>ASF</th><th>CDSE</th><th>Comunes</th>
<th>Únicas</th><th>Modo y polarización</th><th>IW VV+VH</th></tr></thead><tbody>{rows}</tbody></table></section>
<p><small>Fin exclusivo. Cada cifra de ASF y CDSE enlaza a su respuesta original.
Se agrupan versiones por satélite, modo, producto, clase, polarización, inicio, fin, órbita y toma.</small></p>
<p>La <a href="{S1}">nomenclatura de Sentinel-1</a> identifica HH simple como SH y VV+VH como DV.
El <a href="{METODO}">método publicado por Global Fishing Watch</a> selecciona IW con VV+VH.
Este filtro histórico no confirma qué escenas procesó el producto actual.</p>
{detalle(periods)}
<h2>Cuándo hubo adquisiciones</h2>
<figure><section><img src="semanas.svg" alt="Número de escenas por semana. Los valores se detallan en el diagnóstico."></section>
<figcaption>Escenas únicas por bloque de {config["dias_por_bloque"]} días UTC desde el inicio de cada verano.
El último bloque es parcial. <a href="diagnostico.json">Fechas y recuentos semanales</a> ·
<a href="semanas.svg">Abrir figura</a></figcaption></figure>
<h2>Qué falta para decidir dónde observar</h2>
<p>Se necesitan las <a href="{HUELLAS}">huellas útiles de detección SAR</a> y una medida independiente
de recepción AIS. Los <a href="{GFW}">informes de presencia y detecciones de 4Wings</a>
no bastan para interpretar una celda vacía. La proporción de área sin radar útil queda indeterminada.</p>
<p>Si no se puede demostrar la coincidencia, las opciones son ampliar el polígono y repetir la comprobación,
o estudiar los vacíos de observación. Ninguna se ha aplicado. Las observaciones de buques del verano
reservado siguen cerradas.</p>
<h2>Fuentes y reproducción</h2>
<p><a href="manifiesto.json">Manifiesto de descarga</a> · <a href="estudio.json">Configuración</a>.
Los enlaces locales abren los originales. Repetir una consulta en línea puede devolver un inventario actualizado.</p>
<ol>{sources}</ol>
<footer>{diag["alcance"]} La falta de observación no acredita ausencia de tráfico.</footer>
</main></body></html>
"""
