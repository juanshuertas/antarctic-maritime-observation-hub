# SPDX-License-Identifier: AGPL-3.0-or-later
"""Traza la portada y la contraportada del pasaporte con luz simulada (Blender Cycles, módulo bpy).

    python brand/pasaporte.py front && python brand/pasaporte.py back

Es una libreta de proyecto: no lleva símbolos de Estado, zona de lectura mecánica ni símbolo de pasaporte electrónico.
"""
import bpy,cairosvg,re,sys,math
import tempfile
from pathlib import Path
R=str(Path(__file__).resolve().parents[1]/'apps/web')+'/'
T=tempfile.mkdtemp()
b=open(R+'src/lib/brand.ts').read(); MARK=re.search(r"MARK = '([^']+)'",b)[1]
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
def text(t,x,y,size,w,track=0):
    f=text.c.setdefault(w,instantiateVariableFont(TTFont(R+'public/fonts/Jost-Variable.woff2'),{'wght':w})); g=f.getGlyphSet(); m=f.getBestCmap(); k=size/f['head'].unitsPerEm; W=sum(f['hmtx'][m[ord(c)]][0]*k+track for c in t)-track; X=x-W/2; o=''
    for c in t:
        p=SVGPathPen(g); g[m[ord(c)]].draw(p); o+=f'<path transform="translate({X:.2f} {y}) scale({k:.5f} {-k:.5f})" d="{p.getCommands()}"/>'; X+=f['hmtx'][m[ord(c)]][0]*k+track
    return o
text.c={}
kind=sys.argv[-1]
rings=''.join(f'<circle r="{r}" fill="none" stroke="#fff" stroke-width="{w}"/>' for r,w in((57,.7),(60,.35)))
import random; random.seed(4)
ticks=''.join(f'<path transform="rotate({a})" d="M0 -61.5V{-64.5 if a%30 else -67}" stroke="#fff" stroke-width=".6"/>' for a in range(0,360,6))
front=text('OLEA',220,112,46,700,9)+text('OBSERVATORIO POLAR',220,140,13.5,500,4.6)+f'<g transform="translate(220 312) scale(1.72)"><path fill-rule="evenodd" d="{MARK}"/>{rings}{ticks}</g>'+text('Pasaporte científico',220,498,29,500,.4)+text('de campo',220,530,29,500,.4)+text('NO ES UN DOCUMENTO DE VIAJE',220,572,10,500,2.4)
back=f'<g transform="translate(220 312) scale(.62)"><path fill-rule="evenodd" d="{MARK}"/></g>'+text('juanshuertas.github.io',220,572,10,500,1.2)
svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 625"><rect width="440" height="625" fill="#000"/><g fill="#fff">{front if kind=="front" else back}</g></svg>'
cairosvg.svg2png(bytestring=svg.encode(),write_to=f'{T}/{kind}_m.png',output_width=2200)
bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
bpy.ops.mesh.primitive_plane_add(size=1); o=bpy.context.object; o.scale=(4.4,6.25,1); bpy.ops.object.transform_apply(scale=True)
m=bpy.data.materials.new('c'); m.use_nodes=True; N=m.node_tree.nodes; L=m.node_tree.links; N.clear(); o.data.materials.append(m)
def nd(t,**k):
    n=N.new(t)
    for a,v in k.items(): setattr(n,a,v)
    return n
co=nd('ShaderNodeTexCoord'); img=nd('ShaderNodeTexImage'); img.image=bpy.data.images.load(f'{T}/{kind}_m.png'); img.image.colorspace_settings.name='Non-Color'; L.new(co.outputs['UV'],img.inputs[0])
warp=nd('ShaderNodeTexNoise'); warp.inputs['Scale'].default_value=5; warp.inputs['Detail'].default_value=4; L.new(co.outputs['Object'],warp.inputs['Vector'])
mix=nd('ShaderNodeVectorMath',operation='MULTIPLY_ADD'); mix.inputs[1].default_value=(.13,.13,0); L.new(warp.outputs['Color'],mix.inputs[0]); L.new(co.outputs['Object'],mix.inputs[2])
def vor(scale,feat):
    v=nd('ShaderNodeTexVoronoi',feature=feat); v.inputs['Scale'].default_value=scale; L.new(mix.outputs[0],v.inputs['Vector']); return v
