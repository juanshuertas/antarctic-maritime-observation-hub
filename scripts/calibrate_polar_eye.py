#!/usr/bin/env python3
"""Calibra el ojo polar (OWLv2) con fotos abiertas cuya especie identificó gente en iNaturalist.

No descarga redes sociales ni páginas privadas: usa science/people_photos.geojson, que ya trae licencia y enlace.
Las fotos no se guardan en el repositorio; el resultado lleva sus identificadores para repetir la prueba.

  python scripts/calibrate_polar_eye.py leer    CARPETA MODELO.onnx   # baja la muestra y guarda las cajas (unos 9 s por foto en CPU)
  python scripts/calibrate_polar_eye.py medir   CARPETA               # compara y escribe ojo_polar_calibracion.json

MODELO: onnx-community/owlv2-base-patch16-ensemble-ONNX, onnx/model_q4.onnx, el mismo que abre el navegador.
La muestra se parte por fotógrafo: con la mitad par se ajusta y con la impar se comprueba.
"""
from __future__ import annotations

import hashlib, json, random, re, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA, CODE = ROOT / "apps/web/public/data/science", ROOT / "apps/web/src/lib/detect.ts"
SEALS = {"Leptonychotes", "Lobodon", "Hydrurga", "Arctocephalus", "Mirounga", "Ommatophoca"}
WHALES = {"Megaptera", "Orcinus", "Balaenoptera"}
BIRDS = set("Stercorarius Daption Fulmarus Macronectes Leucocarbo Pagodroma Oceanites Sterna Larus Chionis Thalassoica Phoebetria Pachyptila Thalassarche Procellaria Fregetta Halobaena Puffinus".split())
NONE = set("Deschampsia Nacella Cystosphaera Salpa Chlamydomonas Ophionotus Colobanthus Adenocystis Odontaster Euphausia".split())
CLASSES = ["pingüino", "foca", "ballena", "ave"]


def words():
    return [(w, label, float(low)) for w, label, low in re.findall(r"'(a photo of [^']+)': \['([^']*)', ([.\d]+)\]", CODE.read_text(encoding="utf-8"))]


def group_of(species: str) -> str | None:
    genus = species.split()[0] if species else ""
    return ("pingüino" if genus in {"Pygoscelis", "Aptenodytes"} else "foca" if genus in SEALS else "ballena" if genus in WHALES
            else "ave" if genus in BIRDS else "nada" if genus in NONE else None)


def sample(folder: Path):
    """Setenta por clase y como mucho tres fotos de la misma persona, para no calificar a un fotógrafo."""
    by: dict[str, list] = {}
    for f in json.loads((DATA / "people_photos.geojson").read_text(encoding="utf-8"))["features"]:
        p = f["properties"]
        if p["origin"] == "iNaturalist/GBIF" and (c := group_of(p["title"])):
            by.setdefault(c, []).append(p)
    random.seed(20261230)
    out = []
    for c, most in {"pingüino": 70, "foca": 70, "ballena": 70, "ave": 70, "nada": 50}.items():
        pool, seen, k = by[c][:], {}, 0
        random.shuffle(pool)
        for p in pool:
            if k >= most:
                break
            if seen.get(p["author"], 0) >= 3:
                continue
            path = folder / (hashlib.md5(p["id"].encode()).hexdigest()[:12] + ".jpg")
            if not path.exists():
                try:
                    path.write_bytes(urllib.request.urlopen(urllib.request.Request(p["thumb_url"], headers={"User-Agent": "OLEA polar observatory (calibration)"}), timeout=20).read())
                    time.sleep(.2)
                except Exception as exc:  # una foto que ya no está no detiene la prueba; un «basta» del servidor, sí
                    if getattr(exc, "code", 0) == 429:
                        raise SystemExit("El servidor pidió parar. Intenta más tarde.")
                    continue
            seen[p["author"]] = seen.get(p["author"], 0) + 1
            k += 1
            out.append({"id": p["id"], "clase": c, "especie": p["title"], "archivo": path.name, "licencia": p["license"], "enlace": p["source_url"], "grupo": hashlib.md5(p["author"].encode()).hexdigest()[:8]})
    return out


