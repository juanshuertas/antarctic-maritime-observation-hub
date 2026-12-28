// SPDX-License-Identifier: AGPL-3.0-or-later
// Acciones por el mar y la Antártida: qué hacer, cuánto toma, a qué meta apunta y cómo saber si sirvió.
// Los pasos para armar un plan siguen, con nuestras palabras, la guía del PNUD para jóvenes (2022).
import { SDG_GOALS } from './sdg-data';

export type Time = 'cinco' | 'tarde' | 'colegio';
export interface Action { id: string; title: string; what: string; steps: string[]; time: Time; mins: string; hard: 1 | 2 | 3; who: 'solo' | 'grupo' | 'ambos'; sdg: number; target: string; proof: string; go: [string, string]; more?: [string, string]; care?: string; art: string }
export const TIMES: [Time, string][] = [['cinco', '5 minutos'], ['tarde', 'Una tarde'], ['colegio', 'Con tu colegio']];
export const HARD = ['', 'Fácil', 'Media', 'Exige'];
export const GUIDE = { name: 'SDG Guidebook for Youth in Action', who: 'PNUD Tailandia', year: '2022' };
export const TARGETS_URL = 'https://unstats.un.org/sdgs/indicators/Global-Indicator-Framework-after-2025-review-Spanish.pdf';

