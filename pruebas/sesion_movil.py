"""Sesión real de treinta minutos, sin manipular el reloj ni el paso de física.

Alterna tres bajadas con guía. Toca Impulso en la salida y lo mantiene hasta meta.
A intervalos suelta y vuelve a pulsar para medir respuesta en movimiento.
"""

import argparse
import json
from pathlib import Path

from banco_movil import PROBE, SCENES, launch
from frecuencias import capture
from playwright.sync_api import sync_playwright


def session(pw, opts):
    browser = launch(pw, opts)
    page = browser.new_page(
        viewport={"width": 390, "height": 844},
        is_mobile=True,
        device_scale_factor=2,
        has_touch=True,
    )
    page.set_default_timeout(120000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console", lambda m: errors.append(m.text[:300]) if m.type == "error" else None
    )
    client = page.context.new_cdp_session(page)
    client.send("Network.enable")
    client.send(
        "Network.emulateNetworkConditions",
        {
            "offline": False,
            "latency": 40,
            "downloadThroughput": 6250000,
            "uploadThroughput": 6250000,
        },
    )
    page.add_init_script(
        PROBE
        + """
    localStorage.setItem("cerler.v1.options",JSON.stringify({track:1290234898,quality:"auto"}));
    Object.defineProperty(window,"cerler",{configurable:true,set(a){
      Object.defineProperty(window,"cerler",{configurable:true,writable:true,value:a});
      cerlerProbe.attach(a);
    }});
    """
    )
    page.goto(opts.url, wait_until="commit")
    page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
    assert page.evaluate("!!cerler.render.gpu")
    print(browser.version, page.evaluate("cerler.gpuName"), flush=True)
    runs = []
    samples = []
    limit = opts.segundos

    def touch(points):
        client.send(
            "Input.dispatchTouchEvent",
            {"type": "touchStart" if points else "touchEnd", "touchPoints": points},
        )

    def sample():
        snapshot = page.evaluate("""()=>{
          const a=cerler;
          return {time:performance.now()/1000, scene:a.course.def.name, clock:a.run?.clock,
            textures:a.render.gpu.info.memory.textures, geometries:a.render.gpu.info.memory.geometries,
            quality:a.render.quality, level:a.render.budget?.level, width:a.render.canvas.width,
            height:a.render.canvas.height, tiles:a.dem.tiles.size, blocks:a.render.stats.cached,
            done:a.dialog.opened==='finish', missed:a.run?.recovered, ticks:a.run?.ticks,
            distance:a.run?.d};
        }""")
        snapshot.update(client.send("Runtime.getHeapUsage"))
        samples.append(snapshot)
        return snapshot

    state = sample()
    while state["time"] < limit:
        scene = ("ampriu", "bosque", "cogulla")[len(runs) % 3]
        if runs:
            if page.evaluate("cerler.dialog.opened==='finish'"):
                page.locator("#dialog button.close").tap(timeout=10000)
            page.wait_for_function("cerler.view==='home'", timeout=10000)
            page.evaluate("id=>cerler.selectCourse(id)", SCENES[scene])
        page.locator("#playBtn").tap()
        box = page.locator('#rideKeys [data-key="ArrowUp"]').bounding_box()
        points = [
            {
                "id": 1,
                "x": box["x"] + box["width"] / 2,
                "y": box["y"] + box["height"] / 2,
            }
        ]
        touch(points)
        started = state["time"]
        while True:
            page.wait_for_function(
                """deadline=>performance.now()/1000>=deadline ||
                cerler.dialog.opened==='finish'""",
                arg=min(limit, state["time"] + 10),
                polling=120,
            )
            state = sample()
            touch([])
            if state["done"] or state["time"] >= limit:
                break
            if state["time"] - started > 300:
                raise RuntimeError(f"No se alcanza la meta en {scene}: {state}")
            page.wait_for_timeout(90)
            touch(points)
        if state["done"]:
            page.wait_for_timeout(200)
            state["finishVisible"] = page.evaluate("cerler.dialog.opened==='finish'")
            runs.append(state)
        print(
            len(runs),
            scene,
            round(state["time"], 1),
            state["ticks"],
            state["width"],
            state["height"],
            round(state["usedSize"] / 1e6, 1),
            round(state.get("backingStorageSize", 0) / 1e6, 1),
            flush=True,
        )
        (opts.salida / "progreso.json").write_text(
            json.dumps({"samples": samples, "errors": errors}, indent=2)
        )
    report = page.evaluate("cerlerProbe.report()")
    report.update(
        runs=runs, samples=samples, errors=errors, versionChrome=browser.version
    )
    (opts.salida / "sesion.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    )
    page.screenshot(path=opts.salida / "final.png")
    browser.close()
    assert not errors, errors[:5]
    assert len(runs) >= int(limit / 240)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173/")
    parser.add_argument("--salida", type=Path, required=True)
    parser.add_argument("--segundos", type=int, default=1800)
    parser.add_argument("--nvidia", action="store_true")
    options = parser.parse_args()
    options.salida.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw, capture(options.salida, options.nvidia):
        session(pw, options)
