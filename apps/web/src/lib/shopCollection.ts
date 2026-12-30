// SPDX-License-Identifier: AGPL-3.0-or-later
import { PRODUCTS, type Group, type Product } from './shop';

// Fichas v3 en el orden del documento del 28 de diciembre.
// Son propuestas de diseño. Las cifras impresas son motivos gráficos.
const GROUP = {
  'Frases del sur': 'Ropa y calle', Ropa: 'Ropa y calle', Accesorios: 'Ropa y calle',
  Tenis: 'Ropa y calle', Tablas: 'Tablas', Relojes: 'Relojes', Joyas: 'Joyas',
  Objetos: 'Coleccionables', Casa: 'Casa', 'Piezas únicas': 'Piezas únicas',
} as const satisfies Record<string, Group>;

type Series = keyof typeof GROUP;
interface Design {
  id: string;
  series: Series;
  name: string;
  line: string;
  made: string;
  plan: string;
}

function design(id: string, series: Series, name: string, line: string, made: string, plan: string): Design {
  return { id, series, name, line, made, plan };
}

export const DESIGNS = [
  design('frase', 'Frases del sur', 'No hay osos', 'Viven en el Ártico. Al otro lado.', 'Una línea naranja cruza la silueta de un oso polar dibujado con caracteres ASCII.', 'Camiseta blanca de algodón · 240 g/m²'),
  design('frio', 'Frases del sur', 'Muerto de frío', 'Gracias por preguntar.', 'Miles de puntos blancos dibujan un pingüino fantasma sobre el algodón negro lavado.', 'Camiseta negra de algodón · 240 g/m²'),
  design('noche', 'Frases del sur', 'Seis meses de noche', 'Y tú con sueño.', 'Un pingüino emperador duerme bajo un cielo de caracteres ASCII. Su plumaje cambia de tono con la luz.', 'Camiseta azul noche · Tinta nacarada'),
  design('hielo', 'Frases del sur', 'El hielo no miente', 'Las cifras se derriten.', 'Doce columnas de números se alargan hasta caer en gotas sobre el algodón blanco.', 'Camiseta de algodón · 240 g/m²'),
  design('kriltee', 'Frases del sur', 'Sin kril no hay ballenas', 'Una ballena hecha de kril.', 'Los puntos blancos y turquesa se agrupan en los pliegues del vientre y se dispersan en la cola.', 'Camiseta negra de algodón · 240 g/m²'),
  design('sur', 'Frases del sur', 'Al sur de todo', 'Sin vecinos. 29 países votan.', 'Cada manga lleva una frase. En la espalda, los caracteres blancos dibujan la Antártida.', 'Manga larga azul noche · 220 g/m²'),

  design('sudadera', 'Ropa', 'Capucha Muerto de frío', 'Un fantasma en el pecho.', 'El pingüino de luz se asoma por encima del bolsillo. Los cordones terminan en nácar pulido.', 'Algodón perchado · 420 g/m²'),
  design('cifras', 'Ropa', 'Camiseta Cifras', 'El hielo en columnas.', 'El estampado recorre la prenda de costura a costura. La tinta nacarada destaca algunas cifras.', 'Algodón azul noche · 240 g/m²'),
  design('camiseta', 'Ropa', 'Camiseta La O', 'El océano al frente. El vacío, en el centro.', 'La Antártida aparece en el espacio que deja el símbolo de OLEA.', 'Algodón azul noche · Tinta nacarada'),
  design('polo', 'Ropa', 'Polo 60 Sur', 'Tres botones de nácar.', 'El símbolo bordado a la izquierda hace juego con la línea blanca del cuello y las mangas.', 'Piqué de algodón · 220 g/m²'),
  design('liga', 'Ropa', 'Camiseta Liga Polar', 'El paralelo 60 entra a la cancha.', 'El número lleva pequeños dígitos sobre sarga negra y un borde de hilo iridiscente.', 'Malla de baloncesto · Ribetes blancos'),
  design('gorro', 'Ropa', 'Gorro 60 Sur', 'Punto acanalado y borde de nácar.', 'Una etiqueta tejida marca los 60° sur en la vuelta del gorro.', 'Mezcla de merino · Azul noche'),

  design('gafas', 'Accesorios', 'Gafas Blanco', 'De transparente a esmeralda.', 'La montura de puente alto integra una cámara y una luz en las esquinas. Una tira de nácar recorre cada patilla.', 'Acetato grafito · Lentes fotocromáticos'),
  design('bolsa', 'Accesorios', 'Bolsa de lona', 'Carga libros, pan y convicciones.', 'El símbolo de OLEA se lee de lejos. De cerca aparecen los caracteres que lo forman.', 'Lona negra · 38 × 42 cm'),
  design('pulsera', 'Accesorios', 'Pulsera Un kilo', 'Siete cuentas de nácar.', 'Un nudo ajusta la trenza negra. La inscripción de la placa forma parte del diseño y no acredita una recogida de residuos.', 'Hilo de pesca trenzado · Placa de acero'),
  design('paraguas', 'Accesorios', 'Paraguas Ozono', 'Un agujero sobre la Antártida.', 'Al abrirlo aparece el continente en caracteres blancos. Un aro de nácar enmarca la abertura superior.', 'Sarga negra y fresno · 120 cm'),

  design('tenis', 'Tenis', 'Tenis Corriente', 'Para ir contra ella.', 'Una ola bordada en caracteres blancos recorre el costado. Los cordones pasan por aros de nácar.', 'Gamuza azul y lona cruda · Suela de caucho'),
  design('alto', 'Tenis', 'Tenis Rompehielos', 'Un témpano en el talón.', 'Una ventana transparente deja ver el iceberg de puntos de luz. La correa del tobillo cierra con una hebilla de nácar.', 'Caña alta · Cuero blanco y azul noche'),

  design('tablas', 'Tablas', 'Patinetas Nadie es dueño', 'Cinco tablas, cinco estampas.', 'La Antártida en ASCII, una ballena de kril, el hielo en nácar, el camuflaje y una aurora que brilla en la oscuridad.', 'Siete láminas de arce · Ruedas de 53 mm'),
  design('snowboard', 'Tablas', 'Snowboards Al Sur', 'Luz, temperatura y relieve.', 'Una tabla se ilumina de noche. Otra revela un glaciar con el frío. La tercera deja sentir el fondo marino bajo los dedos.', 'Madera, carbono y acero · 156 cm'),

  design('reloj90', 'Relojes', 'Reloj 90 Sur', 'El continente marca el contorno.', 'El bisel negro sigue la silueta de la Antártida alrededor de una sola lámina de nácar.', 'Caja de 42 mm · Cristal de zafiro'),
  design('correa', 'Relojes', 'Correa 90 Sur', 'Una hebra de luz.', 'Un hilo iridiscente recorre la trama negra de la correa ajustable para reloj inteligente.', 'Tejido negro · 45 mm'),
  design('buzo', 'Relojes', 'Reloj Fosa', 'Siete terrazas bajo el cristal.', 'La esfera desciende en círculos de nácar hasta la Antártida. El segundero lleva una punta naranja.', 'Acero y cerámica · Caja de 41 mm'),

  design('anillo', 'Joyas', 'Anillo Borde', 'Un continente que cabe en el dedo.', 'La costa antártica separa el oro pulido del martillado. Ocho garras sostienen la esmeralda.', 'Oro de 18 quilates · Esmeralda colombiana'),
  design('collar', 'Joyas', 'Dije La O', 'Una gota bajo el continente.', 'Pequeños cristales siguen el contorno interior del símbolo. Debajo cuelga una esmeralda en forma de pera.', 'Oro cepillado · Dije de 22 mm'),
  design('aretes', 'Joyas', 'Aretes Deshielo', 'Arriba el hielo. Abajo, la gota.', 'Una línea de oro separa la punta de cristal del cuerpo de nácar y la pequeña esmeralda en bruto.', 'Oro, nácar y cristal · 30 mm'),
  design('brazalete', 'Joyas', 'Brazalete Borde de hielo', 'Doce ondas para doce meses.', 'Cristales y zafiros blancos recorren las tres crestas más altas del brazalete abierto.', 'Plata de ley cepillada · 2 cm de ancho'),
  design('broche', 'Joyas', 'Broche Kril', 'Lo más importante del océano, en la solapa.', 'El tejido de iraca asoma entre los segmentos del cuerpo. Tres esmeraldas rematan la cola.', 'Bronce con baño de oro e iraca · 6 cm'),
  design('ballena', 'Joyas', 'Broche Ballena del sur', 'Un salto sobre esmeraldas.', 'La jorobada lleva cristales en las aletas. La iraca y el hilo de oro dibujan los pliegues del vientre.', 'Bronce con baño de oro e iraca · 7 cm'),
  design('pinguino', 'Joyas', 'Broche Pingüino emperador', 'La cría viaja sobre sus patas.', 'El pecho de nácar contrasta con el esmalte negro. La cría está tejida en iraca gris.', 'Nácar, iraca y esmalte · 5 cm'),
  design('pines', 'Joyas', 'Pines de esmalte', 'Seis miniaturas del sur.', 'El símbolo, un pingüino, un kril, un iceberg, un faro y una brújula comparten los bordes dorados.', 'Esmalte negro y nácar · 25 mm'),

  design('bloques', 'Objetos', 'Base de bloques', 'Una estación para armar.', 'Las piezas encajan por ranuras para construir una base, un faro, un témpano y dos pingüinos.', 'Plástico con fragmentos de nácar · Módulos de 4 cm'),
  design('kril', 'Objetos', 'Kril de escritorio', 'Puntos de luz en resina.', 'La silueta transparente deja ver los puntos suspendidos. Las patas y antenas son de latón.', 'Resina y piedra negra · 15 cm'),
  design('radio', 'Objetos', 'Radio Témpano', 'El amanecer sobre la mesa.', 'Una luz interior enciende el iceberg translúcido. El botón naranja permite aplazar la alarma.', 'Radio y despertador · 18 × 12 × 10 cm'),
  design('pinguinos', 'Objetos', 'Pila de pingüinos', 'Tres tamaños en equilibrio.', 'El pingüino negro sostiene al blanco y el blanco al pequeño de nácar.', 'Figuras de 12, 9 y 6 cm'),
  design('rov', 'Objetos', 'Core 11 de bolsillo', 'Un submarino en la palma de la mano.', 'La miniatura lleva una cámara bajo la cúpula frontal, dos brazos plegados y cuatro propulsores.', 'Modelo para impresión 3D · 10 cm'),

  design('tope', 'Casa', 'Tope Témpano', 'La mayor parte queda bajo la línea.', 'Una punta facetada sobresale del cuerpo moteado de nácar que sostiene la puerta.', 'Plástico prensado y nácar · 2 kg'),
  design('tempano', 'Casa', 'Lámpara Témpano', 'Alumbra la parte que nadie ve.', 'La luz nace bajo la línea del agua y deja la punta del iceberg casi a oscuras.', 'Lámpara de mesa translúcida · 35 cm'),
  design('reloj', 'Casa', 'Reloj sin husos', 'En el polo son todas las horas.', 'Cada una de las veinticuatro marcas se compone de caracteres blancos. Las agujas giran sobre una pequeña pieza de nácar.', 'Reloj de pared negro mate · 40 cm'),
  design('bandeja', 'Casa', 'Bandeja Plataforma', 'Deja las llaves en el fondo del mar.', 'Cinco escalones bajan hasta una incrustación de nácar en el fondo de la bandeja.', 'Plástico negro tallado · 30 × 20 cm'),
  design('vela', 'Casa', 'Vela Témpano', 'El hielo se derrite a la luz de la llama.', 'Una vela de cera blanca en forma de témpano sobre un plato negro mate.', 'Cera vegetal · 15 cm'),
  design('taza', 'Casa', 'Taza de campamento', 'Para el café que sí exportamos.', 'El borde y el símbolo de OLEA comparten el mismo azul sobre el esmalte blanco.', 'Acero esmaltado · 350 ml'),
  design('goteo', 'Casa', 'Cafetera Deshielo', 'Gota a gota.', 'Una franja de nácar recorre el embudo de cerámica que descansa sobre la jarra de vidrio.', 'Cerámica colombiana y vidrio de borosilicato'),
  design('pisapapeles', 'Casa', 'Pisapapeles 60 Sur', 'El continente bajo una gota de vidrio.', 'La cúpula amplía una Antártida dorada suspendida sobre un disco de nácar.', 'Vidrio y nácar · 8 cm'),
  design('botella', 'Casa', 'Botella OLEA', 'Llénala. Vacíala. Vuelve a llenarla.', 'El logo blanco resalta sobre el acabado negro mate. La tapa de acero tiene un asa.', 'Acero de doble pared · 750 ml'),
  design('libretas', 'Casa', 'Libretas de campo', 'Nunca se quedan sin batería.', 'Tres libretas de bolsillo con la Antártida en ASCII sobre la cubierta negra y hojas de puntos.', 'Papel cosido con hilo blanco · 9 × 14 cm'),
  design('afiches', 'Casa', 'Afiches', 'Tres miradas al océano Austral.', 'Hielo marino en ASCII, un banco de kril en puntos de luz y relieve submarino en tinta nacarada.', 'Marcos negros · 50 × 70 cm'),

  design('nacar', 'Piezas únicas', 'Océano de nácar', 'Las corrientes, astilla por astilla.', 'Cientos de fragmentos de nácar rodean una Antártida de piedra clara sobre laca negra.', 'Panel de laca, concha y piedra · 100 × 70 cm'),
  design('acero', 'Piezas únicas', 'Tarjeta de acero', 'Un arrecife en una esquina.', 'Una incrustación de nácar crece sobre una lámina de acero cepillado con los bordes biselados.', 'Muestra de diseño sin función bancaria'),
  design('caja', 'Piezas únicas', 'La caja del custodio', 'Se abre despacio. A propósito.', 'La caja azul noche reúne la tarjeta de acero, un pasaporte, una ficha de nácar y una carta.', 'Muestra de diseño · Papel de algodón'),
  design('tarjetas', 'Piezas únicas', 'Coral, Manglar y Antártida', 'Tres paisajes a escala de bolsillo.', 'Un arrecife en ASCII, un manglar de luz y una plataforma de hielo en tinta nacarada.', 'Muestras de diseño sin función bancaria'),
  design('moneda', 'Piezas únicas', 'Ficha Kril', 'No es dinero.', 'El arrecife sobresale en relieve sobre el metal dorado. La inscripción recorre el canto estriado.', 'Ficha de colección · 38 mm'),
  design('carro', 'Piezas únicas', 'Forro para carro', 'Camuflaje en caracteres ASCII.', 'Los caracteres forman manchas en azul noche, negro, grafito y gris sobre la carrocería de un vehículo eléctrico.', 'Vinilo de acabado satinado'),
];

