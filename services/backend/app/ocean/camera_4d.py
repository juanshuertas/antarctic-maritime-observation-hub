"""4D Gaussian scenes from fixed public webcams.

A fixed camera sees no parallax, so its geometry cannot be reconstructed: relief here is the
relative depth estimated by Depth Anything V2 Small (Apache-2.0), one map per frame. It has no
metric scale and says nothing about what the camera does not see. The fourth dimension is real:
every keyframe is one published picture with its capture time and SHA-256.

One Gaussian per pixel of the working grid. ``lift`` is the reference; the web viewer
(apps/web/src/lib/living/camera4d.ts) applies the same equations.
"""
from __future__ import annotations

import base64
import io
import json
import math
import struct
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Callable

import numpy as np
from PIL import Image

FORMAT = "olea4d/1"
MODEL = "depth-anything/Depth-Anything-V2-Small-hf"
FOV_DEG = 40.0        # vertical, assumed: operators do not publish it
FAR = 12.0            # farthest / nearest distance shown, in arbitrary units
FRAME_WIDTH = 640
DEPTH_WIDTH = 480
MIN_HOURS = 5.0       # spacing of the published keyframes
KEEP_DAYS = 7
NOTE = ("Relieve estimado por un modelo a partir de una sola imagen: sin escala métrica ni parte de atrás. "
        "El tiempo y los colores son los de las fotos.")

Depth = Callable[[Image.Image], np.ndarray]


def depth_model(device: str | int = "cpu") -> Depth:
    """Relative disparity in 0-1 (1 = nearest, 0 = far away or sky)."""
    from transformers import pipeline

    pipe = pipeline("depth-estimation", model=MODEL, device=device)

    def estimate(image: Image.Image) -> np.ndarray:
        small = image.convert("RGB")
        small.thumbnail((960, 960))
        raw = pipe(small)["predicted_depth"].squeeze().float().cpu().numpy()
        raw = np.clip(raw, 0, None)
        return np.clip(raw / max(float(np.percentile(raw, 99.5)), 1e-6), 0, 1)

    return estimate


def webp(image: Image.Image, width: int, quality: int) -> bytes:
    size = (width, max(1, round(image.height * width / image.width)))
    out = io.BytesIO()
    image.resize(size, Image.Resampling.LANCZOS).save(out, "WEBP", quality=quality, method=6)
    return out.getvalue()


def depth_image(disparity: np.ndarray) -> Image.Image:
    return Image.fromarray(np.rint(np.clip(disparity, 0, 1) * 255).astype(np.uint8), "L")


def steady(maps: list[np.ndarray]) -> list[np.ndarray]:
    """Give every frame the scale of the median one, so the relief does not breathe over time."""
    reference = np.median(np.stack(maps), axis=0)
    fixed = []
    for m in maps:
        ok = (m > .05) & (reference > .05)
        k = float(np.median(reference[ok] / m[ok])) if ok.any() else 1.0
        fixed.append(np.clip(m * min(1.5, max(.67, k)), 0, 1))
    return fixed


def lift(rgb: np.ndarray, disparity: np.ndarray, fov_deg: float = FOV_DEG, far: float = FAR) -> dict[str, np.ndarray]:
    """One Gaussian per pixel: position, radius and colour (camera at the origin, looking to -z)."""
    h, w = disparity.shape
    if rgb.shape[:2] != (h, w):
        raise ValueError("colour and depth must share the grid")
    z = 1 / (disparity * (1 - 1 / far) + 1 / far)
    tan = math.tan(math.radians(fov_deg) / 2)
    v, u = np.mgrid[0:h, 0:w]
    x = ((u + .5) / w - .5) * 2 * tan * w / h * z
    y = (.5 - (v + .5) / h) * 2 * tan * z
    return {"xyz": np.stack([x, y, -z], -1).reshape(-1, 3).astype(np.float32),
            "radius": (z * 2 * tan / h * .65).reshape(-1).astype(np.float32),
            "rgb": rgb.reshape(-1, 3).astype(np.float32) / 255}


