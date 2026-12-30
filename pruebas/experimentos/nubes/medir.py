"""Tres políticas de nubes en la web compilada de Cerler, con Playwright."""

import argparse
import base64
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from statistics import median

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "pruebas"))
from frecuencias import capture

SCRIPT = (HERE / "recorrido.js").read_text()
MODES = ["original", "fija", "adaptativa"]
SCENES = ["cogulla", "ampriu", "giro", "silla"]


def run(browser, url, opts, mode, iteration):
    page = browser.new_page(
        viewport={"width": opts.pantalla[0], "height": opts.pantalla[1]}
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console", lambda m: errors.append(m.text[:500]) if m.type == "error" else None
    )
    try:
        page.add_init_script("""localStorage.setItem('cerler.v1.options',JSON.stringify({quality:'alta'}));
            new MutationObserver((_,observer) => {
              const skip = document.querySelector('#bootSkip');
              if (skip && !skip.hidden && document.querySelector('#splash')?.dataset.phase==='ready') skip.click();
              if (window.cerler) observer.disconnect();
            }).observe(document, {subtree:true, childList:true, attributes:true, attributeFilter:['data-phase','hidden']});
        """)
        page.goto(url + "?nubes=" + mode, wait_until="commit")
        page.wait_for_function(
            'window.cerler?.stage?.classList.contains("ready") && cerler.full',
            timeout=90000,
        )
        gpu = page.evaluate("""async () => {
            window.originalFrame = requestAnimationFrame.bind(window);
            window.requestAnimationFrame = () => 0;
            await cerler.requestTerrain();
            await new Promise(resolve => originalFrame(resolve));
            const gl=cerler.render.gpu.getContext();
            return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
        }""")
        if opts.nvidia and "NVIDIA" not in gpu:
            raise RuntimeError(gpu)
        if "swiftshader" in gpu.lower() or "llvmpipe" in gpu.lower():
            raise RuntimeError(gpu)
        data = {
            "gpu": gpu,
            "chrome": browser.version,
            "mode": mode,
            "iteration": iteration,
            "results": [],
        }
        for scene in opts.escenas:
            passes = ["nubes", "escena"]
            if iteration % 2:
                passes.reverse()
            if mode == "adaptativa":
                passes.append("pareja")
            if opts.imagen:
                passes = ["imagen"]
            for label in passes:
                record = page.evaluate(
                    SCRIPT,
                    {
                        "scene": scene,
                        "pass": label,
                        "frames": opts.cuadros,
                        "warmup": opts.calentar,
                        "iteration": iteration,
                    },
                )
                images = record.pop("images")
                for i, image in images.items():
                    (opts.salida / f"{mode}-{scene}-{i}.png").write_bytes(
                        base64.b64decode(image)
                    )
                assert not errors, errors[:5]
                rows = record["rows"]
                ms = [round(r["gpuMs"], 4) for r in rows if "gpuMs" in r]
                if label == "pareja":
                    print(
                        "ms por capa en la misma cámara",
                        {
                            name: round(
                                sum(r["paired"][name] for r in rows) / len(rows), 4
                            )
                            for name in MODES
                        },
                        flush=True,
                    )
                print(
                    iteration,
                    mode,
                    scene,
                    label,
                    "mediana",
                    median(ms) if ms else "-",
                    "media",
                    round(sum(ms) / len(ms), 3) if ms else "-",
                    "sólo reproyección",
                    sum(r["phase"] == 4 for r in rows),
                    flush=True,
                )
                data["results"].append(record)
                (opts.salida / f"{mode}-{iteration}.json").write_text(json.dumps(data))
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--salida", type=Path, required=True)
    parser.add_argument("--nvidia", action="store_true")
    parser.add_argument(
        "--imagen", action="store_true", help="Pasada independiente con capturas"
    )
    parser.add_argument("--veces", type=int, default=3)
    parser.add_argument("--cuadros", type=int, default=84)
    parser.add_argument("--calentar", type=int, default=24)
    parser.add_argument("--pantalla", type=int, nargs=2, default=(1280, 720))
    parser.add_argument("--escenas", nargs="+", choices=SCENES, default=SCENES)
    parser.add_argument("--modos", nargs="+", choices=MODES, default=MODES)
    opts = parser.parse_args()
    if opts.imagen:
        opts.veces = 1
    opts.salida.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)
    if opts.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
    server = subprocess.Popen(
        ["node", "herramientas/servir.mjs", "--port", "0"],
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE,
    )
    try:
        url = server.stdout.readline().strip()
        if not url.startswith("http://127.0.0.1:"):
            raise RuntimeError(url)
        with sync_playwright() as pw, capture(opts.salida, opts.nvidia):
            browser = pw.chromium.launch(
                headless=True,
                executable_path=os.getenv("CERLER_BROWSER")
                or shutil.which("google-chrome"),
                args=[
                    "--disable-dev-shm-usage",
                    "--enable-gpu",
                    "--use-gl=angle",
                    "--use-angle=gl",
                ],
                env=env,
            )
            try:
                for i in range(opts.veces):
                    start = i % len(opts.modos)
                    for mode in opts.modos[start:] + opts.modos[:start]:
                        run(browser, url, opts, mode, i)
            finally:
                browser.close()
    finally:
        server.terminate()
        server.wait()


if __name__ == "__main__":
    main()
