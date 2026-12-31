"""Image analysis for webcam frames, drone shots and openly licensed photos.

Two layers, both reported separately so nobody mistakes one for the other:

1. Measured image descriptors (no learning): brightness, contrast, sharpness (variance of the
   Laplacian), share of near-white pixels and a haze index from the dark-channel prior
   (He, Sun & Tang 2011). They describe the picture, not the scene: "white" can be snow, ice,
   cloud or fog, and the index says only that.
2. Open-vocabulary object detection with OWLv2 (google/owlv2-base-patch16-ensemble, Apache-2.0):
   penguins, seals, whales, birds, icebergs, ships, boats, aircraft, vehicles and station
   structures. A 360-degree picture (2:1, or a strip that reaches more than 50 degrees above and
   below the horizon) is cut into straight perspective views: eight around the horizon and twelve
   looking 45 degrees down, the same views the web reader uses (``apps/web/src/lib/panorama.ts``).
   Before 28 Dec 2026 a 2:1 picture went to the model whole, squeezed to 960 px with its poles
   stretched, and nothing below about 40 degrees was looked at. Narrower strips are read in
   overlapping windows that wrap around. On the USAP
   frames of 27 Dec 2026 it boxed the penguins of Torgersen Island and the icebergs of Palmer and
   gave no boxes at Hut Point. The minimum scores for penguin, seal, whale and bird were tuned on
   open photos whose species people had identified (scripts/calibrate_polar_eye.py). Those are
   mostly close-ups, not webcam frames, so counts are still candidates. People are never counted, stored or reported. If transformers or its weights are
   missing, the older COCO detector (torchvision Faster R-CNN, ``boat`` only) answers, and says so:
   on 9 Dec 2026 its four detections were all false positives.
"""
from __future__ import annotations

import io
import math
from typing import Any

import numpy as np

VESSEL_CLASSES = {"boat"}
DETECTION_THRESHOLD = 0.5
_DETECTOR: Any = None
_DETECTOR_ERROR: str | None = None


PANORAMA_SIDE = 4096  # a 360-degree picture keeps about 11 px per degree, as much as the views read


def load_image(data: bytes, max_side: int = 1280):
    """RGB picture no larger than ``max_side``; a panorama (see ``is_panorama``) keeps up to ``PANORAMA_SIDE``."""
    from PIL import Image, ImageOps

    image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    if is_panorama(*image.size):
        max_side = max(max_side, PANORAMA_SIDE)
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


PANORAMA = 1.9  # this wide or wider, a picture is read in pieces (same rule as the web reader)


def is_panorama(w: int, h: int) -> bool:
    return w / h >= PANORAMA


