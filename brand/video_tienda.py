# SPDX-License-Identifier: AGPL-3.0-or-later
"""Video de la tienda: 1080 x 1920, voz, subtítulos y el logo de OLEA al final, según el manual de marca.

Uso:
  python3 brand/video_tienda.py --voz CARPETA --salida apps/web/public/marca/tienda.mp4

CARPETA trae un WAV por frase de GUION (00.wav, 01.wav, ...). Cómo se hizo la voz publicada:
  1. Texto a voz: piper v0.0.2 (MIT) con es-carlfm-x-low (datos de dominio público),
     echo "FRASE" | piper -m es-carlfm-x-low.onnx --length_scale 1.3 --noise_scale 0.5 --noise_w 0.6 -f fuente/00.wav
  2. Conversión al timbre de Sebastian con FreeVC 24 kHz (MIT, OlaWod; pesos de coqui-ai/TTS v0.13.0_models) y WavLM-Large
     (MIT, Microsoft), tomando como referencia una nota de voz suya de 25 s que no se guarda en el repositorio.
Con una sola grabación (tu voz, cualquier formato que lea ffmpeg): --narracion ARCHIVO. Las piezas se reparten a lo
largo de la grabación y, como el texto no se conoce, el subtítulo es el nombre y la frase de cada pieza.
Pide Pillow, numpy, cairosvg, fontTools y ffmpeg. Letra: Jost (SIL OFL 1.1), como manda el manual cuando no hay Futura.
"""
from __future__ import annotations

import argparse
import io
import subprocess
import tempfile
import wave
from pathlib import Path

import cairosvg
import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
PUB = ROOT / 'apps/web/public'
W, H, FPS = 1080, 1920, 30
NOCHE, BLANCO = (0, 0, 120), (255, 255, 255)
LINEA = [(0, (255, 195, 12)), (.3, (228, 21, 76)), (.52, (154, 22, 111)), (.76, (0, 113, 187)), (1, (113, 176, 60))]

# Una frase por toma: texto dicho y las piezas que se ven mientras suena. Se cambian aquí cuando lleguen fotos nuevas.
GUION: list[tuple[str, list[str]]] = [
    ('Cosas con sur.', []),
    ('Objetos de OLEA, pensados para hacerse con plástico que ya estuvo en el mar.', ['bandeja', 'tope', 'botella']),
    ('Muchos llevan datos reales de la Antártida.', ['reloj90', 'radio', 'pisapapeles']),
    ('Un kril que brilla. Un robot de bolsillo. Una lámpara que alumbra lo que nadie ve.', ['kril', 'rov', 'tempano']),
    ('Y joyas con esmeralda colombiana y nácar.', ['anillo', 'collar', 'buzo']),
    ('Nada está a la venta todavía. Entra a la tienda y dinos qué quieres primero.', ['pinguinos', 'pines']),
    ('OLEA. Al sur de todo.', []),
]
NOMBRES = {'bandeja': 'Bandeja Plataforma', 'tope': 'Tope Témpano', 'botella': 'Botella Guacamaya', 'reloj90': 'Reloj 90 Sur',
           'radio': 'Radio Témpano', 'tempano': 'Lámpara Témpano', 'kril': 'Kril de escritorio', 'rov': 'Core 11 de bolsillo',
           'paraguas': 'Paraguas Ozono', 'anillo': 'Anillo Borde', 'collar': 'Dije La O', 'buzo': 'Reloj Fosa',
           'pinguinos': 'Pila de pingüinos', 'pines': 'Pines de esmalte', 'pisapapeles': 'Pisapapeles 60 Sur'}
# Las frases de la tienda (apps/web/src/lib/shop.ts), para el video narrado.
LINEAS = {'bandeja': 'Deja las llaves en el fondo del mar.', 'tope': 'El problema grande está debajo de la puerta.',
          'botella': 'Llénala. Vacíala. No compres otra.', 'reloj90': 'Gordito, ruidoso y feliz. Como los sábados por la mañana.',
          'radio': 'Te despierta cuando sale el sol en tu base. En invierno, nunca.', 'tempano': 'Alumbra la parte que nadie ve.',
          'kril': 'Sin él no hay ballenas. Sin ti, hay una reunión menos.', 'rov': 'El robot submarino. Este no se pierde a 600 metros.',
          'paraguas': 'Tiene un agujero. Lo hicimos nosotros. Se está cerrando.', 'anillo': 'Un continente que cabe en el dedo.',
          'collar': 'Lo que falta en el centro es lo que cuidamos.', 'buzo': 'Marca la hora y la profundidad del problema.',
          'pinguinos': 'Se caen. Se levantan. Como en la vida real.', 'pines': 'Pequeños. Pero opinan.',
          'pisapapeles': 'Sostiene papeles. Y conversaciones.'}


