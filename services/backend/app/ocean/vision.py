"""Image analysis for webcam frames, drone shots and openly licensed photos.

Two layers, both reported separately so nobody mistakes one for the other:

1. Measured image descriptors (no learning): brightness, contrast, sharpness (variance of the
   Laplacian), share of near-white pixels and a haze index from the dark-channel prior
   (He, Sun & Tang 2011). They describe the picture, not the scene: "white" can be snow, ice,
   cloud or fog, and the index says only that.
2. Open-vocabulary object detection with OWLv2 (google/owlv2-base-patch16-ensemble, Apache-2.0):
   penguins, seals, whales, birds, icebergs, ships, boats, aircraft, vehicles and station
   structures. Panoramas are read in overlapping windows that wrap around 360 degrees. On the USAP
   frames of 27 Dec 2026 it boxed the penguins of Torgersen Island and the icebergs of Palmer and
   gave no boxes at Hut Point. The minimum scores for penguin, seal, whale and bird were tuned on
   open photos whose species people had identified (scripts/calibrate_polar_eye.py). Those are
   mostly close-ups, not webcam frames, so counts are still candidates. People are never counted, stored or reported. If transformers or its weights are
   missing, the older COCO detector (torchvision Faster R-CNN, ``boat`` only) answers, and says so:
   on 9 Dec 2026 its four detections were all false positives.
"""
from __future__ import annotations

import io
from typing import Any

import numpy as np

VESSEL_CLASSES = {"boat"}
DETECTION_THRESHOLD = 0.5
_DETECTOR: Any = None
_DETECTOR_ERROR: str | None = None


def load_image(data: bytes, max_side: int = 1280):
    from PIL import Image, ImageOps

    image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    image.thumbnail((max_side, max_side))
    return image


def descriptors(image) -> dict[str, float]:
    rgb = np.asarray(image, dtype=np.float32) / 255.0
    gray = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    lap = (-4 * gray[1:-1, 1:-1] + gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:])
    # Dark channel over 15x15 patches (stride 8 for speed); haze ~ high dark channel.
    dark = rgb.min(axis=2)
    h, w = dark.shape
    patches = [dark[y:y + 15, x:x + 15].min() for y in range(0, max(1, h - 14), 8) for x in range(0, max(1, w - 14), 8)]
    return {
        "brightness": round(float(gray.mean()), 4),
        "contrast": round(float(gray.std()), 4),
        "sharpness_laplacian_var": round(float(lap.var()) * 1e3, 4),
        "white_pixel_share": round(float(((rgb.min(axis=2) > 0.78) & (rgb.max(axis=2) - rgb.min(axis=2) < 0.12)).mean()), 4),
        "haze_index_dark_channel": round(float(np.median(patches)), 4) if patches else None,
        "dark_frame": bool(gray.mean() < 0.08),
    }


def _detector():
    global _DETECTOR, _DETECTOR_ERROR
    if _DETECTOR is not None or _DETECTOR_ERROR is not None:
        return _DETECTOR
    try:
        import torch  # noqa: F401
        from torchvision.models.detection import (FasterRCNN_MobileNet_V3_Large_FPN_Weights,
                                                  fasterrcnn_mobilenet_v3_large_fpn)

        weights = FasterRCNN_MobileNet_V3_Large_FPN_Weights.COCO_V1
        model = fasterrcnn_mobilenet_v3_large_fpn(weights=weights, box_score_thresh=0.3).eval()
        _DETECTOR = (model, weights)
    except Exception as exc:  # missing dependency or weights download failure
        _DETECTOR_ERROR = f"{type(exc).__name__}: {str(exc)[:200]}"
    return _DETECTOR