def render(splats: dict[str, np.ndarray], grid: tuple[int, int], yaw_deg: float, fov_deg: float = FOV_DEG) -> np.ndarray:
    """Quick preview of a slightly displaced view (painter's order, square splats). Unseen areas stay dark."""
    w, h = grid
    pivot = -float(np.median(splats["xyz"][:, 2]))
    a = math.radians(yaw_deg)
    x, y, z = splats["xyz"].T
    z = z + pivot
    view_x, view_z = x * math.cos(a) - z * math.sin(a), pivot - (x * math.sin(a) + z * math.cos(a))
    f = h / (2 * math.tan(math.radians(fov_deg) / 2)) / .9
    order = np.argsort(-view_z)
    order = order[view_z[order] > .05]
    u = np.rint(view_x[order] / view_z[order] * f + w / 2).astype(int)
    v = np.rint(h / 2 - y[order] / view_z[order] * f).astype(int)
    colour = np.rint(splats["rgb"][order] * 255).astype(np.uint8)
    out = np.zeros((h + 4, w + 4, 3), np.uint8)
    out[:] = (5, 11, 18)
    ok = (u >= 0) & (u < w) & (v >= 0) & (v < h)
    u, v, colour = u[ok], v[ok], colour[ok]
    # One write per splat covering 2x2 pixels; numpy keeps the last (nearest) value.
    flat = np.concatenate([((v + dy) * (w + 4) + u + dx)[:, None] for dy in (0, 1) for dx in (0, 1)], 1).reshape(-1)
    out.reshape(-1, 3)[flat] = np.repeat(colour, 4, axis=0)
    return out[:h, :w]


def ply(splats: dict[str, np.ndarray], comment: str) -> bytes:
    """Binary PLY with the attribute names of the original 3D Gaussian Splatting code."""
    names = ["x", "y", "z", "nx", "ny", "nz", "f_dc_0", "f_dc_1", "f_dc_2", "opacity", "scale_0", "scale_1",
             "scale_2", "rot_0", "rot_1", "rot_2", "rot_3"]
    n = len(splats["xyz"])
    head = "\n".join(["ply", "format binary_little_endian 1.0", "comment " + comment.replace("\n", " "),
                      f"element vertex {n}", *[f"property float {k}" for k in names], "end_header", ""])
    data = np.zeros((n, len(names)), "<f4")
    data[:, 0:3] = splats["xyz"] * [1, -1, -1]   # 3DGS viewers expect y down, z forward
    data[:, 6:9] = (splats["rgb"] - .5) / .28209479177
    data[:, 9] = math.log(.97 / .03)
    data[:, 10:13] = np.log(splats["radius"])[:, None]
    data[:, 13] = 1
    return head.encode() + data.tobytes()


def scene(meta: dict[str, Any], frames: list[dict[str, Any]]) -> dict[str, Any]:
    return {"format": FORMAT, **meta, "fov_deg": FOV_DEG, "far": FAR, "depth_model": MODEL + " (Apache-2.0)",
            "relief": "estimado", "note": NOTE, "frames": frames}


def data_url(data: bytes) -> str:
    return "data:image/webp;base64," + base64.b64encode(data).decode()


