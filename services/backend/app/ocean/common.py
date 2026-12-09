"""Shared helpers for the OLEA ocean forecasting and monitoring jobs.

Everything here moves real upstream data: no function fabricates a value. A failed
download raises, and each job records the failure in its output instead of filling in.
"""
from __future__ import annotations

import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

USER_AGENT = "OLEA-ocean-forecast/1.0 (+https://github.com/juanshuertas/antarctic-maritime-observation-hub)"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def http_get(url: str, params: dict[str, Any] | None = None, *, timeout: int = 60,
             retries: int = 3, backoff: float = 4.0) -> bytes:
    """GET with a fixed User-Agent and bounded retries on transient errors."""
    if params:
        url = url + ("&" if "?" in url else "?") + urlencode(params, doseq=True)
    last: Exception | None = None
    for attempt in range(retries):
        try:
            with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=timeout) as response:
                return response.read()
        except HTTPError as exc:  # 4xx other than 429 will not fix itself
            last = exc
            if exc.code != 429 and exc.code < 500:
                break
        except (URLError, TimeoutError, ConnectionError) as exc:
            last = exc
        time.sleep(backoff * (attempt + 1))
    reason = f"HTTP {last.code}" if isinstance(last, HTTPError) else type(last).__name__
    raise RuntimeError(f"GET failed: {urlsplit(url).hostname} ({reason})") from None


def http_json(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> Any:
    return json.loads(http_get(url, params, **kwargs))


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_json(path: Path, payload: Any) -> str:
    """Write compact UTF-8 JSON (no NaN) and return its SHA-256."""
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    path.write_bytes(data)
    return sha256_bytes(data)


def cached_download(url: str, cache: Path | None, name: str, max_age_h: float, **kwargs: Any) -> bytes:
    """Download, reusing a cached copy younger than ``max_age_h`` hours when a cache is given."""
    if cache is not None:
        path = cache / name
        if path.is_file() and (time.time() - path.stat().st_mtime) < max_age_h * 3600:
            return path.read_bytes()
    data = http_get(url, **kwargs)
    if cache is not None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return data


def finite_or_none(value: float | None, digits: int = 3) -> float | None:
    if value is None:
        return None
    value = float(value)
    if value != value or value in (float("inf"), float("-inf")):
        return None
    return round(value, digits)
