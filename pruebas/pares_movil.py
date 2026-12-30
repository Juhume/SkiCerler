"""Contrasta capturas sincronizadas con el mismo navegador y el mismo reloj.

No se miden tiempos al hacer una captura ni se leen píxeles desde el juego.
El piloto utiliza exclusivamente el contexto aislado de Playwright.
"""

import argparse
import base64
import json
from pathlib import Path
from statistics import mean

from banco_movil import launch
from equivalencia import SCENES, SCRIPT
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

SCENARIOS = {s[0]: s for s in SCENES}
SCENARIOS.update(
    {
        "companeros": ["companeros", 27160513, 193, 1, 1, 1, "media", "pista"],
        "cima": ["cima", 27160513, 345, 0, 2, 1, "media", "pista"],
        "nieve": ["nieve", 1290234898, 45, 1, 3, 1, "media", "suelta"],
    }
)


def compare(before, after):
    a = Image.open(before).convert("RGB")
    b = Image.open(after).convert("RGB")
    assert a.size == b.size
    diff = ImageChops.difference(a, b)
    peak = ImageChops.lighter(
        ImageChops.lighter(diff.getchannel(0), diff.getchannel(1)), diff.getchannel(2)
    )
    hist = peak.histogram()
    total = a.width * a.height
    return {
        "pixels": total,
        "changed": total - hist[0],
        "over8": sum(hist[9:]),
        "over32": sum(hist[33:]),
        "max": peak.getextrema()[1],
        "meanAbsolute": round(mean(ImageStat.Stat(diff).mean), 4),
        "meanMax": round(ImageStat.Stat(peak).mean[0], 4),
    }


def main(opts):
    opts.salida.mkdir(parents=True, exist_ok=True)
    records = {}
    with sync_playwright() as pw:
        browser = launch(pw, opts)
        for index, url in enumerate(opts.urls):
            name = opts.nombres[index]
            dest = opts.salida / name
            dest.mkdir(exist_ok=True)
            errors = []
            w, h = opts.pantalla
            page = browser.new_page(
                viewport={"width": w, "height": h},
                is_mobile=not opts.escritorio,
                has_touch=not opts.escritorio,
                device_scale_factor=opts.dpr,
                reduced_motion="reduce",
            )
            page.set_default_timeout(120000)
            page.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
            page.on(
                "console",
                lambda m, errors=errors: (
                    errors.append(m.text[:1600]) if m.type == "error" else None
                ),
            )
            try:
                page.goto(
                    url + ("#webgl" if opts.swiftshader else ""), wait_until="commit"
                )
                page.wait_for_function(
                    "window.cerler?.stage.classList.contains('ready')"
                )
                device = page.evaluate(
                    """async full=>{
                  const a=window.cerler;
                  if(!a.render.gpu)throw Error('Falta WebGL 2');
                  window.originalFrame=requestAnimationFrame.bind(window);
                  window.requestAnimationFrame=()=>0;
                  await a.requestTerrain(full);
                  return {gpu:a.gpuName,valley:a.full??false,terrain:a.dem.grids.map(x=>x.step)};
                }""",
                    opts.valle or opts.calidad in ("alta", "ultra"),
                )
                print(name, device, flush=True)
                records[name] = {
                    "device": device,
                    "version": browser.version,
                    "viewport": [w, h],
                    "dpr": opts.dpr,
                    "source": url,
                    "scenes": {},
                }
                page.wait_for_timeout(220)
                for key in opts.escenas:
                    scene = SCENARIOS[key].copy()
                    scene[6] = opts.calidad
                    result = page.evaluate(SCRIPT, scene)
                    assert result["err"] == 0 and not errors, (
                        result["err"],
                        errors[:4],
                    )
                    target = dest / (key + ".png")
                    target.write_bytes(base64.b64decode(result.pop("image")))
                    result["scene"] = scene
                    if index:
                        other = opts.nombres[0]
                        src = records[other]["scenes"][key]
                        assert (
                            src["pose"] == result["pose"]
                            and src["size"] == result["size"]
                        ), (src, result)
                        result["diff"] = compare(
                            opts.salida / other / (key + ".png"), target
                        )
                    records[name]["scenes"][key] = result
                    print(
                        key,
                        result["size"],
                        result["calls"],
                        result["tris"],
                        result.get("diff"),
                        flush=True,
                    )
                    (opts.salida / "pares.json").write_text(
                        json.dumps(records, indent=2, ensure_ascii=False) + "\n"
                    )
            except Exception:
                print(errors[:5], flush=True)
                raise
            finally:
                page.close()
        browser.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--urls", nargs="+", required=True)
    p.add_argument("--nombres", nargs="+", required=True)
    p.add_argument("--pantalla", nargs=2, type=int, default=[844, 390])
    p.add_argument("--dpr", type=float, default=1)
    p.add_argument(
        "--escenas",
        nargs="+",
        choices=SCENARIOS,
        default=[
            "ampriu",
            "labert-bosque",
            "labert-externa",
            "companeros",
            "nieve",
            "marmotas",
        ],
    )
    p.add_argument(
        "--calidad", choices=["baja", "media", "alta", "ultra", "auto"], default="media"
    )
    p.add_argument("--valle", action="store_true")
    p.add_argument("--escritorio", action="store_true")
    p.add_argument("--swiftshader", action="store_true")
    p.add_argument("--nvidia", action="store_true")
    p.add_argument("--salida", required=True, type=Path)
    opt = p.parse_args()
    if len(opt.urls) != len(opt.nombres):
        p.error("Se necesita un nombre por URL")
    main(opt)
