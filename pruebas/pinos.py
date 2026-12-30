"""A/B de geometría con la misma cámara y el mismo reloj de física."""

import argparse
import base64
import io
import json
from pathlib import Path
from statistics import median
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from banco_movil import launch
from equivalencia import SCENES, SCRIPT
from frecuencias import capture
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

CASES = {
    "pinos": ("pinos", "original", "celdas"),
    "crestas": ("relieve", "original", "crestas"),
    "profundidad": ("profundidad", "1", "0"),
}
SCENE = {s[0]: s for s in SCENES}


def route(browser, options, mode, i):
    w, h = options.pantalla
    page = browser.new_page(viewport={"width": w, "height": h})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    key = CASES[options.comparar][0]
    parts = urlsplit(options.url)
    query = dict(parse_qsl(parts.query))
    query[key] = mode
    page.goto(urlunsplit(parts._replace(query=urlencode(query))), wait_until="commit")
    page.wait_for_function(
        "window.cerler?.stage.classList.contains('ready')", timeout=120000
    )
    page.evaluate("cerler.requestTerrain()")
    page.wait_for_function("cerler.full")
    gpu = page.evaluate("""() => {
        window.originalFrame = requestAnimationFrame.bind(window);
        window.requestAnimationFrame = () => 0;
        return cerler.gpuName;
    }""")
    page.wait_for_timeout(200)
    scene = SCENE[options.escena].copy()
    scene[6] = options.calidad
    timer = Path(__file__).with_name("coste.js").read_text()
    record = page.evaluate(SCRIPT, scene)
    img = base64.b64decode(record.pop("image"))
    (options.salida / f"{mode}-{i}.png").write_bytes(img)
    trees = page.evaluate("""() => {
      const {forestBatch,forestCross,forestGroups} = cerler.resort.stats;
      return {forestBatch,forestCross,forestGroups};
    }""")
    response = page.evaluate(
        timer, {"warmup": options.calentar, "count": options.cuadros}
    )
    samples = response["frames"]

    def p95(k):
        return sorted(s[k] for s in samples)[int(0.95 * (len(samples) - 1))]

    result = dict(
        i=i,
        mode=mode,
        key=key,
        device=gpu,
        browser=browser.version,
        scene=scene,
        res=response["size"],
        calls=record["calls"],
        tris=record["tris"],
        depthTris=record["depthTris"],
        medianTris=median(s["tris"] for s in samples),
        medianCalls=median(s["calls"] for s in samples),
        medianHidden=median(s["hidden"] for s in samples),
        frames=len(samples),
        warmup=options.calentar,
        **trees,
        cpu=median(s["tickMs"] for s in samples),
        gpu=median(s["gpuMs"] for s in samples),
        gpuP95=p95("gpuMs"),
        cpuP95=p95("tickMs"),
    )
    (options.salida / f"{mode}-{i}.json").write_text(json.dumps(response))
    page.close()
    assert not errors, errors[:4]
    print(result, flush=True)
    return (
        result,
        [f["pose"] for f in samples],
        Image.open(io.BytesIO(img)).convert("RGB"),
    )


def main(options):
    options.salida.mkdir(parents=True, exist_ok=True)
    results = []
    with sync_playwright() as pw, capture(options.salida, options.nvidia):
        browser = launch(pw, options)
        for i in range(options.veces):
            modes = CASES[options.comparar][1:]
            a, b = [
                route(browser, options, m, i) for m in (modes[::-1] if i % 2 else modes)
            ]
            assert a[1] == b[1]
            diff = ImageChops.difference(a[2], b[2])
            changed = sum(
                1 for pixel in diff.get_flattened_data() if pixel != (0, 0, 0)
            )
            results.append(
                {
                    "runs": [a[0], b[0]],
                    "differentPixels": changed,
                    "maximum": diff.getextrema(),
                }
            )
            (options.salida / "resumen.json").write_text(json.dumps(results, indent=2))
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173/")
    parser.add_argument("--nvidia", action="store_true")
    parser.add_argument(
        "--calidad", default="media", choices=["baja", "media", "alta", "ultra"]
    )
    parser.add_argument("--comparar", choices=list(CASES), default="pinos")
    parser.add_argument("--escena", choices=list(SCENE), default="labert-bosque")
    parser.add_argument("--pantalla", nargs=2, type=int, default=[1280, 720])
    parser.add_argument("--cuadros", type=int, default=90)
    parser.add_argument("--calentar", type=int, default=22)
    parser.add_argument("--veces", default=3, type=int)
    parser.add_argument("--salida", required=True, type=Path)
    main(parser.parse_args())
