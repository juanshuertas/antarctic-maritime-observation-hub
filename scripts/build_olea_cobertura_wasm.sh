#!/usr/bin/env bash
# Compila crates/olea-cobertura a WebAssembly para el mapa de OLEA.
# Necesita la cadena de rust-toolchain.toml y wasm-bindgen-cli 0.2.108:
#   cargo install wasm-bindgen-cli --version 0.2.108 --locked
# La salida se versiona en apps/web/src/wasm/olea-cobertura/ para que Pages no
# necesite Rust; CI vuelve a generarla y falla si no coincide.
set -euo pipefail
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SALIDA="$RAIZ/apps/web/src/wasm/olea-cobertura"
cargo build --manifest-path "$RAIZ/Cargo.toml" -p olea-cobertura --lib --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir "$SALIDA" --out-name olea_cobertura \
  "$RAIZ/target/wasm32-unknown-unknown/release/olea_cobertura.wasm"
sha256sum "$SALIDA/olea_cobertura_bg.wasm"
