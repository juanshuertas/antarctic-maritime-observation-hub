// OLEA Heritage R0. Unidades: mm. Pieza de laboratorio, no sumergible.
largo=130; ancho=45; espesor=5;
tramo=100; separacion=25; diametro=8; profundidad=0.65;
assert(tramo + diametro < largo && separacion + diametro < ancho);
assert(profundidad > 0 && profundidad < espesor);
$fn=48;
difference() {
  cube([largo,ancho,espesor]);
  for(x=[(largo-tramo)/2,(largo+tramo)/2])
    for(y=[(ancho-separacion)/2,(ancho+separacion)/2])
      translate([x,y,espesor-profundidad]) cylinder(d=diametro,h=profundidad+0.1);
  translate([largo/2,ancho/2,espesor-profundidad]) cylinder(d=diametro,h=profundidad+0.1);
}