/** Las metas, resumidas por OLEA. El texto oficial está en el marco de indicadores de la ONU. */
export const TARGETS: Record<string, string> = {
  '4.4': 'Más jóvenes con habilidades técnicas', '4.7': 'Aprender para vivir de forma sostenible', '5.5': 'Mujeres en los puestos donde se decide', '6.3': 'Agua más limpia', '10.2': 'Que nadie quede por fuera', '11.6': 'Ciudades que manejan bien su basura',
  '12.5': 'Producir menos basura', '13.1': 'Estar listos ante el clima', '13.3': 'Entender el cambio climático', '14.1': 'Menos contaminación en el mar', '14.2': 'Costas y mares cuidados', '14.4': 'Pesca sin exceso', '14.a': 'Más ciencia del mar',
  '15.8': 'Frenar especies invasoras', '16.7': 'Decidir con la voz de todos', '16.10': 'Información pública para todos', '17.6': 'Compartir ciencia y tecnología', '17.17': 'Alianzas que funcionan', '17.18': 'Datos de buena calidad',
};
export const ACTIONS: Action[] = [
  { id: 'agua', title: 'Registra el agua que tienes cerca', what: 'Un río, una playa o un caño también cuentan.', time: 'cinco', mins: '5 min', hard: 1, who: 'solo', sdg: 14, target: '14.a', art: 'M0-20Q15-2 15 7A15 15 0 0 1-15 7Q-15-2 0-20ZM-7 8Q-7 15 1 15',
    steps: ['Párate en un lugar seguro y toma una foto con horizonte.', 'Pon el lugar y una nota: color, olor, basura, animales.', 'Envíala, o guárdala en tu aparato.'], proof: 'Otra persona podría volver al mismo punto solo con tu registro.', go: ['Registrar ahora', '/observatory?ver=observar'], care: 'Sin acercarte a los animales y sin caras en la foto.' },
  { id: 'fuente', title: 'Pregúntale a un dato quién es', what: 'Quién lo midió, cuándo y con qué permiso.', time: 'cinco', mins: '5 min', hard: 1, who: 'solo', sdg: 16, target: '16.10', art: 'M-4-18A14 14 0 1 0-3.9-18ZM6 6L19 19M-4-10V-3M-4 2V3',
    steps: ['Abre los datos del mapa y elige una capa.', 'Busca su fuente, su fecha y su licencia.', 'Cuéntaselo a alguien en una frase.'], proof: 'Tu frase dice quién, cuándo y de dónde. Si falta una, sigue buscando.', go: ['Abrir los datos', '/observatory?ver=datos'] },
  { id: 'foto', title: 'Revisa una foto de la Antártida', what: 'Hay miles. Alguna está mal puesta.', time: 'cinco', mins: '5 min', hard: 1, who: 'solo', sdg: 17, target: '17.18', art: 'M-20-12H-9L-5-18H5L9-12H20V16H-20ZM0-6A8 8 0 1 0 .1-6Z',
    steps: ['Abre la Antártida en 4D y escoge una foto.', 'Mira en su página el autor, la fecha y el lugar.', 'Si algo no cuadra, avísanos con el enlace.'], proof: 'Quedó escrito qué dato falla y cuál es el correcto. Que todo cuadre también es un resultado.', go: ['Ver las fotos', '/observatory?ver=fotos4d'], more: ['Avisar un error', 'https://github.com/juanshuertas/antarctic-maritime-observation-hub/issues/new'] },
  { id: 'adivina', title: 'Adivina primero, comprueba después', what: 'Una pregunta al día sobre el hielo y el mar.', time: 'cinco', mins: '2 min', hard: 1, who: 'solo', sdg: 13, target: '13.3', art: 'M-8-7Q-8-17 1-17Q11-17 11-8Q11-1 1 2V7M1 14V15',
    steps: ['Responde sin buscar.', 'Lee la respuesta y abre la fuente.', 'Hazle la misma pregunta a alguien en la cena.'], proof: 'Una semana después todavía recuerdas la cifra, o por qué fallaste.', go: ['La pregunta de hoy', '/logros'] },
  { id: 'pescado', title: 'Pregunta qué pez es', what: 'Tres preguntas en la pescadería. Sin regañar a nadie.', time: 'cinco', mins: '5 min', hard: 1, who: 'solo', sdg: 14, target: '14.4', art: 'M-20 0Q-6-15 10 0Q-6 15-20 0ZM10 0L20-9V9ZM-11-2V-1',
    steps: ['Pregunta la especie, de dónde viene y si está en veda.', 'Apunta las tres respuestas, también los «no sé».', 'Compara con la pesca de kril en el mapa.'], proof: 'La próxima compra cambia, o quien vende averigua la respuesta.', go: ['Ver la pesca en el mapa', '/observatory?ver=ods&ods=2'] },
  { id: 'plastico', title: 'Cuenta tu plástico de hoy', what: 'Solo lo que usaste una vez.', time: 'cinco', mins: '5 min y una semana', hard: 1, who: 'ambos', sdg: 12, target: '12.5', art: 'M-5-20H5V-13L9-6V20H-9V-6L-5-13ZM-9 2H9',
    steps: ['Anota cada empaque de un solo uso de hoy.', 'Elige uno que puedas dejar.', 'Cuenta otra vez el mismo día de la otra semana.'], proof: 'El segundo número es menor. Si no baja, cambia de empaque, no de meta.', go: ['Ver los microplásticos', '/observatory?ver=ods&ods=12'] },
  { id: 'botas', title: 'Cepilla las botas', what: 'En la Antártida es regla. En el páramo, buena idea.', time: 'cinco', mins: '5 min', hard: 1, who: 'ambos', sdg: 15, target: '15.8', art: 'M-12-19H1V2L16 7Q19 9 19 15H-12ZM-12 9H18',
    steps: ['Antes de salir, quita barro y semillas de suelas, velcros y bolsillos.', 'Bótalos a la basura, no al suelo.', 'Repite antes de cambiar de lugar.'], proof: 'No queda una sola semilla en el velcro. Foto de antes y después.', go: ['Mirar qué vive en el hielo', '/observatory?ver=hielo'] },
  { id: 'error', title: 'Encuéntranos un error', what: 'Un nombre, una fecha, un botón que no va.', time: 'cinco', mins: '5 min', hard: 1, who: 'solo', sdg: 17, target: '17.6', art: 'M-9-5Q-9-14 0-14Q9-14 9-5V6Q9 16 0 16Q-9 16-9 6ZM-9 0H-19M9 0H19M-8 9L-16 15M8 9L16 15M-6-13L-11-20M6-13L11-20',
    steps: ['Usa el mapa hasta que algo te moleste.', 'Escribe qué hiciste, qué esperabas y qué salió.', 'Publícalo en GitHub. El código es abierto.'], proof: 'Alguien lo puede repetir con tu texto. Si se corrige, llevas crédito.', go: ['Ir al mapa', '/observatory'], more: ['Reportar en GitHub', 'https://github.com/juanshuertas/antarctic-maritime-observation-hub/issues/new'] },

  { id: 'metros', title: 'Cien metros de orilla', what: 'Limpiar está bien. Contar lo que limpias está mejor.', time: 'tarde', mins: '3 horas', hard: 2, who: 'grupo', sdg: 14, target: '14.1', art: 'M-21 12Q-14 5-7 12T7 12T21 12M-16 0L16-14M-19-4L-13 4M13-18L19-10',
    steps: ['Midan 100 metros y marquen dos puntos fáciles de volver a encontrar.', 'Recojan y cuenten por tipo: tapas, botellas, redes, colillas. Anoten lo mayor de 2,5 cm.', 'Pesen todo, registren y entréguenlo a quien recicla.'], proof: 'Vuelven en un mes a los mismos 100 metros y comparan los dos conteos.', go: ['Registrar la jornada', '/observatory?ver=observar'], more: ['El método, en la NOAA', 'https://marinedebris.noaa.gov/monitoring/shoreline-monitoring-faqs'], care: 'Guantes, marea baja y un adulto. Agujas, químicos y animales muertos no se tocan: se avisa.' },
  { id: 'carta', title: 'Pídele un dato a una entidad', what: 'Es gratis, es tu derecho y tienen que responder.', time: 'tarde', mins: '40 min', hard: 2, who: 'ambos', sdg: 16, target: '16.10', art: 'M-20-13H20V14H-20ZM-20-13L0 4L20-13',
    steps: ['Elige una sola pregunta que se responda con un documento o una tabla.', 'Copia la carta que está en el sitio y cámbiale lo marcado.', 'Envíala y guarda el número de radicado.'], proof: 'Tienes el radicado y, en 10 días hábiles, el dato o la razón por la que no.', go: ['Buscar qué dato falta', '/observatory?ver=datos'], more: ['Peticiones en la DIMAR', 'https://www.dimar.mil.co/sistema-de-atencion-peticiones-pqrs'] },
  { id: 'dato', title: 'Baja un dato y hazle una gráfica', what: 'Una pregunta, una tabla, una línea.', time: 'tarde', mins: '1 hora', hard: 2, who: 'solo', sdg: 4, target: '4.4', art: 'M-19-18V18H19M-12 9L-3-2L4 4L16-13',
    steps: ['En Reportes, elige Datos y una capa.', 'Descarga la tabla y ábrela en una hoja de cálculo.', 'Haz una sola gráfica, con unidad, fecha y fuente.'], proof: 'Alguien la mira diez segundos y dice qué pasa. Si no, quítale cosas.', go: ['Descargar un dato', '/observatory?ver=reportes'] },
  { id: 'reporte', title: 'Haz el reporte que te gustaría leer', what: 'Un lugar, un tema, una hoja.', time: 'tarde', mins: '1 hora', hard: 2, who: 'ambos', sdg: 13, target: '13.3', art: 'M-14-20H7L15-12V20H-14ZM7-20V-12H15M-8-3H9M-8 4H9M-8 11H3',
    steps: ['Dibuja una zona en el mapa y elige el tema.', 'Ponle un título que diga algo.', 'Descarga el PDF y dáselo a una persona concreta.'], proof: 'Quien lo leyó te lo explica de vuelta sin mirar la hoja.', go: ['Hacer un reporte', '/observatory?ver=reportes'] },
  { id: 'canal', title: 'Sigue la bolsa hasta el mar', what: 'De tu calle al caño, del caño al río.', time: 'tarde', mins: '2 horas', hard: 2, who: 'grupo', sdg: 11, target: '11.6', art: 'M-18-18H-4V-4H8V8H18V18M12 12L18 18L24 12M-18-18V-10',
    steps: ['Busquen la alcantarilla más cercana y averigüen a qué río llega.', 'Caminen el tramo seguro y registren tres puntos donde entra basura.', 'Manden el mapa a la alcaldía con una petición pequeña.'], proof: 'Un punto de los tres cambió: una caneca, una reja, un horario de recolección.', go: ['Registrar los puntos', '/observatory?ver=observar'], care: 'Nunca dentro del canal ni con lluvia.' },
  { id: 'secchi', title: 'Fabrica un disco Secchi', what: 'Un plato blanco y negro que mide qué tan clara está el agua.', time: 'tarde', mins: '2 horas', hard: 2, who: 'grupo', sdg: 6, target: '6.3', art: 'M0-24V-9M0-9A14 9 0 1 0 .1-9ZM0-9V9M-14 0H14',
    steps: ['Pinten un disco de 20 cm en cuartos, blanco y negro. Cuélguenlo de una cuerda marcada.', 'Bájenlo desde un muelle hasta que no se vea. Anoten la profundidad.', 'Repitan tres veces y saquen el promedio.'], proof: 'Las tres medidas se parecen. Con una por mes, ya tienen una serie.', go: ['Registrar la medida', '/observatory?ver=observar'], more: ['El protocolo de GLOBE', 'https://www.globe.gov/documents/d/hydrosphere/water-transparency-secchi-disk-pdf'], care: 'Desde un muelle con baranda y con un adulto.' },
  { id: 'mujer', title: 'Busca a la científica que falta', what: 'Estuvo en el hielo y casi nadie la nombra.', time: 'tarde', mins: '2 horas', hard: 3, who: 'ambos', sdg: 5, target: '5.5', art: 'M0-20A9 9 0 1 0 .1-20ZM0-2V20M-9 9H9',
    steps: ['Encuentra a una investigadora polar de tu país.', 'Reúne dos fuentes que no sean la misma copiada.', 'Escribe diez líneas y publícalas donde se encuentren.'], proof: 'Al buscar su nombre aparece tu texto, con sus dos fuentes.', go: ['Ver las expediciones', '/expeditions'] },
  { id: 'escucha', title: 'Descríbele el hielo a quien no lo ve', what: 'Una lámina convertida en un audio de un minuto.', time: 'tarde', mins: '30 min', hard: 1, who: 'ambos', sdg: 10, target: '10.2', art: 'M-6-20H6V4H-6ZM-13-2Q-13 11 0 11Q13 11 13-2M0 11V20M-8 20H8',
    steps: ['Elige una lámina hecha con datos.', 'Graba qué forma tiene, qué significa y de dónde sale.', 'Pónsela a alguien con los ojos cerrados.'], proof: 'Esa persona dibuja algo parecido o te cuenta la idea.', go: ['Elegir una lámina', '/laminas'] },

  { id: 'clase', title: 'Una clase a 60 grados sur', what: 'Cuarenta y cinco minutos y ningún pingüino disfrazado.', time: 'colegio', mins: '1 clase', hard: 2, who: 'grupo', sdg: 4, target: '4.7', art: 'M-22-6L0-16L22-6L0 4ZM-12-1V11Q0 18 12 11V-1M22-6V8',
    steps: ['Hagan tres preguntas en papel, antes de empezar.', 'Repartan una lámina por mesa: cada mesa cuenta qué ve y quién lo midió.', 'Repitan las mismas tres preguntas al final.'], proof: 'Hay más respuestas correctas después que antes. Anoten los dos números.', go: ['Imprimir las láminas', '/laminas'] },
  { id: 'sitio', title: 'El mismo lugar, todo el año', what: 'Una foto al mes. La paciencia es el instrumento.', time: 'colegio', mins: '20 min al mes', hard: 3, who: 'grupo', sdg: 14, target: '14.2', art: 'M-18-14H18V18H-18ZM-18-5H18M-9-20V-10M9-20V-10M-5 7L0 12L9 1',
    steps: ['Escojan un punto de agua o de costa y dejen una marca discreta.', 'Cada mes, misma hora, misma dirección, mismos datos.', 'Cambien de responsable, no de método.'], proof: 'Cuatro meses seguidos sin huecos. Con eso ya se compara.', go: ['Hacer el primer registro', '/observatory?ver=observar'] },
  { id: 'consejo', title: 'Reunión del Tratado en el salón', what: 'Nadie gana la votación: hay que ponerse de acuerdo.', time: 'colegio', mins: '2 horas', hard: 3, who: 'grupo', sdg: 16, target: '16.7', art: 'M-20 3H20L15 12H-15ZM-12-6A5 5 0 1 0-11.9-6ZM12-6A5 5 0 1 0 12.1-6ZM0-13A5 5 0 1 0 .1-13Z',
    steps: ['Repartan papeles: ciencia, pesca, turismo, conservación y la secretaría.', 'Miren en el mapa una zona protegida y propongan una regla.', 'Nadie habla dos veces hasta que todos hablen una.'], proof: 'Hay un texto corto que todos firman, y todos hablaron.', go: ['Ver las áreas protegidas', '/observatory?ver=ods&ods=14'] },
  { id: 'simulacro', title: 'Si sube el agua, ¿por dónde salimos?', what: 'Un simulacro con cronómetro.', time: 'colegio', mins: '2 horas', hard: 3, who: 'grupo', sdg: 13, target: '13.1', art: 'M-21 14Q-14 7-7 14T7 14T21 14M0 4V-19M-9-10L0-19L9-10',
    steps: ['Busquen el plan de emergencias del colegio y léanlo. Sí, existe.', 'Marquen quién necesita ayuda para salir.', 'Hagan el recorrido con cronómetro y corrijan una cosa.'], proof: 'La segunda vez salen más rápido y nadie se queda atrás.', go: ['Ver el nivel del mar', '/pronostico'] },
  { id: 'mesa', title: 'Una mesa con tres sillas', what: 'Alguien que pesca, alguien que estudia y alguien que decide.', time: 'colegio', mins: '1 mes', hard: 3, who: 'grupo', sdg: 17, target: '17.17', art: 'M-20-4H20M-13-4V16M13-4V16M-16-18H-8V-9H-16ZM8-18H16V-9H8Z',
    steps: ['Inviten a tres personas que no suelan hablar entre ellas.', 'Lleven un dato del mapa y una sola pregunta.', 'Cierren con una tarea, un nombre y una fecha.'], proof: 'La tarea se cumplió en la fecha. Una foto del acta, no del almuerzo.', go: ['Preparar el dato', '/observatory?ver=reportes'] },
];
export const goalOf = (n: number) => SDG_GOALS.find(g => g.number === n)!;
export const actionsFor = (sdg: number) => ACTIONS.filter(a => a.sdg === sdg);

