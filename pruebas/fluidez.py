"""Mide dibujos por segundo de Travesía con entradas reales del navegador."""

import argparse
import itertools
import json
import math
import os
import shutil
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SECTIONS = {
    "perdiz": (0, 0.082),
    "cogulla": (8, 0.33),
    "pllanes": (14, 0.52),
    "silla": (1, 0.27),
}


def percentile(values, fraction):
    if not values:
        return None
    return round(sorted(values)[math.ceil(len(values) * fraction) - 1], 2)


def frames(stamps):
    if len(stamps) < 2:
        return None
    gaps = [b - a for a, b in itertools.pairwise(stamps)]
    assert min(gaps) > 0, "Se contó el mismo refresco dos veces"
    return {
        "intervals": len(gaps),
        "seconds": round(sum(gaps) / 1000, 2),
        "fps": round(1000 * len(gaps) / sum(gaps), 2),
        "medianMs": percentile(gaps, 0.5),
        "p95Ms": percentile(gaps, 0.95),
        "p99Ms": percentile(gaps, 0.99),
        "maxMs": round(max(gaps), 2),
        "above50Ms": sum(x > 50.5 for x in gaps),
        "above100Ms": sum(x > 100.5 for x in gaps),
    }


def summarize(row):
    stamps = row["frames"]
    assert row["error"] == 0 and row["distance"] > 0 and len(stamps) > 2
    inputs = row["inputs"]
    sent = [k["sent"] for k in inputs if "sent" in k]
    return {
        "prepareMs": round(row["prepareMs"], 2),
        "total": frames(stamps),
        "submitted": frames(row["submissions"]),
        "after3_5s": frames([t for t in stamps if t >= row["start"] + 3500]),
        "turns": len(inputs),
        "answered": len(sent),
        "p95InputToSubmissionMs": percentile(sent, 0.95),
        "p95InputToStepMs": percentile(
            [k["step"] for k in inputs if "step" in k], 0.95
        ),
        "meters": round(row["distance"], 1),
        "recoveries": row["recoveries"],
        "sizes": row["sizes"],
    }


def exercise(page, opts, section, width, height):
    index, fraction = SECTIONS[section]
    mode = "guia" if section == "silla" else opts.control
    # El salto al punto de partida y la carga del tramo no son tiempo de bajada.
    preparation = page.evaluate(
        """async ([i, f, quality])=>{
        const a=cerler,t=a.journey;
        t.pause(true);
        if(a.quality!==quality) a.setQuality(quality);
        const start=performance.now();
        await t.go(i,f);
        if(t.failure) throw Error('No se pudo preparar el tramo.');
        return performance.now()-start;
    }""",
        [index, fraction, opts.calidad],
    )
    if page.evaluate("cerler.journey.locked") != (mode != "guia"):
        page.keyboard.press("r")
    touch = page.context.new_cdp_session(page) if mode == "tactil" else None
    page.evaluate("startSkiSample()")
    end = time.monotonic() + opts.segundos
    if mode != "guia":
        if not touch:
            page.keyboard.down("Shift")
        i = 0
        while time.monotonic() < end - 0.35:
            side = -1 if i % 4 in (0, 3) else 1
            if touch:
                delta = side * min(132, max(62, width * 0.14)) * 0.39
                for event, dx in (("touchStart", 0), ("touchMove", delta)):
                    touch.send(
                        "Input.dispatchTouchEvent",
                        {
                            "type": event,
                            "touchPoints": [
                                {"x": width * 0.5 + dx, "y": height * 0.565, "id": 1}
                            ],
                        },
                    )
            else:
                key = "ArrowLeft" if side < 0 else "ArrowRight"
                page.keyboard.down(key)
            page.wait_for_timeout(175 + (i % 3) * 15)
            if touch:
                touch.send(
                    "Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}
                )
            else:
                page.keyboard.up(key)
            page.wait_for_timeout(
                min(378 + (i % 4) * 27, max(0, 1000 * (end - time.monotonic())))
            )
            i += 1
        if touch:
            touch.detach()
        else:
            page.keyboard.up("Shift")
    page.wait_for_timeout(max(0, (end - time.monotonic()) * 1000))
    row = page.evaluate("endSkiSample()")
    row["control"] = mode
    row["prepareMs"] = preparation
    report = summarize(row)
    if mode != "guia":
        assert report["answered"] > 0, "No se registraron virajes"
    print(row["name"], mode, json.dumps(report, ensure_ascii=False), flush=True)
    return {"raw": row, "summary": report}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archivo", type=Path, default=ROOT / "Travesia-Cerler.html")
    parser.add_argument("--movil", action="store_true")
    parser.add_argument("--pantalla", nargs=2, type=int)
    parser.add_argument("--dpr", type=float)
    parser.add_argument("--nvidia", action="store_true", help="NVIDIA PRIME en Linux")
    parser.add_argument("--segundos", type=float, default=18)
    parser.add_argument(
        "--calidad", choices=["auto", "baja", "media", "alta"], default="auto"
    )
    parser.add_argument(
        "--tramos", nargs="+", choices=list(SECTIONS), default=list(SECTIONS)
    )
    parser.add_argument("--control", choices=["teclado", "tactil", "guia"])
    parser.add_argument("--salida", type=Path)
    opts = parser.parse_args()
    opts.control = opts.control or ("tactil" if opts.movil else "teclado")
    opts.movil = opts.movil or opts.control == "tactil"
    if not 5 <= opts.segundos <= 30:
        parser.error("Usa de 5 a 30 segundos por tramo.")
    width, height = opts.pantalla or ((390, 844) if opts.movil else (1920, 1200))
    dpr = opts.dpr if opts.dpr is not None else (2 if opts.movil else 1)
    if min(width, height) <= 0 or not math.isfinite(dpr) or dpr <= 0:
        parser.error("Las dimensiones y la densidad de pantalla deben ser positivas.")
    env = dict(os.environ)
    if opts.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
    flags = ["--disable-dev-shm-usage", "--enable-gpu"]
    if os.name == "posix" and os.environ.get("DISPLAY"):
        flags += ["--use-gl=angle", "--use-angle=gl"]
    exe = (
        os.environ.get("CERLER_BROWSER")
        or shutil.which("google-chrome")
        or shutil.which("chromium")
    )
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=exe, headless=True, env=env, args=flags
        )
        page = browser.new_page(
            viewport={"width": width, "height": height},
            has_touch=opts.movil,
            is_mobile=opts.movil,
            device_scale_factor=dpr,
        )
        page.set_default_timeout(145000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "console",
            lambda msg: errors.append(msg.text[:240]) if msg.type == "error" else None,
        )
        page.goto(opts.archivo.resolve().as_uri() + "#travesia")
        page.wait_for_function(
            "window.cerler?.journey?.run?.d>.1&&(cerler.full||cerler.data.mini)"
        )
        data = {
            "file": opts.archivo.name,
            "browser": browser.version,
            "renderer": page.evaluate("cerler.gpuName||cerler.render.mode"),
            "mobileEmulation": opts.movil,
            "viewport": [width, height],
            "dpr": dpr,
            "quality": opts.calidad,
        }
        print(json.dumps(data, ensure_ascii=False), flush=True)
        page.evaluate((ROOT / "pruebas/medir_travesia.js").read_text())
        data["runs"] = [
            exercise(page, opts, section, width, height) for section in opts.tramos
        ]
        browser.close()
        assert not errors, errors[:3]
        if opts.salida:
            opts.salida.parent.mkdir(parents=True, exist_ok=True)
            opts.salida.write_text(json.dumps(data, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