def detect_vessels(image) -> dict[str, Any]:
    det = _detector()
    if det is None:
        return {"status": "unavailable", "reason": _DETECTOR_ERROR}
    import torch

    model, weights = det
    categories = weights.meta["categories"]
    with torch.no_grad():
        out = model([weights.transforms()(image)])[0]
    candidates = []
    w, h = image.size
    for box, label, score in zip(out["boxes"].tolist(), out["labels"].tolist(), out["scores"].tolist()):
        if categories[label] in VESSEL_CLASSES and score >= DETECTION_THRESHOLD:
            x0, y0, x1, y1 = box
            candidates.append({"score": round(score, 3),
                            "box_rel": [round(x0 / w, 3), round(y0 / h, 3), round(x1 / w, 3), round(y1 / h, 3)]})
    return {"status": "ok", "model": "torchvision fasterrcnn_mobilenet_v3_large_fpn COCO_V1 (no ajustado a escenas polares)",
            "threshold": DETECTION_THRESHOLD, "validated": False,
            "candidate_count": len(candidates), "vessel_candidates": candidates}


OBJECTS = {  # what the model is asked -> (published label, minimum score)
    "a photo of a penguin": ("pingüino", 0.30), "a photo of a seal": ("foca", 0.34), "a photo of a whale": ("ballena", 0.22),
    "a photo of a flying bird": ("ave marina", 0.26), "a photo of an iceberg": ("témpano", 0.28), "a photo of a ship": ("barco", 0.35),
    "a photo of a small boat": ("bote", 0.35), "a photo of an airplane": ("avión", 0.40), "a photo of a helicopter": ("helicóptero", 0.40),
    "a photo of a truck": ("vehículo", 0.35), "a photo of a building": ("edificio", 0.30), "a photo of a shipping container": ("contenedor", 0.30),
    "a photo of a storage tank": ("tanque o domo", 0.30), "a photo of a radar dome": ("tanque o domo", 0.30), "a photo of a pier": ("muelle", 0.30),
    "a photo of a snowy mountain": ("montaña nevada", 0.30), "a photo of a hill": ("colina", 0.35), "a photo of a rock": ("roca", 0.32), "a photo of an antenna": ("antena", 0.30),
    "a photo of a satellite dish": ("antena", 0.32), "a photo of a crane": ("grúa", 0.32), "a photo of a utility pole": ("poste", 0.30), "a photo of a flag": ("bandera", 0.35),
    "a photo of a tent": ("carpa", 0.32), "a photo of a fuel barrel": ("barril", 0.32),
    "a photo of a person": (None, 0.20),
}
VOCABULARY = 4  # raise it when OBJECTS changes: frames read with an older list are read again
OWL = "google/owlv2-base-patch16-ensemble"
_OWL: Any = None
_OWL_ERROR: str | None = None


def _owl():
    global _OWL, _OWL_ERROR
    if _OWL is None and _OWL_ERROR is None:
        try:
            from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

            _OWL = (AutoProcessor.from_pretrained(OWL), AutoModelForZeroShotObjectDetection.from_pretrained(OWL).eval())
        except Exception as exc:
            _OWL_ERROR = f"{type(exc).__name__}: {str(exc)[:200]}"
    return _OWL


def _overlap(a: list[float], b: list[float]) -> tuple[float, float]:
    """Intersection over union, and share of ``b`` that lies inside ``a``."""
    inter = max(0.0, min(a[2], b[2]) - max(a[0], b[0])) * max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    area = lambda q: max(1e-9, (q[2] - q[0]) * (q[3] - q[1]))
    return inter / (area(a) + area(b) - inter), inter / area(b)


