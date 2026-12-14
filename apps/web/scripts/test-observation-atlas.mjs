import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  readObservationPoints, selectObservationPoints, stationCameras,
} from '../src/lib/olea-observation-atlas.ts';

const catalog = JSON.parse(readFileSync(new URL('../public/data/science/olea_visual_coverage.geojson', import.meta.url), 'utf8'));
const points = readObservationPoints(catalog);

test('the atlas reuses the canonical 118 point dataset without duplicate IDs', () => {
  assert.equal(points.length, 118);
  assert.equal(new Set(points.map((p) => p.id)).size, 118);
  assert.throws(() => readObservationPoints({type: 'Feature'}));
  assert.equal(readObservationPoints({...catalog, features: [catalog.features[0], catalog.features[0]]}).length, 1);
});

test('official camera links resolve to four distinct, real catalog records', () => {
  const names = selectObservationPoints(points, 'cameras', '', new Set()).map((p) => p.name);
  assert.deepEqual(names, ['Casey', 'Davis', 'Mawson', 'Neumayer III']);
  assert.equal(new Set(Object.values(stationCameras).map((c) => c.url)).size, names.length);
});

test('filters distinguish reviewed evidence, favorites and accent-insensitive search', () => {
  const evidence = selectObservationPoints(points, 'evidence', '', new Set());
  assert.equal(evidence.length, 2);
  assert.ok(evidence.some((p) => p.review_status === 'evidencia_pendiente'));
  assert.equal(selectObservationPoints(points, 'catalog', 'camara antartic', new Set())[0].id, 'comnap-6');
  assert.deepEqual(selectObservationPoints(points, 'favorites', '', new Set(['comnap-20'])).map((p) => p.name), ['Davis']);
  assert.deepEqual(selectObservationPoints(points, 'cameras', 'sin_coincidencia', new Set()), []);
});
