import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyUrlStateToMap, attachUrlSync, mergeMapUrlState, readMapUrlState } from '../src/lib/map-url-state.ts';

test('canonical query keeps unique layer identifiers in original order', () => {
  const state = readMapUrlState('?capa=relief,relief,+currents+,,relief&z=2.2&c=-69.558,-35.947');
  assert.deepEqual(state.layers, ['relief', 'currents']);
  assert.equal(applyUrlStateToMap(state, (center, zoom) => {
    assert.deepEqual(center, [-35.947, -69.558]);
    assert.equal(zoom, 2.2);
  }), true);
});

test('camera updates keep unrelated, time, and layer parameters', () => {
  const prior = '?safe&lang=es&mode=a&mode=b&capa=relief&t=2026-12-09&z=1';
  const merged = new URLSearchParams(mergeMapUrlState(prior, { zoom: 3, center: { lat: 4, lon: -75 } }));
  assert.equal(merged.get('z'), '3');
  assert.equal(merged.get('c'), '4.000,-75.000');
  assert.equal(merged.has('safe'), true);
  assert.equal(merged.get('lang'), 'es');
  assert.deepEqual(merged.getAll('mode'), ['a', 'b']);
  assert.equal(merged.get('capa'), 'relief');
  assert.equal(merged.get('t'), '2026-12-09');
});

test('explicit updates deduplicate layers; explicit clears remove only map fields', () => {
  const prior = '?safe=1&capa=old&c=2,3&t=2026-12-09';
  const merged = new URLSearchParams(mergeMapUrlState(prior, {
    layers: ['relief', ' relief ', 'currents'], center: null, time: null
  }));
  assert.equal(merged.get('capa'), 'relief,currents');
  assert.equal(merged.has('c'), false);
  assert.equal(merged.has('t'), false);
  assert.equal(merged.get('safe'), '1');
});

test('URL sync registers and removes one camera listener', () => {
  const handlers = new Map();
  const map = {
    getZoom: () => 2,
    getCenter: () => ({ lat: 4, lng: -75 }),
    on: (event, handler) => handlers.set(event, handler),
    off: (event, handler) => {
      assert.equal(handlers.get(event), handler);
      handlers.delete(event);
    },
  };
  const detach = attachUrlSync(map, {});
  assert.deepEqual([...handlers.keys()], ['moveend']);
  detach();
  assert.equal(handlers.size, 0);
});
