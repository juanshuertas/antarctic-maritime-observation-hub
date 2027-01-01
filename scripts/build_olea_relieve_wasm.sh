#!/usr/bin/env bash
# Compila el relieve del Ojo Polar a WebAssembly en sus dos lenguajes:
#   - Blood (blood/olea-relieve), el que usa el mapa primero.
#   - Rust (crates/olea-relieve), el respaldo si Blood no carga.
# La salida se versiona en apps/web/src/wasm/olea-relieve/ para que Pages no necesite compiladores.
# Blood: versión fijada abajo, con su SHA-256; necesita clang y wasm-ld (paquetes clang y lld).
# Sin Blood en el PATH solo compila Rust. Después: node --experimental-strip-types apps/web/scripts/test-relieve.mjs
set -euo pipefail
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SALIDA="$RAIZ/apps/web/src/wasm/olea-relieve"
BLOOD_VERSION="0.0.29"
BLOOD_SHA256_LINUX_X64="9b79537d6096747979ea1d63d92a14aacd4a041ab8e1b4c6e8e74329ab421083"
mkdir -p "$SALIDA"

cargo build --manifest-path "$RAIZ/Cargo.toml" -p olea-relieve --lib --release --target wasm32-unknown-unknown
cp "$RAIZ/target/wasm32-unknown-unknown/release/olea_relieve.wasm" "$SALIDA/olea_relieve_rust.wasm"

if [ "${1:-}" = "--instalar-blood" ] && ! command -v blood >/dev/null 2>&1; then
  DESTINO="${BLOOD_HOME:-$HOME/.blood-olea}"
  mkdir -p "$DESTINO"
  ARCHIVO="$DESTINO/blood-$BLOOD_VERSION-linux-x86_64.tar.gz"
  curl -fsSL --proto '=https' --tlsv1.2 -o "$ARCHIVO" \
    "https://github.com/anomalyco/blood/releases/download/v$BLOOD_VERSION/blood-$BLOOD_VERSION-linux-x86_64.tar.gz"
  echo "$BLOOD_SHA256_LINUX_X64  $ARCHIVO" | sha256sum -c -
  tar -xzf "$ARCHIVO" -C "$DESTINO"
  export PATH="$DESTINO:$PATH"
fi

if command -v blood >/dev/null 2>&1; then
  blood --version
  (cd "$RAIZ/blood/olea-relieve" && blood check && blood build olea.relieve.main -o "$SALIDA/olea_relieve_blood.wasm" --cdylib --target wasm32-unknown-unknown)
else
  echo "Blood no está instalado: se deja el olea_relieve_blood.wasm versionado (usa --instalar-blood)." >&2
fi
sha256sum "$SALIDA"/*.wasm
