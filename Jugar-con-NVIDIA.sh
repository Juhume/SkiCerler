#!/bin/sh
# Abrir la versión web con la GPU dedicada en equipos Linux con NVIDIA PRIME.
# El perfil independiente conserva los récords entre sesiones de este lanzador.
set -eu
game_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ ! -r "$game_dir/index.html" ]; then
  printf '%s\n' 'Extrae la carpeta completa de Cerler antes de jugar.' >&2
  exit 1
fi
chrome=
for candidate in google-chrome google-chrome-stable chromium chromium-browser; do
  if command -v "$candidate" >/dev/null 2>&1; then
    chrome=$candidate
    break
  fi
done
if [ -z "$chrome" ]; then
  printf '%s\n' 'Para usar este lanzador necesitas Chrome o Chromium. También puedes abrir index.html en tu navegador.' >&2
  exit 1
fi
profile="${XDG_CONFIG_HOME:-$HOME/.config}/cerler-3d/chrome-nvidia"
url=$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).as_uri())' "$game_dir/index.html")
export __NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia
exec "$chrome" --user-data-dir="$profile" --no-first-run --no-default-browser-check \
  --use-gl=angle --use-angle=gl --start-maximized --app="$url"