def tidy(found: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One box per object: best score first, no repeats, and no box drawn around a whole group."""
    kept: list[dict[str, Any]] = []
    for item in sorted(found, key=lambda q: -q["score"]):
        if all(_overlap(k["box_rel"], item["box_rel"])[0] < 0.5 for k in kept):
            kept.append(item)
    return [k for k in kept if sum(q is not k and q["label"] == k["label"] and _overlap(k["box_rel"], q["box_rel"])[1] > 0.8 for q in kept) < 2]


PANORAMA = 2.2  # wider than this, a picture is read in overlapping windows


def windows(w: int, h: int) -> list[tuple[int, int]]:
    """(x, width) of each window. A 360-degree panorama (2:1 or wider than PANORAMA) also wraps past its right edge."""
    if w / h < PANORAMA:
        return [(0, w)]
    side = min(w, round(h * 1.6))
    n = max(1, -(-w // round(side * 0.75)))
    return [(round(i * w / n), side) for i in range(n)]


def _window(image, x: int, width: int):
    """Crop that continues at the left edge when it runs past the right one."""
    from PIL import Image

    w, h = image.size
    if x + width <= w:
        return image.crop((x, 0, x + width, h))
    out = Image.new("RGB", (width, h))
    out.paste(image.crop((x, 0, w, h)), (0, 0))
    out.paste(image.crop((0, 0, x + width - w, h)), (w - x, 0))
    return out


def _find(image) -> list[dict[str, Any]]:
    import torch

    processor, model = _owl()
    prompts, side, (w, h) = list(OBJECTS), max(image.size), image.size
    inputs = processor(images=image, text=[prompts], return_tensors="pt")
    with torch.no_grad():
        out = model(**inputs)
    r = processor.post_process_grounded_object_detection(out, threshold=0.2, target_sizes=torch.tensor([[side, side]]))[0]
    found = []
    for box, label, score in zip(r["boxes"].tolist(), r["labels"].tolist(), r["scores"].tolist()):
        name, minimum = OBJECTS[prompts[int(label)]]
        x0, y0, x1, y1 = (min(1.0, max(0.0, v / d)) for v, d in zip(box, (w, h, w, h)))
        if score >= minimum and x1 - x0 > 0.004 and y1 - y0 > 0.004:
            found.append({"label": name, "score": round(score, 3), "box_rel": [round(v, 4) for v in (x0, y0, x1, y1)]})
    return found


def merge_windows(parts: list[tuple[int, int, list[dict[str, Any]]]], w: int) -> list[dict[str, Any]]:
    """Window boxes to whole-picture boxes. A box cut by a window edge is left to the neighbour that sees it whole."""
    out = []
    for x, width, found in parts:
        for q in found:
            x0, y0, x1, y1 = q["box_rel"]
            if width < w and (x0 < 0.004 or x1 > 0.996) and x1 - x0 < 0.25:
                continue
            a, b = (x + x0 * width) / w, (x + x1 * width) / w
            if a >= 1:
                a, b = a - 1, b - 1
            out.append({**q, "box_rel": [round(a, 4), y0, round(min(1.0, b), 4), y1]})
    return out


def detect_objects(image) -> dict[str, Any]:
    if _owl() is None:
        return {**detect_vessels(image), "fallback_reason": _OWL_ERROR}
    w, h = image.size
    parts = [(x, width, _find(_window(image, x, width))) for x, width in windows(w, h)]
    # People compete for boxes so that they are not called something else; they are never published.
    objects = [q for q in tidy(merge_windows(parts, w)) if q["label"]]
    counts: dict[str, int] = {}
    for q in objects:
        counts[q["label"]] = counts.get(q["label"], 0) + 1
    vessels = [{"score": q["score"], "box_rel": q["box_rel"]} for q in objects if q["label"] in ("barco", "bote")]
    return {"status": "ok", "model": f"{OWL} (Apache-2.0), vocabulario abierto, sin validar con etiquetas humanas", "validated": False,
            "windows": len(parts), "vocabulary": VOCABULARY,
            "objects": objects, "counts": counts, "candidate_count": len(vessels), "vessel_candidates": vessels}


def analyse(data: bytes, detect: bool = True) -> dict[str, Any]:
    image = load_image(data)
    result: dict[str, Any] = {"width": image.size[0], "height": image.size[1], "descriptors": descriptors(image)}
    result["detection"] = detect_objects(image) if detect else {"status": "skipped"}
    return result


def thumbnail_jpeg(data: bytes, max_side: int = 480) -> bytes:
    image = load_image(data, max_side)
    buf = io.BytesIO()
    image.save(buf, "JPEG", quality=82, optimize=True)
    return buf.getvalue()