export interface Photo { id: string; src: string; label: string }
export interface ShopEntry extends Product { photos: Photo[]; series?: Series; notice?: string }

// Mantener los avisos de las fichas originales también al cambiar su imagen.
const NOTICES: Partial<Record<string, string>> = {
  alto: 'Faltan la horma y el prototipo.',
  bloques: 'Falta la prueba de seguridad para niños.',
  pinguinos: 'Falta la prueba de seguridad para niños.',
  gafas: 'Falta el prototipo.',
  buzo: 'Faltan el prototipo y la prueba de presión. Todavía no lo mojes.',
  correa: 'Producto independiente, sin relación con Apple.',
  moneda: 'No se vende ni se cambia.',
  cifras: 'Las cifras de la imagen son ilustrativas y no representan mediciones reales.',
};

const extras: Record<string, [string, string][]> = {
  tablas: [['tabla4', 'Camuflaje · Base'], ['tabla4-2', 'Camuflaje · Lija'], ['tabla5', 'Seis meses de noche · Día y noche']],
  snowboard: [['snow1', 'Al Sur · Día'], ['snow1-2', 'Al Sur · Noche'], ['snow3', 'Fondo · Relieve']],
};

export function collection(images: ReadonlyMap<string, string>, preview: boolean): ShopEntry[] {
  const old = new Map(PRODUCTS.map(item => [item.id, item]));
  const items: ShopEntry[] = [];
  for (const spec of DESIGNS) {
    const { id, series } = spec;
    if (!images.has(id)) continue;
    const shots: [string, string][] = [[id, 'Principal'], [id + '-2', 'En uso'], [id + '-3', 'Detalle'], ...(extras[id] ?? [])];
    const photos = shots.flatMap(([key, label]) => {
      const src = images.get(key);
      return src ? [{ id: key, label, src }] : [];
    });
    if (!photos.length) continue;
    items.push({ group: GROUP[series], floor: '#ffffff', ...old.get(id), ...spec, photos, notice: NOTICES[id] });
    old.delete(id);
  }
  if (!preview) {
    for (const product of old.values()) {
      const src = import.meta.env.BASE_URL + 'marca/merch/' + product.id + '.webp';
      items.push({ ...product, photos: [{ id: product.id, src, label: 'Principal' }] });
    }
  }
  return items;
}
