// OLEA Dock R1 / BANCO SECO. Todas las dimensiones en mm.
// Exportar: openscad -o Base_R1.stl -D 'pieza="base"' dock.scad
// pieza = base | derecha | izquierda | montaje. El montaje no se imprime.
pieza="montaje";
ancho_celular=79; // medición con funda; solo visualización del montaje
almohadilla_lateral=1;
profundidad_disponible=19; // antes de almohadilla frontal/posterior
base_x=126; base_y=105; base_z=7; mordaza_z=4; elevacion=11;
anclaje_x=33; anclajes_y=[37,52];
carrera_min=32; carrera_max=48; // mitad de la abertura rígida
tornillo_d=4.5; cavidad_tuerca_af=7.35;
e=.02;
$fn=24;
function mitad()=ancho_celular/2+almohadilla_lateral;
assert(profundidad_disponible>=12 && profundidad_disponible<=19);
assert(cavidad_tuerca_af>7 && tornillo_d>4 && base_z>=6);

module placa() {
  difference() {
    union(){
      translate([-base_x/2,-20,0]) cube([base_x,base_y,base_z]);
      // Apoyo posterior central bajo: no cubre la zona habitual de cámaras.
      translate([-24,10+profundidad_disponible,base_z-e])
        cube([48,8,21+e+elevacion]);
      translate([-17,15+profundidad_disponible,base_z-e])
        hull() {cube([34,3,20+e+elevacion]); translate([0,19,0]) cube([34,3,1]);}
    }
    for(side=[-1,1]) {
      for(y=anclajes_y) {
        translate([side*anclaje_x,y,-e]) cylinder(d=tornillo_d,h=base_z+2*e);
        translate([side*anclaje_x,y,-e])
          rotate([0,0,30]) cylinder(d=cavidad_tuerca_af/cos(30),h=3.3+e,$fn=6);
      }
      for(y=[-10,73]) translate([side*53,y,-e]) cylinder(d=5.2,h=base_z+2*e);
    }
  }
}
module ranura(y) {
  hull() for(x=[anclaje_x-carrera_max,anclaje_x-carrera_min])
    translate([x,y,-e]) cylinder(d=tornillo_d,h=mordaza_z+2*e);
}
module derecha() {
  difference() {
    union(){
      // Pieza ancha para imprimir plana. Solo el tramo frontal soporta el teléfono.
      translate([-25,7,0]) cube([32,51,mordaza_z]);
      // Pedestal inferior: deja paso vertical para un cable acodado.
      translate([-10,7,mordaza_z-e]) cube([15,3+profundidad_disponible,elevacion+e]);
      // Tope frontal limitado a esquina. Deja el centro libre para el cable.
      translate([-10,7,mordaza_z+elevacion-e]) cube([15,3,7+e]);
      // Apoyo lateral corto: no alcanzará más de 11 mm desde el talón.
      translate([0,10,mordaza_z+elevacion-e]) cube([5,profundidad_disponible,11+e]);
    }
    for(y=anclajes_y) ranura(y);
  }
}
module izquierda(){mirror([1,0,0]) derecha();}
if(pieza=="base") placa();
else if(pieza=="derecha") derecha();
else if(pieza=="izquierda") izquierda();
else if(pieza=="montaje") {
  assert(mitad()>=carrera_min && mitad()<=carrera_max,
         "Mide el telefono con funda y sus almohadillas; fuera de carrera.");
  placa();
  color("orange") translate([mitad(),0,base_z]) derecha();
  color("orange") translate([-mitad(),0,base_z]) izquierda();
} else assert(false,"pieza desconocida");
