// SPDX-License-Identifier: AGPL-3.0-or-later
// «¿De quién es el mar?»: la revista de oceanopolítica y geopolítica de OLEA, número 1 (enero de 2027). Texto escrito a
// mano. Cada cifra tiene fuente y fecha en su hoja; lo que es opinión lo dice, y va con la postura contraria.
import { bars, giga, info, linea, lista, mapa, path, name, type P } from './edition-kit';
import { debate, glosa, nota, type Analysis, type Ref } from './analisis-kit';

// Fuentes, una sola vez. Los textos las citan por nombre.
const S = {
  consultivas: ['Opinio Juris, «The 2026 deadlock over consultative status under the Antarctic Treaty», 20 de agosto de 2026', 'https://opiniojuris.org/2026/08/20/the-2026-deadlock-over-consultative-status-under-the-antarctic-treaty/'],
  incheon: ['European Polar Board, Reunión Consultiva del Tratado Antártico 2027', 'https://www.europeanpolarboard.org/events/antarctic-treaty-consultative-meeting/'],
  protocolo: ['Protocolo de Madrid de 1991, texto en inglés (Universidad de Oslo)', 'https://jus.uio.no/english/services/library/treaties/06/6-08/antarctic-environmental-protocol.html'],
  madrid: ['División Antártica Australiana, «The Madrid Protocol»', 'https://www.antarctica.gov.au/law-and-treaty/the-madrid-protocol'],
  ccamlr: ['Mongabay, «High expectations but no agreement on Antarctic marine protection, krill fishing», noviembre de 2026', 'https://news.mongabay.com/2026/11/high-expectations-but-no-agreement-on-antarctic-marine-protection-krill-fishing/'],
  bbnj: ['IISD SDG Knowledge Hub, «BBNJ Agreement enters into force», enero de 2026', 'https://sdg.iisd.org/news/bbnj-agreement-enters-into-force/'],
  cop1: ['Earth Negotiations Bulletin (IISD), COP1 del Acuerdo BBNJ, 11 a 22 de enero de 2027', 'https://enb.iisd.org/marine-biodiversity-beyond-national-jurisdiction-bbnj-cop1'],
  silla: ['La Silla Vacía, «Arranca tratado para proteger vida en alta mar sin Colombia», 19 de enero de 2026', 'https://www.lasillavacia.com/silla-amazonia/amazonia-en-breve/arranca-tratado-para-proteger-vida-en-alta-mar-sin-colombia/'],
  isa: ['Earth Negotiations Bulletin (IISD), Consejo de la ISA, 31.º periodo, parte II, 13 a 31 de julio de 2026', 'https://enb.iisd.org/international-seabed-authority-isa-council-31-2-summary'],
  isa32: ['Autoridad Internacional de los Fondos Marinos, 32.º periodo de sesiones (2027)', 'https://isa.org.jm/sessions/32nd-session-2027/'],
  eia: ['EIA de Estados Unidos, «World Oil Transit Chokepoints», actualizado el 3 de marzo de 2026', 'https://www.eia.gov/international/content/analysis/special_topics/World_Oil_Transit_Chokepoints'],
  cables: ['TeleGeography, mapa de cables submarinos 2026', 'https://resources.telegeography.com/2026-submarine-cable-map'],
  cij: ['Earth Negotiations Bulletin (IISD), opinión consultiva de la CIJ sobre cambio climático, 23 de julio de 2025', 'https://enb.iisd.org/international-court-justice-advisory-opinion-climate-change-briefing-note'],
  cancilleria: ['Cancillería de Colombia, dossier de asuntos oceánicos', 'https://www.cancilleria.gov.co/sites/default/files/Dossier_Asuntos%20OceanicoS.pdf'],
  antartica: ['Cancillería de Colombia, «Colombia consolida sus avances científicos en la Antártica», octubre de 2026', 'https://cancilleria.gov.co/sala-de-prensa/noticias/colombia-consolida-sus-avances-cientificos-en-la-antartica-y-reafirma-su-meta-de-convertirse-en-miembro-consultivo-del-tratado-antartico'],
  cij2012: ['Corte Internacional de Justicia, caso 124 (Nicaragua c. Colombia), fallo del 19 de noviembre de 2012', 'https://www.icj-cij.org/en/case/124'],
  cij2022: ['Corte Internacional de Justicia, caso 155, fallo del 21 de abril de 2022', 'https://api.icj-cij.org/sites/default/files/case-related/155/155-20220421-jud-01-00-en.pdf'],
  cij2023: ['Corte Internacional de Justicia, caso 154, fallo del 13 de julio de 2023', 'https://www.icj-cij.org/en/case/154'],
  unoc: ['Korea JoongAng Daily, Corea y Chile, sedes de la Conferencia de la ONU sobre los Océanos de 2028, 10 de diciembre de 2025', 'https://www.koreajoongangdaily.com/korea/un-resolution-adopted-to-designate-korea-chile-as-cohosts-of-2028-un-ocean-conference/11957536'],
} satisfies Record<string, Ref>;