def bundle(meta: dict[str, Any], shots: list[dict[str, Any]], width: int, folder: Path) -> list[Path]:
    """Downloadable scene: one .olea4d.json for the OLEA map and one numbered PLY per keyframe.

    ``shots``: [{"image": PIL, "disparity": array, "t": iso, "sha256": hex}], in time order."""
    folder.mkdir(parents=True, exist_ok=True)
    maps = steady([s["disparity"] for s in shots]) if len(shots) > 1 else [s["disparity"] for s in shots]
    frames, files = [], []
    for i, (s, d) in enumerate(zip(shots, maps)):
        image: Image.Image = s["image"].convert("RGB")
        size = (width, round(image.height * width / image.width))
        small = np.asarray(image.resize(size, Image.Resampling.LANCZOS))
        grid = np.asarray(depth_image(d).resize(size, Image.Resampling.BILINEAR), dtype=np.float32) / 255
        path = folder / f"{meta['key']}_{i:04d}.ply"
        path.write_bytes(ply(lift(small, grid), f"OLEA {meta['name']} {s['t']} | {meta['credit']} | relieve estimado"))
        files.append(path)
        frames.append({"t": s["t"], "sha256": s["sha256"], "image": data_url(webp(image, max(width, 640), 80)),
                       "depth": data_url(webp(depth_image(d), width, 92))})
    path = folder / f"{meta['key']}.olea4d.json"
    path.write_text(json.dumps(scene(meta, frames), ensure_ascii=False))
    return [path, *files]


# ---------------------------------------------------------------- published keyframes (GitHub Actions)

def hours_between(a: str, b: str) -> float:
    p = [datetime.fromisoformat(t.replace("Z", "+00:00")) for t in (a, b)]
    return abs((p[1] - p[0]).total_seconds()) / 3600


def publish_frame(out: Path, meta: dict[str, Any], data: bytes, sha256: str, t: str, depth: Depth,
                  objects: list[dict[str, Any]] | None = None) -> bool:
    """Add one keyframe to ``out/4d/<key>/scene.json`` and drop those older than a week."""
    folder = out / "4d" / meta["key"]
    index = folder / "scene.json"
    frames = json.loads(index.read_text())["frames"] if index.exists() else []
    if frames and (frames[-1]["sha256"] == sha256 or hours_between(frames[-1]["t"], t) < MIN_HOURS):
        return False
    image = Image.open(io.BytesIO(data)).convert("RGB")
    disparity = depth(image)
    folder.mkdir(parents=True, exist_ok=True)
    stem = t.replace("-", "").replace(":", "")
    (folder / f"{stem}.webp").write_bytes(webp(image, FRAME_WIDTH, 70))
    (folder / f"{stem}_d.webp").write_bytes(webp(depth_image(disparity), DEPTH_WIDTH, 90))
    frames.append({"t": t, "sha256": sha256, "image": f"{stem}.webp", "depth": f"{stem}_d.webp",
                   **({} if objects is None else {"objects": objects})})
    cutoff = datetime.fromisoformat(t.replace("Z", "+00:00")) - timedelta(days=KEEP_DAYS)
    kept = [f for f in frames if datetime.fromisoformat(f["t"].replace("Z", "+00:00")) >= cutoff]
    names = {n for f in kept for n in (f["image"], f["depth"])}
    for old in folder.glob("*.webp"):
        if old.name not in names:
            old.unlink()
    index.write_text(json.dumps(scene(meta, kept), ensure_ascii=False, indent=1))
    return True


def label_frames(out: Path, detect: Callable[[Image.Image], dict[str, Any]], vocabulary: int = 0) -> int:
    """Recognise the published keyframes that have no boxes yet, or boxes from an older word list."""
    done = 0
    for index in sorted((out / "4d").glob("*/scene.json")):
        doc = json.loads(index.read_text())
        for f in doc["frames"]:
            if "objects" in f and f.get("vocabulary", 0) == vocabulary:
                continue
            found = detect(Image.open(index.parent / f["image"]).convert("RGB")).get("objects")
            if found is None:  # only the older detector is available: leave the frame for the next run
                return done
            f["objects"] = found
            if vocabulary:
                f["vocabulary"] = vocabulary
            done += 1
        index.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    return done


def read_ply_count(data: bytes) -> int:
    head, _, body = data.partition(b"end_header\n")
    n = int(head.split(b"element vertex ")[1].split(b"\n")[0])
    if len(body) != n * 17 * struct.calcsize("<f"):
        raise ValueError("truncated PLY")
    return n
