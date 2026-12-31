#!/bin/sh
set -eu
# ziglang 0.14.1 reproduce datos/raster.wasm byte a byte; otra versión lo cambia entero.
# Sin instalarlo: uv run --with ziglang==0.14.1 sh herramientas/rasterizar.sh
cd "$(dirname "$0")/.."
python -m ziglang cc -target wasm32-freestanding -O3 -ffast-math -nostdlib -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all fuentes/raster.c -o datos/raster.wasm
