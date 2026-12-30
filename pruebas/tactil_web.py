"""Verifica una partida real de principio a fin sin teclado ni ratón.

Chrome usa eventos multitáctiles de CDP. WebKit y Firefox sólo reciben
toques simples. --software cubre el rasterizador local de emergencia.
"""

import argparse
import json
import shutil
from pathlib import Path

from banco_movil import launch
from playwright.sync_api import sync_playwright


def browser_for(pw, options):
    if options.motor == "chromium":
        if options.software:
            return pw.chromium.launch(
                executable_path=shutil.which("google-chrome"),
                args=["--disable-gpu", "--disable-webgl"],
            )
        return launch(pw, options)
    return getattr(pw, options.motor).launch()


def main(opts):
    opts.salida.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = browser_for(pw, opts)
        chromium = opts.motor == "chromium"
        w, h = opts.pantalla
        page = browser.new_page(
            viewport={"width": w, "height": h},
            device_scale_factor=opts.dpr,
            has_touch=True,
            is_mobile=opts.motor != "firefox",
        )
        page.set_default_timeout(30000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        errors = []
        client = page.context.new_cdp_session(page) if chromium else None

        def shot(name):
            page.screenshot(path=opts.salida / (name + ".png"))

        def tap(selector):
            button = page.locator(selector).first
            button.scroll_into_view_if_needed()
            button.tap()

        def verify(expression):
            assert page.evaluate("()=>{const a=cerler; return " + expression + "}"), (
                expression
            )

        def center(key, index):
            box = page.locator('#rideKeys [data-key="' + key + '"]').bounding_box()
            assert box and 0 <= box["x"] and box["x"] + box["width"] <= w + 1, (
                key,
                box,
            )
            return {
                "id": index,
                "x": box["x"] + box["width"] / 2,
                "y": box["y"] + box["height"] / 2,
            }

        def touches(kind, *points):
            client.send(
                "Input.dispatchTouchEvent",
                {"type": "touch" + kind, "touchPoints": list(points)},
            )

        try:
            url = opts.url.split("#")[0] + "#webgl" if opts.swiftshader else opts.url
            page.goto(url, wait_until="commit")
            page.wait_for_function(
                "window.cerler?.stage.classList.contains('ready')", timeout=120000
            )
            print(
                opts.motor,
                browser.version,
                page.evaluate("[cerler.gpuName,cerler.render.mode,cerler.touch]"),
                flush=True,
            )
            if chromium and not opts.software:
                verify("!!a.render.gpu")
            shot("portada")
            tap("#prevCourse")
            tap("#prevCourse")
            page.wait_for_function(
                "!cerler.selection && cerler.course.def.slug==='ampriu'"
            )
            verify("a.course.def.slug==='ampriu'")
            tap("#playBtn")
            page.wait_for_function("cerler.run?.clock>0")
            for i, k in enumerate(
                ["ArrowLeft", "ArrowRight", "Space", "ArrowUp", "ArrowDown"]
            ):
                center(k, i)
            if chromium:
                left = center("ArrowLeft", 1)
                jump = center("Space", 2)
                look = {"id": 3, "x": w * 0.64, "y": h * 0.48}
                touches("Start", left)
                touches("Start", left, jump)
                touches("Start", left, jump, look)
                look["x"] -= w * 0.19
                touches("Move", left, jump, look)
                page.wait_for_function(
                    "cerler.run.charge>0 && Math.abs(cerler.input.pan)>.1"
                )
                verify(
                    "a.keys.has('ArrowLeft')&&a.keys.has('Space')&&a.pressed.size===2"
                )
                shot("tres-dedos")
                touches("Cancel")
                page.wait_for_function(
                    "!cerler.run.charge && !cerler.input.look && !cerler.pressed.size"
                )
                verify("!a.run.airborne && !a.input.pan && !a.keys.size")
                touches("Start", left)
            page.set_viewport_size({"width": h, "height": w})
            page.wait_for_function("cerler.w>cerler.h")
            if chromium:
                verify("!a.pressed.size && !a.keys.size")
                touches("Cancel")
            tap("#raceActions [data-action=camera]")
            verify("a.chase")
            shot("horizontal")
            tap("#pauseBtn")
            verify("a.dialog.opened==='pause'")
            tap('#dialog [data-toggle="stable"]')
            tap('#dialog [data-toggle="sound"]')
            verify("a.audio.enabled")
            tap('#dialog [data-toggle="steerRight"]')
            verify("a.steerRight")
            page.locator("#dialog select[data-response]").select_option("suave")
            verify("a.response==='suave'")
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_function("cerler.w<cerler.h")
            shot("ajustes")
            tap('#dialog .primary[data-action="resume"]')
            page.wait_for_function("!cerler.dialog.opened")
            assert center("ArrowLeft", 1)["x"] > center("ArrowUp", 2)["x"]
            verify(
                "JSON.parse(localStorage.getItem('cerler.v1.options')).response==='suave'"
            )
            if chromium:
                touches("Start", center("ArrowUp", 1))
                page.wait_for_function("cerler.run.tuck>0")
                page.evaluate("window.dispatchEvent(new Event('blur'))")
                touches("End")
                verify("!a.keys.size&&!a.pressed.size&&a.dialog.opened==='pause'")
                before = page.evaluate("cerler.run.ticks")
                if not opts.software:
                    verify(
                        "!!(window.loss=a.render.gpu.getContext().getExtension('WEBGL_lose_context'))"
                    )
                    page.evaluate("loss.loseContext()")
                    page.wait_for_function("cerler.contextLost")
                    page.wait_for_timeout(340)
                    page.evaluate("loss.restoreContext()")
                    page.wait_for_function("!cerler.contextLost")
                page.evaluate("window.dispatchEvent(new Event('pagehide'))")
                page.wait_for_timeout(550)
                page.evaluate("window.dispatchEvent(new Event('pageshow'))")
                assert page.evaluate("cerler.run.ticks") == before
                verify("a.dialog.opened==='pause'")
                tap('#dialog .primary[data-action="resume"]')
                verify("!a.dialog.opened && a.run.ticks<" + str(before + 80))
                verify("a.audio.ctx.state==='running'")
            tap("#pauseBtn")
            tap('#dialog [data-action="restart"]')
            page.wait_for_function("cerler.run.clock>0")
            if chromium:
                touches("Start", center("ArrowUp", 1))
            else:
                tap('#rideKeys [data-key="ArrowUp"]')
            page.wait_for_function("cerler.run.d>50")
            shot("seguimiento")
            page.wait_for_function("cerler.dialog.opened==='finish'", timeout=150000)
            if chromium:
                touches("End")
            page.wait_for_timeout(300)
            verify("a.run.completed&&a.dialog.opened==='finish'")
            shot("meta")
            data = page.evaluate("""()=>{const a=cerler;return {view:a.view,phase:a.dialog.opened,route:a.course.def.name,
            simulation:a.run.clock,ticks:a.run.ticks,passed:a.run.pass,finished:a.run.completed,
            renderer:a.render.mode, gpu:a.gpuName, gamepad:a.input.active, ua:navigator.userAgent,
            multitouch:!!window.chrome,stored:!!localStorage.getItem('cerler.v1.'+a.recordKey)}}""")
            tap('#dialog button.secondary[data-action="home"]')
            verify("a.view==='home'&&!a.dialog.opened")
            data.update(errors=errors, browser=browser.version, multitouch=chromium)
            (opts.salida / "prueba.json").write_text(
                json.dumps(data, ensure_ascii=False, indent=2) + "\n"
            )
            assert not errors, errors[:6]
            print(data, flush=True)
        except Exception:
            shot("error")
            print(errors[:6], flush=True)
            print(
                page.evaluate(
                    "[window.cerler?.view,window.cerler?.dialog.opened,window.cerler?.run?.clock,window.cerler?.input?.pan]"
                ),
                flush=True,
            )
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173/")
    parser.add_argument(
        "--motor", choices=["chromium", "webkit", "firefox"], default="chromium"
    )
    parser.add_argument("--salida", type=Path, required=True)
    parser.add_argument("--pantalla", nargs=2, type=int, default=[390, 844])
    parser.add_argument("--dpr", type=float, default=2)
    parser.add_argument("--nvidia", action="store_true")
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "--software", action="store_true", help="Renderizador de emergencia en CPU."
    )
    group.add_argument(
        "--swiftshader", action="store_true", help="WebGL 2 por software en Chrome."
    )
    main(parser.parse_args())
