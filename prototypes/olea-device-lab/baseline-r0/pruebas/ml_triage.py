"""ML feasibility test on artificial surfaces only; scene-level split."""
import json
from pathlib import Path
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score, precision_score, recall_score

def samples(seed,n,kind):
    rng=np.random.default_rng(seed)
    x,y=np.meshgrid(np.linspace(-3,3,32),np.linspace(-3,3,32))
    a,b=[],[]
    for i in range(n):
        s=rng.choice([.018,.045,.055,.095] if kind!="transfer" else [.075,.14])
        ox,oy=rng.uniform(-1,1,2)
        wx,wy=rng.uniform(.4,1,2)
        if kind in ["test","transfer"]: wy*=1.5
        field=rng.uniform(.13,.25)*np.exp(-((x-ox)**2/wx**2+(y-oy)**2/wy**2)/2)
        z=field+rng.normal(0,s,field.shape)
        if kind=="transfer":
            z=z+.045*np.sin(x*2+y)
        pad=np.pad(z,1,mode="edge")
        local=sum(pad[j:j+32,k:k+32] for j in range(3) for k in range(3))/9
        f=np.stack([z,local,local/s,np.full_like(z,s)],axis=-1)
        a.append(f.reshape(-1,4))
        b.append((field>=.10).ravel())
    return np.concatenate(a),np.concatenate(b)

def metrics(y,p):
    return {k:round(fn(y,p,zero_division=0),3) for k,fn in
            (("F1",f1_score),("precision",precision_score),("recobrado",recall_score))}
a,b=samples(12,36,"train")
model=LogisticRegression(max_iter=1000).fit(a,b)
v,y=samples(77,12,"validation")
p=model.predict_proba(v)[:,1]
threshold=max(np.linspace(.10,.85,16),key=lambda t:f1_score(y,p>=t))
out={"entrenamiento_escenas":36,"validacion_escenas":12,"umbral_ML":round(float(threshold),2),
     "regla_suavizada":"Promedio 3×3, umbral 0.10 m en la escena ficticia",
     "proposito":"Priorizar revisión humana, no atribuir daño ni autorizar intervención."}
for seed,kind in [(153,"test"),(239,"transfer")]:
    a,b=samples(seed,18,kind)
    out[kind]={"escenas":18,"regla_simple":metrics(b,a[:,0]>=.10),
               "regla_suavizada":metrics(b,a[:,1]>=.10),
               "ML":metrics(b,model.predict_proba(a)[:,1]>=threshold)}
p=Path(__file__).with_name("resultado_ml.json")
p.write_text(json.dumps(out,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
print(p.read_text())
