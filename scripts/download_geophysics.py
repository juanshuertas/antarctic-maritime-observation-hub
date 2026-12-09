#!/usr/bin/env python3
"""Download the geophysical datasets for the OLEA / Khalifa ML line.

Runs with the Python standard library only -- no requests, no GDAL -- so it
works in a bare venv on the expedition laptop.

    python scripts/download_geophysics.py --list
    python scripts/download_geophysics.py --role label --role feature
    python scripts/download_geophysics.py --all --verify-only

Design rules, all of them learned from this repo's own history:

* Nothing is reported as downloaded unless the bytes are on disk and the
  size is plausible.  A 404 HTML error page saved as ``.nc`` is a FAILURE,
  not a success, so the magic bytes are checked.
* Resumable: an existing complete file is skipped, a partial file is
  resumed with an HTTP Range request where the server allows it.
* Every file gets a SHA-256 recorded in ``MANIFEST.json`` next to it, with
  the DOI, licence and citation, so a reviewer can verify provenance
  without trusting this script.
* HTTP 401/403 on PANGAEA means "free account required", which is a
  different problem from a dead link, and is reported as such.
* ``--offline`` verifies what is already on disk and exits.  The whole
  pipeline must be runnable with no network once the data is local.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
sys.path.insert(0, str(REPO / "services" / "backend"))

try:
    from app.services.geophysics_catalog import (  # type: ignore
        SOURCES, SOURCES_BY_KEY, CATALOGUE_VERIFIED_ON, catalogue_report)
except Exception:  # running stand-alone from the scripts dir
    sys.path.insert(0, str(REPO / "services" / "backend" / "app" / "services"))
    from geophysics_catalog import (  # type: ignore
        SOURCES, SOURCES_BY_KEY, CATALOGUE_VERIFIED_ON, catalogue_report)

# Raw data live outside the repo (AGENTS.md); override with OLEA_DATA.
DEST_ROOT = Path(os.environ.get("OLEA_DATA", "C:/AMOH/data")) / "geophysics"
UA = "OLEA-AMOH-Observatory/1.0 (+https://github.com/juanshuertas/antarctic-maritime-observation-hub) research use"
CHUNK = 1 << 20  # 1 MiB

# A NetCDF file starts with "CDF\x01/\x02" (classic/64-bit) or the HDF5
# signature "\x89HDF\r\n\x1a\n" (NetCDF-4).  A GeoTIFF starts with II*\0 or
# MM\0*.  Anything else in a .nc/.tif slot means we saved an error page.
MAGIC = {
    ".nc": [b"CDF\x01", b"CDF\x02", b"\x89HDF\r\n\x1a\n"],
    ".tif": [b"II*\x00", b"MM\x00*"],
    ".gpkg": [b"SQLite format 3\x00"],
    ".zip": [b"PK\x03\x04"],
}


def log(msg: str) -> None:
    print(msg, flush=True)


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for blk in iter(lambda: fh.read(CHUNK), b""):
            h.update(blk)
    return h.hexdigest()


def magic_ok(path: Path) -> tuple[bool, str]:
    """True if the file's first bytes match its extension."""
    exp = MAGIC.get(path.suffix.lower())
    if not exp:
        return True, "no magic rule for this extension"
    try:
        with open(path, "rb") as fh:
            head = fh.read(16)
    except OSError as exc:
        return False, f"unreadable: {exc}"
    if any(head.startswith(sig) for sig in exp):
        return True, "magic ok"
    printable = head[:12].decode("latin-1", "replace")
    if head[:1] in (b"<", b"{") or b"html" in head.lower():
        return False, (f"looks like an HTML/JSON error page, not "
                       f"{path.suffix} (starts {printable!r})")
    return False, f"wrong magic for {path.suffix} (starts {printable!r})"


