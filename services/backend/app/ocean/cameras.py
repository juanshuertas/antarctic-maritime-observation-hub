"""Monitoring of public webcams at Antarctic stations and aboard ships.

Only cameras whose current-image URL was verified are listed. OLEA stores what it measures (see
``vision.py``), the image timestamp, its SHA-256 and links to the operator's page. Pictures:
usap.gov declares its webcam pages public domain and asks to credit NSF, so those cameras also
feed the 4D scenes (``camera_4d.py``). The Australian Antarctic Division only allows unaltered,
non-commercial copies: its pictures stay on its site. A camera that is offline or
seasonal is reported as such, never filled in.
"""
from __future__ import annotations

import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

from . import vision
from .common import http_get, iso, sha256_bytes

USAP_API = "https://www.usap.gov/components/webcams.cfc"
USAP_IMAGE = "https://www.usap.gov/videoclipsandmaps/SouthPoleWebcam/{file}"
AAD_PAGE = "https://www.antarctica.gov.au/antarctic-operations/webcams/{slug}/"
AAD_LICENCE = ("© Commonwealth of Australia: solo copias sin alterar y sin fines comerciales. OLEA guarda métricas, "
               "hora, SHA-256 y enlace; no la imagen ni una escena 4D.")
USAP_LICENCE = "Dominio público según los metadatos de la página de cámaras de usap.gov."
USAP_CREDIT = "U.S. National Science Foundation / U.S. Antarctic Program"
HISTORY_DAYS = 7
PERSISTENT_MIN_FRAMES = 4     # a box seen in this many earlier distinct frames is a fixed object
PERSISTENT_IOU = 0.5


@dataclass(frozen=True)
class Camera:
    key: str
    name: str
    operator: str
    kind: str                 # "station" | "ship"
    lat: float | None
    lon: float | None
    page: str
    resolver: str             # "aad_page" | "aad_video" | "usap"
    arg: str


CAMERAS = (
    Camera("aad_casey", "Estación Casey", "Australian Antarctic Division", "station", -66.2821, 110.5285,
           AAD_PAGE.format(slug="casey"), "aad_page", "casey"),
    Camera("aad_davis", "Estación Davis", "Australian Antarctic Division", "station", -68.5766, 77.9674,
           AAD_PAGE.format(slug="davis"), "aad_page", "davis"),
    Camera("aad_mawson", "Estación Mawson", "Australian Antarctic Division", "station", -67.6027, 62.8738,
           AAD_PAGE.format(slug="mawson"), "aad_page", "mawson"),
    Camera("aad_nuyina_forward", "RSV Nuyina · proa", "Australian Antarctic Division", "ship", None, None,
           AAD_PAGE.format(slug="rsv-nuyina"), "aad_video", "forward"),
    Camera("aad_nuyina_aft", "RSV Nuyina · popa", "Australian Antarctic Division", "ship", None, None,
           AAD_PAGE.format(slug="rsv-nuyina"), "aad_video", "aft"),
    Camera("usap_palmer", "Estación Palmer · bahía", "USAP / NSF", "station", -64.7743, -64.0538,
           "https://www.usap.gov/videoclipsandmaps/palwebcam.cfm", "usap", "Palmer/palmer"),
    Camera("usap_palmer_penguin", "Estación Palmer · pingüinera", "USAP / NSF", "station", -64.7743, -64.0538,
           "https://www.usap.gov/videoclipsandmaps/palwebcam.cfm", "usap", "Palmer/penguin"),
    Camera("usap_mcmurdo_arrival_heights", "McMurdo · Arrival Heights", "USAP / NSF", "station", -77.8463, 166.6682,
           "https://www.usap.gov/videoclipsandmaps/mcmwebcam.cfm", "usap", "McMurdo/arrivalHeights"),
    Camera("usap_mcmurdo_boresite", "McMurdo · Observation Hill", "USAP / NSF", "station", -77.8463, 166.6682,
           "https://www.usap.gov/videoclipsandmaps/mcmwebcam.cfm", "usap", "McMurdo/boreSite"),
    Camera("usap_mcmurdo_hut_point", "McMurdo · Hut Point y Royal Society Range", "USAP / NSF", "station", -77.8463, 166.6682,
           "https://www.usap.gov/videoclipsandmaps/mcmwebcam.cfm", "usap", "McMurdo/aimsCam"),
    Camera("usap_mcmurdo_pier", "McMurdo · muelle", "USAP / NSF", "station", -77.8463, 166.6682,
           "https://www.usap.gov/videoclipsandmaps/mcmwebcam.cfm", "usap", "McMurdo/mobileCam"),
    Camera("usap_southpole_aro", "Polo Sur · ARO", "USAP / NSF", "station", -90.0, 0.0,
           "https://www.usap.gov/videoclipsandmaps/spwebcam.cfm", "usap", "SouthPole/aro"),
)


