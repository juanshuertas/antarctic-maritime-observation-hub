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
    raster = Image.fromarray(pixels).convert("P")
    raster.putpalette([5,17,27, 14,57,78, 104,136,140]+[0]*759)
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
    for track in tracks.values():
        track.sort()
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
    data = {"crs":"ESRI:54099","half":half,"nodes":241,"tracks":tracks,"currents":currents,
            "sources":{"land":"Natural Earth 1:50m, public domain","tracks":"RAATD via Quantarctica 4, https://doi.org/10.1038/s41597-020-0406-x","currents":"Open-Meteo Marine API, model snapshot, km/h"},
            "sha256":{name:sha256((out/name).read_bytes()).hexdigest() for name in ["one_ocean_land.png","one_ocean_nav.bin"]}}
    (out/"one_ocean_canvas.json").write_text(json.dumps(data,separators=(",",":")), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data",type=Path,default=Path("C:/AMOH/data"))
    parser.add_argument("--out",type=Path,default=Path("apps/web/public/data/science"))
    args=parser.parse_args()
    build(args.data,args.out)
