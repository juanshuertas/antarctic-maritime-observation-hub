// Fase 4: proyecta las trayectorias reales multiespecie (RAATD vía Quantarctica v4,
// apps/web/public/data/science/multispecies_migrations.json) como arcos geodésicos
// animados y elevados sobre el globo 3D de Cesium (modo GLOBE), con el mismo criterio de
// honestidad del resto del observatorio 3D (ver tactical-vision.ts): la elevación es solo
// una separación visual para que las especies no se solapen sobre la superficie, no una
// altitud real medida, y se documenta como tal en el panel. Cada arco usa
// `arcType: Cesium.ArcType.GEODESIC` entre los fijos reales ya simplificados (RDP 12 km) de
// cada individuo: es Cesium quien interpola el gran círculo entre ellos al renderizar, no
// un punto inventado por este archivo. Al añadir las polilíneas a `widget.scene.primitives`
// como cualquier otra primitiva de la escena, quedan automáticamente cubiertas por los
// post-process stages FLIR/NVG de tactical-vision.ts (que operan sobre la imagen ya
// renderizada), sin ninguna integración adicional.

export interface MultispeciesCesiumLayer {
  setVisible(visible: boolean): void;
  setSpeciesFilter(filter: string): void;
  isVisible(): boolean;
  individualsLoaded(): number;
  speciesLoaded(): number;
  destroy(): void;
}

// Separación vertical ilustrativa por gremio (metros sobre el elipsoide), NO una altitud de
// vuelo/buceo real: solo evita que cetáceos y pinnípedos se dibujen exactamente a la misma
// altura cuando sus corredores se cruzan.
const GUILD_ELEVATION_M: Record<string, number> = { cetaceos: 55000, pinnipedos: 30000 };

const ARC_MATERIAL_SOURCE = `
uniform vec4 color;
uniform float time;
czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  float s = materialInput.st.s;
  float pulse = pow(0.5 + 0.5 * sin((s * 14.0 - time * 1.6) * 3.14159265), 5.0);
  material.diffuse = color.rgb;
  material.alpha = color.a * (0.22 + 0.78 * pulse);
  return material;
}`;

interface MultispeciesPathPoint { lon: number; lat: number }
interface MultispeciesIndividual {
  individual: string; species_code: string; species_common_es: string; guild: string; color: string;
  confidence: 'alta' | 'baja'; path: MultispeciesPathPoint[];
}
interface MultispeciesDoc { individuals: MultispeciesIndividual[] }

/** Instala la capa de corredores multiespecie sobre un CesiumWidget ya inicializado (modo
 *  GLOBE). Devuelve controles de visibilidad/filtro y una función de limpieza, igual patrón
 *  que installTacticalVision. No lanza si el fetch falla -- simplemente no hay capa, nunca
 *  arcos de relleno. */
export function installMultispeciesCesiumLayer(widget: any, Cesium: any): MultispeciesCesiumLayer {
  let destroyed = false;
  let visible = false;
  let speciesFilter = 'all';
  let loaded = 0;
  const collection = widget.scene.primitives.add(new Cesium.PolylineCollection());
  // Un Material por individuo -- cada uno con el color REAL de su especie como uniform --
  // en vez de uno compartido: el fabric GLSL es idéntico en los 1.054, así que Cesium
  // compila el shader una sola vez y lo reutiliza; lo único distinto por instancia son los
  // uniforms (color, time), que es justo lo que necesita variar por arco.
  const entries: { polyline: any; speciesCode: string; guild: string; material: any }[] = [];
  const start = performance.now();

  const applyVisibility = () => {
    for (const entry of entries) entry.polyline.show = visible && (speciesFilter === 'all' || entry.speciesCode === speciesFilter || entry.guild === speciesFilter);
    widget.scene.requestRender();
  };

  fetch(`${import.meta.env.BASE_URL}data/science/multispecies_migrations.json`)
    .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MultispeciesDoc>; })
    .then(doc => {
      if (destroyed) return;
      for (const individual of doc.individuals) {
        if (individual.path.length < 2) continue;
        const elevation = GUILD_ELEVATION_M[individual.guild] ?? 40000;
        const positions = Cesium.Cartesian3.fromDegreesArrayHeights(
          individual.path.flatMap(p => [p.lon, p.lat, elevation]),
        );
        const color = Cesium.Color.fromCssColorString(individual.color).withAlpha(individual.confidence === 'baja' ? 0.55 : 0.85);
        const material = new Cesium.Material({
          fabric: { type: 'MultispeciesMigrationArc', uniforms: { color, time: 0 }, source: ARC_MATERIAL_SOURCE },
        });
        const polyline = collection.add({
          positions, width: individual.confidence === 'baja' ? 1.4 : 2,
          arcType: Cesium.ArcType.GEODESIC, material, show: false,
        });
        entries.push({ polyline, speciesCode: individual.species_code, guild: individual.guild, material });
      }
      loaded = entries.length;
      applyVisibility();
    })
    .catch(() => { /* sin datos reales disponibles: no se dibuja ningún arco inventado */ });

  const preRender = () => {
    const t = (performance.now() - start) / 1000;
    for (const entry of entries) if (entry.polyline.show) entry.material.uniforms.time = t;
    if (entries.some(entry => entry.polyline.show)) widget.scene.requestRender();
  };
  widget.scene.preRender.addEventListener(preRender);

  return {
    setVisible(next: boolean) { visible = next; applyVisibility(); },
    setSpeciesFilter(next: string) { speciesFilter = next; applyVisibility(); },
    isVisible: () => visible,
    individualsLoaded: () => loaded,
    speciesLoaded: () => new Set(entries.map(entry => entry.speciesCode)).size,
    destroy() {
      destroyed = true;
      widget.scene.preRender.removeEventListener(preRender);
      try { widget.scene.primitives.remove(collection); } catch { /* escena ya destruida */ }
    },
  };
}
