# Fotos de producto: receta y prompts

La receta (de Sebastian, 28 dic 2026) manda en las tomas de `merch.py` y sirve igual en un generador de imágenes.

**Escena.** Objeto a escala real, apoyado de verdad, sobre piedra porosa, concreto, madera o pizarra. Fondo neutro.
**Luz.** Una sola fuente grande y suave desde un lado; al otro, una bandera negra que oscurece.
**Materia.** Costuras, cantos con chaflán, polvo fino, roces. Nada impecable.
**Cámara.** 80 a 120 mm, f/5.6 a f/11, líneas rectas, balance neutro, grano suave.

En `merch.py`: `vitrina()` arma piedra, fondo, luz y bandera; `scan()` pone superficies escaneadas (Poly Haven, CC0); `shoot()` revela.

## Prompt maestro

```text
Editorial commercial product mockup photograph of [PRODUCT, COLOR, FINISH] crafted from [MATERIAL], positioned [POSE] on [TEXTURED SURFACE] against a [NEUTRAL STUDIO BACKDROP]. True-to-life scale, physically grounded contact points, soft contact shadows, accurate ambient occlusion. Lighting: [PRIMARY LIGHT], dark negative fill on the shadow side, smooth specular roll-off, subtle bounce. Materiality: [IMPERFECTION 1], [IMPERFECTION 2], authentic seams and chamfered edges, fine dust. Camera: [CAMERA + LENS], [FOCUS], straight perspective, neutral white balance, subtle film grain, muted editorial grading.
```

Negativo: `3D render, CGI, plastic sheen, waxy texture, floating objects, misaligned shadows, distorted geometry, warped text, gibberish logos, lens flare, neon glow, oversaturated, HDR, blurry, watermark`

## Rellenos de OLEA

| Pieza | Producto y material | Superficie | Lente | Imperfecciones |
| --- | --- | --- | --- | --- |
| Reloj Fosa | cushion-case steel dive watch, navy ceramic bezel, stepped mother-of-pearl dial descending like a sea floor, speckled recycled-plastic strap | honed limestone slab, grey backdrop | 120mm macro f/11 | brushed metal grain, dust specks |
| Anillo Borde | recycled yellow gold ring with an irregular coastline-shaped band, emerald-cut green emerald, four prongs | porous stone block | 100mm macro f/8 | natural inclusions, sharp micro-prongs |
| Dije La O | round yellow gold pendant with an irregular cut-out centre, small emerald drop, fine cable chain | porous stone block | 100mm macro f/8 | faint polishing marks |
| Capucha | heavyweight garment-dyed cotton hoodie, washed pink, cracked white screen print | raw concrete | 80mm f/5.6 | micro-lint, drape creases |
| Tarjeta de acero | black brushed steel card, blank, mother-of-pearl reef inlay | dark slate | 90mm tilt-shift f/8 | fine scratches, engraved edges |

Un generador inventa letras y cambia el diseño: sirve para probar escenas, no para enseñar la pieza final. La foto que se publica sale de `merch.py`, con el dibujo exacto. No pedir logos, personajes ni diseños de otras marcas.

## Cómo se arman las piezas nuevas

- **Ropa** (`prendas.py`). Patrón plano de frente y espalda, en metros. Se cose por los bordes y cae sobre un maniquí sin cara con la simulación de tela. El resultado se guarda en `~/.cache/olea-merch`, así que repetir la foto es rápido. Canalé, dobladillo doble y pespuntes van en un mapa de relieve sobre el patrón.
- **Joyas y reloj** (`joyas.py`). Gemas talladas por facetas y pavé de piedra en piedra. La carátula del reloj sale de IBCSO v2 y el filo del brazalete, del hielo marino de NSIDC.
- **Calzado y bloques** (`calle.py`). Horma, paneles montados con pespunte real y suela de copa.
- **Dígitos vivos** (`digitos.py`). Textura con números reales: columna, año; renglón, fecha; valor, millones de km² de hielo.

Borrador primero, siempre: `python3 brand/merch.py NOMBRE --borrador`. El final pide cerca de 2 GB de memoria.
