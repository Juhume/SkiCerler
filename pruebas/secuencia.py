"""Registra planos del juego con un reloj fijo para revisar continuidad.

Usa una pestaña efímera. Los fotogramas salen directamente del lienzo con
los créditos del modo Foto. No se usa capturando datos de rendimiento.
"""

import argparse
import base64
import json
import subprocess
from pathlib import Path

from banco_movil import launch
from playwright.sync_api import sync_playwright

SHOTS = {
    "silla": dict(who="silla", name="El Molino", light=0, **{"from": 29.0}),
    "labert": {"who": "visitante", "track": 1, "light": 1, "distance": 4.8},
    "adelantamiento": {"who": "duo", "track": 27160513, "light": 2, "free": True},
    "puertas": dict(who="pista", track=27153891, light=1, view=2, **{"from": 51.8}),
    "salto": {"who": "salto", "track": 1290234898, "light": 0},
    "polvo": {
        "who": "cruce",
        "track": 27161171,
        "light": 3,
        "view": 0,
        "free": True,
        "snow": "suelta",
    },
    "cogulla": {"who": "visitante", "track": 2, "light": 2, "distance": 4.3},
}
PILOT = Path(__file__).with_name("planos.js").read_text()


def encoder(dest, fps):
    return subprocess.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "image2pipe",
            "-vcodec",
            "mjpeg",
            "-framerate",
            str(fps),
            "-i",
            "-",
            "-an",
            "-c:v",
            "libx264",
            "-threads",
            "4",
            "-preset",
            "fast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-vf",
            "pad=ceil(iw/2)*2:ceil(ih/2)*2",
            "-movflags",
            "+faststart",
            "-metadata",
            "title=Cerler · Descenso y estación",
            "-y",
            str(dest),
        ],
        stdin=subprocess.PIPE,
    )


def main(o):
    o.salida.mkdir(parents=True, exist_ok=True)
    records = {"fps": o.fps, "seconds": o.segundos, "viewport": o.pantalla, "shots": {}}
    with sync_playwright() as pw:
        browser = launch(pw, o)
        records["browser"] = browser.version
        page = browser.new_page(
            viewport=dict(zip(["width", "height"], o.pantalla)), reduced_motion="reduce"
        )
        page.set_default_timeout(180000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        fragment = "#cpu" if o.software else ("#webgl" if o.swiftshader else "")
        page.goto(o.url + fragment, wait_until="commit")
        page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
        if not o.software:
            assert page.evaluate("!!cerler.render.gpu")
        movie = None
        try:
            for name in o.planos:
                info = page.evaluate(
                    PILOT,
                    {
                        "quality": o.calidad,
                        "shot": SHOTS[name],
                        "fps": o.fps,
                        "seconds": o.segundos,
                    },
                )
                print(name, info, flush=True)
                records["shots"][name] = info
                info["frames"] = []
                frames = round(o.fps * o.segundos)
                if o.muestras:
                    stamps = [0, o.segundos * 0.5, o.segundos - 0.25]
                else:
                    stamps = [0] * frames
                for index, skip in enumerate(stamps):
                    frame = page.evaluate("s=>window.sampleSki(s)", skip)
                    data = base64.b64decode(frame.pop("image"), validate=True)
                    info["frames"].append(frame)
                    if o.muestras or index in (0, frames // 2, frames - 1):
                        (o.salida / f"{name}-{index}.jpg").write_bytes(data)
                    if not o.muestras:
                        if not movie:
                            movie = encoder(o.salida / "cerler.mp4", o.fps)
                            size = frame["size"]
                        assert frame["size"] == size, (name, size, frame["size"])
                        movie.stdin.write(data)
                    assert not errors, errors[:3]
                assert info["frames"][0]["clock"] < info["frames"][-1]["clock"]
                (o.salida / "secuencia.json").write_text(
                    json.dumps(records, ensure_ascii=False, indent=2) + "\n"
                )
        except Exception:
            print(errors[:5])
            raise
        finally:
            page.close()
            browser.close()
            if movie:
                movie.stdin.close()
                if movie.wait():
                    raise RuntimeError("Falló la codificación de vídeo")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--salida", required=True, type=Path)
    p.add_argument("--pantalla", type=int, nargs=2, default=[1600, 900])
    p.add_argument("--fps", type=int, choices=[24, 30, 60], default=30)
    p.add_argument("--segundos", type=float, default=3.5)
    p.add_argument("--planos", choices=list(SHOTS), nargs="+", default=list(SHOTS))
    p.add_argument("--calidad", choices=["media", "alta", "ultra"], default="alta")
    p.add_argument(
        "--muestras", action="store_true", help="Tres instantes de cada plano sin vídeo"
    )
    backend = p.add_mutually_exclusive_group()
    backend.add_argument("--nvidia", action="store_true")
    backend.add_argument("--swiftshader", action="store_true")
    backend.add_argument("--software", action="store_true")
    args = p.parse_args()
    if args.segundos < 1:
        p.error("Se necesita al menos un segundo por plano")
    main(args)