v1=vor(17,'DISTANCE_TO_EDGE'); v2=vor(39,'DISTANCE_TO_EDGE')
def ramp(src,a,b):
    r=nd('ShaderNodeMapRange'); r.inputs[1].default_value=a; r.inputs[2].default_value=b; r.interpolation_type='SMOOTHSTEP'; L.new(src,r.inputs[0]); return r.outputs[0]
g1=ramp(v1.outputs[0],0,.22); g2=ramp(v2.outputs[0],0,.25)
fine=nd('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value=70; fine.inputs['Detail'].default_value=6; L.new(co.outputs['Object'],fine.inputs['Vector'])
def math2(op,a,b):
    n=nd('ShaderNodeMath',operation=op)
    for i,v in enumerate((a,b)):
        if isinstance(v,(int,float)): n.inputs[i].default_value=v
        else: L.new(v,n.inputs[i])
    return n.outputs[0]
grain=math2('ADD',math2('ADD',math2('MULTIPLY',g1,.6),math2('MULTIPLY',g2,.28)),math2('MULTIPLY',fine.outputs[0],.22))
mask=img.outputs['Color']; inv=math2('SUBTRACT',1,mask)
# el dorado se estampa: baja el cuero y lo aplana, pero deja ver algo del grano
h=math2('ADD',math2('MULTIPLY',grain,math2('ADD',math2('MULTIPLY',inv,.72),.28)),math2('MULTIPLY',mask,-1.1))
bump=nd('ShaderNodeBump'); bump.inputs['Strength'].default_value=.62; bump.inputs['Distance'].default_value=.028; L.new(h,bump.inputs['Height'])
le=nd('ShaderNodeBsdfPrincipled'); cr=nd('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color=(.0016,.0018,.02,1); cr.color_ramp.elements[1].color=(.007,.0085,.085,1); L.new(grain,cr.inputs[0]); L.new(cr.outputs[0],le.inputs['Base Color']); le.inputs['Roughness'].default_value=.46; le.inputs['Specular IOR Level'].default_value=.45; L.new(bump.outputs[0],le.inputs['Normal'])
go=nd('ShaderNodeBsdfPrincipled'); go.inputs['Base Color'].default_value=(.86,.55,.19,1); go.inputs['Metallic'].default_value=1; L.new(math2('ADD',.2,math2('MULTIPLY',fine.outputs[0],.22)),go.inputs['Roughness']); L.new(bump.outputs[0],go.inputs['Normal'])
# desgaste pequeño del dorado en las crestas
wear=ramp(math2('ADD',fine.outputs[0],math2('MULTIPLY',g1,.12)),.735,.79); mm=math2('MULTIPLY',mask,math2('SUBTRACT',1,math2('MULTIPLY',wear,.8)))
ms=nd('ShaderNodeMixShader'); L.new(mm,ms.inputs[0]); L.new(le.outputs[0],ms.inputs[1]); L.new(go.outputs[0],ms.inputs[2]); out=nd('ShaderNodeOutputMaterial'); L.new(ms.outputs[0],out.inputs[0])
def area(loc,sz,sy,e,col=(1,1,1)):
    d=bpy.data.lights.new('a','AREA'); d.shape='RECTANGLE'; d.size=sz; d.size_y=sy; d.energy=e; d.color=col; q=bpy.data.objects.new('a',d); s.collection.objects.link(q); q.location=loc; q.rotation_euler=(-__import__('mathutils').Vector(loc)).to_track_quat('-Z','Y').to_euler()
area((-4.5,5.5,5),5,2,520,(1,.95,.88)); area((5,1,4),1.2,7,150,(.75,.85,1)); area((0,-7,3.5),6,1.5,110)
w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.25,.3,.42,1); w.node_tree.nodes['Background'].inputs[1].default_value=.5
c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=6.25; q=bpy.data.objects.new('c',c); s.collection.objects.link(q); q.location=(0,0,9); s.camera=q
s.render.engine='CYCLES'; s.cycles.samples=40; s.cycles.use_denoising=True; s.render.resolution_x=1056; s.render.resolution_y=1500; s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'; s.view_settings.exposure=.5; s.render.filepath=R+f'public/pasaporte/{kind}.png'; bpy.ops.render.render(write_still=True)
