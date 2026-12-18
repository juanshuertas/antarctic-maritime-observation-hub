# Atajos del cuaderno de Colab de Livingston. Ejecutar desde esta carpeta.
PYTHON ?= python
SALIDA ?= olea_livingston_colab

.PHONY: cuaderno prueba informe demo

## Regenera el .ipynb a partir de construir_cuaderno.py
cuaderno:
	$(PYTHON) construir_cuaderno.py

## Pruebas con fuentes simuladas (sin red ni token)
prueba:
	$(PYTHON) -m pytest pruebas -q

## Corrida real de principio a fin: necesita GFW_TOKEN en el entorno o en .env
informe:
	$(PYTHON) ejecutar.py --salida $(SALIDA)

## Corrida con datos sintéticos, solo para probar el flujo
demo:
	$(PYTHON) ejecutar.py --demo --salida $(SALIDA)_demo
