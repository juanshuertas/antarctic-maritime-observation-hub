"""Valida STL binarios y recorridos nominales. Python 3, sin dependencias."""
from collections import Counter, defaultdict
from pathlib import Path
import json, math, struct
HERE = Path(__file__).resolve().parent


def read(path):
    binary = path.read_bytes()
    n, = struct.unpack_from("<I", binary, 80)
    assert len(binary) == 84 + n * 50 and n > 0
    tris = []
    for i in range(n):
        face = struct.unpack_from("<12fH", binary, 84 + 50 * i)
        tris.append(tuple(tuple(round(q, 5) for q in face[j:j+3]) for j in (3,6,9)))
    return tris


def sub(a, b): return tuple(x-y for x, y in zip(a, b))


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def inspect(tris, expected_bbox):
    edges = Counter()
    unsigned = defaultdict(list)
    volume = 0
    for i, (a, b, c) in enumerate(tris):
        assert math.hypot(*cross(sub(b, a), sub(c, a))) > 1e-7
        volume += sum(x*y for x, y in zip(a,cross(b,c)))/6
        for k, l in ((a,b),(b,c),(c,a)):
            edges[(k,l)] += 1
            unsigned[tuple(sorted((k,l)))].append(i)
    assert volume > 0
    assert all(edges[(a,b)]==edges[(b,a)]==1 for a,b in edges)
    assert all(len(adj)==2 for adj in unsigned.values())
    neighbours = defaultdict(set)
    for j,k in unsigned.values():
        neighbours[j].add(k); neighbours[k].add(j)
    visited, todo = {0}, [0]
    while todo:
        for t in neighbours[todo.pop()] - visited:
            visited.add(t); todo.append(t)
    assert len(visited)==len(tris), 'Sólidos STL desconectados'
    flat = list(zip(*(v for tri in tris for v in tri)))
    bbox = [[min(a), max(a)] for a in flat]
    assert all(math.isclose(x,y,abs_tol=.02) for b,e in zip(bbox,expected_bbox) for x,y in zip(b,e))
    return {'triangulos':len(tris),'caja_mm':bbox,'volumen_mm3':round(volume,2),'solidos':1}


def vertical_intersects(tris, x, y):
    for a,b,c in tris:
        den = (b[1]-c[1])*(a[0]-c[0]) + (c[0]-b[0])*(a[1]-c[1])
        if abs(den) < 1e-12:
            continue
        aa = ((b[1]-c[1])*(x-c[0]) + (c[0]-b[0])*(y-c[1]))/den
        bb = ((c[1]-a[1])*(x-c[0]) + (a[0]-c[0])*(y-c[1]))/den
        if min(aa,bb,1-aa-bb)>-1e-7:
            return True
    return False


def bolt_probe(tris,x,y):
    for i in range(16):
        a=math.tau*i/16
        assert not vertical_intersects(tris,x+2*math.cos(a),y+2*math.sin(a)), (x,y,a)


def main():
    files = {'base':'Base_R1','derecha':'Mordaza_Derecha_R1','izquierda':'Mordaza_Izquierda_R1'}
    expected = {'base':[[-63,63],[-20,85],[0,39]],'derecha':[[-25,7],[7,58],[0,26]],
                'izquierda':[[-7,25],[7,58],[0,26]]}
    meshes = {k:read(HERE/(n+'.stl')) for k,n in files.items()}
    report = {k:inspect(m,expected[k]) for k,m in meshes.items()}
    for y in [37,52]:
        bolt_probe(meshes['base'],33,y)
        bolt_probe(meshes['base'],-33,y)
        for p in range(32,49):
            bolt_probe(meshes['derecha'],33-p,y)
            bolt_probe(meshes['izquierda'],p-33,y)
    assert vertical_intersects(meshes['base'],0,20)
    assert vertical_intersects(meshes['derecha'],0,15)
    report['carrera']={'posiciones_mm_por_lado':17,'orificios_por_mordaza':2,
                       'muestra_circunferencia_M4':16,'abertura_rigida_nominal_mm':[64,96]}
    report['limitacion']='No se imprimió; no evalúa fricción, estabilidad, fundas, resistencia ni torsión.'
    output = json.dumps(report,ensure_ascii=False,indent=2)
    (HERE/'resultado_cad.json').write_text(output+'\n',encoding='utf-8')
    print(output)


if __name__ == '__main__': main()
