# Inmersión antártica (versión modificada de Abyssal Garden)

Escena submarina en 3D que se publica en `/olea/inmersion/`, enlazada desde el menú del observatorio.

**Es una escena artística y no muestra datos.** El kril, los pingüinos, las ballenas y la banquisa están dibujados
con código y no indican dónde están en la realidad. Los datos de O.L.E.A. siguen en el observatorio.

## Origen y licencia

- Obra original: [Abyssal Garden](https://github.com/Noniv/abyssal-garden), de Maksymilian Dendura (Noniv),
  commit `a596354eff400d458bc2aeb9bdf5e0a9734b2bcf` (14 nov 2026).
- Licencia MIT. El texto completo está en [`LICENSE`](LICENSE) y se publica junto a la página como `LICENSE.txt`.
  La página muestra el crédito y los enlaces al repositorio original y a la página de apoyo del autor.
- Esta carpeta es una versión modificada; los cambios llevan comentarios que empiezan por `OLEA:`.

## Cambios respecto al original

- **Agua y luz:** azul pizarra más frío, luz solar más baja y fría, ambiente sin tonos tropicales.
- **Banquisa:** la superficie vista desde abajo es hielo marino con canales abiertos. Las cáusticas y los haces de
  luz solo entran por los canales; la cara inferior del hielo tiene borde oscuro y un tinte de algas de hielo.
- **Kril antártico:** siete enjambres (unos 19.000 individuos en detalle alto) que giran y derivan; algunos
  destellan en azul verdoso por sus fotóforos.
- **Pingüinos:** tres grupos que bucean cerca del hielo (malla nueva, lomo negro, vientre blanco, cuello amarillo).
- **Ballenas jorobadas:** dos ballenas que pasan a lo lejos, en lugar de las mantarrayas (malla nueva, aletas
  pectorales largas, cola que bate de arriba abajo).
- **Fondo:** algas pardas en lugar de kelp verde y dorado, esponjas de vidrio crema y blancas, corales blandos y
  anémonas blancas, salmón y naranja, alga coralina rosada en lugar del tapiz magenta, la gruta púrpura pasa a
  azul glaciar, peces de hielo pálidos.
- **Textos** en español, y un fondo fijo bajo el hielo cuando el navegador no tiene WebGPU.
- Se mantienen el barco hundido (homenaje a los naufragios polares), la cola de ballena de piedra, las burbujas y el sonido.

## Cómo reconstruir la página

```bash
node apps/web/scenes/abyssal-garden-antartida/build.mjs
```

No necesita instalar nada. Escribe `apps/web/public/inmersion/index.html` y `LICENSE.txt`. La carpeta `public/`
está en `.gitignore`, así que tras reconstruir hay que añadir esos dos archivos con `git add -f`.

## Requisitos

WebGPU: Chrome o Edge de escritorio actualizados. En teléfonos el soporte es experimental y arranca en detalle bajo.
Sin WebGPU la página muestra un fondo fijo, el crédito y el enlace de vuelta al observatorio.
