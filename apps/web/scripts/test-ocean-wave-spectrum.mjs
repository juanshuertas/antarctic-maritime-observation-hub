// Pruebas del espectro direccional TMA/JONSWAP (sin navegador, sin FFT ni WebGL).
//   node --experimental-strip-types apps/web/scripts/test-ocean-wave-spectrum.mjs
import assert from 'node:assert/strict';

const {
  jonswap, tmaDepthAttenuation, iceDampingFactor, directionalSpread, directionalSpectrum,
  waveSummary, dispersionOmega, wavenumberFromOmega, peakAngularFrequency, WAVE_PRESETS,
} = await import('../src/lib/fluids/ocean-wave-spectrum.ts');

function finite(x, msg) { assert.ok(Number.isFinite(x), msg + ' no es finito: ' + x); }

{
  finite(jonswap(0, 10, 100_000), 'jonswap omega=0');
  finite(jonswap(1e-9, 10, 100_000), 'jonswap omega~0');
  finite(tmaDepthAttenuation(0.3, 0.5), 'tma D=0.5');
  finite(tmaDepthAttenuation(0, 0.5), 'tma omega=0');
  finite(jonswap(0.3, 0, 100_000), 'jonswap U=0');
  finite(peakAngularFrequency(0, 100_000), 'omegaP U=0');
  const k = wavenumberFromOmega(0.3, 0.5);
  finite(k, 'wavenumber D=0.5');
  finite(dispersionOmega(k, 0.5), 'dispersion D=0.5');
  const s = waveSummary({ windSpeed: 0, fetch: 100_000, depth: 0.5, iceFraction: 0 });
  finite(s.hs, 'Hs U=0'); finite(s.tp, 'Tp U=0');
  assert.ok(s.hs >= 0 && s.tp >= 0, 'Hs/Tp no negativos con U=0');
}

{
  const depth = 50;
  let prev = -1;
  for (let omega = 0.01; omega < 2; omega += 0.02) {
    const phi = tmaDepthAttenuation(omega, depth);
    assert.ok(phi >= 0 && phi <= 1, 'Phi fuera de [0,1]: ' + phi);
    assert.ok(phi >= prev - 1e-9, 'Phi no monotona en omega');
    prev = phi;
  }
}

{
  for (const [omega, depth] of [[0.3, 4000], [0.6, 50], [1.2, 5], [0.05, 2000]]) {
    const k = wavenumberFromOmega(omega, depth);
    const omegaBack = dispersionOmega(k, depth);
    assert.ok(Math.abs(omegaBack - omega) < 1e-4, `dispersion no invertible: ${omega} vs ${omegaBack}`);
  }
}

{
  const base = { windSpeed: 15, fetch: 400_000, depth: 2000 };
  let prevHs = Infinity;
  for (const ice of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.999]) {
    const { hs } = waveSummary({ ...base, iceFraction: ice });
    finite(hs, `Hs ice=${ice}`);
    assert.ok(hs <= prevHs + 1e-9, `Hs no decrece con mas hielo: ice=${ice} hs=${hs} prev=${prevHs}`);
    prevHs = hs;
  }
  const { hs: hsFull } = waveSummary({ ...base, iceFraction: 1 });
  assert.ok(hsFull === 0, 'banquisa consolidada (ice=1) debe anular Hs: ' + hsFull);
}

{
  const omega = 0.8;
  let prev = 2;
  for (const ice of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
    const d = iceDampingFactor(omega, ice);
    finite(d, `iceDampingFactor ice=${ice}`);
    assert.ok(d >= 0 && d <= 1, 'iceDampingFactor fuera de [0,1]');
    assert.ok(d <= prev + 1e-9, 'iceDampingFactor no decrece con mas hielo');
    prev = d;
  }
}

{
  const omegaP = peakAngularFrequency(12, 300_000);
  const k = wavenumberFromOmega(omegaP, 2000);
  const n = 720;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const theta = -Math.PI + (i * 2 * Math.PI) / n;
    sum += directionalSpread(theta, omegaP, omegaP, k, 1, 0, 1) * ((2 * Math.PI) / n);
  }
  assert.ok(Math.abs(sum - 1) < 0.1, 'Integral del reparto direccional lejos de 1: ' + sum);
}

{
  const p = { windSpeed: 20, fetch: 500_000, depth: 1500, iceFraction: 0.3, spread: 0.7, swell: 0.4, detail: 0.6 };
  for (let i = 0; i < 40; i++) {
    const omega = 0.02 + i * 0.1;
    for (let j = 0; j < 12; j++) {
      const theta = (j * 2 * Math.PI) / 12;
      const value = directionalSpectrum(omega, theta, p);
      finite(value, `spectrum omega=${omega} theta=${theta}`);
      assert.ok(value >= 0, 'spectrum negativo');
    }
  }
}

{
  for (const key of ['calma', 'mcmurdo', 'drake', 'tormenta', 'banquisa']) {
    const preset = WAVE_PRESETS[key];
    assert.ok(preset, `falta el preajuste ${key}`);
    assert.ok(preset.windSpeed > 0 && preset.fetch > 0 && preset.depth > 0);
    assert.ok(preset.iceFraction >= 0 && preset.iceFraction <= 1);
  }
}

// 9. Magnitud: cerca del mar plenamente desarrollado (Pierson-Moskowitz, Hs = 0,0246 U^2) y sin
//    crecer más allá de ese fetch.
for (const U of [5, 10, 15]) {
  const hs = fetch => waveSummary({ windSpeed: U, fetch, depth: 4000, iceFraction: 0 }).hs;
  const ratio = hs(2_000_000) / (0.0246 * U * U);
  assert.ok(ratio > 0.8 && ratio < 1.35, `Hs/PM con U=${U}: ${ratio}`);
  assert.ok(Math.abs(hs(2_000_000) - hs(5_000_000)) < 1e-9, 'Hs crece sin límite con el fetch');
}

console.log('ocean-wave-spectrum: 9 bloques de pruebas OK');
