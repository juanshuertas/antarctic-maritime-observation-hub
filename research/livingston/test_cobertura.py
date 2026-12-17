"""Pruebas sin red. Solo identificadores de adquisición, sin observaciones de buques."""

import json
import re
import unittest
from xml.etree import ElementTree
from datetime import date
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import catalogos
import cobertura
import escenas


# Proyección a sceneName y Name de las consultas del 20261217T213008063802Z.
EW = "S1A_EW_GRDM_1SSH_20231107T080923_20231107T081023_051108_0629D9_52A5"
COG = "S1A_EW_GRDM_1SSH_20231107T080923_20231107T081023_051108_0629D9_8A14_COG.SAFE"
IW = "S1A_IW_GRDH_1SSH_20240328T082619_20240328T082648_053179_06717E_A8A3"
MARZO = "S1A_IW_GRDH_1SSH_20250330T081757_20250330T081822_058531_073E17_635B"
S1C = "S1C_IW_GRDH_1SSH_20250329T082442_20250329T082507_001653_002B1C_D485.SAFE"
# Control externo de modo, CDSE Products(82a995f2-3725-4ac5-8c04-cb990064b941).
DV = "S1A_IW_GRDH_1SDV_20231101T001646_20231101T001716_051016_0626BF_3144.SAFE"
DATOS = {
    ("desarrollo", "ASF"): [{"properties": {"sceneName": EW}}],
    ("desarrollo", "CDSE"): [{"Name": EW + ".SAFE"}, {"Name": COG}, {"Name": IW + ".SAFE"}],
    ("reserva", "ASF"): [{"properties": {"sceneName": MARZO}}],
    ("reserva", "CDSE"): [{"Name": MARZO + ".SAFE"}, {"Name": S1C}],
}


class Cobertura(unittest.TestCase):
    def test_descarga_repeticion_y_alteracion(self):
        config = json.loads(catalogos.CONFIG.read_bytes())
        respuestas = {}
        for periodo, fuente, url in catalogos.consultas(config):
            campo = "features" if fuente == "ASF" else "value"
            respuestas[url] = BytesIO(json.dumps({campo: DATOS[periodo, fuente]}).encode())
            respuestas[url].status = 200
        with TemporaryDirectory() as tmp, patch("catalogos.urlopen") as abrir:
            abrir.side_effect = lambda url, timeout: respuestas[url]
            carpeta, _, manifiesto, datos = catalogos.obtener(Path(tmp))
            self.assertEqual(datos, DATOS)
            self.assertEqual(len(manifiesto["fuentes"]), 4)
            self.assertEqual(catalogos.obtener(Path(tmp), carpeta.name)[3], datos)
            informe = cobertura.ejecutar(Path(tmp), carpeta.name)
            html = informe.read_text(encoding="utf-8")
            for source in manifiesto["fuentes"].values():
                self.assertIn(source["sha256"], html)
            for name in list(manifiesto["fuentes"]) + ["diagnostico.json", "estudio.json", "manifiesto.json"]:
                self.assertIn(f'href="{name}"', html)
            for link in re.findall(r'(?:href|src)="([^"]+)"', html):
                if not link.startswith(("https://", "#")):
                    self.assertTrue((carpeta / link).is_file(), link)
            ElementTree.parse(carpeta / "semanas.svg")
            self.assertEqual(informe.read_bytes(), cobertura.ejecutar(Path(tmp), carpeta.name).read_bytes())
            self.assertEqual(abrir.call_count, 4)
            original = (carpeta / "manifiesto.json").read_bytes()
            manifiesto["fuentes"]["extra"] = {}
            catalogos.guardar_json(carpeta / "manifiesto.json", manifiesto)
            with self.assertRaisesRegex(ValueError, "manifiesto"):
                cobertura.ejecutar(Path(tmp), carpeta.name)
            (carpeta / "manifiesto.json").write_bytes(original)
            with (carpeta / "desarrollo-ASF.json").open("ab") as archivo:
                archivo.write(b"\n")
            with self.assertRaisesRegex(ValueError, "desarrollo-ASF"):
                catalogos.obtener(Path(tmp), carpeta.name)

    def test_error_o_respuesta_incompleta_no_son_ceros(self):
        config = json.loads(catalogos.CONFIG.read_bytes())
        _, _, url = next(catalogos.consultas(config))
        with patch("catalogos.urlopen") as abrir:
            abrir.return_value.__enter__.return_value.status = 503
            with self.assertRaisesRegex(ValueError, "503"):
                catalogos.descargar(url)
        with self.assertRaises(ValueError):
            catalogos.registros("ASF", b'{"features":[]}')
        with patch.dict(catalogos.LIMITES, CDSE=1), self.assertRaises(ValueError):
            catalogos.registros("CDSE", json.dumps({"value": [{"Name": COG}]}))

    def test_intervalo_semiabierto_y_cog(self):
        filas = DATOS["desarrollo", "CDSE"]
        seleccion = escenas.inventario(filas, "CDSE", date(2023, 11, 7), date(2024, 3, 28))
        self.assertEqual(seleccion, {escenas.clave(EW)})
        self.assertEqual(escenas.clave(EW), escenas.clave(COG))
        with self.assertRaises(ValueError):
            escenas.clave(EW[:-1])

    def test_modo_y_polarizacion(self):
        self.assertTrue(escenas.seleccion_historica(escenas.clave(DV)))
        self.assertFalse(escenas.seleccion_historica(escenas.clave(IW)))
        self.assertFalse(escenas.seleccion_historica(escenas.clave(EW)))
        control = escenas.comparar(set(), {escenas.clave(DV)}, date(2023, 11, 1), date(2023, 11, 2), 7)
        self.assertEqual(control["semanas"][0]["iw_dv"], 1)
        self.assertIsNone(control["cobertura_util_sar"])
        self.assertIsNone(control["solapamiento_ais_sar"])

    def test_escenas_unicas_bloques_parciales_y_limite_cientifico(self):
        informe = escenas.diagnostico(json.loads(catalogos.CONFIG.read_bytes()), DATOS)
        self.assertIs(informe["comparacion_habilitada"], False)
        for periodo, inicio, fin in (("desarrollo", "2024-03-27", "2024-04-01"),
                                     ("reserva", "2025-03-28", "2025-04-01")):
            resumen = informe["veranos"][periodo]
            self.assertEqual(resumen["ambos_catalogos"], 1)
            self.assertEqual(resumen["escenas"], 2)
            self.assertEqual(resumen["iw_dv"], 0)
            bloques = resumen["semanas"]
            self.assertEqual(len(bloques), 22)
            self.assertEqual(sum(b["escenas"] for b in bloques), 2)
            self.assertEqual((bloques[-1]["inicio"], bloques[-1]["fin_exclusivo"]), (inicio, fin))
            for campo in ("recepcion_ais", "cobertura_util_sar", "solapamiento_ais_sar"):
                self.assertIsNone(resumen[campo])