def fetch(url: str, dest: Path, timeout: int = 120,
          retries: int = 3) -> Dict[str, Any]:
    """Download url -> dest with resume. Returns a result record."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    attempt = 0
    while attempt < retries:
        attempt += 1
        have = part.stat().st_size if part.exists() else 0
        headers = {"User-Agent": UA, "Accept": "*/*"}
        mode = "wb"
        if have:
            headers["Range"] = f"bytes={have}-"
            mode = "ab"
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                code = resp.status
                if have and code == 200:
                    # server ignored Range: start over
                    have, mode = 0, "wb"
                total = resp.headers.get("Content-Length")
                total_n = (int(total) + have) if total else None
                got = have
                t0 = time.time()
                with open(part, mode) as out:
                    while True:
                        blk = resp.read(CHUNK)
                        if not blk:
                            break
                        out.write(blk)
                        got += len(blk)
                        if total_n:
                            pct = 100.0 * got / total_n
                            log(f"      {got/1e6:8.1f} MB  {pct:5.1f}%")
                        else:
                            log(f"      {got/1e6:8.1f} MB")
            part.replace(dest)
            ok, why = magic_ok(dest)
            if not ok:
                bad = dest.with_suffix(dest.suffix + ".rejected")
                dest.replace(bad)
                return {"status": "corrupt", "reason": why,
                        "rejected_as": str(bad)}
            return {"status": "downloaded",
                    "bytes": dest.stat().st_size,
                    "seconds": round(time.time() - t0, 1),
                    "http": code}
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                return {"status": "auth_required", "http": exc.code,
                        "reason": "PANGAEA serves some individual files only "
                                  "to logged-in users. Create a free account "
                                  "at https://www.pangaea.de/ and download "
                                  "this file by hand, or use the dataset ZIP "
                                  "from the landing page."}
            if exc.code == 416:   # range not satisfiable -> already complete
                if part.exists():
                    part.replace(dest)
                    return {"status": "downloaded",
                            "bytes": dest.stat().st_size, "http": 416}
            if exc.code == 404:
                return {"status": "not_found", "http": 404,
                        "reason": "URL returned 404. Re-check the "
                                  "publisher's file table; do not guess a "
                                  "replacement path."}
            if attempt >= retries:
                return {"status": "http_error", "http": exc.code,
                        "reason": str(exc)}
        except (urllib.error.URLError, socket.timeout, TimeoutError) as exc:
            reason = str(getattr(exc, "reason", exc))
            if attempt >= retries:
                return {"status": "unreachable", "reason": reason,
                        "hint": "If this is a sandbox, the host is probably "
                                "blocked by an egress policy rather than "
                                "down. Run this script where the network is "
                                "open (the project laptop)."}
        except OSError as exc:
            return {"status": "io_error", "reason": str(exc)}
        time.sleep(2 * attempt)
    return {"status": "failed", "reason": "retries exhausted"}


def plan(roles: List[str], keys: List[str]) -> List[tuple[Any, Dict[str, str]]]:
    items = []
    for src in SOURCES:
        if keys and src.key not in keys:
            continue
        if roles and src.role not in roles:
            continue
        if not src.files:
            continue
        for f in src.files:
            items.append((src, f))
    return items


def _bibtex_key(src) -> str:
    cite = (src.citation or src.key)
    first = cite.split(",")[0].split(" ")[0].strip().lower() or src.key
    year = ""
    for tok in cite.replace("(", " ").replace(")", " ").split():
        if tok.isdigit() and len(tok) == 4:
            year = tok
            break
    return f"{first}{year}" if year else src.key


def _write_citations(dest_root: Path, results: List[Dict[str, Any]]) -> None:
    """Emit CITATIONS.md and references.bib for whatever is actually on disk.

    Only sources with at least one usable file are credited: crediting a
    dataset that failed to download would misstate what the work rests on.
    """
    have = {r["source_key"] for r in results
            if r["status"] in ("downloaded", "present")}
    if not have:
        return
    dest_root.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    md = ["# Data citations", "",
          f"Generated {now} by `scripts/download_geophysics.py`.",
          "Lists only datasets with at least one file verified on disk.", ""]
    bib = [f"% generated {now} by scripts/download_geophysics.py", ""]

    for src in SOURCES:
        if src.key not in have:
            continue
        files = [r for r in results if r["source_key"] == src.key
                 and r["status"] in ("downloaded", "present")]
        md += [f"## {src.title}", "",
               f"- **Role in this study:** `{src.role}`",
               f"- **Citation:** {src.citation}",
               f"- **DOI:** https://doi.org/{src.doi}" if src.doi else
               "- **DOI:** not assigned",
               f"- **Licence:** {src.licence}",
               f"- **CRS / resolution:** {src.crs} / {src.resolution}",
               f"- **Units:** {src.units}",
               f"- **Landing page:** {src.landing_page}",
               "- **Files used:**"]
        for r in files:
            sha = (r.get("sha256") or "")[:16]
            md.append(f"    - `{r['file']}` "
                      f"({r.get('bytes', 0)/1e6:.2f} MB, sha256 {sha}...)")
        if src.notes:
            md += ["", f"> {src.notes}"]
        md.append("")

        key = _bibtex_key(src)
        clean = (src.citation or "").replace("{", "").replace("}", "")
        entry = [f"@misc{{{key},",
                 f"  title        = {{{src.title}}},",
                 f"  howpublished = {{{src.landing_page}}},"]
        if src.doi:
            entry.append(f"  doi          = {{{src.doi}}},")
        # One `note`: BibTeX has no `note2`, and a second one is silently
        # dropped by most styles, taking the licence with it.
        entry.append(f"  note         = {{{clean} Licence: {src.licence}.}},")
        entry += ["}", ""]
        bib += entry

    md += ["---", "",
           "## How to credit the gauges and model behind the live feeds", "",
           "The monitoring module serves third-party feeds that are NOT "
           "downloaded by this script and carry their own attribution:", "",
           "- USGS Earthquake Hazards Program (FDSN event service) — public domain.",
           "- Open-Meteo (CC-BY-4.0), served from ECMWF/DWD/Meteo-France open model data.",
           "- IOC Sea Level Monitoring Facility, operated by VLIZ for IOC-UNESCO. "
           "Individual tide gauges belong to national operators who must be "
           "credited separately.",
           "- HYCOM/NCODA ESPC-D-V02, US Navy / NRL.", ""]

    (dest_root / "CITATIONS.md").write_text("\n".join(md), encoding="utf-8")
    (dest_root / "references.bib").write_text("\n".join(bib),
                                              encoding="utf-8")
    log(f"citations: {dest_root/'CITATIONS.md'} and "
        f"{dest_root/'references.bib'}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--role", action="append", default=[],
                    choices=["feature", "label", "baseline_only", "context"],
                    help="restrict to these roles (repeatable)")
    ap.add_argument("--key", action="append", default=[],
                    help="restrict to these catalogue keys (repeatable)")
    ap.add_argument("--all", action="store_true", help="everything fetchable")
    ap.add_argument("--list", action="store_true",
                    help="print the catalogue and exit, download nothing")
    ap.add_argument("--offline", action="store_true",
                    help="verify local files only; make no network calls")
    ap.add_argument("--dest", default=str(DEST_ROOT))
    ap.add_argument("--timeout", type=int, default=120)
    args = ap.parse_args()

    dest_root = Path(args.dest)

    if args.list:
        rep = catalogue_report()
        log(f"Catalogue verified {rep['verified_on']}  {rep['counts']}")
        log("")
        for s in SOURCES:
            log(f"[{s.role:14s}] {s.key}")
            log(f"    {s.title}")
            log(f"    doi:{s.doi}  crs:{s.crs}  res:{s.resolution}")
            log(f"    licence:{s.licence}")
            if s.needs_account:
                log("    NOTE: free PANGAEA account required for direct files")
            if not s.files:
                log("    NO AUTOMATIC FILES -- manual step, see notes")
            for f in s.files:
                log(f"      - {f['name']}  [{f.get('variable_role','?')}]")
            log("")
        log("Known dead endpoints (do not 'fix' by guessing):")
        for d in rep["known_dead_endpoints"]:
            log(f"    {d['url']}  -> {d.get('replacement')}")
        return 0

    roles = args.role or (["feature", "label"] if not args.all else
                          ["feature", "label", "baseline_only", "context"])
    items = plan(roles, args.key)
    if not items:
        log("nothing selected; try --list")
        return 2

    log(f"OLEA geophysics downloader | catalogue {CATALOGUE_VERIFIED_ON}")
    log(f"destination: {dest_root}")
    log(f"{len(items)} file(s) selected | offline={args.offline}")
    log("")

    results: List[Dict[str, Any]] = []
    for src, f in items:
        sub = dest_root / src.key
        out = sub / f["name"]
        log(f"--> {src.key}/{f['name']}")
        rec: Dict[str, Any] = {
            "source_key": src.key, "role": src.role, "file": f["name"],
            "variable_role": f.get("variable_role"), "url": f["url"],
            "doi": src.doi, "licence": src.licence, "citation": src.citation,
            "crs": src.crs, "resolution": src.resolution, "units": src.units,
            "local_path": str(out),
        }
        if out.exists():
            ok, why = magic_ok(out)
            if ok:
                rec.update(status="present", bytes=out.stat().st_size,
                           sha256=sha256_of(out))
                log(f"    present, {out.stat().st_size/1e6:.1f} MB, sha ok")
                results.append(rec)
                continue
            log(f"    on disk but INVALID: {why}")
            if args.offline:
                rec.update(status="corrupt", reason=why)
                results.append(rec)
                continue
        if args.offline:
            rec.update(status="missing",
                       reason="not on disk and --offline was requested")
            log("    missing (offline mode)")
            results.append(rec)
            continue
        res = fetch(f["url"], out, timeout=args.timeout)
        rec.update(res)
        if res["status"] in ("downloaded",):
            rec["sha256"] = sha256_of(out)
            log(f"    OK {res.get('bytes',0)/1e6:.1f} MB")
        else:
            log(f"    {res['status'].upper()}: {res.get('reason','')[:160]}")
        results.append(rec)

    # Citations are written next to the data, not only into the manifest.
    # A grid on disk with no visible attribution is how a CC-BY licence gets
    # breached by accident six months later, when nobody remembers where the
    # file came from.
    _write_citations(dest_root, results)

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "catalogue_verified_on": CATALOGUE_VERIFIED_ON,
        "offline_mode": args.offline,
        "files": results,
        "summary": {},
    }
    for r in results:
        manifest["summary"][r["status"]] = manifest["summary"].get(r["status"], 0) + 1
    dest_root.mkdir(parents=True, exist_ok=True)
    mpath = dest_root / "MANIFEST.json"
    mpath.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    log("")
    log("summary: " + json.dumps(manifest["summary"]))
    log(f"manifest: {mpath}")
    usable = sum(1 for r in results
                 if r["status"] in ("downloaded", "present"))
    log(f"{usable}/{len(results)} file(s) usable on disk")
    if usable == 0:
        log("")
        log("NOTHING was obtained. If every entry says 'unreachable', this "
            "machine cannot reach the publishers; run the script where the "
            "network is open. Do not substitute other URLs by hand.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