// Las siete reclamaciones antárticas por meridianos (oeste negativo). Congeladas por el artículo IV del Tratado.
const CLAIMS: { who: string; color: string; spans: [number, number][]; to?: number }[] = [
  { who: 'Reino Unido', color: '#0071bb', spans: [[-80, -20]] },
  { who: 'Argentina', color: '#63c5e8', spans: [[-74, -25]] },
  { who: 'Chile', color: '#e4154c', spans: [[-90, -53]] },
  { who: 'Noruega', color: '#7a4fb5', spans: [[-20, 44 + 38 / 60]], to: -85 },
  { who: 'Australia', color: '#ffc30c', spans: [[44 + 38 / 60, 136 + 11 / 60], [142 + 2 / 60, 160]] },
  { who: 'Francia', color: '#1d8f5a', spans: [[136 + 11 / 60, 142 + 2 / 60]] },
  { who: 'Nueva Zelanda', color: '#f26a1b', spans: [[160, 210]] },
];
/** Una cuña desde 60° S hasta el polo (o hasta `to`), siguiendo el paralelo grado a grado. */
const wedge = ([a, b]: [number, number], to = -90) => { const arc = (lat: number, x: number, y: number) => Array.from({ length: Math.ceil(Math.abs(y - x)) + 1 }, (_, i): P => [x + (y - x) * Math.min(1, i / Math.ceil(Math.abs(y - x))), lat]); return path(to <= -89.9 ? [...arc(-60, a, b), [0, -90] as P] : [...arc(-60, a, b), ...arc(to, b, a)], true); };
const claimsMap = () => CLAIMS.flatMap(c => c.spans.map(s => `<path d="${wedge(s, c.to)}" fill="${c.color}" fill-opacity=".42" stroke="${c.color}" stroke-width=".18"/>`)).join('') + `<path d="${wedge([-150, -90])}" fill="none" stroke="currentColor" stroke-width=".22" stroke-dasharray=".8 .6"/>` + name([-120, -76], 'Sin reclamar', 1.7, 0, 'currentColor', 'middle') + name([-57, -66], 'Tres reclamos encima', 1.5, 0, '#0b0b2c', 'middle');

