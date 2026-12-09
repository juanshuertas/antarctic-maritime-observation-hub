"""Image analysis for webcam frames, drone shots and openly licensed photos.

Two layers, both reported separately so nobody mistakes one for the other:

1. Measured image descriptors (no learning): brightness, contrast, sharpness (variance of the
   Laplacian), share of near-white pixels and a haze index from the dark-channel prior
   (He, Sun & Tang 2011). They describe the picture, not the scene: "white" can be snow, ice,
   cloud or fog, and the index says only that.
2. Object detection with a COCO-pretrained detector (torchvision Faster R-CNN MobileNetV3,
   BSD-3-Clause) restricted to the ``boat`` class. Output is CANDIDATES, never vessels: on the
   first OLEA sample (9 Dec 2026) all four detections were false positives (three icebergs at
   Palmer, a fuel tank at McMurdo). Until a polar fine-tune exists (labels from human review),
   candidates need a person to confirm them. People are never counted, stored or reported.
   If torch/torchvision are not installed the detection block says so.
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


def analyse(data: bytes, detect: bool = True) -> dict[str, Any]:
    image = load_image(data)
    result: dict[str, Any] = {"width": image.size[0], "height": image.size[1], "descriptors": descriptors(image)}
    result["detection"] = detect_vessels(image) if detect else {"status": "skipped"}
    return result


def thumbnail_jpeg(data: bytes, max_side: int = 480) -> bytes:
    image = load_image(data, max_side)
    buf = io.BytesIO()
    image.save(buf, "JPEG", quality=82, optimize=True)
    return buf.getvalue()
