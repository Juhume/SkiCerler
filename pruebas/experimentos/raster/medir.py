"""Dibujo de Labert. Por defecto valida las imágenes solo en SwiftShader."""

import argparse
import base64
import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path
from statistics import median

from playwright.sync_api import sync_playwright

DIR = Path(__file__).resolve().parent
ROOT = DIR.parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--salida", required=True, type=Path)
    parser.add_argument(
        "--nvidia", action="store_true", help="Habilita hardware y tiempos"
    )
    parser.add_argument("--rondas", type=int, default=6)
    parser.add_argument("--lote", type=int, default=24)
    opts = parser.parse_args()
    if opts.rondas < 4 or opts.rondas % 2 or not 1 <= opts.lote <= 256:
        parser.error("Se esperan rondas pares ≥ 4 y lotes entre 1 y 256")
    flags = [
        "--use-gl=angle",
        "--enable-features=Vulkan",
        "--disable-vulkan-surface",
        "--disable-gpu-compositing",
    ]
    env = dict(os.environ)
    if opts.nvidia:
        flags.extend(["--enable-gpu", "--use-angle=gl"])
        env.update(
            __NV_PRIME_RENDER_OFFLOAD="1",
            __GLX_VENDOR_LIBRARY_NAME="nvidia",
            __VK_LAYER_NV_optimus="NVIDIA_only",
            VK_DRIVER_FILES="/usr/share/vulkan/icd.d/nvidia_icd.json",
        )
    else:
        flags.extend(
            [
                "--disable-gpu",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--use-vulkan=swiftshader",
                "--enable-unsafe-webgpu",
            ]
        )
    # Todo en memoria. El documento de prueba se sirve desde Playwright.
    bundle = subprocess.check_output(
        [
            ROOT / "node_modules/.bin/esbuild",
            DIR / "ensayo.js",
            "--bundle",
            "--format=iife",
            "--loader:.webp=dataurl",
        ],
        cwd=ROOT,
        text=True,
    )
    config = {"hardware": opts.nvidia, "rounds": opts.rondas, "batch": opts.lote}
    with (
        sync_playwright() as pw,
        pw.chromium.launch(
            headless=True,
            executable_path=os.getenv("CERLER_BROWSER")
            or shutil.which("google-chrome"),
            args=flags,
            env=env,
        ) as browser,
    ):
        page = browser.new_page()
        page.on("console", lambda m: print(m.text[:500]) if m.type == "error" else None)
        page.route(
            "**/*",
            lambda route: route.fulfill(
                content_type="text/html",
                body="<!doctype html><meta charset=utf-8>",
                headers={
                    "Cross-Origin-Opener-Policy": "same-origin",
                    "Cross-Origin-Embedder-Policy": "require-corp",
                },
            ),
        )
        page.goto("http://127.0.0.1/")
        page.add_script_tag(content=bundle)
        data = page.evaluate(
            """options => Promise.race([
              run(options),
              new Promise((_,reject) => setTimeout(()=>reject(Error("Prueba bloqueada")),180000))
            ])""",
            config,
        )
        result = {"chrome": browser.version, "hardware": opts.nvidia, **data}
    opts.salida.mkdir(parents=True, exist_ok=True)
    result["pngSha256"] = {}
    for api, image in result.pop("png").items():
        png = base64.b64decode(image)
        (opts.salida / (api + ".png")).write_bytes(png)
        result["pngSha256"][api] = hashlib.sha256(png).hexdigest()
    if "roundsMs" in result:
        result["batch"] = opts.lote
        result["medianMs"] = {}
        for api in ("webgl2", "webgpu"):
            record = {}
            for key in ("submit", "total", "gpu"):
                values = [row[api][key] for row in result["roundsMs"]]
                record[key] = median(values) if None not in values else None
            result["medianMs"][api] = record
    (opts.salida / "resultados.json").write_text(
        json.dumps(result, indent=2, allow_nan=False) + "\n"
    )
    print(json.dumps(result["compare"]))
    if not result["compare"]["valid"]:
        raise RuntimeError("Sin equivalencia de capturas")
    if opts.nvidia:
        print(json.dumps(result["medianMs"]))


if __name__ == "__main__":
    main()