export const OCEANOPOLITICA: Analysis = {
  id: 'oceanopolitica-2027-01', name: 'Oceanopolítica y geopolítica', kicker: 'Oceanopolítica y geopolítica', title: '¿De quién es el mar?', issue: 'N.º 1, enero de 2027', cover: 'suelo',
  note: 'El mar no tiene dueño, pero sí reglas', author: 'Observatorio O.L.E.A.',
  tone: { bg: '#eef1f8', ink: '#00203b', a: '#e4154c', b: '#0071bb', c: '#ffc30c' }, nacre: 2,
  photos: ['tratado-1', 'barcos-2', 'tratado-2'],
  hooks: ['La Antártida, la alta mar y Colombia, con fuentes', 'Hechos, análisis y opinión, cada uno marcado'],
  checked: 'Entre el 30 de diciembre de 2026 y el 1 de enero de 2027, contra las fuentes de cada hoja',
  limits: 'Es divulgación, no asesoría jurídica ni posición de ningún gobierno, fuerza o institución. Las cifras son las que publicaron las fuentes en su fecha y pueden cambiar. Donde no se encontró un dato reciente, la hoja lo dice.',
  sources: Object.values(S),
  pages: ({ kit, pick }) => [
    nota('Nota del editor', 'Cómo leer esta revista', 'La oceanopolítica es la pregunta de quién decide en el mar, con qué reglas y para qué. Aquí va contada con fuentes.', [
      'El mar cubre siete de cada diez kilómetros cuadrados del planeta, pero casi nadie lo ve. Por él pasan el petróleo, los datos de internet y la comida de millones de personas, y bajo él hay minerales que varios países quieren sacar. Quién manda en cada pedazo se decide en tratados, tribunales y mesas de negociación que avanzan despacio y casi siempre por consenso.',
      'Esta revista separa tres cosas. **Hechos**: lo que se puede comprobar en la fuente que va al pie de cada hoja. **Análisis**: por qué importa, escrito por OLEA a partir de esos hechos. **Opinión**: una postura, marcada como tal y puesta al lado de la contraria. Las hojas de **Debate** presentan dos lados sin veredicto.',
      'Las cifras se revisaron entre el 30 de diciembre de 2026 y el 1 de enero de 2027. No son datos en vivo. Cuando no encontramos un dato reciente, lo decimos en lugar de suponerlo.',
      'No es la posición de ningún gobierno ni de ninguna fuerza. Es una lectura pública, para clase, para debatir y para seguir la agenda de 2027, que trae citas importantes para Colombia.',
    ], [S.consultivas, S.cop1], ['En este número', 'La Antártida y su tratado · El kril y el veto · El Tratado de Alta Mar · La minería del fondo marino · Los pasos por donde va el petróleo · Los cables · El clima ante la Corte de La Haya · Colombia, país de dos mares · Un debate y una opinión · La agenda de 2027 · Glosario']),

    nota('Hechos', 'Antártida: un continente congelado también en la política', 'Desde 1959 nadie puede ganar ni perder territorio allí. Pero las reclamaciones siguen escritas.', [
      'El Tratado Antártico se firmó en Washington en 1959 entre doce países y entró en vigor en 1961. Hoy tiene **58 Partes**; **29 son consultivas**, es decir, tienen voz y voto en las reuniones anuales. Las demás, como Colombia, asisten sin votar.',
      'Siete países reclaman partes del continente: Argentina, Australia, Chile, Francia, Noruega, Nueva Zelanda y el Reino Unido. El artículo IV las deja congeladas: el tratado no las reconoce ni las niega, y mientras esté vigente nadie puede hacer reclamaciones nuevas ni ampliar las viejas. Las de Argentina, Chile y el Reino Unido se montan una sobre otra en la península.',
      'El **Protocolo de Madrid** (1991, vigente desde 1998) prohíbe cualquier actividad minera que no sea investigación científica (artículo 7). Un mito frecuente dice que la prohibición «vence en 2048». No es así: a partir de 2048 una Parte consultiva puede pedir una conferencia de revisión (artículo 25), y aun así la prohibición seguiría mientras no exista un régimen minero obligatorio en vigor.',
      'Todo se decide por consenso, y eso pesa. En la reunión de Hiroshima, en mayo de 2026, ningún país fue admitido como consultivo: lo pidieron Bielorrusia, Canadá y Türkiye. La solicitud de **Colombia** quedó para la reunión siguiente por un asunto de procedimiento, sin que se revisara su parte científica. Esa reunión es en **Incheon, Corea, del 16 al 26 de mayo de 2027**.',
    ], [S.consultivas, S.protocolo, S.madrid, S.incheon]),

    mapa('Siete reclamos, ninguno en firme', 'Sectores reclamados al sur de 60° S. Donde los colores se montan hay reclamos que chocan. Noruega no fija límite al norte ni al sur; aquí su sector se corta en 85° S.', claimsMap(), CLAIMS.map(c => [c.color, c.who] as [string, string]), 'Meridianos de cada reclamación según las declaraciones de cada país. Congeladas por el artículo IV del Tratado Antártico. Dibujo de OLEA', '', { outline: kit.outline, land: '#ffffff', edge: '#00203b55' }),

    linea('Seis décadas en siete fechas', 'Lo que cambió desde la firma, y lo que viene.', [
      ['1959', 'Doce países firman el Tratado Antártico'],
      ['1982', 'Rige la convención del kril (CCRVMA)'],
      ['1988', 'Colombia adhiere al Tratado (Ley 67)'],
      ['1998', 'Rige el Protocolo de Madrid: no a la minería'],
      ['2018', 'Colombia aprueba el Protocolo (Ley 1880)'],
      ['2027', 'Incheon estudia la solicitud de Colombia'],
      ['2048', 'Se puede pedir revisar el Protocolo'],
    ], `${S.cancilleria[0]}. ${S.consultivas[0]}. ${S.madrid[0]}`, S.cancilleria[1]),

    nota('Análisis', 'El kril y el poder del veto', 'En el océano Austral la pesca crece y la protección no avanza. La razón tiene nombre: consenso.', [
      'La Comisión para la Conservación de los Recursos Vivos Marinos Antárticos (CCRVMA, o CCAMLR en inglés) tiene **27 miembros**: 26 países y la Unión Europea. Como en el Tratado, decide por consenso: basta un miembro en contra para que nada pase.',
      'La captura de kril llegó a **620.000 toneladas en 2025 y otra vez en 2026**, el tope precautorio, y la temporada se cerró en agosto, meses antes de lo previsto. En 2009 fueron 125.826 toneladas. El kril es la base de la comida de ballenas, focas y pingüinos.',
      'En la reunión de Hobart (19 al 30 de octubre de 2026) no hubo acuerdo sobre nuevas áreas marinas protegidas ni sobre reglas nuevas para el kril. China y Rusia bloquearon otra vez la propuesta de Argentina y Chile para proteger unos **456.000 km²** entre la península y las Orcadas del Sur. Noruega pidió subir los límites de captura y tampoco hubo consenso.',
      '**Lo que significa.** El consenso protege a cada país de que lo obliguen, pero también deja a uno o dos frenar a todos. Quien aspire a votar en la Antártida, como Colombia, tendrá que decir qué piensa de esto: si apoya las áreas protegidas, si acepta más pesca o si propone un punto medio con datos. Esa postura se notará en Incheon.',
    ], [S.ccamlr]),

    giga(pick('barcos-2'), { big: '137', unit: 'Partes del Tratado de Alta Mar', say: 'Entró en vigor el 17 de enero de 2026 con 83. Su primera conferencia empieza el 11 de enero de 2027 en Nueva York. Colombia lo firmó en 2023 y, a enero de 2026, no lo había ratificado.', source: `${S.cop1[0]}. ${S.bbnj[0]}. ${S.silla[0]}`, url: S.cop1[1] }),

    nota('Hechos', 'Alta mar: por fin un tratado para el mar de todos', 'Casi dos tercios del océano quedan fuera de las 200 millas de cualquier país. Ahora tienen reglas para protegerlos.', [
      'El **Acuerdo sobre la biodiversidad marina fuera de la jurisdicción nacional** (BBNJ, o «Tratado de Alta Mar») entró en vigor el 17 de enero de 2026, 120 días después de la ratificación número 60. Ese día tenía 83 Partes y 145 firmantes; según el Earth Negotiations Bulletin, en diciembre de 2026 las Partes eran 137.',
      'Tiene cuatro patas: reparto justo de los beneficios de los **recursos genéticos marinos** (por ejemplo, moléculas de organismos del fondo que sirven para medicinas); **áreas marinas protegidas** en alta mar; **estudios de impacto ambiental** antes de actividades que puedan dañar; y **transferencia de tecnología** y formación para los países que no la tienen.',
      'La primera Conferencia de las Partes (COP1) va del **11 al 22 de enero de 2027** en Nueva York. Debe elegir la sede de la secretaría entre dos ofertas: Xiamen (China) y una conjunta de Chile y Bélgica (Valparaíso y Bruselas). También fijará reglas, dinero y órganos científicos.',
      '**Colombia** firmó en septiembre de 2023. En enero de 2026 el tratado empezó sin su ratificación, y esta revista no encontró una ratificación posterior. Quien no es Parte puede asistir a la COP, pero no vota.',
    ], [S.bbnj, S.cop1, S.silla]),

    nota('Hechos', 'El fondo del mar: minerales sin código', 'Bajo la alta mar hay nódulos con níquel, cobalto y manganeso. El reglamento para explotarlos sigue sin aprobarse.', [
      'La Convención de la ONU sobre el Derecho del Mar (CONVEMAR) dice que los fondos marinos más allá de las jurisdicciones nacionales, «la Zona», y sus recursos son **patrimonio común de la humanidad**. Los administra la **Autoridad Internacional de los Fondos Marinos** (ISA), con sede en Kingston, Jamaica.',
      'La ISA lleva más de una década escribiendo el «código minero», el reglamento de explotación. En julio de 2026, al cerrar la segunda parte de su 31.º periodo, el Consejo **no lo aprobó**: el borrador sigue en discusión. Ese mismo mes, **46 países** pedían una moratoria o una pausa precautoria, según el Earth Negotiations Bulletin.',
      'Estados Unidos, que no es parte de la CONVEMAR, recibe solicitudes bajo su propia ley de 1980 para minar en aguas internacionales. Ante la ISA dijo que hasta ahora solo ha anunciado que las recibió y que eso no equivale a aprobarlas. Otros países responden que ningún Estado puede autorizar por su cuenta la explotación de la Zona.',
      'En 2027 el Consejo se reúne del **8 al 19 de marzo** y del **12 al 23 de julio**; la Asamblea, del 26 al 30 de julio. Puede haber una tercera parte en octubre.',
    ], [S.isa, S.isa32], ['Análisis', 'El choque no es solo ambiental. Es sobre quién manda: una institución de casi todos los países que decide despacio, o un país que decide solo. Lo que pase en 2027 dirá si la regla común aguanta.']),

    info('Por dónde pasa el petróleo', 'Millones de barriles diarios en la primera mitad de 2025. Cerrar uno de estos pasos mueve precios en todo el mundo.', bars([['Estrecho de Malaca', 23.2], ['Estrecho de Ormuz', 20.9], ['Cabo de Buena Esperanza', 9.1], ['Suez y oleoducto SUMED', 4.9], ['Estrechos daneses', 4.9], ['Bab el-Mandeb', 4.2], ['Dardanelos', 3.7], ['Bósforo', 3.3], ['Canal de Panamá', 2.3]], { d: 1 }), [['29 %', 'del petróleo que viaja por mar pasa por Malaca'], ['≈20 %', 'del consumo mundial de líquidos del petróleo cruza Ormuz'], ['79,8', 'millones de barriles diarios viajan por mar en total']], `${S.eia[0]}. Panamá: año fiscal 2025. El cabo de Buena Esperanza es una ruta alterna, no un paso estrecho`, S.eia[1]),

    nota('Análisis', 'Lo que no se ve: cables y estrechos', 'La geopolítica del mar también es fibra óptica en el fondo y barcos que eligen otra ruta.', [
      'El mapa de TeleGeography de 2026 muestra **694 sistemas de cables submarinos** y **1.893 estaciones de aterrizaje**. Por ellos va casi todo el internet entre continentes. La CONVEMAR obliga a los países a castigar a quien rompa un cable a propósito o por negligencia grave (artículos 113 a 115), pero vigilar miles de kilómetros de fondo es otro asunto.',
      'Entre 2023 y 2025 hubo varios daños a cables y gasoductos en el mar Báltico que los países ribereños investigaron como posibles sabotajes. No siempre se probó quién fue. La lección que sacaron varios gobiernos es que un ancla arrastrada puede ser un accidente o un mensaje, y que hace falta saber distinguirlo rápido.',
      'Con los estrechos pasa algo parecido. Cuando una ruta se vuelve insegura, los barcos dan la vuelta por el cabo de Buena Esperanza: más días, más combustible, más seguro marítimo. En la primera mitad de 2025, 9,1 millones de barriles diarios iban por esa ruta.',
      '**Por qué importa a Colombia.** El país depende del comercio por mar en el Caribe y en el Pacífico, y del canal de Panamá. Mirar los datos de tráfico, como hace el mapa de OLEA, sirve para notar cambios temprano. Esta hoja no atribuye ninguno de esos incidentes a nadie: eso le toca a quien investiga.',
    ], [S.cables, S.eia]),

    nota('Hechos', 'El clima llegó a La Haya', 'En julio de 2025 la Corte Internacional de Justicia dijo, por unanimidad, qué deben hacer los Estados frente al cambio climático. Hubo mucho sobre el mar.', [
      'La opinión consultiva del **23 de julio de 2025** se aprobó por unanimidad, con votos y declaraciones aparte de varios jueces. Sobre el mar dijo tres cosas.',
      'Primera: las emisiones de gases de efecto invernadero pueden ser **contaminación marina** en el sentido de la CONVEMAR. Por eso los países Parte deben tomar medidas para proteger el medio marino, también frente al cambio climático, con una diligencia exigente. Cumplir el Acuerdo de París no basta por sí solo.',
      'Segunda: la CONVEMAR **no obliga a mover las líneas de base** ni los límites de las zonas marítimas cuando el mar sube, una vez que se fijaron y publicaron como manda la Convención. Para los países islas eso es clave: el agua puede avanzar sin que pierdan su mar.',
      'Tercera: un Estado no deja de existir necesariamente porque el mar le quite territorio. Algunos jueces dijeron que la Corte pudo ir más lejos, y otros, que no debió pronunciarse sobre eso.',
      'Una opinión consultiva no es una sentencia obligatoria, pero sí la lectura más autorizada del derecho vigente.',
    ], [S.cij]),

    nota('Hechos', 'Colombia, país de dos mares', 'Casi la mitad del territorio colombiano es mar. Y buena parte de su historia reciente con el mar pasó por La Haya.', [
      'Según la Cancillería, Colombia tiene **928.660 km² de mar** (589.560 en el Caribe y 339.100 en el Pacífico), el **44,86 %** de su territorio, y 4.171 km de costa.',
      'En **2012** la Corte Internacional de Justicia reconoció la soberanía de Colombia sobre los cayos del archipiélago de San Andrés, pero trazó una frontera marítima que dejó a Nicaragua amplias zonas al oriente del meridiano 82. Colombia denunció ese mismo año el Pacto de Bogotá, que le daba competencia a la Corte.',
      'En **2022** la Corte dijo que Colombia había violado derechos de Nicaragua en la zona económica exclusiva que esta tiene según el fallo de 2012, y que debía ajustar su «zona contigua integral» al derecho internacional. En **2023**, por 13 votos contra 4, rechazó que Nicaragua tuviera plataforma continental extendida dentro de las 200 millas de la costa colombiana.',
      'Colombia **firmó la CONVEMAR en 1982 pero nunca la ratificó**. Está en el Tratado Antártico desde 1988, aprobó el Protocolo de Madrid en 2018, tiene Programa Antártico desde 2014, es miembro pleno del SCAR desde 2024 y del COMNAP desde 2025, y pide ser Parte consultiva.',
    ], [S.cancilleria, S.cij2012, S.cij2022, S.cij2023, S.antartica]),

    debate('¿Debe Colombia adherir a la CONVEMAR?', 'Es una pregunta vieja que vuelve cada vez que hay un fallo o un tratado nuevo. Aquí van los argumentos que se oyen en el debate público. La revista no toma partido.', {
      head: 'Los que dicen sí',
      items: ['Es la regla que usan más de 160 Partes. Estar fuera deja a Colombia sin voto donde se decide el mar.', 'Abre el Tribunal Internacional del Derecho del Mar y la Comisión de Límites de la Plataforma Continental.', 'Daría voz plena en la Autoridad de los Fondos Marinos justo cuando se discute la minería.', 'Buena parte de la Convención ya obliga a Colombia como costumbre internacional; firmarla cambiaría menos de lo que se teme.'],
    }, {
      head: 'Los que dicen no, o todavía no',
      items: ['Temen que sirva para consolidar los efectos del fallo de 2012 en el Caribe.', 'La Constitución (artículo 101) dice que los límites solo se cambian con tratados aprobados por el Congreso, y ese camino sigue abierto.', 'Colombia ya aplica lo que le conviene de la Convención como costumbre, sin atarse al resto.', 'Lo urgente sería invertir en Armada, ciencia y diplomacia marítima, no en un instrumento más.'],
    }, '¿Tú qué opinas? Para formarte una postura, lee los fallos de 2012, 2022 y 2023 y mira el mapa de San Andrés. Los argumentos de arriba son de terceros; no los firmamos.', [S.cij2012, S.cij2023, S.cancilleria]),

    nota('Opinión', 'En Incheon, Colombia se juega su voz', 'Una columna: por qué la solicitud consultiva merece ir con la mejor ciencia posible. Al lado va la objeción más fuerte.', [
      'Colombia lleva más de una década enviando expediciones y publicando ciencia antártica, y desde 2024 y 2025 es miembro pleno del SCAR y del COMNAP. La solicitud para ser Parte consultiva no es un capricho: es la forma de pasar de mirar a decidir en un continente que define el clima y el nivel del mar de sus costas.',
      'Pero en 2026 la consensualidad dejó a cuatro países por fuera, y la solicitud colombiana ni siquiera se discutió a fondo. Para Incheon, a nuestro juicio, Colombia debería llegar con un expediente científico imposible de objetar, el apoyo explícito de sus vecinos latinoamericanos y una postura clara sobre el kril y las áreas protegidas, para que nadie la vea como un voto más para bloquear.',
      'También creemos que la solicitud gana fuerza si Colombia ordena su propia casa: ratificar el Tratado de Alta Mar y reglamentar por ley el Protocolo de Madrid, que aprobó en 2018.',
    ], [S.consultivas, S.antartica, S.cancilleria], ['La objeción más fuerte', 'Un país con necesidades urgentes en sus costas podría gastar mejor en su Caribe y su Pacífico que en la Antártida. La respuesta de quienes apoyan el programa es que lo que pase en el hielo llega a esas costas, pero el dilema de prioridades es real y merece debatirse.']),

    lista('La agenda de 2027', [
      ['11 al 22 ene', 'COP1 del Tratado de Alta Mar, Nueva York'],
      ['8 al 19 mar', 'Consejo de la ISA, primera parte, Kingston'],
      ['16 al 26 may', 'Reunión Consultiva del Tratado Antártico, Incheon, Corea'],
      ['12 al 23 jul', 'Consejo de la ISA, segunda parte; la Asamblea sigue hasta el 30'],
      ['Octubre', 'Reunión anual de la CCRVMA, Hobart (fechas por confirmar)'],
      ['Junio de 2028', 'Conferencia de la ONU sobre los Océanos, Corea y Chile'],
    ], `${S.cop1[0]}. ${S.isa32[0]}. ${S.incheon[0]}. ${S.unoc[0]}`, S.isa32[1]),

    glosa('Glosario', 'Las palabras que más se repiten en esta revista, en una línea cada una.', [
      ['Mar territorial', 'Hasta 12 millas náuticas desde la costa. El país manda casi como en tierra.'],
      ['Zona económica exclusiva', 'Hasta 200 millas. El país decide sobre la pesca, el petróleo y la ciencia, pero los barcos de otros pueden pasar.'],
      ['Plataforma continental', 'El lecho y el subsuelo que siguen a la tierra bajo el mar. Puede pasar de 200 millas si la geología lo demuestra.'],
      ['Alta mar', 'Las aguas fuera de las 200 millas de cualquier país. Casi dos tercios del océano.'],
      ['La Zona', 'El fondo marino fuera de las jurisdicciones nacionales. Patrimonio común de la humanidad.'],
      ['Parte consultiva', 'País del Tratado Antártico con voz y voto. Para serlo hay que demostrar investigación científica sustancial.'],
      ['Consenso', 'Nadie se opone formalmente. No es unanimidad, pero un solo «no» basta para frenar.'],
      ['Área marina protegida', 'Zona del mar donde se limitan la pesca y otras actividades para conservar.'],
      ['Punto de estrangulamiento', 'Paso estrecho por donde tiene que ir mucho tráfico, como Ormuz o Malaca.'],
      ['Opinión consultiva', 'Respuesta de la Corte de La Haya a una pregunta de la ONU. No es una condena, pero pesa.'],
    ], [S.cancilleria, S.cij]),
  ],
};
