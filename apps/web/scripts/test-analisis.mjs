// Pruebas de las revistas de análisis: que cada nota quepa en su hoja, que todo tenga fuente y que se marque lo que es opinión.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } },
  load(url, c, next) { const r = next(url, c); if (url.endsWith('.ts')) r.source = String(r.source).replaceAll('import.meta.env', "({ BASE_URL: '/' })"); return r; } });
const { ANALISIS, analysisById } = await import('../src/lib/reports/analisis.ts');
const { analysisHtml, nota } = await import('../src/lib/reports/analisis-kit.ts');

const text = h => h.replace(/<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, 'x').replace(/\s+/g, ' ').trim();
const part = (h, cls) => [...h.matchAll(new RegExp(`<div class="${cls}">([\\s\\S]*?)</div>`, 'g'))].map(m => text(m[1])).join(' ');
assert.equal(new Set(ANALISIS.map(a => a.id)).size, ANALISIS.length, 'ids únicos');
assert.ok(analysisById('geopolitica'), 'el enlace corto abre la revista');
for (const a of ANALISIS) {
  const photo = f => ({ archivo: `revista/fotos/${f}.webp`, tema: 'x', autor: 'Autor', enlace: 'https://unsplash.com/x', leyenda: 'Leyenda', src: 'data:,' });
  const kit = { font: '', nacre: '', outline: 'M0 0', living: '' }, pages = a.pages({ kit, photos: a.photos.map(photo), pick: photo });
  for (const p of pages.filter(q => ['nota', 'debate', 'glosa'].includes(q.kind))) {
    const h = p.html, name = text(h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? '');
    // Una hoja A4 a dos columnas de 11,4 pt lleva unos 2.200 caracteres; el recuadro y el título se comen parte.
    const body = p.kind === 'nota' ? part(h, 'cols') : p.kind === 'debate' ? part(h, 'sides') : text(h.match(/<dl>([\s\S]*?)<\/dl>/)?.[1] ?? ''), aside = part(h, 'aside'), lead = text(h.match(/<p class="lead">([\s\S]*?)<\/p>/)?.[1] ?? '');
    const room = p.kind === 'nota' ? 2150 : p.kind === 'debate' ? 1500 : 1700;
    assert.ok(body.length + aside.length * 1.5 + Math.max(0, lead.length - 110) * 2 <= room, `«${name}» no cabe en su hoja: ${body.length} + recuadro ${aside.length} + entrada ${lead.length}`);
    assert.ok(/class="refs"/.test(h) && /<a href="https:\/\//.test(h), `«${name}» sin fuentes con enlace`);
    assert.ok(name.length <= 60, `título largo: ${name}`);
  }
  assert.ok(pages.some(q => q.html.includes('t-opinion')) ? pages.filter(q => q.html.includes('t-opinion')).every(q => /objeción|contraria|otro lado/i.test(q.html)) : true, 'la opinión va con la postura contraria');
  assert.ok(a.sources.every(([t, u]) => t && /^https:\/\//.test(u)), 'cada fuente con nombre y enlace https');
  const { html } = analysisHtml(a, a.photos.map(photo), kit);
  assert.ok(!/inventad|ficci[oó]n/i.test(text(html)), 'nada inventado');
  assert.ok(html.startsWith('<!doctype html>') && html.includes('class="page ed cred"') && html.includes('class="page ed back"'), 'documento completo');
  assert.ok(!/https?:\/\/[^"]*\.(js|css)/.test(html), 'página autónoma');
}
// El texto de una nota se escapa: solo las **negritas** se vuelven etiqueta.
assert.ok(nota('Hechos', 'T', 'L', ['<script>x</script> **b**'], [['F', 'https://x.org']]).html.includes('&lt;script&gt;x&lt;/script&gt; <b>b</b>'));
console.log(`analisis: ok (${ANALISIS.length} revista${ANALISIS.length > 1 ? 's' : ''})`);
