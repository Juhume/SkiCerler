"""Verifica los controles con el Chrome de un emulador Android recién creado.

Usa el puerto local de depuración indicado. Se abre una pestaña independiente,
sin reemplazar la pantalla, la densidad o el user agent que expone Android.
"""

import argparse
import json
import re
import subprocess
import time
from contextlib import suppress
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def trial(options):
    options.salida.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:

        def connect():
            return pw.chromium.connect_over_cdp(
                f"http://127.0.0.1:{options.puerto}", timeout=90000
            )

        browser = connect()
        context = browser.contexts[0]
        page = context.new_page()
        errors = []

        def observe():
            page.set_default_timeout(120000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on(
                "console",
                lambda msg: (
                    errors.append(msg.text[:500]) if msg.type == "error" else None
                ),
            )
            session = page.context.new_cdp_session(page)
            if options.fria:
                session.send("Network.enable")
                session.send("Network.setCacheDisabled", {"cacheDisabled": True})
            return session, page.wait_for_function

        client, wait = observe()

        def traffic():
            return page.evaluate("""() => {
                const entries=[...performance.getEntriesByType('navigation'),
                  ...performance.getEntriesByType('resource')];
                return {bytes:entries.reduce((sum,e)=>sum+e.transferSize,0),requests:entries.length,
                    maps:entries.filter(e=>e.name.includes('.webp')).length};
            }""")

        def touch(kind, *points):
            client.send(
                "Input.dispatchTouchEvent",
                {"type": "touch" + kind, "touchPoints": list(points)},
            )

        def point(css, ident=1):
            element = page.locator(css).first
            element.wait_for(state="visible")
            element.scroll_into_view_if_needed()
            box = element.bounding_box()
            assert box and box["width"] > 0 and box["height"] > 0, css
            return {
                "x": box["x"] + 0.5 * box["width"],
                "y": box["y"] + 0.5 * box["height"],
                "id": ident,
            }

        def tap(css):
            touch("Start", point(css))
            touch("End")

        def shot(name):
            page.screenshot(path=options.salida / (name + ".png"), timeout=120000)

        def adb(*args):
            return subprocess.run(
                ["adb", "-P", str(options.adb), "-s", options.emulador, "shell", *args],
                text=True,
                capture_output=True,
                check=True,
                timeout=60,
            ).stdout.strip()

        rotation = None
        interrupted = None
        try:
            page.goto(options.url, wait_until="commit")
            wait(
                """window.cerler?.stage.classList.contains('ready') ||
                document.getElementById('bootRetry')?.hidden === false""",
                timeout=300000,
            )
            assert page.evaluate("!!window.cerler"), errors[:5]
            device = page.evaluate("""()=>{
              const a=cerler;
              return {browser:navigator.userAgent,touch:a.touch,renderer:a.render.mode,
              gpu:a.gpuName||null,screen:[screen.width,screen.height],viewport:[a.w,a.h],
              dpr:devicePixelRatio,quality:a.quality,internal:[a.render.canvas.width,a.render.canvas.height]};
            }""")
            print(device, flush=True)
            load = {"start": traffic()}
            assert device["touch"] and "Android" in device["browser"], device
            if urlparse(options.url).fragment == "webgl":
                assert page.evaluate("!!cerler.render.gpu"), device
            shot("inicio")
            for _ in range(4):
                if page.evaluate("cerler.course.def.slug==='ampriu'"):
                    break
                tap("#prevCourse")
                wait("!cerler.selection")
            assert page.evaluate("cerler.course.def.slug==='ampriu' && !cerler.freeSki")
            tap("#playBtn")
            wait("cerler.run?.clock>0")
            print("En pista", flush=True)
            left = point('#rideKeys [data-key="ArrowLeft"]')
            jump = point('#rideKeys [data-key="Space"]', 2)
            w, h = device["viewport"]
            look = {"id": 3, "x": w * 0.69, "y": h * 0.48}
            touch("Start", left)
            touch("Start", left, jump)
            touch("Start", left, jump, look)
            look["x"] -= w * 0.19
            touch("Move", left, jump, look)
            wait(
                "cerler.input.look && Math.abs(cerler.input.pan)>.1 && cerler.run.charge>0"
            )
            assert page.evaluate("cerler.pressed.size===2")
            touch("Cancel")
            wait("!cerler.run.charge && !cerler.pressed.size && !cerler.input.look")
            tap("#pauseBtn")
            wait("cerler.dialog.opened==='pause'")
            if not page.evaluate("cerler.steerRight"):
                tap('#dialog [data-toggle="steerRight"]')
            wait("cerler.steerRight")
            shot("pausa")
            if options.emulador:
                # Sólo el Android desechable de pruebas. Consultar y restaurar
                # su ajuste inicial aunque la página falle durante la bajada.
                assert re.fullmatch(r"emulator-\d+", options.emulador)
                previous = adb("cmd", "window", "user-rotation")
                assert re.fullmatch(r"free|lock [0-3]", previous), previous
                rotation = previous.split()
                adb("cmd", "window", "user-rotation", "lock", "1" if w < h else "0")
                wait("cerler.w>cerler.h" if w < h else "cerler.h>cerler.w")
                shot("giro")
                tap('#dialog [data-action="restart"]')
                wait("!cerler.dialog.opened && cerler.run.clock>0")
                # Playwright emula el foco en su propia sesión de CDP. En
                # Chrome 124 desactivarlo en otra sesión no es suficiente.
                # Cerrar el transporte de depuración durante la interrupción.
                page.evaluate("""() => {
                    window.pauses=[];
                    window.offlineErrors=[];
                    addEventListener('error',e=>offlineErrors.push(e.message));
                    addEventListener('unhandledrejection',e=>offlineErrors.push(String(e.reason)));
                    for (const [el,kind] of [[window,'blur'],[document,'visibilitychange'],[window,'focus']])
                        el.addEventListener(kind,()=>pauses.push({kind,ticks:cerler.run.ticks,
                          hidden:document.hidden,dialog:cerler.dialog.opened,keys:cerler.keys.size,
                          pressed:cerler.pressed.size}));
                }""")
                touch("Start", point('#rideKeys [data-key="ArrowUp"]'))
                wait("cerler.run.tuck>0 && cerler.pressed.size===1")
                target = client.send("Target.getTargetInfo")["targetInfo"]["targetId"]
                browser.close()
                adb(
                    "am",
                    "start",
                    "-W",
                    "-a",
                    "android.intent.action.MAIN",
                    "-c",
                    "android.intent.category.HOME",
                )
                time.sleep(4.5)
                adb(
                    "am",
                    "start",
                    "-W",
                    "-a",
                    "android.intent.action.MAIN",
                    "-c",
                    "android.intent.category.LAUNCHER",
                    "-n",
                    "com.android.chrome/com.google.android.apps.chrome.Main",
                )
                browser = connect()
                context = browser.contexts[0]
                for candidate in context.pages:
                    cdp = context.new_cdp_session(candidate)
                    candidate_id = cdp.send("Target.getTargetInfo")["targetInfo"][
                        "targetId"
                    ]
                    cdp.detach()
                    if candidate_id == target:
                        page = candidate
                        break
                else:
                    raise AssertionError("Chrome no recuperó la pestaña de prueba")
                client, wait = observe()
                wait("!document.hidden && document.hasFocus()")
                errors.extend(page.evaluate("offlineErrors"))
                events = page.evaluate("pauses")
                print("Interrupción", events, flush=True)
                # Chrome puede mantener una pestaña controlada por CDP
                # visible en el lanzador. Mantener el registro de visibilidad
                # separado y exigir la pausa desde el primer evento nativo.
                away = next(
                    (v for v in events if v["kind"] == "blur" or v["hidden"]), None
                )
                assert (
                    away
                    and away["dialog"] == "pause"
                    and not away["pressed"]
                    and not away["keys"]
                    and any(v["kind"] == "focus" for v in events)
                ), events
                frozen = away["ticks"]
                assert page.evaluate("cerler.dialog.opened==='pause'")
                # La nueva conexión ya no tiene la secuencia de contactos
                # anterior. Comprobar la limpieza sin inyectar una cancelación.
                page.wait_for_timeout(650)
                interrupted = page.evaluate("""()=>({ticks:cerler.run.ticks,pressed:cerler.pressed.size,
                  keys:cerler.keys.size,dimensions:[cerler.w,cerler.h]})""")
                interrupted["events"] = events
                print("Regreso", interrupted, flush=True)
                assert (
                    frozen == interrupted["ticks"]
                    and not interrupted["pressed"]
                    and not interrupted["keys"]
                )
                shot("regreso")
            tap('#dialog [data-action="restart"]')
            wait("!cerler.dialog.opened && cerler.run.clock>0")
            assert (
                point('#rideKeys [data-key="ArrowLeft"]')["x"]
                > point('#rideKeys [data-key="ArrowUp"]')["x"]
            )
            if not page.evaluate("cerler.chase"):
                tap('#raceActions [data-action="camera"]')
            wait("cerler.chase")
            touch("Start", point('#rideKeys [data-key="ArrowUp"]'))
            wait("cerler.run.tuck>0")
            shot("pista")
            wait("cerler.dialog.opened==='finish'", timeout=360000)
            touch("End")
            page.wait_for_timeout(350)
            wait("cerler.dialog.opened==='finish'")
            result = page.evaluate("""()=>{
              const a=cerler,s=a.run;
              return {completed:s.completed,clock:s.clock,ticks:s.ticks,passed:s.pass,
                saved:!!localStorage.getItem('cerler.v1.'+a.recordKey),
                internal:[a.render.canvas.width,a.render.canvas.height]};
            }""")
            print(result, flush=True)
            load["finish"] = traffic()
            assert result["completed"] and result["saved"]
            shot("meta")
            # La puerta de la meta es un momento más de «Ver bajada».
            tap('#dialog [data-action="review"]')
            wait("cerler.replay.active")
            for _ in range(8):
                if page.evaluate("!!cerler.replay.gate"):
                    break
                tap("#replayMoment")
            wait("cerler.replay.gate && cerler.replay.paused")
            shot("puerta")
            tap('#replay [data-action="replayBack"]')
            wait("cerler.dialog.opened==='finish' && !cerler.replay.active")
            tap('#dialog [data-action="home"]')
            wait("cerler.view==='home'")
            assert not errors, errors[:6]
            (options.salida / "android.json").write_text(
                json.dumps(
                    {
                        "device": device,
                        "version": browser.version,
                        "result": result,
                        "errors": errors,
                        "emulation": True,
                        "traffic": load,
                        "resume": interrupted,
                        "cacheDisabled": options.fria,
                        "url": options.url,
                    },
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n"
            )
        except Exception as error:
            print(error, errors[:5], flush=True)
            with suppress(Exception):
                shot("fallo")
            raise
        finally:
            if rotation:
                adb("cmd", "window", "user-rotation", *rotation)
            if not page.is_closed():
                page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--puerto", type=int, default=9229)
    parser.add_argument(
        "--emulador",
        help="Número de serie del emulador de prueba para girar y volver desde Inicio.",
    )
    parser.add_argument(
        "--adb", type=int, default=5037, help="Puerto del servidor ADB."
    )
    parser.add_argument("--url", default="http://10.0.2.2:4173/")
    parser.add_argument(
        "--fria", action="store_true", help="Ignorar la caché en la pestaña de prueba."
    )
    parser.add_argument("--salida", required=True, type=Path)
    trial(parser.parse_args())
