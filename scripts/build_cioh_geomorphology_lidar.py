"""Build regional morphometry from the sampled IBCSO bed and an ESRI:54099 atlas (GDAL)."""
import argparse
import json
import math
from pathlib import Path
from osgeo import osr
import numpy as np

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public/data/science"


def transform(source, destination):
    refs = []
    for code in (source, destination):
        crs = osr.SpatialReference()
        crs.SetFromUserInput(code)
        crs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
        refs.append(crs)
    return osr.CoordinateTransformation(*refs)


def morphometry():
    grid = json.loads((PUBLIC/"ku_geophysics_3d.json").read_bytes())
    step = grid["cell_m"]
    z = np.array(grid["columns"]["bed_m"], dtype=float).reshape(grid["height"], grid["width"])
    # Full central stencil; grid rows increase southward.
    east = (z[1:-1,2:] - z[1:-1,:-2]) / (2*step)
    north = (z[:-2,1:-1] - z[2:,1:-1]) / (2*step)
    center = z[1:-1,1:-1]
    curvature = (z[1:-1,2:]+z[1:-1,:-2]+z[:-2,1:-1]+z[2:,1:-1]-4*center)/step**2
    project = transform("EPSG:3031", "ESRI:54099")
    points = []
    for r,c in zip(*np.where(np.isfinite(curvature) & (center < 0))):
        x = grid["upper_left_corner_m"][0] + (c+1.5)*step
        y = grid["upper_left_corner_m"][1] - (r+1.5)*step
        px,py,_ = project.TransformPoint(x,y)
        dx,dy = east[r,c],north[r,c]
        magnitude = math.hypot(dx,dy)
        aspect = math.degrees(math.atan2(-dx,-dy))%360 if magnitude else None
        points.append([round(px),round(py),float(center[r,c]),round(math.degrees(math.atan(magnitude)),4),
                       round(aspect,2) if aspect is not None else None,round(curvature[r,c],12),
                       round(math.sqrt(1+magnitude**2),8),round(dx,8),round(dy,8)])
    return {"columns":["x_m","y_m","bed_m","slope_deg","aspect_grid_deg","laplacian_per_m","surface_area_ratio","gradient_e","gradient_n"],
            "cell_m":step,"source":"IBCSO v2 via ku_geophysics_3d.json","samples":points}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, default=Path("C:/AMOH/data/external_sources/spilhaus_one_ocean_projection/global_coastlines_geojson"))
    args = parser.parse_args()
    project = transform("EPSG:4326", "ESRI:54099")
    layers = {}
    for name in ("ne_110m_coastline","ne_50m_graticules_15","ne_50m_antarctic_ice_shelves"):
        paths = []
        for feature in json.loads((args.sources/(name+".geojson")).read_bytes())["features"]:
            geom = feature["geometry"]
            coords = geom["coordinates"]
            lines = ([coords] if geom["type"]=="LineString" else
                     [ring for polygon in coords for ring in polygon] if geom["type"]=="MultiPolygon" else coords)
            for line in lines:
                path = []
                for x,y,_ in project.TransformPoints(line):
                    if not math.isfinite(x+y):
                        if len(path)>1: paths.append(path)
                        path = []
                        continue
                    if path and math.hypot(x-path[-1][0],y-path[-1][1])>3_000_000:
                        if len(path)>1: paths.append(path)
                        path = []
                    path.append([round(x),round(y)])
                if len(path)>1: paths.append(path)
        layers[name]=paths
    product = {"crs":"ESRI:54099","linework":"Natural Earth","layers":layers,"terrain":morphometry()}
    payload = json.dumps(product,separators=(",",":"),allow_nan=False).encode()
    if len(payload)>=5_000_000: raise ValueError("Atlas exceeds public asset budget")
    (PUBLIC/"spilhaus_atlas.json").write_bytes(payload)
    print(len(payload), "bytes;",len(product["terrain"]["samples"]), "seabed cells")


if __name__=="__main__":
    main()
