"""Oceanopolítica y geopolítica: las cifras de referencia que usa la revista de ese tema.

No hay descarga automática: son cifras publicadas por fuentes primarias o por boletines que siguen las
negociaciones (IISD/ENB), copiadas a mano con su fuente, su enlace y la fecha en que se leyeron. Si una cifra
cambia, se corrige aquí, se vuelve a correr el script y la revista cambia sola.

Escribe ``apps/web/public/data/science/ocean_geopolitics.json`` y su huella en ``scientific_products.json``.

  python scripts/build_ocean_geopolitics.py
"""
import hashlib
import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SCI = REPO / "apps/web/public/data/science"
PRODUCTS = SCI / "scientific_products.json"
READ = "2027-01-01"

ENB_COP1 = "https://enb.iisd.org/marine-biodiversity-beyond-national-jurisdiction-bbnj-cop1"
IISD_BBNJ = "https://sdg.iisd.org/news/bbnj-agreement-enters-into-force/"
SILLA = "https://www.lasillavacia.com/silla-amazonia/amazonia-en-breve/arranca-tratado-para-proteger-vida-en-alta-mar-sin-colombia/"
ENB_ISA = "https://enb.iisd.org/international-seabed-authority-isa-council-31-2-summary"
ISA_32 = "https://isa.org.jm/sessions/32nd-session-2027/"
EIA = "https://www.eia.gov/international/content/analysis/special_topics/World_Oil_Transit_Chokepoints"
TG = "https://resources.telegeography.com/2026-submarine-cable-map"
CANCILLERIA = "https://www.cancilleria.gov.co/sites/default/files/Dossier_Asuntos%20OceanicoS.pdf"
ICJ_124 = "https://www.icj-cij.org/en/case/124"
ICJ_155 = "https://api.icj-cij.org/sites/default/files/case-related/155/155-20220421-jud-01-00-en.pdf"
ICJ_154 = "https://www.icj-cij.org/en/case/154"
ENB_ICJ = "https://enb.iisd.org/international-court-justice-advisory-opinion-climate-change-briefing-note"
EPB = "https://www.europeanpolarboard.org/events/antarctic-treaty-consultative-meeting/"
UNOC = "https://www.koreajoongangdaily.com/korea/un-resolution-adopted-to-designate-korea-chile-as-cohosts-of-2028-un-ocean-conference/11957536"


