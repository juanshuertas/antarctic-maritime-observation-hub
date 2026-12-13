"""Offline regression checks for visual evidence admission."""
import csv
import json
import runpy
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
EXPORT = ROOT / ".agents/skills/olea-visual-ml/scripts/export_ml.py"
PILOT = ROOT / "docs/olea-visual-ml/piloto-camara-satelite"


class VisualIntegrityTests(unittest.TestCase):
    def test_revocation_blocks_export_in_either_order(self):
        exporter = runpy.run_path(str(EXPORT))
        fields = exporter["REQUIRED"]
        with TemporaryDirectory() as folder:
            source = Path(folder) / "audit.csv"
            output = Path(folder) / "output.csv"
            approved = dict.fromkeys(fields, "test")
            approved.update(revision_visual="aprobada", permiso_ml="verificado",
                            fecha_observacion="2025-02-03", archivo_local=source.name)
            revoked = dict(approved, permiso_ml="revocado")
            for rows in ([approved, revoked], [revoked, approved]):
                with source.open("w", newline="") as stream:
                    writer = csv.DictWriter(stream, fieldnames=fields)
                    writer.writeheader()
                    writer.writerows(rows)
                self.assertTrue(exporter["eligible"](approved, source.parent))
                with patch.object(sys, "argv", [str(EXPORT), str(source), str(output)]):
                    with self.assertRaises(SystemExit) as error:
                        exporter["main"]()
                self.assertEqual(error.exception.code, 2)
                self.assertFalse(output.exists())

    def test_wrong_cached_frame_is_rejected(self):
        frame = runpy.run_path(str(PILOT / "extraer.py"))["frame"]
        ref = json.loads((PILOT / "frames_manifest.json").read_text())[0]
        with TemporaryDirectory() as folder:
            (Path(folder) / ref["file"]).write_bytes(b"")
            with patch.dict(frame.__globals__, ROOT=Path(folder)):
                with self.assertRaisesRegex(ValueError, "SHA-256"):
                    frame((None, None, ref))
