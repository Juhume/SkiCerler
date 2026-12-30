"""Tráfico de las entradas directas a Montaña libre, Jornada y Travesía.

Cada modo recibe un contexto vacío. Se anotan por separado las respuestas
terminadas al observar movimiento y al quedar en reposo la primera escena.
"""

import argparse
import json
from pathlib import Path

from banco_movil import launch
from playwright.sync_api import sync_playwright

SNAP = """() => {
 const a=cerler;
 const files=[...performance.getEntriesByType('navigation'),
   ...performance.getEntriesByType('resource')].filter(e=>e.name.startsWith(location.origin+'/'))
    .map(e=>[new URL(e.name).pathname, e.transferSize, e.encodedBodySize]);
 return {mode:a.render.mode, step:a.dem.grids.map(g=>g.step), quality:a.quality,
    touches:a.touch, viewport:[a.w,a.h], internal:[a.render.canvas.width,a.render.canvas.height],
    bytes:files.reduce((s,f)=>s+f[1],0), files, tiles:a.dem.tiles.size};
}"""


def travel(browser, args, mode):
    context = browser.new_context(
        viewport={"width": 360, "height": 656},
        has_touch=True,
        is_mobile=True,
        device_scale_factor=1.5,
        reduced_motion="reduce",
    )
    page = context.new_page()
    page.set_default_timeout(240000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "response",
        lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None,
    )
    wait = page.wait_for_function

    def settled():
        wait(
            "!cerler.loadingTerrain && !cerler.dem.pending.size && !cerler.dem.wanted.length"
        )
        page.wait_for_load_state("networkidle")
        return page.evaluate(SNAP)

    try:
        page.goto(args.url.rstrip("/") + "/#" + mode, wait_until="commit")
        wait("window.cerler?.stage.classList.contains('ready')")
        if mode == "montana":
            wait("cerler.dialog.opened==='mountain' && !!cerler.mountain.course")
            page.locator("#valleyToggle").tap()
            page.locator("#openGo").tap()
            wait(
                "cerler.mountain.active && cerler.run.meters>0 && cerler.run.itinerary"
            )
        elif mode == "jornada":
            wait("cerler.day.active && cerler.view==='day'")
            page.locator('[data-route="lift-19138503"]').tap()
            page.locator("#dayGo").tap()
            wait("cerler.day.ride && cerler.day.time>0")
        elif mode == "travesia":
            wait("cerler.journey.active && cerler.journey.run?.d>0.1")
        else:
            wait("cerler.watch.active && cerler.view==='explore'")
        result = {"initial": page.evaluate(SNAP)}
        page.evaluate("""() => {
            const a=cerler;
            if(a.day.ride)a.day.pause(true);
            else if(a.journey.active)a.journey.pause(true);
            else if(a.watch.active)a.watch.paused=true;
            else a.action('pause');
        }""")
        result["settled"] = settled()
        if args.viaje and mode == "jornada":
            # Dejar que el reloj de la silla recorra su primer minuto a 1×.
            # La llegada posterior usa la misma acción que tiene el jugador.
            assert page.evaluate("cerler.day.rate===1 && cerler.day.paused")
            page.locator("#chairPause").tap()
            wait("!cerler.day.paused && cerler.day.time>=60", timeout=600000)
            result["lift60"] = page.evaluate(SNAP)
            page.locator("#chairPause").tap()
            wait("cerler.day.paused")
            result["liftSettled"] = settled()
            page.locator("#chairEnd").tap()
            wait("cerler.day.log.stop==='mirador' && !cerler.day.ride")
            page.locator('[data-route="mirador"]').tap()
            page.locator("#dayGo").tap()
            wait(
                "cerler.view==='race' && cerler.run.meters>0 && cerler.day.log.lifts===1"
            )
            page.locator("#pauseBtn").tap()
            wait("cerler.dialog.opened==='pause'")
            result["mirador"] = settled()
            print(
                "El Molino 60 s, pausa y Mirador",
                *(result[k]["bytes"] for k in ["lift60", "liftSettled", "mirador"]),
                flush=True,
            )
        for state in result.values():
            assert state["touches"] and state["bytes"] > 0
        assert not errors, errors[:8]
        print(
            mode,
            result["initial"]["bytes"],
            result["settled"]["bytes"],
            result["settled"]["step"],
            result["settled"]["tiles"],
            flush=True,
        )
        return result
    finally:
        context.close()


def main(args):
    with sync_playwright() as pw:
        browser = launch(pw, args)
        report = {"url": args.url, "browser": browser.version, "measurements": {}}
        args.salida.mkdir(parents=True, exist_ok=True)
        for mode in args.modos:
            report["measurements"][mode] = travel(browser, args, mode)
            (args.salida / "itinerarios.json").write_text(
                json.dumps(report, indent=2) + "\n"
            )
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173/")
    parser.add_argument("--salida", required=True, type=Path)
    parser.add_argument("--nvidia", action="store_true")
    parser.add_argument("--software", action="store_true")
    parser.add_argument("--swiftshader", action="store_true")
    parser.add_argument(
        "--viaje",
        action="store_true",
        help="Continuar Jornada hasta el primer minuto en El Molino y comenzar Mirador.",
    )
    modes = ["montana", "jornada", "travesia", "telesilla"]
    parser.add_argument("--modos", nargs="+", choices=modes, default=modes)
    main(parser.parse_args())
