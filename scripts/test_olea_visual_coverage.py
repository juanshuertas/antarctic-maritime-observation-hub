"""Validate OLEA public evidence semantics and generated asset checksum."""
import hashlib
import json
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCIENCE = ROOT / "apps/web/public/data/science"

class VisualCoverageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = (SCIENCE / "olea_visual_coverage.geojson").read_bytes()
        cls.features = json.loads(cls.raw)["features"]
        cls.props = {f["properties"]["id"]:f["properties"] for f in cls.features}

    def test_counts(self):
        self.assertEqual(len(self.features), len(self.props))
        self.assertEqual(Counter(p["kind"] for p in self.props.values()),
                         {"catalogo":114,"logistica":3,"piloto":1})
        states=Counter(p["review_status"] for p in self.props.values() if p["kind"]=="catalogo")
        self.assertEqual(states, {"enlace_candidato":28, "etiqueta_reconocida":2,
                                  "evidencia_pendiente":1, "sin_enlace":52, "apoyo":31})

    def test_no_false_georef_or_ml_claims(self):
        for p in self.props.values():
            if p["kind"]=="catalogo":
                self.assertIn("no coordenada de captura", p["description"])
                self.assertEqual(p["ml_admitted_count"],0)
        self.assertEqual(self.props["comnap-86"]["visual_reviewed_count"],2)
        self.assertEqual(self.props["comnap-91"]["visual_reviewed_count"],0)
        self.assertIn("Bigourdan", self.props["comnap-91"]["description"])
        self.assertEqual(self.props["comnap-10"]["review_status"],"etiqueta_reconocida")
        self.assertEqual(self.props["comnap-47"]["review_status"],"etiqueta_reconocida")
        self.assertNotIn(b"facebook.com/photo",self.raw)

    def test_pilot_and_assets_manifest(self):
        pilot=self.props["pilot-limnopolar-ll-cam2"]
        self.assertIn("No se despliega",pilot["description"])
        self.assertIn("12.50",pilot["description"])
        self.assertIn("9.85",pilot["description"])
        entry=json.loads((SCIENCE/"scientific_products.json").read_text())["olea_visual_coverage.geojson"]
        self.assertEqual(entry["bytes"],len(self.raw))
        self.assertEqual(entry["sha256"],hashlib.sha256(self.raw).hexdigest())

if __name__=="__main__":
    unittest.main()
