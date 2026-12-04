// OLEA Circular R0. Soporte de banco, teléfono no modificado. Unidades: mm.
ancho=100; fondo=84; base=5; ranura=14;
margen=26; alto_tope=8; alto_respaldo=28; espesor_respaldo=7;
assert(ranura>=8 && margen+7+ranura+espesor_respaldo+22 < fondo);
union() {
  cube([ancho,fondo,base]);
  for(x=[9,ancho-28])
    translate([x,margen,base-0.1]) cube([19,7,alto_tope+0.1]);
  translate([7,margen+7+ranura,base-0.1])
    cube([ancho-14,espesor_respaldo,alto_respaldo+0.1]);
  for(x=[7,ancho-14])
    translate([x,margen+7+ranura+espesor_respaldo-0.1,base-0.1])
      hull() {
        cube([7,19,1]);
        cube([7,1,alto_respaldo+0.1]);
      }
}
