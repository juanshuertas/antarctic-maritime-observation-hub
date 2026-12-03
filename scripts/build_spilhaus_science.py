"""Build compact Spilhaus overlays from the published observations and polar grids."""
import argparse
import json
import hashlib
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer, Geod
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling

PRODUCTS = {
    "fauna_density_heatmap": ("krill_density_heatmap", "density"),
    "whales_heatmap": ("cetaceans_heatmap", "count"),
    "penguin_heatmap": ("penguin_colonies_heatmap", "population"),
    "species_migration_heatmap": ("species_migration_heatmap", "count"),
    "seismic_heatmap": ("seismic_concentration_heatmap", None),
    "microplastics_southern_ocean_heatmap": ("microplastics_southern_ocean_heatmap", "concentration"),
    "all_antarctic_species_heatmap": ("all_antarctic_species_heatmap", None),
}

def sector(lon):
    if -110 <= lon < -60: return "G"
    if -60 <= lon < -20: return "A"
    if -20 <= lon < 50: return "C"
    if 50 <= lon < 130: return "D"
    return "E/F"

def build(data, public):
    out = public / "science"
    project = Transformer.from_crs(4326, "ESRI:54099", always_xy=True)
    inverse = Transformer.from_crs("ESRI:54099", 4326, always_xy=True)
    layers = {}
    for key, (product, field) in PRODUCTS.items():
        source = json.loads((public / "heatmaps" / (product + ".json")).read_bytes())
        points = []
        for f in source["features"]:
            x, y = project.transform(*f["geometry"]["coordinates"][:2])
            props = f["properties"]
            value = props.get(field) if field else 1
            if value is None or not np.isfinite([x,y,value]).all() or value <= 0: continue
            points.append([round(x), round(y), value, props.get("month",0),
                           props.get("species",""), props.get("group","")])
        layers[key] = points
    # Quantarctica 4 vive una sola vez en quantarctica/v4/raw; bathymetry/quantarctica4 era una copia
    # byte a byte (324 archivos, 2,38 GB) retirada en la auditoría del 3 dic 2026. Se acepta la ruta
    # antigua solo como respaldo para equipos que aún la tengan.
    grid = next(p for p in (data / "quantarctica/v4/raw/Quantarctica4/TerrainModels",
                            data / "bathymetry/quantarctica4/TerrainModels") if p.is_dir())
    sources = {"mask": next(grid.glob("BedMachineV4/*V4_Mask_500m.tif")),
               "bed": next(grid.glob("BedMachineV4/*BedElevation_500m.tif")),
               "ice": next(grid.glob("BedMachineV4/*IceThickness_500m.tif")),
               "ibcso": next(grid.glob("IBCSO/*Bed_500m.tif")),
               "mag": next(data.glob("geophysics/admap2*/*2B*.nc"))}
    west, north, step, rows, cols = -5200000, 250000, 25000, 344, 352
    antgg = data / "external/geophysics/antgg2021"
    sources.update(gravity=antgg/"AntGG2021_Gravity-anomaly.nc", bouguer=antgg/"AntGG2021_Bouguer-anomaly.nc")
    variables = {"gravity":"grav_anom", "bouguer":"Boug_anom"}
    for var, pattern in [("thetao","*thetao*"),("so","*phy-so*"),("uo","*phy-cur*"),("vo","*phy-cur*")]:
        sources[var] = sorted((data/"copernicus").glob(pattern+".nc"))[-1]
        variables[var] = var
    scales = {"thetao":100,"so":100,"uo":1000,"vo":1000}
    fields = {}
    for key, path in sources.items():
        a = np.full((rows,cols), np.nan, dtype="float32")
        uri = f'NETCDF:"{path.as_posix()}":{variables[key]}' if key in variables else path
        with rasterio.open(uri) as src:
            band = src.count if key in scales else 1
            reproject(rasterio.band(src,band), a, src_crs=src.crs or "EPSG:4326", dst_transform=from_origin(west,north,step,step),
                      dst_crs="ESRI:54099", dst_nodata=np.nan, resampling=Resampling.nearest)
        a *= scales.get(key,1)
        fields[key] = np.where(np.isfinite(a) & (abs(a) < 32767), np.rint(a), -32768).astype("<i2")
    packed = np.stack(list(fields.values()), axis=-1)
    blob = packed.tobytes()
    filename = "spilhaus_fields.bin"
    (out/filename).write_bytes(blob)
    tracks = json.loads((out/"one_ocean_canvas.json").read_bytes())["tracks"]
    hypotheses = {}
    for animal, positions in tracks.items():
        pts = [inverse.transform(x,y) for _,x,y in sorted(positions)]
        counts = {}
        for lon,lat in pts:
            if lat <= -50:
                s = sector(lon)
                counts[s] = counts.get(s,0)+1
        if counts:
            best = max(counts,key=counts.get)
            az,_,distance = Geod(ellps="WGS84").inv(*pts[0],*pts[-1])
            hypotheses[animal] = [best, counts[best], sum(counts.values()), round(az%360) if distance>0 else None]
    sites = {}
    for key, file, field in [("Argo","argo/argo_southern_ocean.geojson","date"),("COMNAP","stations/comnap.geojson","name_eng")]:
        sites[key] = [[*f["geometry"]["coordinates"][:2], str(f["properties"][field])] for f in json.loads((data/file).read_bytes())["features"] if f.get("geometry") and f["geometry"]["type"]=="Point"]
    meta = dict(layers=layers,sites=sites,hypotheses=hypotheses,grid=dict(west=west,north=north,step=step,
                rows=rows,cols=cols,fields=list(fields),filename=filename,sha256=hashlib.sha256(blob).hexdigest(),
                sources={k:v.name for k,v in sources.items()}))
    (out/"spilhaus_fields.json").write_text(json.dumps(meta,separators=(",",":")),encoding="utf8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data",type=Path,default=Path("C:/AMOH/data"))
    parser.add_argument("--public",type=Path,default=Path("apps/web/public/data"))
    args=parser.parse_args()
    build(args.data,args.public)

