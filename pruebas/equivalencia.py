"""Contrasta dos entregas de Cerler con el mismo navegador y la misma GPU."""

import argparse
import base64
import io
import json
import os
import shutil
from pathlib import Path
from statistics import median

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
    ["ampriu-auto", 1290234898, 85, 0, 0, 0, "auto", "pista"],
    ["labert-auto", 27153891, 1578, 0, 0, 0, "auto", "pista"],
    ["cogulla-auto", 27160513, 4, 0, 0, 0, "auto", "pista"],
    ["marmotas-auto", 27161171, 750, 0, 0, 0, "auto", "pista"],
]


def capture(browser, directory, viewport, timing=None):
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
          window.originalFrame=window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame=()=>0;
          const gl=cerler.render.gpu?.getContext();
          const ext=gl?.getExtension("WEBGL_debug_renderer_info");
          return gl && [ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),gl.getContextAttributes().antialias]
        }""")
        assert spec, "La prueba necesita WebGL 2"
        page.wait_for_timeout(200)
        for scene in SCENES:
            if timing and scene[0] != "labert-bosque":
                continue
            if timing:
                scene = [*scene[:6], timing["quality"], scene[7]]
            record = page.evaluate(SCRIPT, scene)
            assert record["err"] == 0 and not failures, (record["err"], failures)
            if timing:
                script = (
                    Path(__file__).with_name("coste.js").read_text(encoding="utf-8")
                )
                record = page.evaluate(script, timing)
                assert not failures, failures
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
            "closeTrees",
            "canopies",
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
        a, b = result["before"], result["after"]
        assert 0 <= b["treeInstances"] <= a["treeInstances"] <= a["trees"]
        assert b["blits"] <= 1
        assert b["tris"] - b["depthTris"] <= a["tris"] - a["depthTris"]
        assert 0 <= b["depthTris"] < b["tris"] / 2
        assert 0 <= b["depthCalls"] < b["calls"] / 2
        if b["size"][0] * b["size"][1] < 1200000:
            assert b["depthCalls"] == b["depthTris"] == 0
        else:
            assert b["depthCalls"] > 0 and b["depthTris"] > 0
    print(
        len(results),
        "escenas verificadas ·",
        sum(x["changed"] for x in results),
        "píxeles distintos de",
        sum(x["pixels"] for x in results),
    )


def empty_canvas(browser, viewport, timing):
    """Separar la entrega del lienzo de la carga de la montaña y del esquiador."""
    page = browser.new_page(viewport=viewport)
    try:
        page.set_content(
            "<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>"
        )
        return page.evaluate(
            """async ({ warmup, count, antialias, size }) => {
          const canvas = document.querySelector('canvas');
          const gl = canvas.getContext('webgl2', {
            alpha:false, antialias, powerPreference:'high-performance'
          });
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const gpu = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
          const results = [];
          for (const draw of [false, true, true, false]) {
            canvas.width = size[0];
            canvas.height = size[1];
            let begin, now;
            for (let frame=0; frame<=warmup+count; frame++) {
              now = await new Promise(resolve => requestAnimationFrame(resolve));
              if (frame === warmup) begin = now;
              if (draw) {
                gl.clearColor((frame%61)/60, 0.3, 0.57, 1);
                gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
              }
            }
            results.push({draw, elapsed: +(now-begin).toFixed(3)});
          }
          return {gpu, antialias:gl.getContextAttributes().antialias,
            size:[gl.drawingBufferWidth,gl.drawingBufferHeight], results};
        }""",
            timing,
        )
    finally:
        page.close()


def compare_cost(browser, opts):
    """Coste de dibujar a calidad fija. El piloto mide aparte la cadencia real."""
    viewport = dict(zip(["width", "height"], opts.pantalla))
    timing = {
        "warmup": 24,
        "count": 96,
        "quality": "auto" if opts.perfil_auto else "alta",
    }
    report = {
        "scene": "labert-bosque",
        "browser": browser.version,
        "viewport": viewport,
        **timing,
        "passes": [],
    }
    original = None
    for key in ("before", "after", "after", "before"):
        folder = opts.anterior if key == "before" else ROOT
        ((record, spec),) = capture(browser, folder, viewport, timing)
        frames = record.pop("frames")
        assert len(frames) == timing["count"] and all(f["gpuMs"] > 0 for f in frames)
        samples = {
            field: [f.pop(field) for f in frames] for field in ("gpuMs", "tickMs")
        }
        assert frames[-1]["pose"][3] > frames[0]["pose"][3]
        if opts.perfil_auto:
            assert record["level"] == 0 and not record["contact"]
        else:
            assert record["level"] == 2 and record["contact"]
        if original is None:
            original = (record, spec, frames)
            report.update(record, gpu=spec[0], antialias=spec[1])
        assert (record, spec, frames) == original, (
            "El recorrido o la escena han cambiado"
        )
        report["passes"].append({"version": key, **samples})
        print(
            key,
            "· mediana en",
            "Auto (perfil 6)" if opts.perfil_auto else "Alta",
            "·",
            round(median(samples["gpuMs"]), 2),
            "ms de GPU ·",
            round(median(samples["tickMs"]), 2),
            "ms en el bucle",
            flush=True,
        )
    # El tamaño interno de Auto puede ser menor que el de la ventana.
    # El lienzo de control debe usar el mismo muestreo que el del juego.
    empty = empty_canvas(
        browser,
        viewport,
        {**timing, "antialias": report["antialias"], "size": report["size"]},
    )
    for field in ("gpu", "antialias", "size"):
        assert empty[field] == report[field], (field, empty[field], report[field])
    report["empty"] = empty["results"]
    opts.coste.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "anterior", type=Path, help="Carpeta de la versión de referencia ya compilada"
    )
    parser.add_argument("--pantalla", type=int, nargs=2, default=(1280, 800))
    parser.add_argument("--medir", type=Path)
    parser.add_argument("--capturas", type=Path)
    parser.add_argument(
        "--coste",
        type=Path,
        help="Cronometrar la GPU en Labert en vez de comparar los píxeles",
    )
    parser.add_argument(
        "--perfil-auto",
        action="store_true",
        help="Con --coste, fijar el perfil 6 de Auto en el mismo tramo del bosque",
    )
    parser.add_argument("--nvidia", action="store_true")
    options = parser.parse_args()
    if options.perfil_auto and not options.coste:
        parser.error("--perfil-auto requiere --coste")
    if options.coste and (options.medir or options.capturas):
        parser.error("--coste se ejecuta por separado de la prueba de imagen")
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
            if options.coste:
                compare_cost(browser, options)
            else:
                compare(browser, options)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