def _aad_image(cam: Camera, getter) -> tuple[str, str | None]:
    html = getter(cam.page, timeout=40).decode("utf-8", "ignore")
    match = re.search(r"https://images\.antarctica\.gov\.au/webcams/%s/(\d{4})/(\d{2})/(\d{2})/[A-Z](\d{10})s\.jpg" % cam.arg, html)
    if not match:
        raise ValueError("no current image URL on the operator page")
    # The file name carries UTC (C2612090136 is stamped "12:36 pm AEDT" on the frame).
    stamp = datetime.strptime(match.group(4), "%y%m%d%H%M").replace(tzinfo=timezone.utc)
    return match.group(0), iso(stamp)


def _aad_video(cam: Camera, getter) -> tuple[str, str | None]:
    html = getter(cam.page, timeout=40).decode("utf-8", "ignore")
    match = re.search(r'src="(/site/assets/files/\d+/%s-\d+\.mp4\?nc=\d+)"' % cam.arg, html)
    if not match:
        raise ValueError("no current video clip on the operator page")
    return "https://www.antarctica.gov.au" + match.group(1), None


def _usap_image(cam: Camera, getter) -> tuple[str, str | None]:
    location, camera = cam.arg.split("/")
    reply = getter(USAP_API, {"method": "outputCurrentCamImage", "cameraLocation": location, "camera": camera},
                   timeout=40).decode("utf-8", "ignore").strip()
    parts = [p.strip() for p in reply.split(",")]
    if len(parts) < 2 or parts[1] != "Live" or parts[0].startswith("camera-offline"):
        raise LookupError(parts[2] if len(parts) > 2 else (parts[1] if len(parts) > 1 else "offline"))
    return USAP_IMAGE.format(file=parts[0]), None


def _frame_from_video(data: bytes) -> bytes:
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg not installed: video frames cannot be analysed here")
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp, "clip.mp4"), Path(tmp, "frame.jpg")
        src.write_bytes(data)
        # Time-lapse clip: the last second is the most recent view.
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-sseof", "-1", "-i", str(src), "-frames:v", "1", str(dst)],
                       check=True, timeout=60)
        return dst.read_bytes()


RESOLVERS: dict[str, Callable[..., tuple[str, str | None]]] = {
    "aad_page": _aad_image, "aad_video": _aad_video, "usap": _usap_image}


def check_camera(cam: Camera, now: datetime, previous: dict[str, Any] | None, detect: bool = True,
                 getter: Callable[..., bytes] = http_get, on_frame: Callable[..., None] | None = None) -> dict[str, Any]:
    entry: dict[str, Any] = {"key": cam.key, "name": cam.name, "operator": cam.operator, "kind": cam.kind,
                             "lat": cam.lat, "lon": cam.lon, "page": cam.page, "checked_utc": iso(now),
                             "licence": USAP_LICENCE if cam.resolver == "usap" else AAD_LICENCE, "stored_image": None}
    if cam.resolver == "usap":
        entry["credit"] = USAP_CREDIT
    try:
        url, image_time = RESOLVERS[cam.resolver](cam, getter)
        data = getter(url, timeout=60)
        digest = sha256_bytes(data)
        entry.update({"media_url": url, "sha256": digest, "image_time_utc": image_time, "bytes": len(data)})
        known = (previous or {}).get("analysis") or {}
        # A frame analysed with an older detector or word list is analysed again.
        if known and previous.get("sha256") == digest and (not detect or (known.get("detection") or {}).get("vocabulary") == vision.VOCABULARY):
            entry["analysis"] = previous["analysis"]
            entry["unchanged_since"] = previous.get("unchanged_since") or previous.get("checked_utc")
        else:
            frame = _frame_from_video(data) if cam.resolver == "aad_video" else data
            entry["analysis"] = vision.analyse(frame, detect=detect)
        entry["status"] = "live"
        stale = entry.get("unchanged_since")
        if on_frame and cam.resolver == "usap" and not stale:
            try:
                on_frame(cam, entry, data)
            except Exception as exc:  # the 4D scene is an extra: it never breaks the monitor
                entry["scene_4d_error"] = f"{type(exc).__name__}: {str(exc)[:160]}"
    except LookupError as exc:
        entry.update({"status": "offline", "reason": str(exc)[:200]})
    except Exception as exc:
        entry.update({"status": "unavailable", "reason": f"{type(exc).__name__}: {str(exc)[:200]}"})
    return entry


