"""Manifiesto SHA-256 y prueba de alteración. No equivale a firma digital."""
from pathlib import Path
import hashlib
import json
import sys
import tempfile

def record(root):
    files={}
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ValueError("No se permiten enlaces simbólicos")
        if path.is_file():
            with path.open("rb") as f:
                files[path.relative_to(root).as_posix()] = hashlib.file_digest(f,"sha256").hexdigest()
    return {"algoritmo":"SHA-256", "archivos":files}

if __name__=="__main__":
    if sys.argv[1:] == ["--demo"]:
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            p=root/"imagen_ficticia.txt"
            p.write_text("captura ficticia de control", encoding="utf-8")
            before=record(root)
            assert record(root)==before
            p.write_text("captura ficticia modificada", encoding="utf-8")
            assert record(root)!=before
            print("OK: manifiesto reproducible y cambio simulado detectado.")
    elif len(sys.argv)==2 and Path(sys.argv[1]).is_dir():
        print(json.dumps(record(Path(sys.argv[1])),indent=2,ensure_ascii=False))
    else:
        sys.exit("Uso: python evidencia.py --demo | python evidencia.py carpeta_capturas")
