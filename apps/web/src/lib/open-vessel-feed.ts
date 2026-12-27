import type { Feature, FeatureCollection } from 'geojson';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const ZOOM = 2;
const MAX_AGE_SECONDS = 15 * 60;
// El agregado mezcla licencias. AISHub no permite redistribuir posiciones: no se usa.
const LICENSED: Record<string, string> = {
  barentswatch: 'BarentsWatch · Kystverket, satélite AIS · NLOD 2.0',
  station: 'Open Waters AIS · ODbL 1.0', udp: 'Open Waters AIS · ODbL 1.0',
};
// Costas con gente al sur de 50° S: lejos de ellas no puede haber un receptor AIS terrestre.
const SHORES = [[-53.2, -70.9], [-54.8, -68.3], [-51.7, -57.9], [-54.3, -36.5], [-54.5, 158.9], [-62.2, -58.9], [-64.8, -64.1], [-67.6, -68.1],
  [-77.8, 166.7], [-66.3, 110.5], [-68.6, 78], [-67.6, 62.9], [-70.7, -8.3], [-69, 39.6], [-66.7, 140], [-74.7, 164.1]];
const audible = (lon: number, lat: number) => SHORES.some(([a, b]) => {
  const r = Math.PI / 180, h = Math.sin((a - lat) * r / 2) ** 2 + Math.cos(lat * r) * Math.cos(a * r) * Math.sin((b - lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h)) < 150; // km: alcance generoso del AIS por VHF
});

