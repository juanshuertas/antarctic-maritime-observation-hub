"""Local test with Chromium fake devices. No test against real phone sensors."""
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parent
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root))
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
                    args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        ctx = browser.new_context(geolocation={"latitude":12.345678, "longitude":-45.678912, "accuracy":18},
                                  permissions=["camera","geolocation"], accept_downloads=True)
        page = ctx.new_page()
        errors = []
        requests = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: requests.append(r.url))
        page.goto(url, wait_until="networkidle")
        assert page.locator("article").count() == 4
        expect(page.locator("#camera-state")).to_have_text("sin probar")
        expect(page.locator("#location-perm")).to_have_text("no solicitado")
        page.locator("#probar-camera").click()
        expect(page.locator("#camera-state")).to_have_text("flujo de vídeo confirmado")
        page.locator("#detener").click()
        assert page.locator("video").evaluate("(v) => v.srcObject === null && v.hidden")
        page.locator("#probar-motion").click()
        page.evaluate("""() => window.dispatchEvent(new DeviceMotionEvent('devicemotion',{
             acceleration:{x:1,y:2,z:3}, rotationRate:{alpha:3,beta:2,gamma:1}}))""")
        expect(page.locator("#motion-state")).to_have_text("muestra confirmada")
        page.locator("#probar-orientation").click()
        page.evaluate("""() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',
             {alpha:35,beta:22,gamma:10,absolute:false}))""")
        expect(page.locator("#orientation-state")).to_have_text("muestra confirmada")
        page.locator("#probar-location").click()
        expect(page.locator("#location-state")).to_have_text("muestra confirmada")
        with page.expect_download() as download:
            page.locator("#exportar").click()
        data = json.loads(Path(download.value.path()).read_text(encoding="utf-8"))
        assert data["resultados"]["location"]["muestra"] == {"precision_horizontal_m":18,"altitud_disponible":False}
        assert data["resultados"]["motion"]["muestra"]["aceleracion_ms2"]["x"] == 1
        assert data["resultados"]["orientation"]["muestra"]["alpha_deg"] == 35
        assert data["resultados"]["camera"]["muestra"]["ancho_px"] > 0
        assert "12.345678" not in json.dumps(data) and "-45.678912" not in json.dumps(data)
        assert all(r.startswith(url) for r in requests), requests
        page.locator("#borrar").click()
        expect(page.locator("#camera-state")).to_have_text("sin probar")
        expect(page.locator("#location-sample")).to_have_text("Ninguna")
        assert not errors, errors
        browser.close()
    print("OK: carga, cuatro pruebas simuladas, detención de cámara, exportación sin coordenadas, borrado y sin solicitudes externas.")
finally:
    server.shutdown()
