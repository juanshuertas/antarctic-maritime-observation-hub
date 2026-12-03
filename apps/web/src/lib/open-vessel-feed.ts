import type { Feature, FeatureCollection } from 'geojson';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const ZOOM = 2;
const MAX_AGE_SECONDS = 15 * 60;
const OPEN_RECEIVER = /^(udp:|station:ed25519:)/;

async function readTile(x: number, y: number): Promise<Feature[]> {
  const url = `https://ais.openwaters.io/v1/vessels/tiles/${ZOOM}/${x}/${y}?kind=vessel&max_age=15m&max_age_moving=15m`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
  if (!response.ok) throw new Error('Tesela AIS no disponible');
  const receivedAt = Date.now();
  const tile = new VectorTile(new PbfReader(await response.arrayBuffer())).layers.vessels;
  const features: Feature[] = [];
  for (let index = 0; tile && index < tile.length; index++) {
    const point = tile.feature(index);
    const { source, age_s, mmsi } = point.properties;
    // The aggregate also includes feeds without an open redistribution license.
    if (typeof source !== 'string' || !OPEN_RECEIVER.test(source) || !mmsi ||
        typeof age_s !== 'number' || !Number.isFinite(age_s) || age_s < 0 || age_s > MAX_AGE_SECONDS) continue;
    const feature = point.toGeoJSON(x, y, ZOOM);
    if (feature.geometry.type !== 'Point' || feature.geometry.coordinates[1] > -50) continue;
    features.push({
      ...feature,
      properties: { ...point.properties, source: 'Open Waters AIS · ODbL 1.0', freshness: 'LIVE',
        timestamp: new Date(receivedAt - age_s * 1000).toISOString() },
    });
  }
  return features;
}

async function loadOpenVessels(): Promise<{ data: FeatureCollection; partial: boolean }> {
  const tiles = await Promise.allSettled(
    [0, 1, 2, 3].flatMap(x => [readTile(x, 2), readTile(x, 3)]),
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

let request: { expires: number; data: ReturnType<typeof loadOpenVessels> } | undefined;

export async function fetchOpenVessels() {
  if (!request || Date.now() >= request.expires) {
    request = { expires: Date.now() + 60000, data: loadOpenVessels() };
  }
  const { data, partial } = await request.data;
  const cutoff = new Date(Date.now() - MAX_AGE_SECONDS * 1000).toISOString();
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
          typeof event.source !== 'string' || !OPEN_RECEIVER.test(event.source) ||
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
