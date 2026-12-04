"""Run: python pruebas/validar.py   (Python 3 + numpy).
CAD mesh and synthetic planar metrology. No physical/field test."""
from pathlib import Path
from collections import Counter
import re, math, struct, json
import numpy as np
ROOT=Path(__file__).resolve().parents[1]

def faces(path):
    raw=path.read_bytes()
    if len(raw)>84 and len(raw)==84+50*struct.unpack_from("<I",raw,80)[0]:
        t=[struct.unpack_from("<12fH",raw,p)[3:12] for p in range(84,len(raw),50)]
        return [tuple(tuple(round(q,5) for q in f[i:i+3]) for i in (0,3,6)) for f in t]
    vs=[tuple(round(float(v),5) for v in s) for s in re.findall(rb'vertex\s+(\S+)\s+(\S+)\s+(\S+)',raw)]
    assert vs and len(vs)%3==0
    return [tuple(vs[i:i+3]) for i in range(0,len(vs),3)]

def mesh(file, expected):
    fs=faces(ROOT/"CAD"/file)
    edges=Counter(); directed=Counter()
    for f in fs:
        a,b,c=f
        assert len(set(f))==3 and np.linalg.norm(np.cross(np.subtract(b,a),np.subtract(c,a)))>1e-8
        for u,v in [(a,b),(b,c),(c,a)]:
            edges[tuple(sorted((u,v)))]+=1
            directed[u,v]+=1
    assert all(n==2 and directed[u,v]==directed[v,u]==1 for (u,v),n in edges.items())
    arr=np.array(fs)
    dimensions=np.ptp(arr,axis=(0,1))
    assert np.allclose(dimensions,expected,atol=.011),dimensions
    vol=sum(float(np.dot(a,np.cross(b,c)))/6 for a,b,c in arr)
    assert vol>0
    return {"triangulos":len(fs),"dimensiones_mm":dimensions.tolist(),"volumen_mm3":round(vol,2),"bordes":"2 caras opuestas por arista"}

def calibrate(src,dst):
    rows=[]; y=[]
    for (x0,y0),(u,v) in zip(src,dst):
        rows.extend([[x0,y0,1,0,0,0,-u*x0,-u*y0],[0,0,0,x0,y0,1,-v*x0,-v*y0]])
        y.extend([u,v])
    return np.append(np.linalg.solve(rows,y),1).reshape(3,3)

def apply(H,p):
    q=np.c_[p,np.ones(len(p))]@H.T
    return q[:,:2]/q[:,2:]

def exercise(seed=78):
    rng=np.random.default_rng(seed)
    marks=np.array([[15.,10.],[115.,10.],[115.,35.],[15.,35.]])
    ctrl=np.array([[65.,22.5]])
    refs=np.array([[28.,17.],[92.,28.]])
    dist=lambda p: float(np.linalg.norm(p[1]-p[0]))
    target=dist(refs)
    errs=[]; ctrlerrs=[]; naive=[]
    for j in range(120):
        ang=rng.uniform(-.7,.7)
        A=np.array([[math.cos(ang),-math.sin(ang)],[math.sin(ang),math.cos(ang)]])
        H=np.eye(3); H[:2,:2]=rng.uniform(3.9,7)*A
        H[:2,2]=rng.uniform(60,140,2)
        H[2,:2]=rng.uniform(-.0015,.002,2)
        # Independently perturbed pixel centres; no image detector tested.
        pm=apply(H,marks)+rng.normal(0,.30,(4,2))
        pc=apply(H,ctrl)+rng.normal(0,.30,(1,2))
        pr=apply(H,refs)+rng.normal(0,.30,(2,2))
        inv=calibrate(pm,marks)
        errs.append(abs(dist(apply(inv,pr))-target))
        ctrlerrs.append(float(np.linalg.norm(apply(inv,pc)-ctrl)))
        naive.append(abs(100*dist(pr)/dist(pm[:2])-target))
    peak=float(np.quantile(errs,.95))
    assert peak <= .75, peak
    assert np.quantile(naive,.95)>peak
    return {"escenas_sinteticas":len(errs),"ruido_px_sigma":.3,"longitud_de_control_mm":round(target,3),
            "error_longitud_p95_mm":round(peak,3),"error_centro_independiente_p95_mm":round(float(np.quantile(ctrlerrs,.95)),3),
            "error_escala_px_simple_p95_mm":round(float(np.quantile(naive,.95)),3),"umbral_sintetico_p95_mm":.75}

if __name__=="__main__":
    report={"barra":mesh("Barra_escala_100mm.stl",[130,45,5]),
            "soporte":mesh("Soporte_telefono_14mm.stl",[100,84,33]),
            "metrologia_planar":exercise(),"limitaciones":"Sin impresión, imágenes reales, reconstrucción 3D, inmersión, cargas ni ensayos espaciales."}
    s=json.dumps(report,indent=2,ensure_ascii=False)
    (ROOT/"pruebas"/"resultado.json").write_text(s+"\n",encoding="utf-8")
    print(s)