def windows(w: int, h: int, closed: bool = True) -> list[tuple[int, int]]:
    """(x, width) of each window. ``closed``: the picture goes all the way round, so windows also wrap past its right edge.

    Until 28 Dec 2026 the cut-off was 2.2, so a 2:1 360-degree picture was never cut at all."""
    if not is_panorama(w, h):
        return [(0, w)]
    side = min(w, round(h * 1.2))
    if not closed:
        n = max(2, -(-(w - side) // round(side * 0.7)) + 1)
        return [(round(i * (w - side) / (n - 1)), side) for i in range(n)]
    n = max(1, -(-w // round(side * 0.7)))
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


def merge_windows(parts: list[tuple[int, int, list[dict[str, Any]]]], w: int, closed: bool = True) -> list[dict[str, Any]]:
    """Window boxes to whole-picture boxes. A box cut by a window edge is left to the neighbour that sees it whole;
    in a picture that does not go round, the picture's own edges are not window edges."""
    out = []
    for x, width, found in parts:
        for q in found:
            x0, y0, x1, y1 = q["box_rel"]
            cut_left = x0 < 0.004 and (closed or x > 0)
            cut_right = x1 > 0.996 and (closed or x + width < w)
            if width < w and (cut_left or cut_right) and x1 - x0 < 0.25:
                continue
            a, b = (x + x0 * width) / w, (x + x1 * width) / w
            if a >= 1:
                a, b = a - 1, b - 1
            out.append({**q, "box_rel": [round(a, 4), y0, round(min(1.0, b), 4), y1]})
    return out


# ---- 360-degree pictures: straight views of the sphere (mirrors apps/web/src/lib/panorama.ts) ----
FOV = math.radians(80)
STRAIGHT_REACH = math.radians(50)   # a strip reaching less than this is read in windows
LOW_REACH = math.radians(60)        # reaching this far down, a second ring looks 45 degrees down


def reach_of(w: int, h: int) -> float:
    """How far a picture that goes all the way round reaches above and below the horizon (pi/2 for 2:1)."""
    return min(math.pi / 2, math.pi * h / w)


def eyes_for(w: int, h: int) -> list[dict[str, float]]:
    """Views (yaw, pitch, fov, ring) for a picture that goes round; none for a narrow strip."""
    reach = reach_of(w, h)
    if reach < STRAIGHT_REACH:
        return []
    full = reach > math.pi / 2 - 0.01
    eyes = [{"yaw": i * math.pi / 4, "pitch": -0.06 if full else 0.0, "fov": FOV, "ring": 0} for i in range(8)]
    if reach >= LOW_REACH:
        # Twelve 70-degree views, 45 degrees down: looking down, what is off the middle of a view comes out tilted
        # and the model misses it; with six views almost everything between two of them was lost.
        eyes += [{"yaw": (i + 0.5) * math.pi / 6, "pitch": math.radians(-45), "fov": math.radians(70), "ring": 1} for i in range(12)]
    return eyes


def side_of(w: int, eye: dict[str, float]) -> int:
    return max(320, min(960, round(w * eye["fov"] / (2 * math.pi) * 1.15)))


def to_sphere(x, y, yaw: float, pitch: float, fov: float = FOV, reach: float = math.pi / 2):
    """View point (0-1) to whole-picture point (0-1). Works on numbers or numpy arrays."""
    k = math.tan(fov / 2)
    a, b = (np.asarray(x) * 2 - 1) * k, (1 - np.asarray(y) * 2) * k
    c, s = math.cos(pitch), math.sin(pitch)
    up, ahead = b * c + s, c - b * s
    lon = yaw + np.arctan2(a, ahead)
    lat = np.arctan2(up, np.hypot(a, ahead))
    return np.mod(lon / (2 * math.pi) + 0.5, 1.0), 0.5 - lat / (2 * reach)


def view_of(rgb: np.ndarray, yaw: float, pitch: float, side: int, fov: float = FOV, reach: float = math.pi / 2) -> np.ndarray:
    """Square straight view (side x side x 3, uint8), bilinear, wrapping at the seam; outside a strip it is grey."""
    h, w = rgb.shape[:2]
    t = (np.arange(side) + 0.5) / side
    u, v = to_sphere(t[None, :], t[:, None], yaw, pitch, fov, reach)
    x = u * w - 0.5
    y = np.clip(v * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    a = np.mod(x0, w)
    b = np.mod(a + 1, w)
    y1 = np.minimum(y0 + 1, h - 1)
    img = rgb.astype(np.float32)
    out = (img[y0, a] * (1 - fx) + img[y0, b] * fx) * (1 - fy) + (img[y1, a] * (1 - fx) + img[y1, b] * fx) * fy
    out[(v < -0.5 / h) | (v > 1 + 0.5 / h)] = 128
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def box_to_sphere(box: list[float], eye: dict[str, float], reach: float = math.pi / 2) -> tuple[float, float, float, float]:
    """A view box [x0, y0, x1, y1] to the whole picture as (x, y, w, h); x + w may pass 1 (it wraps)."""
    x0, y0, x1, y1 = box
    yaw, pitch, fov = eye["yaw"], eye["pitch"], eye["fov"]
    mid = float(to_sphere((x0 + x1) / 2, (y0 + y1) / 2, yaw, pitch, fov, reach)[0])
    pts = [(x0 + (x1 - x0) * i / 4, y) for i in range(5) for y in (y0, y1)] + [(x, y0 + (y1 - y0) * i / 4) for i in range(5) for x in (x0, x1)]
    us, vs = to_sphere(np.array([p[0] for p in pts]), np.array([p[1] for p in pts]), yaw, pitch, fov, reach)
    us = np.mod(us - mid + 1.5, 1.0) - 0.5
    top, bottom = max(0.0, float(vs.min())), min(1.0, float(vs.max()))
    return (float(np.mod(mid + us.min() + 1, 1.0)), top, float(us.max() - us.min()), bottom - top)


def whole_in_view(box: list[float], eye: dict[str, float], low: bool) -> bool:
    """Is the box whole in this view? One cut by an edge is left to the neighbouring view, which sees it whole."""
    x0, y0, x1, y1 = box
    sides = x1 - x0 >= 0.3 or (x0 > 0.004 and x1 < 0.996)
    ends = not low or y1 - y0 >= 0.3 or (y0 > 0.004 if eye["ring"] else y1 < 0.996)
    return sides and ends


def wraps(rgb: np.ndarray) -> bool:
    """Does the left edge continue on the right? Only then is a wide picture a whole turn."""
    h, w = rgb.shape[:2]
    band = rgb[int(h * 0.15):int(math.ceil(h * 0.85))].astype(np.float32)
    seam = np.abs(band[:, 0] - band[:, w - 1]).mean()
    near = (np.abs(band[:, 2] - band[:, 0]) + np.abs(band[:, w - 1] - band[:, w - 3])).mean() / 2
    return bool(seam < 5 + 2.2 * near)


def is_round(rgb: np.ndarray) -> bool:
    """2:1 is a sphere even if the seam does not match (cameras that stitch each side with different light)."""
    h, w = rgb.shape[:2]
    return abs(w / h - 2) < 0.02 or wraps(rgb)


def _iou_xywh(p: tuple[float, ...], q: tuple[float, ...]) -> float:
    iw = min(p[0] + p[2], q[0] + q[2]) - max(p[0], q[0])
    ih = min(p[1] + p[3], q[1] + q[3]) - max(p[1], q[1])
    if iw <= 0 or ih <= 0:
        return 0.0
    inter = iw * ih
    return inter / (p[2] * p[3] + q[2] * q[3] - inter)


def join_sphere(found: list[dict[str, Any]], same: float = 0.3) -> list[dict[str, Any]]:
    """The same thing seen from two views counts once, also across the seam. Boxes come as ``xywh``."""
    kept: list[dict[str, Any]] = []
    for q in sorted(found, key=lambda r: -r["score"]):
        b = q["xywh"]
        if all(k["label"] != q["label"] or all(_iou_xywh(k["xywh"], (b[0] + s, *b[1:])) < same for s in (-1, 0, 1)) for k in kept):
            kept.append(q)
    out = []
    for q in kept:
        x, y, w, h = q["xywh"]
        if x + w > 1:  # across the seam: keep the larger side, as box_rel never wraps
            x, w = (x, 1 - x) if 1 - x >= x + w - 1 else (0.0, x + w - 1)
        out.append({"label": q["label"], "score": q["score"], "box_rel": [round(x, 4), round(y, 4), round(x + w, 4), round(y + h, 4)]})
    return out


def read_sphere(image, find=None) -> list[dict[str, Any]] | None:
    """Read a picture that goes round in straight views; None for a narrow strip (read it in windows)."""
    from PIL import Image

    w, h = image.size
    eyes = eyes_for(w, h)
    if not eyes:
        return None
    find = find or _find
    rgb, reach, low, seen = np.asarray(image), reach_of(w, h), any(e["ring"] for e in eyes), []
    for eye in eyes:
        for q in find(Image.fromarray(view_of(rgb, eye["yaw"], eye["pitch"], side_of(w, eye), eye["fov"], reach))):
            if whole_in_view(q["box_rel"], eye, low):
                seen.append({"label": q["label"], "score": q["score"], "xywh": box_to_sphere(q["box_rel"], eye, reach)})
    return join_sphere(seen)


def detect_objects(image) -> dict[str, Any]:
    if _owl() is None:
        return {**detect_vessels(image), "fallback_reason": _OWL_ERROR}
    w, h = image.size
    closed = is_panorama(w, h) and is_round(np.asarray(image))
    found = read_sphere(image) if closed else None
    if found is not None:
        how, pieces = "vistas", len(eyes_for(w, h))
    else:
        parts = [(x, width, _find(_window(image, x, width))) for x, width in windows(w, h, closed)]
        how, pieces, found = "ventanas", len(parts), merge_windows(parts, w, closed)
    # People compete for boxes so that they are not called something else; they are never published.
    objects = [q for q in tidy(found) if q["label"]]
    counts: dict[str, int] = {}
    for q in objects:
        counts[q["label"]] = counts.get(q["label"], 0) + 1
    vessels = [{"score": q["score"], "box_rel": q["box_rel"]} for q in objects if q["label"] in ("barco", "bote")]
    return {"status": "ok", "model": f"{OWL} (Apache-2.0), vocabulario abierto, sin validar con etiquetas humanas", "validated": False,
            "windows": pieces, "read_as": how, "vocabulary": VOCABULARY,
            "objects": objects, "counts": counts, "candidate_count": len(vessels), "vessel_candidates": vessels}


def analyse(data: bytes, detect: bool = True) -> dict[str, Any]:
    image = load_image(data)
    small = image.copy()
    small.thumbnail((1280, 1280))  # descriptors are measured at the size they always were
    result: dict[str, Any] = {"width": image.size[0], "height": image.size[1], "descriptors": descriptors(small)}
    result["detection"] = detect_objects(image) if detect else {"status": "skipped"}
    return result


def thumbnail_jpeg(data: bytes, max_side: int = 480) -> bytes:
    image = load_image(data, max_side)
    buf = io.BytesIO()
    image.save(buf, "JPEG", quality=82, optimize=True)
    return buf.getvalue()