def iou(a: list[float], b: list[float]) -> float:
    x0, y0, x1, y1 = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, x1 - x0) * max(0.0, y1 - y0)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def flag_persistent(entry: dict[str, Any], rows: list[dict[str, Any]]) -> None:
    """Mark candidates that sit where earlier distinct frames already had one (grounded
    icebergs, tanks, buildings): a vessel comes and goes, a fixed object does not."""
    det = (entry.get("analysis") or {}).get("detection") or {}
    if det.get("status") != "ok":
        return
    frames: dict[str, list[list[float]]] = {}
    for r in rows:
        if r.get("sha256") and r.get("sha256") != entry.get("sha256"):
            frames[r["sha256"]] = r.get("boxes") or []
    for cand in det.get("vessel_candidates", []):
        seen = sum(any(iou(cand["box_rel"], b) >= PERSISTENT_IOU for b in boxes) for boxes in frames.values())
        cand["earlier_frames_same_place"] = seen
        cand["persistent_fixed_object"] = seen >= PERSISTENT_MIN_FRAMES
    det["frames_compared"] = len(frames)
    det["non_persistent_candidates"] = sum(not c["persistent_fixed_object"] for c in det.get("vessel_candidates", []))


def update_history(history: dict[str, list[dict[str, Any]]], entries: list[dict[str, Any]], now: datetime) -> dict[str, list]:
    cutoff = iso(now - timedelta(days=HISTORY_DAYS))
    for e in entries:
        rows = [r for r in history.get(e["key"], []) if r["t"] >= cutoff]
        a = e.get("analysis") or {}
        d = a.get("descriptors") or {}
        det = a.get("detection") or {}
        flag_persistent(e, rows)
        rows.append({"t": e["checked_utc"], "status": e["status"], "sha256": e.get("sha256"),
                     "brightness": d.get("brightness"), "haze": d.get("haze_index_dark_channel"),
                     "white": d.get("white_pixel_share"), "candidates": det.get("candidate_count"), "counts": det.get("counts"),
                     "boxes": [c["box_rel"] for c in det.get("vessel_candidates", [])]})
        history[e["key"]] = rows
    return history


def run(now: datetime, previous_product: dict[str, Any] | None, history: dict[str, list] | None,
        detect: bool = True, getter: Callable[..., bytes] = http_get,
        on_frame: Callable[..., None] | None = None) -> tuple[dict[str, Any], dict[str, list]]:
    prev = {c["key"]: c for c in (previous_product or {}).get("cameras", [])}
    entries = [check_camera(cam, now, prev.get(cam.key), detect, getter, on_frame) for cam in CAMERAS]
    product = {
        "product": "olea_camera_monitor", "generated_utc": iso(now), "kind": "observation_metrics",
        "method": {
            "descriptors": "brillo, contraste, nitidez (varianza del laplaciano), fracción de píxeles blancos, índice de bruma por canal oscuro",
            "detection": "OWLv2 base (Apache-2.0) con vocabulario abierto: pingüinos, focas, ballenas, aves, témpanos, "
                         "barcos, botes, aeronaves, vehículos y construcciones. Nunca personas. Son candidatos: falta comparar con conteos "
                         "humanos, y un animal tapado por otro no se cuenta. Un barco que reaparece en el mismo sitio en "
                         ">=4 fotogramas distintos se marca como objeto fijo.",
            "caveat": "Los descriptores miden la imagen, no la escena: 'blanco' puede ser nieve, hielo, nube o niebla.",
        },
        "cameras": entries,
    }
    return product, update_history(history or {}, entries, now)
