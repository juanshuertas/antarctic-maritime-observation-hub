"""Project the IBCSO v2 bed grid and derive regional isobaths for both map engines."""
from pathlib import Path
import argparse
import hashlib
import json
import contourpy
import numpy as np
import rasterio
from rasterio.enums import Resampling
from pyproj import Transformer
from PIL import Image

SOURCE = "Dorschel_IBCSO_Bed_500m.tif"
CREDIT = "Dorschel et al. (2022), IBCSO v2, via Quantarctica 4 · CC BY 4.0"
DOI = "https://doi.org/10.1594/PANGAEA.937574"


def build(source, public):
    with rasterio.open(source) as ds:
        field = ds.read(1, out_shape=(800, 800), masked=True, resampling=Resampling.average).astype(float).filled(np.nan)
        left,bottom,right,top=ds.bounds
        crs=ds.crs
    dx=(right-left)/800
    dy=(top-bottom)/800
    xm=left+(np.arange(800)+0.5)*dx
    ym=top-(np.arange(800)+0.5)*dy
    geo=Transformer.from_crs(crs,4326,always_xy=True)
    spil=Transformer.from_crs(crs,"ESRI:54099",always_xy=True)
    contour=contourpy.contour_generator(x=xm,y=ym,z=field)
    features=[]
    paths=[]
    for depth in [-500,-1000,-2000,-3000,-4000]:
        for line in contour.lines(depth):
            if len(line)<4:
                continue
            px,py=spil.transform(line[:,0],line[:,1])
            paths.append([[round(x),round(y)] for x,y in zip(px,py)])
            lon,lat=geo.transform(line[:,0],line[:,1])
            for part in np.split(np.column_stack((lon,lat)),np.flatnonzero(np.abs(np.diff(lon))>180)+1):
                if len(part)>=2:
                    features.append({"type":"Feature","properties":{"depth_m":depth,"feature":"IBCSO v2"},"geometry":{"type":"LineString","coordinates":np.round(part,4).tolist()}})
    science=public/"science"
    (science/"one_ocean_isobaths.json").write_text(json.dumps(paths,separators=(",",":")))
    output=public/"science/ibcso_isobaths_wgs84.geojson"
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps({"type":"FeatureCollection","source":DOI,"license":"CC BY 4.0","features":features},separators=(",",":")))
    entry=dict(name="bathymetry_contours",title="Isóbatas IBCSO v2",theme="Bathymetry",available=True,url="data/science/ibcso_isobaths_wgs84.geojson",source=CREDIT,source_url=DOI,source_crs=str(crs),target_crs="EPSG:4326",feature_count=len(features),bytes=output.stat().st_size,sha256=hashlib.sha256(output.read_bytes()).hexdigest(),license="CC BY 4.0",kind="derived_vector",reason=None)
    (science/"one_ocean_isobaths_metadata.json").write_text(json.dumps(entry,ensure_ascii=False,indent=2),encoding="utf-8")
    # A transparent regional overlay keeps the global Natural Earth map visible.
    half=15_000_000
    size=1536
    axis=((np.arange(size)+0.5)/size*2-1)*half
    inverse=Transformer.from_crs("ESRI:54099",crs,always_xy=True)
    surface=np.zeros((size,size,4),dtype=np.uint8)
    gy,gx=np.gradient(field,dy,dx)
    for i,v in enumerate(-axis):
        x,y=inverse.transform(axis,np.full(size,v))
        valid=np.isfinite(x)&np.isfinite(y)&(x>=left)&(x<right)&(y<=top)&(y>bottom)
        col=((x[valid]-left)/dx).astype(int)
        row=((top-y[valid])/dy).astype(int)
        z=field[row,col]
        ok=np.isfinite(z)&(z<0)
        t=np.clip(1+z[ok]/5500,0,1)
        shade=np.clip(np.nan_to_num((gy[row,col]-gx[row,col])[ok])*5,-0.4,0.4)+1
        stops=np.array([[7,24,43],[18,72,114],[40,120,168]])
        rgb=np.column_stack([np.interp(t,[0,.5,1],channel) for channel in stops.T])*shade[:,None]
        surface[i,np.flatnonzero(valid)[ok],:3]=rgb.clip(0,255).astype(np.uint8)
        surface[i,np.flatnonzero(valid)[ok],3]=255
    # Blend the survey boundary into the global ocean, preserving the land mask.
    from scipy.ndimage import distance_transform_edt
    covered = surface[:, :, 3] > 0
    feather = np.minimum(distance_transform_edt(covered) / 14, 1)
    ocean = np.array(Image.open(science / "one_ocean_land.png")) == 1
    surface[:, :, 3] = np.round(255 * feather * ocean).astype(np.uint8)
    Image.fromarray(surface).save(science/"one_ocean_relief.png",optimize=True)


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--source",type=Path,default=Path("C:/AMOH/data/quantarctica/v4/raw/Quantarctica4/TerrainModels/IBCSO")/SOURCE)
    p.add_argument("--public",type=Path,default=Path("apps/web/public/data"))
    args=p.parse_args()
    build(args.source,args.public)
