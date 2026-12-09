@echo off
REM ===================================================================
REM  OLEA x Khalifa - predictores NASA + PANGAEA y calibracion del modelo.
REM
REM  1. Construye en la rejilla Lindeque (EPSG:3031, 5 km):
REM       IBCSO v2 reproyectado 9354 -> 3031, BedMachine v4 y MEaSUREs (NASA)
REM  2. Corre la validacion por bloques 2x2 grados con todas las compuertas
REM     y el chequeo de calibracion de los intervalos al 90 %.
REM  Salida: %OLEA_DATA%\derived\geophysics\khalifa-ml-nasa-calibrated\
REM  Log:    khalifa_nasa_run.log
REM
REM  Requiere: rasterio y pyproj (ruedas oficiales para Windows), ademas
REM  de numpy/scipy/scikit-learn/netCDF4 que ya instala EJECUTAR_KHALIFA.bat.
REM  La prueba de Prithvi NO corre aqui: necesita torch y 1,3 GB de pesos.
REM ===================================================================
setlocal
cd /d "%~dp0.."
if not defined OLEA_DATA set "OLEA_DATA=C:\AMOH\data"
set "LOG=%CD%\khalifa_nasa_run.log"
echo OLEA x Khalifa NASA - corrida %DATE% %TIME% > "%LOG%"

set "PY=%CD%\services\backend\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" -c "import sys;print(sys.version)" >> "%LOG%" 2>&1
if errorlevel 1 (
  echo [X] No hay Python disponible.
  goto :fin
)

echo === 1/3  Dependencias ===
"%PY%" -m pip install --disable-pip-version-check "rasterio>=1.3" "pyproj>=3.6" "netCDF4>=1.6" "scipy>=1.11" "scikit-learn>=1.3" >> "%LOG%" 2>&1

echo === 2/3  Predictores en la rejilla de 5 km ===
"%PY%" scripts\build_ku_derived_predictors.py --data "%OLEA_DATA%" >> "%LOG%" 2>&1
if errorlevel 1 (
  echo [X] Fallo la construccion de predictores. Revisa %LOG%
  goto :fin
)

echo === 3/3  Validacion y calibracion (unos 5 minutos) ===
"%PY%" scripts\run_ku_nasa_calibration.py --label-units m --data-root "%OLEA_DATA%\geophysics" --out "%OLEA_DATA%\derived\geophysics\khalifa-ml-nasa-calibrated" >> "%LOG%" 2>&1
if errorlevel 1 (
  echo [X] Fallo la validacion. Revisa %LOG%
) else (
  echo [ok] Resultado en %OLEA_DATA%\derived\geophysics\khalifa-ml-nasa-calibrated\khalifa_calibration.json
)

:fin
echo Log: %LOG%
pause