async function readTile(x: number, y: number, maxAge: number): Promise<Feature[]> {
  const age = `${Math.round(maxAge / 60)}m`;
  const url = `https://ais.openwaters.io/v1/vessels/tiles/${ZOOM}/${x}/${y}?kind=vessel&max_age=${age}&max_age_moving=${age}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
  if (!response.ok) throw new Error('Tesela AIS no disponible');
  const receivedAt = Date.now();
  const tile = new VectorTile(new PbfReader(await response.arrayBuffer())).layers.vessels;
  const features: Feature[] = [];
  for (let index = 0; tile && index < tile.length; index++) {
    const point = tile.feature(index);
    const { source, age_s, mmsi } = point.properties;
    const origin = typeof source === 'string' ? source.split(':')[0] : '';
    if (!(origin in LICENSED) || !mmsi ||
        typeof age_s !== 'number' || !Number.isFinite(age_s) || age_s < 0 || age_s > maxAge) continue;
    const feature = point.toGeoJSON(x, y, ZOOM);
    if (feature.geometry.type !== 'Point' || feature.geometry.coordinates[1] > -50) continue;
    if (origin !== 'barentswatch' && !audible(feature.geometry.coordinates[0], feature.geometry.coordinates[1])) continue;
    features.push({
      ...feature,
      properties: { ...point.properties, source: LICENSED[origin], freshness: age_s <= MAX_AGE_SECONDS ? 'LIVE' : 'DELAYED',
        timestamp: new Date(receivedAt - age_s * 1000).toISOString() },
    });
  }
  return features;
}

async function loadOpenVessels(maxAge: number): Promise<{ data: FeatureCollection; partial: boolean }> {
  const tiles = await Promise.allSettled(
    [0, 1, 2, 3].flatMap(x => [readTile(x, 2, maxAge), readTile(x, 3, maxAge)]),
  );
  const loaded = tiles.filter(tile => tile.status === 'fulfilled');
  if (!loaded.length) throw new Error('Open Waters AIS no disponible');
  const unique = new Map<number, Feature>();
  for (const tile of loaded) {
    for (const feature of tile.value) {
      const mmsi = Number(feature.properties?.mmsi);
      const previous = unique.get(mmsi);
      if (!previous || feature.properties?.timestamp > previous.properties?.timestamp) unique.set(mmsi, feature);
    }
  }
  return { data: { type: 'FeatureCollection', features: [...unique.values()] }, partial: loaded.length < tiles.length };
}

const requests = new Map<number, { expires: number; data: ReturnType<typeof loadOpenVessels> }>();

/** Barcos observados al sur de 50° S en los últimos `maxAge` segundos (15 min si no se indica). */
export async function fetchOpenVessels(maxAge = MAX_AGE_SECONDS) {
  let request = requests.get(maxAge);
  if (!request || Date.now() >= request.expires) {
    request = { expires: Date.now() + 60000, data: loadOpenVessels(maxAge) };
    requests.set(maxAge, request);
  }
  const { data, partial } = await request.data;
  const cutoff = new Date(Date.now() - maxAge * 1000).toISOString();
  const features = data.features.filter(feature => feature.properties?.timestamp >= cutoff);
  const observedAt = features.reduce<string | undefined>((latest, feature) => {
    const timestamp: string = feature.properties?.timestamp;
    return !latest || timestamp > latest ? timestamp : latest;
  }, undefined);
  return { data: { ...data, features }, partial, observedAt };
}

// Anonymous subscriptions allow at most 100 square degrees.
const DRAKE_BOX = [-64, -68, -54, -58] as const;
const VESSEL_REPORTS = new Set([
  'PositionReport', 'StandardClassBPositionReport',
  'ExtendedClassBPositionReport', 'LongRangeAisBroadcastMessage',
]);

export function watchDrakeVessels(onUpdate: () => void) {
  const positions = new Map<number, Feature>();
  let socket: WebSocket | undefined;
  let reconnect: ReturnType<typeof setTimeout>;
  let refresh: ReturnType<typeof setTimeout> | undefined;
  let handshake: ReturnType<typeof setTimeout>;
  let connected = false;
  let stopped = false;
  let backoff = 5000;

  const notify = () => {
    if (refresh !== undefined) return;
    refresh = setTimeout(() => {
      refresh = undefined;
      onUpdate();
    }, 1000);
  };

  const connect = () => {
    const stream = new WebSocket('wss://ais.openwaters.io/v1/stream');
    socket = stream;
    handshake = setTimeout(() => stream.close(), 10000);
    stream.onopen = () => {
      stream.send(JSON.stringify({ type: 'subscribe', bbox: [DRAKE_BOX], snapshot: true }));
    };
    stream.onmessage = ({ data }) => {
      if (stopped || typeof data !== 'string') return;
      let event;
      try {
        event = JSON.parse(data);
      } catch {
        return;
      }
      if (event?.type === 'error') {
        stream.close();
        return;
      }
      if (event?.type === 'welcome') {
        clearTimeout(handshake);
        connected = true;
        notify();
        return;
      }
      if (event?.type !== 'event' || event.synthesized !== false ||
          typeof event.source !== 'string' || !/^(udp|station)\b/.test(event.source) ||
          !VESSEL_REPORTS.has(event.msg_type)) return;

      const { lat, lon, mmsi } = event;
      const [south, west, north, east] = DRAKE_BOX;
      const time = Date.parse(event.time);
      const now = Date.now();
      if (!Number.isFinite(lat) || lat < south || lat > north ||
          !Number.isFinite(lon) || lon < west || lon > east ||
          !Number.isInteger(mmsi) || mmsi < 200000000 || mmsi > 799999999 ||
          !Number.isFinite(time) || time < now - MAX_AGE_SECONDS * 1000 || time > now + 30000) return;
      const timestamp = new Date(time).toISOString();
      if (positions.get(mmsi)?.properties?.timestamp >= timestamp) return;

      backoff = 5000;
      positions.set(mmsi, {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: { mmsi, timestamp, source: 'Open Waters AIS · ODbL 1.0', freshness: 'LIVE' },
      });
      notify();
    };
    stream.onclose = () => {
      clearTimeout(handshake);
      if (stopped) return;
      connected = false;
      notify();
      reconnect = setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 60000);
    };
  };

  connect();
  return {
    read() {
      const cutoff = new Date(Date.now() - MAX_AGE_SECONDS * 1000).toISOString();
      for (const [mmsi, feature] of positions) {
        if (feature.properties?.timestamp < cutoff) positions.delete(mmsi);
      }
      return { connected, features: [...positions.values()] };
    },
    stop() {
      stopped = true;
      clearTimeout(handshake);
      clearTimeout(reconnect);
      clearTimeout(refresh);
      socket?.close();
    },
  };
}
