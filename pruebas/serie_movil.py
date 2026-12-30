"""Repite el banco sobre una compilación de producción con otro perfil por pasada.

No se ejecutan navegadores en paralelo. Las pruebas de NVIDIA PRIME son optativas.
Ejemplo sin lanzar el navegador
python pruebas/serie_movil.py --datos .cache/banco --etapa despues --mostrar
"""

import argparse
import shlex
import subprocess
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

HERE = Path(__file__).resolve().parent
ALL = "arranque ampriu bosque"
TRACKS = "ampriu bosque"
MOBILE = "--movil"


def cases(stage):
    before = stage == "antes"
    # En la comparación fija se piden también los mapas de resolución
    # original. El perfil automático sigue el camino público de cada web.
    yield "movil-auto", MOBILE + " --caliente", "arranque", {}
    yield (
        "tactil-media",
        MOBILE + " --calidad media",
        TRACKS,
        {} if before else {"detalle": "total"},
    )
    yield "tactil-auto", MOBILE, TRACKS, {}
    yield "larga", MOBILE, "cogulla", {}
    yield "tactil-libre", MOBILE + " --libre", "arranque", {}
    yield "traza", MOBILE + " --traza", "ampriu", {}
    yield "xe-media", "--calidad media", ALL, {}
    yield "xe-auto", "", ALL, {}
    yield "rtx-alta", "--nvidia --calidad alta", ALL, {}
    yield "rtx-auto", "--nvidia", ALL, {}
    yield "movil-lenta", MOBILE + " --mbps 5 --rtt 140", "arranque", {}
    if not before:
        yield "movil-rapida", MOBILE + " --rapida --caliente", "arranque", {}
        yield (
            "movil-rapida-lenta",
            MOBILE + " --rapida --mbps 5 --rtt 140",
            "arranque",
            {},
        )
        yield (
            "tactil-media-movil",
            MOBILE + " --calidad media --bosque-movil",
            TRACKS,
            {},
        )
        yield "tactil-auto-movil", MOBILE + " --bosque-movil", "bosque", {}
        yield (
            "tactil-baja",
            MOBILE + " --calidad baja --bosque-movil",
            TRACKS,
            {"fps": "30"},
        )
        yield "tactil-alta", MOBILE + " --calidad alta", TRACKS, {}
        yield "rtx-ultra", "--nvidia --calidad ultra", ALL, {"fps": "nativa"}


def commands(options):
    parts = urlsplit(options.url)
    valid = set()
    for profile, flags, scenes, parameters in cases(options.etapa):
        valid.add(profile)
        if options.perfiles and profile not in options.perfiles:
            continue
        if not options.perfiles and profile.startswith("rtx-") and not options.nvidia:
            continue
        url = urlunsplit(
            parts._replace(
                query=urlencode({**dict(parse_qsl(parts.query)), **parameters})
            )
        )
        folder = options.datos / (options.etapa + "-" + profile)
        count = 1 if profile == "traza" else options.veces
        yield [
            sys.executable,
            "-B",
            "-u",
            str(HERE / "banco_movil.py"),
            "--url",
            url,
            "--salida",
            str(folder),
            "--frecuencias",
            "--capturas",
            "--veces",
            str(count),
            *flags.split(),
            "--escenas",
            *scenes.split(),
        ]
    unknown = set(options.perfiles or ()) - valid
    if unknown:
        raise ValueError(
            f"Perfiles sin definir en {options.etapa}: {', '.join(unknown)}"
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173/")
    parser.add_argument("--datos", type=Path, required=True)
    parser.add_argument("--etapa", choices=["antes", "despues"], required=True)
    parser.add_argument("--perfiles", nargs="+", help="Elegir una parte de la serie.")
    parser.add_argument(
        "--nvidia", action="store_true", help="Incluir la segunda GPU con NVIDIA PRIME."
    )
    parser.add_argument("--veces", type=int, default=3)
    parser.add_argument(
        "--mostrar", action="store_true", help="Imprimir los comandos sin ejecutarlos."
    )
    opts = parser.parse_args()
    if opts.veces < 1:
        parser.error("Se necesita al menos una pasada.")
    try:
        runs = list(commands(opts))
    except ValueError as exc:
        parser.error(str(exc))
    for cmd in runs:
        print(shlex.join(cmd), flush=True)
        if not opts.mostrar:
            subprocess.run(cmd, check=True)


if __name__ == "__main__":
    main()
