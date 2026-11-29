"""Build georeferenced Spilhaus land, navigation and science overlays for Pages."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from pyproj import CRS, Geod, Transformer
import shapefile


def build(root, out):
    out.mkdir(parents=True, exist_ok=True)
    external = root / "external_sources/spilhaus_one_ocean_projection"
    source = external / "global_coastlines_geojson/ne_50m_land.geojson"
    inverse = Transformer.from_crs("ESRI:54099", 4326, always_xy=True)
    forward = Transformer.from_crs(4326, "ESRI:54099", always_xy=True)
    half = 15000000
    size = 1536
    mask = Image.new("L", (3600, 1800))
    draw = ImageDraw.Draw(mask)
    for f in json.loads(source.read_bytes())["features"]:
        geometry = f["geometry"]
        polygons = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            polygons = [polygons]
        for polygon in polygons:
            for i, ring in enumerate(polygon):
                draw.polygon([((lon+180)*10, (90-lat)*10) for lon, lat in ring], fill=1 if i == 0 else 0)
    axis = ((np.arange(size)+0.5)/size*2-1)*half
    land = np.array(mask)
    pixels = np.empty((size, size), dtype=np.uint8)
    for i, y in enumerate(-axis):
        lon, lat = inverse.transform(axis, np.full(size, y))
        valid = np.isfinite(lon) & np.isfinite(lat)
        pixels[i] = 0
        xidx = ((lon[valid]+180)*10).astype(int).clip(0,3599)
        yidx = ((90-lat[valid])*10).astype(int).clip(0,1799)
        pixels[i,valid] = 1+land[yidx,xidx]
    # Highlight only land pixels that actually border water.
    from scipy.ndimage import binary_dilation
    pixels[(pixels == 2) & binary_dilation(pixels == 1)] = 3
    raster = Image.fromarray(pixels).convert("P")
    raster.putpalette([7,24,43, 7,24,43, 6,9,14, 17,49,65]+[0]*756)
    raster.save(out/"one_ocean_land.png", optimize=True)
    # Each node carries its unit-sphere position. Interpolating vectors handles
    # the antimeridian and polar longitudes without a discontinuity.
    axis = np.linspace(-half, half, 241)
    x,y = np.meshgrid(axis,axis)
    lon,lat = inverse.transform(x,y)
    valid = np.isfinite(lon) & np.isfinite(lat)
    lon,lat = np.radians(np.where(valid,lon,0)), np.radians(np.where(valid,lat,0))
    sphere = np.stack([np.cos(lat)*np.cos(lon), np.cos(lat)*np.sin(lon), np.sin(lat)],axis=-1)
    sphere[~valid] = 0
    (out/"one_ocean_nav.bin").write_bytes(np.round(sphere*32767).astype("<i2").tobytes())
    track_file = next((root/"quantarctica/v4/raw").rglob("*HumpbackWhaleTrackDaily.shp"))
    tracks = defaultdict(list)
    project = Transformer.from_crs(CRS.from_wkt(track_file.with_suffix(".prj").read_text()),"ESRI:54099",always_xy=True)
    with shapefile.Reader(str(track_file)) as reader:
        for feature in reader.iterShapeRecords():
            day = feature.record["date"]
            x,y = project.transform(*feature.shape.points[0])
            tracks[feature.record["individual"]].append([day.isoformat(),round(x),round(y)])
    # Schematic basin-to-basin routes. These anchors do not represent tagged animals.
    routes = {}
    stocks = {
        "A": ((-37,-54),(-39,-18)), "G": ((-64,-64),(-78,3)),
        "C": ((20,-62),(43,-20)), "D": ((90,-64),(113,-22)),
        "E/F": ((166,-67),(166,-21)),
    }
    geodesic = Geod(ellps="WGS84")
    for name, (start, end) in stocks.items():
        vertices = [start, *geodesic.npts(*start, *end, 95), end]
        routes[name] = [[round(v) for v in forward.transform(*p)] for p in vertices]
    # Require positions near BOTH anchors before suggesting a corridor.
    # This is a spatial match only, not a genetic or population assignment.
    candidates = {}
    for animal, track in tracks.items():
        track.sort()
        lon, lat = inverse.transform(*np.array([point[1:] for point in track]).T)
        def visits(anchor, radius):
            _, _, distance = geodesic.inv(np.full(len(lon), anchor[0]),
                                           np.full(len(lon), anchor[1]), lon, lat)
            return bool(np.any(distance <= radius))
        matches = [name for name, (summer, winter) in stocks.items()
                   if visits(summer, 1000000) and visits(winter, 600000)]
        candidates[animal] = matches[0] if len(matches) == 1 else None
    geod = Geod(ellps="WGS84")
    currents = []
    current_file = external/"global_ocean_currents/global_one_ocean_currents_grid.json"
    for record in json.loads(current_file.read_text(encoding="utf-8-sig")):
        current = record["current"]
        if not current.get("ocean_current_velocity") or current.get("ocean_current_direction") is None:
            continue
        lon,lat = record["longitude"],record["latitude"]
        end_lon,end_lat,_ = geod.fwd(lon,lat,current["ocean_current_direction"],100000)
        a,b = forward.transform(lon,lat),forward.transform(end_lon,end_lat)
        if np.hypot(b[0]-a[0],b[1]-a[1])<500000:
            currents.append([*map(round,a),*map(round,b),current["time"]+"Z",current["ocean_current_velocity"]])
    # Build faces only between four adjacent cells of the original Antarctic grid.
    terrain = json.loads((out/"spilhaus_atlas.json").read_bytes())["terrain"]
    samples = np.asarray(terrain["samples"], dtype=float)
    x, y = Transformer.from_crs("ESRI:54099",3031,always_xy=True).transform(samples[:,0],samples[:,1])
    min_x,min_y=x.min(),y.min()
    cells = {(round((u-min_x)/terrain["cell_m"]), round((v-min_y)/terrain["cell_m"])): i
             for i,(u,v) in enumerate(zip(x,y))}
    faces = []
    for (col,row), i in cells.items():
        neighbors = [cells.get((col+1,row)), cells.get((col+1,row+1)), cells.get((col,row+1))]
        if all(j is not None for j in neighbors):
            faces.append([i,*neighbors])
    data = {"terrainFaces":faces,"crs":"ESRI:54099","half":half,"nodes":241,"tracks":tracks,"currents":currents,"schematicRoutes":routes,"corridorCandidates":candidates,
            "sources":{"land":"Natural Earth 1:50m, public domain","tracks":"RAATD via Quantarctica 4, https://doi.org/10.1038/s41597-020-0406-x","currents":"Open-Meteo Marine API, model snapshot, km/h"},
            "sha256":{name:sha256((out/name).read_bytes()).hexdigest() for name in ["one_ocean_land.png","one_ocean_nav.bin"]}}
    (out/"one_ocean_canvas.json").write_text(json.dumps(data,separators=(",",":")), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data",type=Path,default=Path("C:/AMOH/data"))
    parser.add_argument("--out",type=Path,default=Path("apps/web/public/data/science"))
    args=parser.parse_args()
    build(args.data,args.out)
