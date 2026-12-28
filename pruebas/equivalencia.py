"""Contrasta dos entregas de Cerler con el mismo navegador y la misma GPU."""

import argparse
import base64
import io
import json
import os
import shutil
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = Path(__file__).with_suffix(".js").read_text(encoding="utf-8")
# Nombre, pista, metro de salida, seguimiento, luz, esquí libre, calidad, nieve.
SCENES = [
    ["ampriu", 1290234898, 63, 0, 0, 0, "alta", "pista"],
    ["ampriu-externa", 1290234898, 171, 1, 1, 1, "alta", "suelta"],
    ["labert-bosque", 27153891, 968, 0, 1, 0, "alta", "pista"],
    ["labert-externa", 27153891, 1005, 1, 2, 1, "alta", "dura"],
    ["labert-llegada", 27153891, 1650, 0, 3, 1, "alta", "pista"],
    ["cogulla", 27160513, 989, 1, 0, 0, "alta", "suelta"],
    ["cogulla-inicio", 27160513, 80, 0, 2, 1, "alta", "dura"],
    ["marmotas", 27161171, 804, 0, 1, 1, "alta", "pista"],
    ["marmotas-externa", 27161171, 988, 1, 3, 0, "alta", "suelta"],
    ["labert-media", 27153891, 980, 1, 1, 0, "media", "pista"],
    ["cogulla-media", 27160513, 867, 0, 2, 1, "media", "dura"],
    ["ampriu-baja", 1290234898, 69, 1, 0, 1, "baja", "pista"],
]


def capture(browser, directory, viewport):
    page = browser.new_page(viewport=viewport)
    failures = []
    page.on("pageerror", lambda e: failures.append(str(e)))
    page.on(
        "request",
        lambda r: failures.append(r.url) if r.url.startswith("http") else None,
    )
    try:
        page.goto((directory.resolve() / "index.html").as_uri(), timeout=120000)
        page.wait_for_function(
            'window.cerler?.stage?.classList.contains("ready") && cerler.full',
            timeout=120000,
        )
        spec = page.evaluate("""()=>{
          window.requestAnimationFrame=()=>0;
          const gl=cerler.render.gpu?.getContext();
          const ext=gl?.getExtension("WEBGL_debug_renderer_info");
          return gl && [ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),gl.getContextAttributes().antialias]
        }""")
        assert spec, "La prueba necesita WebGL 2"
        page.wait_for_timeout(200)
        for scene in SCENES:
            record = page.evaluate(SCRIPT, scene)
            assert record["err"] == 0 and not failures, (record["err"], failures)
            yield record, spec
    finally:
        page.close()


def compare(browser, opts):
    viewport = dict(zip(["width", "height"], opts.pantalla))
    # Ejecutar las dos versiones por turnos para no compartir recursos de GPU.
    reference = list(capture(browser, opts.anterior, viewport))
    results = []
    for (before, spec), (after, new_spec) in zip(
        reference, capture(browser, ROOT, viewport), strict=True
    ):
        assert spec == new_spec
        label = before["label"]
        for field in (
            "label",
            "size",
            "pose",
            "contact",
            "samples",
            "level",
            "blocks",
            "trees",
        ):
            assert before[field] == after[field], (
                label,
                field,
                before[field],
                after[field],
            )
        frames = []
        for folder, item in (("antes", before), ("ahora", after)):
            data = base64.b64decode(item.pop("image"))
            if opts.capturas:
                dest = opts.capturas / folder
                dest.mkdir(parents=True, exist_ok=True)
                (dest / (label + ".png")).write_bytes(data)
            frames.append(Image.open(io.BytesIO(data)).convert("RGB"))
        diff = ImageChops.difference(*frames)
        bands = diff.split()
        delta = ImageChops.lighter(ImageChops.lighter(bands[0], bands[1]), bands[2])
        total = delta.width * delta.height
        changed = total - delta.histogram()[0]
        peak = delta.getextrema()[1]
        print(
            label,
            "· píxeles distintos",
            changed,
            "· diferencia máxima",
            peak,
            "· triángulos",
            before["tris"],
            after["tris"],
            flush=True,
        )
        results.append(
            {
                "before": before,
                "after": after,
                "pixels": total,
                "changed": changed,
                "peak": peak,
            }
        )
    report = {
        "gpu": spec[0],
        "antialias": spec[1],
        "viewport": viewport,
        "browser": browser.version,
        "scenes": results,
    }
    if opts.medir:
        opts.medir.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
    for result in results:
        # Admitir exclusivamente redondeo de un nivel en un máximo de dos
        # puntos por megapíxel. El informe conserva incluso esas diferencias.
        assert result["peak"] <= 1 and result["changed"] <= max(
            1, result["pixels"] * 2 // 1000000
        ), result["before"]["label"]
        assert (
            result["after"]["blits"] <= 1
            and result["after"]["tris"] <= result["before"]["tris"]
        )
    print(
        len(results),
        "escenas verificadas ·",
        sum(x["changed"] for x in results),
        "píxeles distintos de",
        sum(x["pixels"] for x in results),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "anterior", type=Path, help="Carpeta de la versión 1.1.0 ya compilada"
    )
    parser.add_argument("--pantalla", type=int, nargs=2, default=(1280, 800))
    parser.add_argument("--medir", type=Path)
    parser.add_argument("--capturas", type=Path)
    parser.add_argument("--nvidia", action="store_true")
    options = parser.parse_args()
    if options.anterior.resolve() == ROOT:
        parser.error("Las dos versiones deben estar en carpetas distintas")
    env = dict(os.environ)
    args = ["--disable-dev-shm-usage", "--ignore-gpu-blocklist"]
    if options.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
        args.extend(["--use-gl=angle", "--use-angle=gl"])
    binary = (
        os.environ.get("CERLER_BROWSER")
        or shutil.which("google-chrome")
        or shutil.which("chromium")
    )
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, env=env, args=args, executable_path=binary
        )
        try:
            compare(browser, options)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
