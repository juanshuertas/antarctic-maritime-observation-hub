"""Ejecuta el cuaderno de principio a fin fuera de Colab y deja el informe del estudio.

Uso, desde la raíz del repositorio:
    python research/livingston/colab/ejecutar.py --salida olea_livingston_colab
    python research/livingston/colab/ejecutar.py --demo   # datos sintéticos, sin token

En modo real necesita GFW_TOKEN en el entorno o en un archivo .env de la raíz (ignorado por Git).
El token nunca se imprime ni se escribe en el cuaderno ejecutado.
Si la comprobación de cobertura detiene el cuaderno, el resultado válido es el estudio de vacíos:
el comando termina bien y deja informe.html.
"""
import argparse
import os
import sys
from pathlib import Path

import nbformat
from nbclient import NotebookClient
from nbclient.exceptions import CellExecutionError

CARPETA = Path(__file__).resolve().parent
RAIZ = CARPETA.parents[2]
CUADERNO = CARPETA / "OLEA_AIS_vs_radar_Livingston.ipynb"


def cargar_env(ruta):
    """Lee GFW_TOKEN de un .env sin mostrarlo. Solo esa variable."""
    if not ruta.exists() or os.environ.get("GFW_TOKEN"):
        return
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        clave, _, valor = linea.partition("=")
        if clave.strip() == "GFW_TOKEN" and valor.strip():
            os.environ["GFW_TOKEN"] = valor.strip().strip('"').strip("'")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--salida", default="olea_livingston_colab", help="carpeta de trabajo (se crea si no existe)")
    p.add_argument("--demo", action="store_true", help="datos sintéticos, sin token ni red de GFW")
    p.add_argument("--estudio", default=str(CARPETA.parent / "estudio.json"), help="configuración del estudio")
    p.add_argument("--tiempo-max", type=int, default=7200, help="segundos máximos por celda")
    a = p.parse_args()

    if not a.demo:
        cargar_env(RAIZ / ".env")
        if not os.environ.get("GFW_TOKEN"):
            sys.exit("Falta GFW_TOKEN. Póngalo en el entorno o en .env (no se sube a Git), o use --demo.")
    os.environ["OLEA_ESTUDIO_JSON"] = str(Path(a.estudio).resolve())

    salida = Path(a.salida).resolve()
    salida.mkdir(parents=True, exist_ok=True)
    nb = nbformat.read(CUADERNO, as_version=4)
    for celda in nb.cells:
        if celda.cell_type == "code" and "0.2 CONFIGURACIÓN" in celda.source:
            modo = "demo" if a.demo else "real"
            celda.source = celda.source.replace('MODO = "real"', f'MODO = "{modo}"', 1)

    cliente = NotebookClient(nb, timeout=a.tiempo_max, kernel_name="python3",
                             resources={"metadata": {"path": str(salida)}})
    codigo = 0
    try:
        cliente.execute()
    except CellExecutionError as e:
        if "CoberturaInsuficiente" in str(e):
            print("La comprobación de cobertura detuvo el cuaderno (paso 9). Queda el estudio de vacíos.")
        else:
            print(str(e)[-3000:], file=sys.stderr)
            codigo = 1
    finally:
        nbformat.write(nb, salida / "cuaderno_ejecutado.ipynb")

    informe = salida / "olea_salidas" / "informe.html"
    print(f"Cuaderno ejecutado: {salida / 'cuaderno_ejecutado.ipynb'}")
    print(f"Informe: {informe}" if informe.exists() else "No se generó el informe.")
    return codigo


if __name__ == "__main__":
    sys.exit(main())