export const LETTER = `Señores
[NOMBRE DE LA ENTIDAD]

Asunto: petición de información

En ejercicio del derecho de petición (artículo 23 de la Constitución y Ley 1755 de 2015), solicito:

1. [EL DATO O DOCUMENTO], entre [FECHA] y [FECHA], en [LUGAR].
2. Si existe en tabla o archivo de datos, que me lo envíen en ese formato.
3. Si no lo tienen, que me digan qué entidad lo tiene.

Lo pido para [UNA FRASE: tarea, proyecto o reporte].

Recibo la respuesta en: [CORREO O DIRECCIÓN]

[NOMBRE COMPLETO Y DOCUMENTO]`;

export interface Plan { name: string; place: string; from: string; problem: string; people: string; left: string; goal: string; lead: Record<string, string> }
export interface Log { done: Record<string, string>; picked: string[]; plan: Plan }
const KEY = 'olea:acciones:v1', EMPTY: Plan = { name: '', place: '', from: '', problem: '', people: '', left: '', goal: '', lead: {} };
export function readLog(): Log { try { const q = JSON.parse(localStorage.getItem(KEY) ?? '{}'), known = (id: string) => ACTIONS.some(a => a.id === id); return { done: Object.fromEntries(Object.entries((q.done ?? {}) as Record<string, string>).filter(([id]) => known(id))), picked: ((q.picked ?? []) as string[]).filter(known), plan: { ...EMPTY, ...q.plan } }; } catch { return { done: {}, picked: [], plan: EMPTY }; } }
export function keepLog(log: Log): boolean { try { localStorage.setItem(KEY, JSON.stringify(log)); return true; } catch { return false; } }
