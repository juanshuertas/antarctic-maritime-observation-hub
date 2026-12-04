# R0: referencia técnica

Punto de partida histórico: dos diseños OpenSCAD/STL de banco, pruebas de geometría, perspectiva, integridad, fluidos sintéticos y comparación de regla e IA. Los JSON y CSV son salidas de pruebas digitales, no medidas de campo. No contiene datos de campañas ni ubicaciones. El soporte R0 es fijo; para compatibilidad con teléfonos usar R1 en `../hardware/`.

En PowerShell, desde esta carpeta, con Python 3.11 o posterior:

    py -m venv .venv
    .\.venv\Scripts\python.exe -m pip install numpy scikit-learn
    .\.venv\Scripts\python.exe pruebas/validar.py
    .\.venv\Scripts\python.exe pruebas/escenarios.py
    .\.venv\Scripts\python.exe pruebas/ml_triage.py
    .\.venv\Scripts\python.exe pruebas/evidencia.py --demo

Ejecutar el manifiesto en una copia de pruebas. Una huella no equivale a una firma.