def jost(size: int, weight: int, cache: dict = {}) -> ImageFont.FreeTypeFont:
    key = (size, weight)
    if key not in cache:
        if 'ttf' not in cache:
            f = TTFont(PUB / 'fonts/Jost-Variable.woff2'); f.flavor = None; buf = io.BytesIO(); f.save(buf); cache['ttf'] = buf.getvalue()
        font = ImageFont.truetype(io.BytesIO(cache['ttf']), size); font.set_variation_by_axes([weight]); cache[key] = font
    return cache[key]


def svg(path: Path, width: int) -> Image.Image:
    return Image.open(io.BytesIO(cairosvg.svg2png(url=str(path), output_width=width))).convert('RGBA')


def linea(width: int, height: int) -> Image.Image:
    xs = np.linspace(0, 1, width); rgb = np.zeros((width, 3))
    for (a, ca), (b, cb) in zip(LINEA, LINEA[1:]):
        m = (xs >= a) & (xs <= b); t = ((xs[m] - a) / (b - a))[:, None]; rgb[m] = np.array(ca) * (1 - t) + np.array(cb) * t
    bar = Image.fromarray(np.repeat(rgb[None].astype(np.uint8), height, 0)).convert('RGBA')
    mask = Image.new('L', (width, height), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, width - 1, height - 1), height // 2, fill=255); bar.putalpha(mask)
    return bar


def wrap(text: str, font: ImageFont.FreeTypeFont, width: int) -> list[str]:
    out, line = [], ''
    for word in text.split():
        probe = f'{line} {word}'.strip()
        if font.getlength(probe) > width and line: out.append(line); line = word
        else: line = probe
    return out + [line]


def ease(t: float) -> float:
    t = min(1.0, max(0.0, t)); return t * t * (3 - 2 * t)


def read_wav(p: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(p)) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
        return a, w.getframerate()


