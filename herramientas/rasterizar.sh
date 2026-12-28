#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
python -m ziglang cc -target wasm32-freestanding -O3 -ffast-math -nostdlib -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all fuentes/raster.c -o datos/raster.wasm
