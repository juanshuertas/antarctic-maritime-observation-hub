# SPDX-License-Identifier: AGPL-3.0-or-later
"""Arma el video: arriba lo que dibuja noche.rs; abajo, ese mismo programa. Uso: montar.py carpeta salida.mp4"""
import re, subprocess, sys, wave
from pathlib import Path
import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
HERE = Path(__file__).resolve().parent; WEB = HERE.parents[1] / "apps/web"; V = Path(sys.argv[1]); W, TOP, LOW, SECS, ROW = 1080, 1300, 620, 24, 34
f = TTFont(WEB / "public/fonts/JetBrainsMono-Regular.woff2"); f.flavor = None; f.save(V / "mono.ttf"); mono = ImageFont.truetype(str(V / "mono.ttf"), 23); small = ImageFont.truetype(str(V / "mono.ttf"), 21)
src = (HERE / "noche.rs").read_text("utf8").split("\n"); C = {"key": "#c79bff", "num": "#ffc98a", "say": "#8b90b4", "text": "#7df5dc", "type": "#7fc4ff", "": "#e6e7f2"}
RE = re.compile(r"(//.*$)|(\"[^\"]*\")|\b(use|const|fn|let|mut|for|in|if|else|while|loop|match|struct|enum|impl|return|continue|as|move|self|true|false)\b|\b(\d[\d_.]*)\b|\b([A-Z]\w*|f32|usize|u8|u64|i16)\b")
im = Image.new("RGB", (W, ROW * (len(src) + 18)), "#07070d"); d = ImageDraw.Draw(im)
for i, l in enumerate(src):
    y = i * ROW + LOW // 2 - 40; d.text((26, y), f"{i + 1:>3}", font=mono, fill="#5d6080"); x, at, w = 104, 0, mono.getlength("0")
    for m in RE.finditer(l):
        d.text((x + at * w, y), l[at:m.start()], font=mono, fill=C[""]); k = ("say", "text", "key", "num", "type")[next(q for q in range(5) if m[q + 1])]; d.text((x + m.start() * w, y), m[0], font=mono, fill=C[k]); at = m.end()
    d.text((x + at * w, y), l[at:], font=mono, fill=C[""])
im.save(V / "codigo.png")
# Marco: títulos, línea activa y bordes que se desvanecen.
fr = np.zeros((TOP + LOW, W, 4), "uint8"); y0 = TOP + 54; band = LOW - 54
for y in range(band): q = min(y, band - 1 - y); fr[y0 + y, :] = (7, 7, 13, int(255 * max(0, 1 - q / 120)))
fr[TOP:TOP + 54] = (13, 13, 22, 255); a = TOP + LOW // 2 - 40; fr[a - 3:a + ROW - 3, :, :3] = 255; fr[a - 3:a + ROW - 3, :, 3] = 22; F = Image.fromarray(fr); d = ImageDraw.Draw(F); n = (V / "top.log").read_text().split()[0]
d.text((26, TOP + 13), "noche.rs", font=small, fill="#e6e7f2"); t = "Rust · 30 cuadros/s"; d.text((W - 26 - small.getlength(t), TOP + 13), t, font=small, fill="#e6e7f2"); d.text((26, TOP - 82), "O.L.E.A. · Estrecho de Gerlache", font=small, fill="#e6e7f2"); d.text((26, TOP - 48), f"{int(n):,} puntos de luz".replace(",", "."), font=small, fill="#a5a8c4"); F.save(V / "marco.png")
# Sonido propio: viento filtrado y un acorde muy lento.
sr = 44100; N = sr * SECS; t_ = np.arange(N) / sr; g = np.random.default_rng(4).normal(0, 1, N); sp = np.fft.rfft(g); hz = np.fft.rfftfreq(N, 1 / sr); wind = np.fft.irfft(sp * np.exp(-(np.log(np.maximum(hz, 1) / 260) / .75) ** 2), N); wind /= np.abs(wind).max(); wind *= .5 + .5 * np.sin(t_ * 2 * np.pi / 12 + 1); pad = sum(np.sin(2 * np.pi * h * t_ + 2 * np.sin(t_ * .4 + k)) * (.5 + .5 * np.sin(t_ * 2 * np.pi / (8 + k * 4) + k)) for k, h in enumerate((55, 82.4, 110, 164.8, 246.9))) / 5; whale = np.exp(-((t_ - 9.6) / 1.5) ** 2) * np.sin(2 * np.pi * (170 * t_ + 26 * np.sin((t_ - 8) * 1.7))) * .3; s = (wind * .34 + pad * .36 + whale) * np.clip(t_ / 1.4, 0, 1) * np.clip((SECS - t_) / 1.4, 0, 1)
with wave.open(str(V / "s.wav"), "wb") as o: o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr); o.writeframes((np.clip(s, -1, 1) * 30000).astype("<i2").tobytes())
last = (len(src) - 9) * ROW; first = next(i for i, l in enumerate(src) if 'Arrastre cuadr' in l) * ROW - 400 * 0 - 14 * ROW  # empieza en la física de la gota y pasa por la ballena y la lente
move = f"'if(lt(t,18),{first}+({last}-{first})*t/18*0.86,{first}+({last}-{first})*0.86+({last}-{first})*0.14*(t-18)/6)'"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(V / "top.mp4"), "-loop", "1", "-framerate", "30", "-t", str(SECS), "-i", str(V / "codigo.png"), "-loop", "1", "-framerate", "30", "-t", str(SECS), "-i", str(V / "marco.png"), "-i", str(V / "s.wav"), "-filter_complex", f"[1:v]crop={W}:{LOW}:0:{move}[c];[0:v]pad={W}:{TOP + LOW}:0:0:0x07070d[a];[a][c]overlay=0:{TOP}[b];[b][2:v]overlay=0:0,drawtext=fontfile={V}/mono.ttf:text='t %{{eif\\:floor(t)\\:d\\:2}}.%{{eif\\:mod(floor(t*100)\\,100)\\:d\\:2}}s':x=w-150:y=26:fontsize=21:fontcolor=0xe6e7f2,format=yuv420p[v]", "-map", "[v]", "-map", "3:a", "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-t", str(SECS), sys.argv[2]], check=True)