class Video:
    def __init__(self, voz: Path | None = None, narracion: Path | None = None):
        self.narrado = narracion is not None
        if self.narrado:  # una grabación entera: portada, todas las piezas repartidas y el logo cuando termina la voz
            with tempfile.TemporaryDirectory() as tmp:
                w = Path(tmp) / 'n.wav'
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(narracion), '-ac', '1', '-ar', '48000', '-af', 'afftdn=nf=-30,highpass=f=80', str(w)], check=True)
                a, sr = read_wav(w)
            keys = [k for _, ks in GUION for k in ks]; dur = len(a) / sr
            self.guion = [('', []), ('', keys), ('', [])]; self.voz = [(a, sr)]
            self.starts = [0.0, 1.6, 1.6 + max(len(keys) * 1.2, dur - .6)]; self.voice_at = [1.0]; self.length = self.starts[-1] + 3.2
        else:
            self.guion = GUION; self.voz = [read_wav(voz / f'{i:02d}.wav') for i in range(len(GUION))]
            self.starts, t = [], .4
            for a, sr in self.voz: self.starts.append(t); t += len(a) / sr + .35
            self.voice_at = self.starts; self.length = t + 1.6  # el logo se queda un rato
        self.logo = svg(PUB / 'marca/logo-blanco.svg', 620)
        self.bar = linea(W - 2 * 86, 12)
        self.photos = {k: Image.open(PUB / f'marca/merch/{k}.webp').convert('RGB') for _, ks in GUION for k in ks}

    def scene(self, t: float) -> tuple[int, float, float]:
        i = max(k for k, s in enumerate(self.starts) if s <= t) if t >= self.starts[0] else 0
        end = self.starts[i + 1] if i + 1 < len(self.starts) else self.length
        return i, t - self.starts[i], end - self.starts[i]

    def frame(self, t: float) -> Image.Image:
        im = Image.new('RGB', (W, H), NOCHE); d = ImageDraw.Draw(im); i, age, span = self.scene(t); text, keys = self.guion[i]; left = 86
        if i == 0:  # portada: letra muy gruesa para dar la bienvenida, alineada a la izquierda
            on = ease(age / .5); f = jost(196, 800)
            for n, word in enumerate(['Cosas', 'con sur.']):
                y = 620 + n * 190 + (1 - on) * 40; d.text((left, y), word, font=f, fill=tuple(int(c * on + NOCHE[k] * (1 - on)) for k, c in enumerate(BLANCO)))
            self.draw_line(im, 1080, ease((age - .2) / .8))
            d.text((left, 1130), 'La tienda de OLEA', font=jost(46, 400), fill=BLANCO)
            return im
        if i == len(self.guion) - 1:
            return self.end_card(age)
        # piezas: foto cuadrada, corte cada tramo, acercamiento lento
        per = span / len(keys); k = min(len(keys) - 1, int(age / per)); local = age - k * per
        photo = self.photos[keys[k]]; z = 1 + .06 * (local / per); full = min(photo.size); side = int(full / z); ox, oy = (photo.width - side) // 2, (photo.height - side) // 2
        tile = photo.crop((ox, oy, ox + side, oy + side)).resize((W - 2 * 40, W - 2 * 40), Image.LANCZOS)
        mask = Image.new('L', tile.size, 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, *tile.size), 32, fill=255)
        fade = ease(local / .18) if k > 0 or age > .18 else ease(age / .25)
        im.paste(Image.blend(Image.new('RGB', tile.size, NOCHE), tile, fade), (40, 260), mask)
        if self.narrado: text = LINEAS[keys[k]]
        d.text((left, 1320), NOMBRES[keys[k]], font=jost(40, 500), fill=(207, 232, 245))
        f = jost(64, 700); y = 1390
        for line in wrap(text, f, W - 2 * left): d.text((left, y), line, font=f, fill=BLANCO); y += 78
        self.draw_line(im, 160, 1.0, short=True)
        return im

    def draw_line(self, im: Image.Image, y: int, p: float, short: bool = False) -> None:
        bar = self.bar if not short else self.bar.resize((220, 8))
        w = int(bar.width * p)
        if w > 1: im.paste(bar.crop((0, 0, w, bar.height)), (86, y), bar.crop((0, 0, w, bar.height)))

    def end_card(self, age: float) -> Image.Image:
        # El logo, en blanco sobre azul noche, sin girar ni estirar, con medio símbolo libre a cada lado.
        im = Image.new('RGB', (W, H), NOCHE); d = ImageDraw.Draw(im)
        self.draw_line(im, 1100, ease(age / .7))
        logo = self.logo; x, y = 90, 760  # alineado a la izquierda, con medio símbolo libre al borde
        reveal = ease((age - .25) / .9); cut = int(logo.width * reveal)
        if cut > 0:
            part = logo.crop((0, 0, cut, logo.height)); a = part.getchannel('A').point(lambda v: int(v * min(1, reveal * 1.4))); part.putalpha(a); im.paste(part, (x, y), part)
        on = ease((age - 1.1) / .5)
        col = tuple(int(c * on + NOCHE[k] * (1 - on)) for k, c in enumerate(BLANCO))
        d.text((86, 1160), 'Al sur de todo.', font=jost(58, 700), fill=col)
        d.text((86, 1240), 'Tienda OLEA · nada está a la venta todavía', font=jost(36, 400), fill=col)
        return im

    def audio(self, out: Path) -> None:
        sr = 48000; n = int(self.length * sr); mix = np.zeros(n, np.float32); t = np.arange(n) / sr
        # fondo: un acorde suave y lento (re mayor con novena), hecho aquí, sin samples de nadie
        pad = sum(np.sin(2 * np.pi * f * t) * a for f, a in [(146.83, .5), (220.0, .35), (293.66, .3), (329.63, .2), (369.99, .18)])
        swell = .5 + .5 * np.sin(2 * np.pi * t / 7.0); env = np.minimum(1, t / 1.5) * np.minimum(1, (self.length - t) / 1.2)
        mix += (pad * swell * env * .05).astype(np.float32)
        for (a, r), s in zip(self.voz, self.voice_at):
            x = np.interp(np.arange(int(len(a) * sr / r)) / sr, np.arange(len(a)) / r, a); i = int(s * sr); mix[i:i + len(x)] += x[: n - i] * .9
        mix /= max(1e-6, np.abs(mix).max()) / .9
        with wave.open(str(out), 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((mix * 32767).astype(np.int16).tobytes())

    def render(self, out: Path) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / 'audio.wav'; self.audio(wav)
            ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', str(wav),
                                   '-af', 'highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=5:release=120,loudnorm=I=-14:TP=-1.5',
                                   '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
                                   '-movflags', '+faststart', '-shortest', str(out)], stdin=subprocess.PIPE)
            for f in range(int(self.length * FPS)): ff.stdin.write(self.frame(f / FPS).tobytes())
            ff.stdin.close(); ff.wait()
            poster = self.frame(self.starts[-1] + 2.0); poster.convert('RGB').save(out.with_suffix('.webp'), quality=82)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    src = ap.add_mutually_exclusive_group(required=True); src.add_argument('--voz', type=Path); src.add_argument('--narracion', type=Path)
    ap.add_argument('--salida', type=Path, default=PUB / 'marca/tienda.mp4')
    a = ap.parse_args(); Video(a.voz, a.narracion).render(a.salida); print(a.salida)
