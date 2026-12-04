"""2D toy advection-diffusion and synthetic depth-change scenarios.
No real wreck inputs, site inference, field thresholds or lifting model."""
from pathlib import Path
from itertools import product
import csv, json
import numpy as np
HERE=Path(__file__).resolve().parent
rng=np.random.default_rng(422)
dx=.2
x=np.arange(-40,125+dx,dx)
y=np.arange(-70,70+dx,dx)
X,Y=np.meshgrid(x,y)
px,py=np.meshgrid(np.linspace(-3,3,60),np.linspace(-3,3,60))
truth=.20*np.exp(-(px**2+py**2)/(2*.70**2))
target=truth>=.10
rows=[]
for u,D,quality in product([.05,.25,.50],[.005,.03,.15],["clara","media","baja"]):
    t=120
    var=.5**2+2*D*t
    cx=u*t
    G=np.exp(-((X-cx)**2+Y**2)/(2*var))/(2*np.pi*var)
    mass=float(G.sum()*dx**2)
    centroid=float((G*X).sum()*dx**2/mass)
    spread=float(np.sqrt((G*Y**2).sum()*dx**2/mass))
    assert abs(mass-1)<.001 and abs(centroid-cx)<.003 and abs(spread-np.sqrt(var))<.003
    # Assumed per-survey random error; not a vendor specification.
    optical={"clara":.018,"media":.055,"baja":.095}[quality]
    acoustic=.045  # Placeholder; no multipath, shadow or systematic bias modeled.
    r={"u_m_s":u,"D_m2_s":D,"visibilidad_supuesta":quality,
       "centro_pluma_m":round(centroid,2),"sigma_pluma_m":round(spread,2),
       "masa_relativa":round(mass,6)}
    scores=[]
    for mode,s in [("optico",optical),("acustico",acoustic)]:
        # Difference between two independent noisy epochs averaged over four repeats.
        obs=truth+rng.normal(0,s*np.sqrt(2)/2,truth.shape)
        pred=obs>=.10
        tp=np.count_nonzero(pred&target)
        f1=2*tp/max(1,np.count_nonzero(pred)+np.count_nonzero(target))
        r["F1_"+mode]=round(float(f1),3)
        scores.append(float(f1))
    # Comparative offline result only. No authority to deploy.
    r["preferencia_digital"]=("datos insuficientes" if max(scores)<.70 else
                             "optico" if scores[0]>=scores[1] else "acustico")
    rows.append(r)
with (HERE/"escenarios_sinteticos.csv").open("w",encoding="utf-8",newline="") as f:
    w=csv.DictWriter(f,fieldnames=rows[0]); w.writeheader(); w.writerows(rows)
report={q:{k:round(float(np.mean([r[k] for r in rows if r["visibilidad_supuesta"]==q])),3)
           for k in ("F1_optico","F1_acustico")} for q in ("clara","media","baja")}
res={"escenarios":len(rows),"chequeos_fisicos":"masa, centroide y dispersión coinciden con solución ideal",
     "desplazamiento_ideal_m":[min(r["centro_pluma_m"] for r in rows),max(r["centro_pluma_m"] for r in rows)],
     "F1_promedio":report,
     "alcance":"Simulación didáctica. No está calibrada ni usa batimetría, corrientes o datos del San José."}
(HERE/"resultado_escenarios.json").write_text(json.dumps(res,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
print(json.dumps(res,indent=2,ensure_ascii=False))
