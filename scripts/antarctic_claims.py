"""Antarctic Treaty Art. IV claim sectors encoded from their published legal meridians.

No geometry here is digitised or invented: every sector is the area south of 60 S
(the Antarctic Treaty area, Art. VI) bounded by the meridians stated in each
claimant's instrument. Where an instrument leaves a limit undefined, the
feature says so in ``limit_note``.
"""
from __future__ import annotations


def dms(deg: int, minutes: int = 0) -> float:
    return deg + minutes / 60 if deg >= 0 else deg - minutes / 60


# (id, name, claimant ISO, west limit, east limit, instrument, note)
CLAIMS = [
    ("AR", "Antártida Argentina", "AR", -74.0, -25.0,
     "Decreto-Ley 2129/1957 (Tierra del Fuego, Antártida e Islas del Atlántico Sur)", None),
    ("CL", "Territorio Chileno Antártico", "CL", -90.0, -53.0,
     "Decreto Supremo 1747/1940", "El decreto no fija límite norte; se dibuja desde 60° S (área del Tratado)."),
    ("GB", "British Antarctic Territory", "GB", -80.0, -20.0,
     "British Antarctic Territory Order 1962", None),
    ("NO", "Dronning Maud Land", "NO", -20.0, dms(44, 38),
     "Proclamación real noruega del 14-01-1939",
     "Noruega no definió límites norte/sur en 1939; se dibuja de 60° S al polo. Isla Pedro I (68°50' S, 90°35' O) no se incluye."),
    ("AU-W", "Australian Antarctic Territory (oeste)", "AU", dms(44, 38), dms(136, 11),
     "Australian Antarctic Territory Acceptance Act 1933", None),
    ("FR", "Terre Adélie", "FR", dms(136, 11), dms(142, 2),
     "Décret du 1er avril 1938", "Límites tomados de la definición australiana de 1933; el decreto francés cita 136° E–142° E."),
    ("AU-E", "Australian Antarctic Territory (este)", "AU", dms(142, 2), 160.0,
     "Australian Antarctic Territory Acceptance Act 1933", None),
    ("NZ", "Ross Dependency", "NZ", 160.0, -150.0,
     "Order in Council del 30-07-1923", "Cruza el antimeridiano; se divide en dos polígonos."),
    ("UNCLAIMED", "Tierra de Marie Byrd (sector no reclamado)", None, -150.0, -90.0,
     "Sin instrumento de reclamación", None),
]


def _ring(west: float, east: float, step: float = 1.0) -> list[list[float]]:
    lons = [west]
    while lons[-1] + step < east:
        lons.append(round(lons[-1] + step, 6))
    lons.append(east)
    north = [[lon, -60.0] for lon in lons]
    south = [[lon, -90.0] for lon in reversed(lons)]
    return north + south + [north[0]]


def claim_features() -> list[dict]:
    features = []
    for cid, name, iso, west, east, instrument, note in CLAIMS:
        if west < east:
            geometry = {"type": "Polygon", "coordinates": [_ring(west, east)]}
        else:
            geometry = {"type": "MultiPolygon", "coordinates": [[_ring(west, 180.0)], [_ring(-180.0, east)]]}
        features.append({"type": "Feature", "id": cid, "geometry": geometry, "properties": {
            "id": cid, "name": name, "claimant_iso": iso,
            "west_limit_deg": round(west, 6), "east_limit_deg": round(east, 6),
            "north_limit_deg": -60.0, "instrument": instrument, "limit_note": note,
            "legal_status": "Reclamación congelada por el Art. IV del Tratado Antártico (1959)" if iso else "Sin reclamación",
        }})
    return features


def claims_at(lon: float, lat: float) -> list[str]:
    """Return the claimant ISO codes whose sector contains (lon, lat)."""
    if lat > -60:
        return []
    found = []
    for _, _, iso, west, east, _, _ in CLAIMS:
        if not iso:
            continue
        inside = west <= lon < east if west < east else (lon >= west or lon < east)
        if inside and iso not in found:
            found.append(iso)
    return found
