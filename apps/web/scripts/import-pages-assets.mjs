import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoDir = fileURLToPath(new URL('../../../', import.meta.url))
const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const publishedCommit = 'cb55bb4f27b25ecfc72948d83d69dc4eeb6950e8'
const assets = [
  'amoh', 'amoh-i18n', 'brand', 'cesium', 'fonts', 'sdg-icons', 'vendor',
  'data/catalog', 'data/web/geojson', 'data/web/geophysics',
  'data/web/tiles/ibcso_v2_relief', 'data/web/tiles/ibcso_v2_tid',
  'data/web/tiles/gebco_2025_relief', 'data/web/tiles/gsfm_seafloor_geomorphology',
  'data/web/tiles/bedmap3_ice_thickness',
  'data/ne_antarctic_ice.json', 'data/ne_land.json', 'data/submarine-cables.json',
  'data/colombia_pac_scientific_publications.json', 'data/gistemp-southern-hemisphere-trend.json',
  'amoh-logo.png', 'amoh-logo.webp', 'amoh-master-emblem.svg', 'amoh-symbol.svg',
  'favicon.svg', 'icons.svg', 'olea-crest.svg', 'olea-logo.svg', 'olea-symbol.svg',
  'polar-icons.svg',
]

// Capas del commit fijado que violan las invariantes de AGENTS.md (datos de muestra, relleno o
// afirmaciones sin fuente). Se publican como colecciones vacías con el motivo: ninguna capa las
// dibuja y cualquiera que abra la URL ve por qué están bloqueadas.
function quarantine() {
  const list = JSON.parse(readFileSync(new URL('./quarantined-pages-assets.json', import.meta.url), 'utf8'))
  for (const [path, reason] of Object.entries(list.files)) {
    const target = join(publicDir, path)
    if (!existsSync(target)) throw new Error(`Cuarentena: ${path} no existe en el commit fijado`)
    writeFileSync(target, JSON.stringify({
      type: 'FeatureCollection', features: [], blocked: true, reason, policy: list.policy, audit: list.audit,
    }))
  }
  console.log(`Cuarentena aplicada a ${Object.keys(list.files).length} capas bloqueadas`)
}

// Capas del commit fijado que eran inventadas o mezclaban registros reales con relleno, reconstruidas
// desde fuentes abiertas por scripts/build_verified_replacements.py (registradas con SHA-256 en
// science/scientific_products.json). Se copian sobre sus destinos para conservar las URL de la interfaz.
function replaceWithVerified() {
  const list = JSON.parse(readFileSync(new URL('./replaced-pages-assets.json', import.meta.url), 'utf8'))
  let copies = 0
  for (const [source, targets] of Object.entries(list.files)) {
    const payload = readFileSync(join(publicDir, source))
    for (const target of targets) {
      if (!existsSync(join(publicDir, target))) throw new Error(`Reemplazo: ${target} no existe en el commit fijado`)
      writeFileSync(join(publicDir, target), payload)
      copies += 1
    }
  }
  console.log(`Reemplazadas ${copies} capas por datos verificados (${Object.keys(list.files).length} archivos)`)
}

// En el commit fijado los 17 íconos de los ODS están numerados al revés: 1.png es el objetivo 17.
function reorderGoals() {
  const file = (n) => join(publicDir, 'sdg-icons', `${n}.png`), icons = Array.from({ length: 17 }, (_, i) => readFileSync(file(i + 1)))
  icons.forEach((data, i) => writeFileSync(file(17 - i), data))
}

const temp = mkdtempSync(join(tmpdir(), 'olea-public-assets-'))
try {
  const archive = join(temp, 'assets.tar')
  execFileSync('git', [
    'archive', '--format=tar', '-o', archive, publishedCommit, '--',
    ...assets.map((asset) => 'olea/' + asset),
  ], { cwd: repoDir, stdio: 'inherit' })
  mkdirSync(publicDir, { recursive: true })
  execFileSync('tar', ['-xf', archive, '-C', publicDir, '--strip-components', '1'], { stdio: 'inherit' })
  reorderGoals()
  quarantine()
  replaceWithVerified()
} catch (error) {
  console.error('Comprueba que Git y tar estén disponibles y ejecuta git fetch origin pb124-pages.')
  throw error
} finally {
  rmSync(temp, { recursive: true, force: true })
}
