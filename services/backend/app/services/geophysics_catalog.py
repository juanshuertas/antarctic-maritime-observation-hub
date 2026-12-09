"""Verified source catalogue for the OLEA geophysical ML line (Khalifa track).

Every entry here was checked against the publisher's own file table on
2026-10-31, not recalled from memory.  That rule exists because this project
has already been bitten once: a HYCOM client written from memory would have
pointed at ``GLBy0.08/expt_93.0``, which stopped producing on 2024-09-04.

Two traps found while building this catalogue, both recorded in the entries
below so they cannot be rediscovered the hard way:

1. ``https://www.ngdc.noaa.gov/mgg/sedthick/`` -- the canonical home of the
   global sediment-thickness grid -- was **decommissioned on 2025-05-12**.
   GlobSed now lives on PANGAEA.
2. The ADMAP-2 grids of record (PANGAEA 892723) are **Geosoft ``.grd``**,
   a proprietary format that needs Geosoft software to open.  Eagles et al.
   (2024) re-published the same grids as GeoTIFF/NetCDF in EPSG:3031; that
   is the edition this pipeline uses.

CIRCULARITY WARNING -- the single most important line in this file.
GlobSed v3 *compiles* Lindeque et al. (2016) and Wobbe et al. (2014) for the
Ross / Amundsen / Bellingshausen sectors.  Lindeque is our supervised label.
Therefore GlobSed must never be used as a predictor in the region where
Lindeque supplies labels: the model would be partly predicting its own
training data.  ``role="baseline_only"`` enforces this and the feature
builder refuses to load it as X.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List, Optional

CATALOGUE_VERIFIED_ON = "2026-10-31"

# Roles --------------------------------------------------------------------
# "feature"       -> allowed in X
# "label"         -> supervised y (seismically derived)
# "baseline_only" -> comparison/context only, NEVER in X (circularity)
# "context"       -> maps, masks, coverage; not a numeric predictor


@dataclass
class Source:
    key: str
    title: str
    role: str
    doi: Optional[str]
    landing_page: str
    files: List[Dict[str, str]] = field(default_factory=list)
    crs: Optional[str] = None
    resolution: Optional[str] = None
    units: Optional[str] = None
    licence: Optional[str] = None
    citation: Optional[str] = None
    notes: Optional[str] = None
    needs_account: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


PANGAEA_FILE = "https://download.pangaea.de/dataset/{ds}/files/{name}"
PANGAEA_STORE = "https://store.pangaea.de/Publications/{pub}/{name}"


SOURCES: List[Source] = [
    # ---------------------------------------------------------------- labels
    Source(
        key="lindeque2016_sedthick",
        title="Pre-glacial to glacial sediment thickness grids, "
              "Southern Pacific margin of West Antarctica",
        role="label",
        doi="10.1594/PANGAEA.864906",
        landing_page="https://doi.pangaea.de/10.1594/PANGAEA.864906",
        files=[
            {"name": "sedthick_total_v2_5km_epsg3031.nc",
             "url": PANGAEA_STORE.format(pub="WobbeF_et_al_2016",
                                         name="sedthick_total_v2_5km_epsg3031.nc"),
             "approx_kb": "728.8", "variable_role": "y_total"},
            {"name": "sedthick_pg_v1_5km_epsg3031.nc",
             "url": PANGAEA_STORE.format(pub="WobbeF_et_al_2016",
                                         name="sedthick_pg_v1_5km_epsg3031.nc"),
             "approx_kb": "661.6", "variable_role": "y_preglacial"},
            {"name": "sedthick_t_v1_5km_epsg3031.nc",
             "url": PANGAEA_STORE.format(pub="WobbeF_et_al_2016",
                                         name="sedthick_t_v1_5km_epsg3031.nc"),
             "approx_kb": "433.9", "variable_role": "y_transitional"},
            {"name": "sedthick_fg_v1_5km_epsg3031.nc",
             "url": PANGAEA_STORE.format(pub="WobbeF_et_al_2016",
                                         name="sedthick_fg_v1_5km_epsg3031.nc"),
             "approx_kb": "344.9", "variable_role": "y_fullglacial"},
        ],
        crs="EPSG:3031",
        resolution="5 km",
        units="UNVERIFIED -- the PANGAEA record does not state grid units. "
              "The paper reports depocentres of 1.3-4.0 km, so the grids are "
              "most likely kilometres. The loader DOES NOT GUESS: it reports "
              "the observed value range and requires an explicit "
              "--label-units flag (m|km) before training.",
        licence="CC-BY-3.0",
        citation="Lindeque, A; Gohl, K; Wobbe, F; Uenzelmann-Neben, G (2016). "
                 "Geochem. Geophys. Geosyst. 17(10), 4276-4285. "
                 "doi:10.1002/2016GC006401",
        notes="Derived by compiling old and new SEISMIC REFLECTION data to "
              "identify sediment sequences per depositional phase. This is "
              "why it is admissible as an independent label against "
              "gravity/magnetic predictors: the label's information source "
              "(seismic traveltime) is physically distinct from X. "
              "Coverage: Amundsen Sea Embayment, Bellingshausen Sea, "
              "Antarctic Peninsula basins -- this is what fixes the study "
              "region; the region was NOT chosen first.",
    ),
    # -------------------------------------------------------------- features
    Source(
        key="antgg2021_gravity",
        title="Antarctic gravity anomaly and height anomaly grids (AntGG2021)",
        role="feature",
        doi="10.1594/PANGAEA.971238",
        landing_page="https://doi.pangaea.de/10.1594/PANGAEA.971238",
        files=[
            {"name": "AntGG2021_Gravity-anomaly.nc",
             "url": PANGAEA_FILE.format(ds="971238",
                                        name="AntGG2021_Gravity-anomaly.nc"),
             "approx_kb": "27852", "variable_role": "x_gravity_anomaly"},
            {"name": "AntGG2021_Bouguer-anomaly.nc",
             "url": PANGAEA_FILE.format(ds="971238",
                                        name="AntGG2021_Bouguer-anomaly.nc"),
             "approx_kb": "27852", "variable_role": "x_bouguer_anomaly"},
            {"name": "AntGG2021_Standard-deviation_GA-from-LSC.nc",
             "url": PANGAEA_FILE.format(
                 ds="971238",
                 name="AntGG2021_Standard-deviation_GA-from-LSC.nc"),
             "approx_kb": "27852", "variable_role": "x_gravity_sigma"},
            {"name": "AntGG2021_Second-radial-derivative-of-disturbing-potential.nc",
             "url": PANGAEA_FILE.format(
                 ds="971238",
                 name="AntGG2021_Second-radial-derivative-of-disturbing-potential.nc"),
             "approx_kb": "27852", "variable_role": "x_second_radial_deriv"},
        ],
        crs="EPSG:3031",
        resolution="5 km",
        units="mGal (anomaly, Bouguer, sigma); E.U. (second radial derivative)",
        licence="CC-BY-4.0",
        citation="Scheinert, M et al. (2024). AntGG2021. "
                 "doi:10.1594/PANGAEA.971238",
        notes="The record does NOT use the term 'free-air anomaly'. "
              "'Gravity anomaly (at the surface)' is the nearest equivalent; "
              "do not relabel it free-air in any write-up. The sigma grid is "
              "carried as a feature AND as an observational-confidence mask: "
              "cells where the compilation itself is uncertain should not "
              "silently carry the same weight as well-surveyed cells.",
    ),
    Source(
        key="admap2_magnetic_opensource",
        title="ADMAP's Antarctic magnetic anomaly grids transformed for use "
              "with open source software",
        role="feature",
        doi="10.1594/PANGAEA.965433",
        landing_page="https://doi.pangaea.de/10.1594/PANGAEA.965433",
        files=[
            {"name": "ADMAP_2S_epsg3031_gdal.nc",
             "url": PANGAEA_FILE.format(ds="965433",
                                        name="ADMAP_2S_epsg3031_gdal.nc"),
             "variable_role": "x_magnetic_anomaly_2S"},
            {"name": "ADMAP_2B_2017_epsg3031_gdal_SF0.9725.nc",
             "url": PANGAEA_FILE.format(
                 ds="965433",
                 name="ADMAP_2B_2017_epsg3031_gdal_SF0.9725.nc"),
             "variable_role": "x_magnetic_anomaly_2B"},
            {"name": "README",
             "url": PANGAEA_FILE.format(ds="965433", name="README"),
             "variable_role": "doc"},
        ],
        crs="EPSG:3031",
        # CORRECTED 2026-11-01 by reading the files, not the literature:
        # ADMAP-2B is 4534x4533 at 1500 m, ADMAP-2S is 1334x1334 at 5000 m.
        # "5 km nominal" was wrong for 2B by a factor of 3.3, which matters
        # because 1.5 km -> 5 km aggregation must carry the within-block
        # standard deviation (the magnetic gradient) and not just the mean.
        resolution="2B: 1500 m (4534x4533) · 2S: 5000 m (1334x1334)",
        units="nT",
        licence="CC-BY-4.0",
        citation="Eagles, G et al. (2024). doi:10.1594/PANGAEA.965433. "
                 "Underlying compilation: Golynsky, AV et al. (2018), "
                 "Geophys. Res. Lett. 45(13), 6437-6449, "
                 "doi:10.1029/2018GL078153",
        needs_account=True,
        notes="USE THIS INSTEAD OF PANGAEA 892723. The grids of record are "
              "Geosoft .grd (proprietary); this edition is GeoTIFF+NetCDF in "
              "EPSG:3031 and opens with free software. "
              "2B = near-surface data only, with large gaps. "
              "2S = gaps filled with satellite-derived data. "
              "They are NOT interchangeable: 2S is partly a model where 2B "
              "is empty, so training on 2S imports infill assumptions. "
              "The pipeline loads 2B as the primary magnetic feature and "
              "carries 2S only as an explicitly flagged gap-fill, with a "
              "'magnetic_is_infilled' indicator column so the model cannot "
              "hide the distinction. "
              "PANGAEA states individual file downloads require a free user "
              "account; the downloader reports a 401/403 as such rather than "
              "as a dead link.",
    ),
    Source(
        key="ibcso_v2_bathymetry",
        title="International Bathymetric Chart of the Southern Ocean v2",
        role="feature",
        doi="10.1594/PANGAEA.937574",
        landing_page="https://doi.pangaea.de/10.1594/PANGAEA.937574?format=html#download",
        files=[
            {"name": "IBCSO.prj",
             "url": PANGAEA_FILE.format(ds="937574", name="IBCSO.prj"),
             "variable_role": "crs_definition"},
            {"name": "IBCSO_v2_coverage.gpkg",
             "url": PANGAEA_FILE.format(ds="937574",
                                        name="IBCSO_v2_coverage.gpkg"),
             "variable_role": "context_multibeam_coverage"},
        ],
        crs="EPSG:9354 (WGS 84 / IBCSO Polar Stereographic), south of 50S",
        resolution="500 m",
        units="m (depth, negative down)",
        licence="see PANGAEA record (CC-BY family); confirm before republishing",
        citation="Dorschel, B et al. (2022). Sci Data 9, 275. "
                 "doi:10.1038/s41597-022-01366-7",
        notes="CRS MISMATCH, handled explicitly: IBCSO v2 is EPSG:9354 at "
              "500 m, while every other layer here is EPSG:3031 at 5 km. "
              "EPSG:9354 and EPSG:3031 are both polar stereographic but have "
              "DIFFERENT standard parallels, so they are not interchangeable "
              "and a naive overlay misregisters the coast by kilometres. "
              "Because 500 m -> 5 km is a 10x downsample, the pipeline takes "
              "block mean AND block std-dev: the std-dev is seabed roughness, "
              "which is a genuine predictor, and throwing it away by simple "
              "resampling would discard the most informative part of the "
              "bathymetry. The grid itself is large; the downloader fetches "
              "the .prj and coverage first and asks before pulling the DBM.",
    ),
    # ------------------------------------------------- NASA MEaSUREs features
    # Added 2026-12-03. Both reach the model as 5 km EPSG:3031 grids written
    # by scripts/build_ku_derived_predictors.py from the Quantarctica 4 copies
    # (whose .qmd metadata name the NSIDC DOIs below). SHA-256 of every input
    # and output is in data/geophysics/derived_predictors_manifest.json.
    Source(
        key="nasa_bedmachine_v4",
        title="BedMachine Antarctica v4 (NASA MEaSUREs, NSIDC-0756): bed, "
              "ice thickness, bed error and land-ice-ocean mask",
        role="feature",
        doi="10.5067/POJQI54A45HX",
        landing_page="https://doi.org/10.5067/POJQI54A45HX",
        files=[],
        crs="EPSG:3031",
        resolution="500 m native; block-aggregated to the 5 km label grid",
        units="m (bed elevation, ice thickness, bed error); fraction (mask)",
        licence="NASA open data; see NSIDC use and copyright",
        citation="Morlighem, M. et al. (2026). Philos Trans A 384(2319): "
                 "20240538, doi:10.1098/rsta.2024.0538. NSIDC-0756 "
                 "doi:10.5067/POJQI54A45HX",
        notes="NOT INDEPENDENT OF THE OTHER PREDICTORS: offshore and under "
              "ice shelves, BedMachine bathymetry is built from IBCSO v2 and "
              "from gravity inversion of AntGG. It is collinear with both, "
              "which inflates nothing in the CV but makes permutation "
              "importance split credit between them. Grid stops at +/-3333 "
              "km, so it covers only part of the Lindeque label extent.",
    ),
    Source(
        key="nasa_measures_ice_velocity",
        title="MEaSUREs InSAR-based Antarctica ice velocity (NASA, NSIDC-0484)",
        role="feature",
        doi="10.5067/D7GK8F5J8M8R",
        landing_page="https://nsidc.org/data/nsidc-0484",
        files=[],
        crs="EPSG:3031",
        resolution="450 m native (Quantarctica 4); block-aggregated to 5 km",
        units="UNVERIFIED scale: the Quantarctica integer GeoTIFF is labelled "
              "m/yr but must be checked against a known glacier before any "
              "number is quoted",
        licence="NASA open data; see NSIDC use and copyright",
        citation="Rignot, E., Mouginot, J. & Scheuchl, B. MEaSUREs InSAR-Based "
                 "Antarctica Ice Velocity Map, Version 2, NSIDC, "
                 "doi:10.5067/D7GK8F5J8M8R; Mouginot, J. et al. (2017). "
                 "Remote Sens. 9(4), 364, doi:10.3390/rs9040364",
        notes="Exists only over ice. The Lindeque labels are marine, so this "
              "predictor overlaps them only under ice shelves.",
    ),
    # ---------------------------------------------------------- baseline only
    Source(
        key="globsed_v3",
        title="Total sediment thickness of the world's oceans and marginal "
              "seas, version 3 (GlobSed)",
        role="baseline_only",
        doi="10.1594/PANGAEA.982339",
        landing_page="https://doi.pangaea.de/10.1594/PANGAEA.982339",
        files=[],
        crs="geographic (global 5 arc-minute)",
        resolution="5 arc-minute",
        units="m (per GlobSed convention; confirm in the record)",
        licence="CC-BY-4.0",
        citation="Straume, EO et al. (2025). doi:10.1594/PANGAEA.982339. "
                 "Method paper: Straume et al. (2019), G-cubed, "
                 "doi:10.1029/2018GC008115",
        notes="MUST NOT BE USED AS A FEATURE in the Lindeque region. GlobSed "
              "v3 compiles Lindeque et al. (2016) and Wobbe et al. (2014) for "
              "the Ross/Amundsen/Bellingshausen sectors, i.e. it already "
              "contains our labels. It is loaded only to answer 'does ML on "
              "gravity+magnetics+bathymetry beat simply reading the existing "
              "compilation?', which is the honest comparison a reviewer will "
              "ask for. "
              "ACCESS NOTE: the NOAA/NCEI host "
              "https://www.ngdc.noaa.gov/mgg/sedthick/ was DECOMMISSIONED "
              "2025-05-12. The PANGAEA record 982339 is an archival record "
              "whose attachments are an HTML/PDF snapshot of the dead NCEI "
              "page. The CaltechDATA archive provides GlobSed.zip with the "
              "version 3 NetCDF: https://doi.org/10.22002/k4070-ngc79. "
              "The published archive MD5 is 4e3f112e0cdc820bd74d3b261414e2cd.",
    ),
    Source(
        key="wobbe2014_sedthick",
        title="Sediment thickness, Pacific margin of West Antarctica "
              "(Wobbe et al.)",
        role="label",
        doi="10.1594/PANGAEA.835589",
        landing_page="https://doi.pangaea.de/10.1594/PANGAEA.835589",
        files=[],
        crs="EPSG:3031 (to confirm against the record)",
        resolution="to confirm",
        units="to confirm",
        licence="to confirm on the record",
        citation="Wobbe, F et al. (2014). doi:10.1594/PANGAEA.835589",
        notes="Companion/predecessor label set to Lindeque. Listed so the "
              "label pool can be extended, but its file table was NOT "
              "verified in this pass -- fields marked 'to confirm' are "
              "unverified and the downloader will not fetch them until a "
              "human confirms the record. Do not cite specifics from this "
              "entry.",
    ),
]

# Where the files actually live on this installation. data/external/
# predates this pipeline: ADMAP-2 and AntGG2021 were downloaded on
# 2026-10-08 and sat there unused, with a SOURCE_MANIFEST.json carrying the
# same DOIs this catalogue verified independently. The resolver checks the
# canonical download directory first, then these, so a fresh download and
# the existing copies both work and nothing is fetched twice.
EXTRA_SEARCH_DIRS: Dict[str, List[str]] = {
    "admap2_magnetic_opensource": ["external/geophysics/admap2_open_2024"],
    "antgg2021_gravity": ["external/geophysics/antgg2021"],
    "ibcso_v2_bathymetry": ["external/geophysics/ibcso",
                            "bathymetry"],
    "lindeque2016_sedthick": ["external/geophysics/sediment",
                              "external/geophysics/lindeque2016"],
}

# Accept either edition of a grid: the catalogue lists the NetCDF names,
# but ADMAP-2 was obtained as GeoTIFF. Same data, same DOI.
ALT_EXTENSIONS = {".nc": [".tif", ".tiff"], ".tif": [".nc"]}


def resolve_file(data_root, key: str, filename: str):
    """Find a catalogue file, trying the real on-disk locations too."""
    from pathlib import Path as _P
    root = _P(data_root)
    stem = _P(filename).stem
    suffix = _P(filename).suffix.lower()
    candidates = [root / key / filename]
    for extra in EXTRA_SEARCH_DIRS.get(key, []):
        candidates.append(root.parent / extra / filename)
    for alt in ALT_EXTENSIONS.get(suffix, []):
        candidates.append(root / key / (stem + alt))
        for extra in EXTRA_SEARCH_DIRS.get(key, []):
            candidates.append(root.parent / extra / (stem + alt))
    for cand in candidates:
        if cand.exists():
            return cand
    return None


SOURCES_BY_KEY: Dict[str, Source] = {s.key: s for s in SOURCES}

FEATURE_KEYS = [s.key for s in SOURCES if s.role == "feature"]
LABEL_KEYS = [s.key for s in SOURCES if s.role == "label"]
FORBIDDEN_AS_FEATURE = {s.key for s in SOURCES if s.role == "baseline_only"}


class CircularityError(RuntimeError):
    """Raised when a baseline_only source is requested as a predictor."""


def assert_usable_as_feature(key: str) -> Source:
    """Gate every feature load through this. It is the circularity guard."""
    src = SOURCES_BY_KEY.get(key)
    if src is None:
        raise KeyError(f"unknown source '{key}'")
    if key in FORBIDDEN_AS_FEATURE:
        raise CircularityError(
            f"'{key}' is role=baseline_only and cannot be a predictor. "
            f"Reason: {src.notes}"
        )
    if src.role != "feature":
        raise CircularityError(
            f"'{key}' has role='{src.role}', not 'feature'."
        )
    return src


def catalogue_report() -> Dict[str, Any]:
    return {
        "verified_on": CATALOGUE_VERIFIED_ON,
        "verification_method": "publisher file tables read directly; "
                               "no URL written from memory",
        "counts": {
            "features": len(FEATURE_KEYS),
            "labels": len(LABEL_KEYS),
            "baseline_only": len(FORBIDDEN_AS_FEATURE),
        },
        "circularity_guard": sorted(FORBIDDEN_AS_FEATURE),
        "known_dead_endpoints": [
            {"url": "https://www.ngdc.noaa.gov/mgg/sedthick/",
             "died": "2025-05-12", "replacement": "PANGAEA 982339 (archival)"},
            {"url": "https://doi.pangaea.de/10.1594/PANGAEA.892723",
             "status": "alive but Geosoft .grd (proprietary)",
             "replacement": "PANGAEA 965433 (NetCDF/GeoTIFF, EPSG:3031)"},
        ],
        "sources": [s.to_dict() for s in SOURCES],
    }