def read(folder: Path, model: str):
    import numpy as np
    import onnxruntime as ort
    from PIL import Image
    from transformers import AutoProcessor

    prompts, listing = [w for w, _, _ in words()], sample(folder)
    (folder / "muestra.json").write_text(json.dumps(listing, ensure_ascii=False), encoding="utf-8")
    proc, net = AutoProcessor.from_pretrained("google/owlv2-base-patch16-ensemble"), ort.InferenceSession(model, providers=["CPUExecutionProvider"])
    tok, names, out = proc.tokenizer(prompts, padding="max_length", max_length=16, return_tensors="np"), [i.name for i in net.get_inputs()], {}
    for m in listing:
        im = Image.open(folder / m["archivo"]).convert("RGB")
        side = max(im.size)
        square = Image.new("RGB", (side, side), (128, 128, 128))
        square.paste(im, (0, 0))
        feed = {"pixel_values": proc.image_processor(images=square, return_tensors="np")["pixel_values"].astype(np.float32), "input_ids": tok["input_ids"].astype(np.int64), "attention_mask": tok["attention_mask"].astype(np.int64)}
        got = dict(zip([o.name for o in net.get_outputs()], net.run(None, {k: feed[k] for k in names})))
        score, box = 1 / (1 + np.exp(-got["logits"][0])), got["pred_boxes"][0]
        out[m["id"]] = [[[round(float(q), 3) for q in score[i]], *[round(float(q) * side / d, 4) for q, d in zip(box[i], (im.width, im.height, im.width, im.height))]] for i in np.where(score.max(1) > .14)[0]]
        (folder / "cajas.json").write_text(json.dumps({"prompts": prompts, "out": out}, ensure_ascii=False), encoding="utf-8")


def iou(a, b):
    w, h = min(a[4], b[4]) - max(a[2], b[2]), min(a[5], b[5]) - max(a[3], b[3])
    return 0 if w <= 0 or h <= 0 else (i := w * h) / ((a[4] - a[2]) * (a[5] - a[3]) + (b[4] - b[2]) * (b[5] - b[3]) - i)


def labels(boxes, prompts, low):
    """La misma regla de detect.ts: gana la palabra con más puntaje y las cajas encimadas se quedan con una."""
    use, found = [i for i, p in enumerate(prompts) if p in low], []
    for b in boxes:
        j = max(use, key=lambda i: b[0][i])
        name, least = low[prompts[j]]
        if b[0][j] >= .2 and not (name and b[0][j] < least) and (b[3] - b[1]) * (b[4] - b[2]) < .9:
            found.append((name, b[0][j], *b[1:]))
    kept: list = []
    for b in sorted(found, key=lambda q: -q[1]):
        if all(iou(q, b) < .5 for q in kept):
            kept.append(b)
    return {b[0] for b in kept if b[0]}


def score(ids, photos, boxes, prompts, low):
    seen, out = {i: labels(boxes[i], prompts, low) for i in ids}, {}
    for c in CLASSES:
        n, hit = sum(photos[i]["clase"] == c for i in ids), sum(photos[i]["clase"] == c and c in seen[i] for i in ids)
        wrong = sum(photos[i]["clase"] != c and c in seen[i] for i in ids)
        out[c] = {"fotos": n, "vistas": hit, "falsas": wrong, "acierto": round(hit / (hit + wrong), 2) if hit + wrong else None, "encuentra": round(hit / n, 2) if n else None}
    return out


def measure(folder: Path):
    photos = {m["id"]: m for m in json.loads((folder / "muestra.json").read_text(encoding="utf-8"))}
    got = json.loads((folder / "cajas.json").read_text(encoding="utf-8"))
    low = {w: (label, least) for w, label, least in words()}
    ids = [i for i in photos if i in got["out"]]
    check = [i for i in ids if int(photos[i]["grupo"], 16) % 2]
    before = {**low, "a photo of a penguin": ("pingüino", .3), "a photo of a seal": ("foca", .33), "a photo of a whale": ("ballena", .36), "a photo of a flying bird": ("ave", .32)}
    result = {
        "title": "Calibración del ojo polar con fotos abiertas", "generated": "2026-12-30", "model": "OWLv2 base patch16 ensemble, ONNX q4 (Apache-2.0)",
        "source": "iNaturalist por GBIF, science/people_photos.geojson. La especie la identificó gente, no un modelo", "method": "La muestra se parte por fotógrafo. Se ajusta con una mitad y se comprueba con la otra. «Acierto»: de las fotos marcadas, cuántas eran. «Encuentra»: de las que eran, cuántas marcó.",
        "limits": "Son fotos cercanas de animales, no cuadros de cámara fija. A lo lejos encuentra menos. Se mide si la foto tiene el animal, no cuántos hay. Los cormoranes son lo que más confunde con pingüinos.",
        "photos": len(ids), "check_photos": len(check), "thresholds": {low[w][0]: low[w][1] for w in ("a photo of a penguin", "a photo of a seal", "a photo of a whale", "a photo of a flying bird")},
        "before": score(check, photos, got["out"], got["prompts"], before), "after": score(check, photos, got["out"], got["prompts"], low),
        "sample": [{k: photos[i][k] for k in ("id", "especie", "clase", "licencia", "enlace")} | {"parte": "comprobar" if i in set(check) else "ajustar"} for i in ids]}
    (DATA / "ojo_polar_calibracion.json").write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({"before": result["before"], "after": result["after"]}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    folder = Path(sys.argv[2])
    folder.mkdir(parents=True, exist_ok=True)
    read(folder, sys.argv[3]) if sys.argv[1] == "leer" else measure(folder)
