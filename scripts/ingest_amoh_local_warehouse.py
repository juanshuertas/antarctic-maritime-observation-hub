"""Hash the scientific warehouse locally and publish a compact topic inventory."""
import argparse
import hashlib
import json
import os
import re
from collections import Counter
from pathlib import Path

from organize_amoh_data import sha256

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public/data/science"


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = path.with_suffix(".tmp")
    pending.write_bytes(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
    pending.replace(path)


def ingest(root, manifest):
    counts = Counter()
    files = []
    errors = []
    def report(error):
        errors.append(str(error))
    for base, dirs, names in os.walk(root, onerror=report):
        dirs[:] = sorted(d for d in dirs if d not in {".git", ".private", "credentials"} and not (Path(base)/d).is_symlink())
        for name in sorted(names):
            path = Path(base)/name
            if path.is_symlink() or name.startswith(".env") or path == manifest:
                continue
            relative = path.relative_to(root)
            try:
                before = path.stat()
                digest = sha256(path)
                after = path.stat()
                if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                    raise OSError(f"Changed during hashing: {relative}")
                files.append([relative.as_posix(), after.st_size, digest])
                counts[relative.parts[0] if len(relative.parts) > 1 else "."] += 1
            except OSError as error:
                report(error)
    write_json(manifest, {"columns": ["path", "bytes", "sha256"], "files": files, "errors": errors})
    catalog = root / "external_sources/pangaea_antarctica_complete"
    topics = {}
    unique = set()
    for path in sorted((catalog/"by_topic").glob("dois_*.txt")):
        dois = set(re.findall(r"10\.1594/PANGAEA\.\d+", path.read_text(encoding="utf-8-sig"), re.I))
        unique.update(dois)
        topics[path.stem[5:].replace("_", " ").title()] = sorted(dois)
    write_json(PUBLIC/"warehouse_topics.json", {"files":len(files), "folders":dict(counts),
        "errors":len(errors), "manifest_sha256":sha256(manifest), "distinct_dois":len(unique), "topics":topics})
    print(f"{len(files)} files, {len(errors)} read errors, {len(unique)} topic DOIs")
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--root", type=Path, default=Path("C:/AMOH/data"))
    args.add_argument("--manifest", type=Path)
    options = args.parse_args()
    root = options.root.resolve(strict=True)
    ingest(root, options.manifest or root/"local_download_manifest.json")
