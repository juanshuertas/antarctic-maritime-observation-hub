from pathlib import Path
import json, csv, hashlib, math
from datetime import datetime
import numpy as np
from PIL import Image,ImageOps
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error
from scipy.stats import spearmanr
import joblib
P=Path(__file__).parent
pwr=json.loads((P/'power_exact.json').read_text())
values=pwr['properties']['parameter']
manifest=json.loads((P/'frames_manifest.json').read_text())
ds=[]
def features(im):
 # Upper 35% only. Grid summaries preserve local contrast while avoiding most foreground pixels.
 im=im.crop((0,0,im.width,int(im.height*.35))).resize((128,48))
 a=np.asarray(im,dtype=float)/255.
 x=[]
 for sr in np.array_split(a,2):
  for c in np.array_split(sr,4,axis=1):
   g=c.mean(axis=2)
   x.extend([*c.mean(axis=(0,1)),g.std(),np.abs(np.diff(g,axis=1)).mean(),np.abs(np.diff(g,axis=0)).mean()])
 return x
for m in manifest:
 d=datetime.fromisoformat(m['utc'].replace('Z','+00:00'))
 k=d.strftime('%Y%m%d'); f=P/'frames'/m['file']
 if hashlib.sha256(f.read_bytes()).hexdigest()!=m['sha256']:raise ValueError('image changed')
 y=values['CLOUD_AMT'].get(k,-999)
 if not 0<=y<=100:continue
 with Image.open(f) as im:x=features(im.convert('RGB'))
 ds.append((d,x,float(y),float(values['ALLSKY_KT'].get(k,-999))))
assert len(ds)==len({d.date() for d,*_ in ds}) and len(ds)>=20
N=int(.73*len(ds)); tr=ds[:N]; te=ds[N:]
np.savez_compressed(P/'features_auditables.npz', X=np.array([r[1] for r in ds]), y=np.array([r[2] for r in ds]), dates=np.array([r[0].isoformat() for r in ds]), train_n=N)
assert tr[-1][0]<te[0][0]
ytr=np.array([r[2] for r in tr]);yte=np.array([r[2] for r in te])
def season(d):
 a=(d.timetuple().tm_yday-1)/365.*math.tau
 return [math.sin(a),math.cos(a)]
m=make_pipeline(StandardScaler(),Ridge(alpha=30)).fit([r[1] for r in tr],ytr)
s=make_pipeline(StandardScaler(),Ridge(alpha=5)).fit([season(r[0]) for r in tr],ytr)
pv=np.clip(m.predict([r[1] for r in te]),0,100)
sv=np.clip(s.predict([season(r[0]) for r in te]),0,100)
base=np.full(len(te),np.median(ytr))
def summary(v):
 rho=spearmanr(yte,v).statistic if np.ptp(v)>0 else np.nan
 return {'mae_pp':round(float(mean_absolute_error(yte,v)),3),'spearman':round(float(rho),3) if np.isfinite(rho) else None}
report={'train':len(tr),'test':len(te),'train_dates':[tr[0][0].date().isoformat(),tr[-1][0].date().isoformat()],'test_dates':[te[0][0].date().isoformat(),te[-1][0].date().isoformat()],'target':'NASA POWER/CERES daily CLOUD_AMT, regional context, not camera cloud ground truth','predicted_from':'camera frames only, upper 35%','numbers':{'camera_ridge':summary(pv),'calendar_ridge':summary(sv),'train_median':summary(base)}}
(P/'metricas.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
joblib.dump(m,P/'modelo_nubosidad.joblib')
with (P/'evaluacion_temporal.csv').open('w') as f:
 w=csv.writer(f);w.writerow(['foto_utc','cloud_amt_ceres_daily_pct','olea_camera_pred_pct','calendario_pred_pct','mediana_entrenamiento_pct','allsky_kt_contexto'])
 for r,a,b,c in zip(te,pv,sv,base):w.writerow([r[0].isoformat(),r[2],round(a,3),round(b,3),round(c,3),r[3]])