def main() -> None:
    doc = {
        "kind": "referencia",
        "retrieved": READ,
        "note": "Cifras publicadas, copiadas con su fuente. No son datos en vivo: cada bloque dice cuándo se leyó.",
        "bbnj": {
            "parties": 137, "parties_at_force": 83, "signatories_at_force": 145, "in_force": "2026-01-17",
            "cop1": ["2027-01-11", "2027-01-22"], "cop1_place": "Nueva York",
            "seat_bids": ["Xiamen (China)", "Valparaíso y Bruselas (Chile y Bélgica)"],
            "colombia_signed": "2023-09", "colombia_checked": "2026-01-19",
            "source": "Earth Negotiations Bulletin (IISD), COP1 del Acuerdo BBNJ; IISD SDG Knowledge Hub; La Silla Vacía",
            "url": ENB_COP1, "urls": [ENB_COP1, IISD_BBNJ, SILLA],
        },
        "isa": {
            "moratorium": 46, "as_of": "2026-07-31", "code_adopted": False,
            "sessions": [["2027-03-08", "2027-03-19", "Consejo, primera parte"], ["2027-07-12", "2027-07-23", "Consejo, segunda parte"], ["2027-07-26", "2027-07-30", "Asamblea"]],
            "source": "Earth Negotiations Bulletin (IISD), Consejo de la ISA, 31.º periodo, parte II; ISA, 32.º periodo",
            "url": ENB_ISA, "urls": [ENB_ISA, ISA_32],
        },
        "chokepoints": {
            "period": "primer semestre de 2025", "unit": "millones de barriles diarios",
            "rows": [["Estrecho de Malaca", 23.2], ["Estrecho de Ormuz", 20.9], ["Cabo de Buena Esperanza", 9.1], ["Canal de Suez y oleoducto SUMED", 4.9], ["Estrechos daneses", 4.9], ["Bab el-Mandeb", 4.2], ["Dardanelos", 3.7], ["Bósforo", 3.3], ["Canal de Panamá", 2.3]],
            "notes": {"Canal de Panamá": "año fiscal 2025", "Cabo de Buena Esperanza": "ruta alterna, no es un paso estrecho"},
            "maritime_total": 79.8, "malacca_share": 29, "hormuz_share_of_consumption": 20,
            "source": "EIA de Estados Unidos, World Oil Transit Chokepoints, actualizado el 3 de marzo de 2026", "url": EIA,
        },
        "cables": {"systems": 694, "landing_stations": 1893, "year": 2026, "source": "TeleGeography, mapa de cables submarinos 2026", "url": TG},
        "colombia": {
            "total_km2": 2070408, "sea_km2": 928660, "caribbean_km2": 589560, "pacific_km2": 339100, "land_km2": 1141748, "sea_share": 44.86, "coast_km": 4171,
            "unclos": "firmó en 1982, no ha ratificado",
            "source": "Cancillería de Colombia, dossier de asuntos oceánicos", "url": CANCILLERIA,
        },
        "icj": [
            {"year": "2012", "es": "En noviembre, la Corte reconoce los cayos de San Andrés a Colombia y traza una frontera que da a Nicaragua mar al oriente del meridiano 82.", "url": ICJ_124},
            {"year": "2012", "es": "Ese mismo mes, Colombia denuncia el Pacto de Bogotá, que le daba competencia a la Corte.", "url": ICJ_124},
            {"year": "2022", "es": "En abril, la Corte dice que Colombia violó derechos de Nicaragua en su zona económica y debe ajustar su zona contigua integral.", "url": ICJ_155},
            {"year": "2023", "es": "En julio, por 13 votos contra 4, niega a Nicaragua plataforma extendida dentro de las 200 millas de la costa colombiana.", "url": ICJ_154},
        ],
        "climate_opinion": {
            "date": "2025-07-23", "unanimous": True,
            "points": ["Las emisiones de gases de efecto invernadero pueden ser contaminación marina bajo la CONVEMAR.", "Las líneas de base ya fijadas no hay que moverlas cuando sube el mar.", "Un Estado no deja de existir necesariamente si el mar le quita territorio."],
            "source": "Earth Negotiations Bulletin (IISD), opinión consultiva de la CIJ sobre cambio climático", "url": ENB_ICJ,
        },
        "agenda": [
            {"when": "11 al 22 ene", "es": "Primera conferencia del Tratado de Alta Mar, Nueva York", "url": ENB_COP1},
            {"when": "8 al 19 mar", "es": "Consejo de la ISA, primera parte, Kingston", "url": ISA_32},
            {"when": "16 al 26 may", "es": "Reunión del Tratado Antártico, Incheon. Se estudia la solicitud de Colombia", "url": EPB},
            {"when": "12 al 23 jul", "es": "Consejo de la ISA, segunda parte. La Asamblea sigue hasta el 30", "url": ISA_32},
            {"when": "Junio de 2028", "es": "Conferencia de la ONU sobre los Océanos, Corea y Chile", "url": UNOC},
        ],
    }
    payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    (SCI / "ocean_geopolitics.json").write_bytes(payload)
    products = json.loads(PRODUCTS.read_text(encoding="utf-8"))
    products["ocean_geopolitics.json"] = {"bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()}
    PRODUCTS.write_text(json.dumps(products, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"ocean_geopolitics.json: {len(payload)} bytes, {products['ocean_geopolitics.json']['sha256']}")


if __name__ == "__main__":
    main()
