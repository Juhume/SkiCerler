"""Verifica en un móvil emulado que ver la bajada no cambia el resultado."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from tactil_web import browser_for


def scene_clock(log):
    """Tras la meta se para el crono, no la estación: gente, sillas y nieve
    siguen hasta que quien baja se detiene, sin saltos al cruzar la línea."""
    crossing = next(i for i, x in enumerate(log) if x[3])
    assert crossing > 2 and len({x[2] for x in log[crossing:]}) == 1
    moving = 0
    for i in range(1, len(log)):
        (t0, a, *_), (t1, b, _, done, still, _) = log[i - 1], log[i]
        frame, step = (t1 - t0) / 1000, b - a
        # El paso fijo de 120 Hz adelanta o atrasa hasta un paso.
        assert -1e-6 <= step <= frame + 0.0085, (i - crossing, frame, step)
        if done and not still and frame > 0:
            assert step >= min(frame, 0.4) - 0.0085, (i - crossing, frame, step)
            moving += step
    assert moving > 0.8, moving
    print("escena tras la meta:", round(log[-1][1] - log[crossing][1], 2), "s", flush=True)


def main(opts):
    opts.salida.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = browser_for(pw, opts)
        page = browser.new_page(
            viewport={"width": 390, "height": 844},
            is_mobile=True,
            has_touch=True,
            device_scale_factor=2,
        )
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "console",
            lambda e: errors.append(e.text[:600]) if e.type == "error" else None,
        )
        page.set_default_timeout(120000)
        page.add_init_script(
            "localStorage.setItem('cerler.v1.options',JSON.stringify("
            + json.dumps(
                {
                    "track": 1290234898,
                    "freeSki": opts.libre,
                    "surface": "suelta",
                    "light": 2,
                    "fps": opts.fps,
                }
            )
            + "));"
        )

        def snap(key):
            page.screenshot(path=opts.salida / (key + ".png"))

        def tap(target):
            page.locator(target).first.tap(timeout=7500)

        def state():
            return page.evaluate("""() => {
              const {run:s}=cerler;
              return [s.ticks,s.d,s.completed,s.clock,s.history.length,s.take.count,s.pass,s.recovered,JSON.stringify(localStorage)];
            }""")

        def verify_gate():
            assert page.locator("#replayMeasure").is_visible()
            assert page.evaluate("""() => {
              const {w,h,replay:{gate},rig}=cerler;
              return [gate.left,gate.right,gate.cross].every(p=>{
                const proj=rig.project(p.x,p.y+.14,p.z);
                return proj && proj.x>12 && proj.x<w-12 && proj.y>30 && proj.y<h-80;
              })
            }""")

        try:
            page.goto(opts.url, wait_until="commit")
            page.wait_for_function('window.cerler?.stage?.classList.contains("ready")')
            print(
                page.evaluate(
                    "[cerler.gpuName,cerler.render.mode,cerler.course.def.name,cerler.freeSki]"
                ),
                flush=True,
            )
            tap("#playBtn")
            page.wait_for_function("cerler.run?.clock>0")
            tap("#pauseBtn")
            tap('#dialog [data-toggle="sound"]')
            tap('#dialog .primary[data-action="resume"]')
            # La hora de la escena y el crono, imagen a imagen, al cruzar la meta.
            page.evaluate("""() => {
              const log = window.sceneLog = [];
              const note = (now) => {
                const { state, run, arrival, lastFrame } = cerler;
                if (run.d > cerler.course.length - 30)
                  log.push([lastFrame, state.seconds, run.clock, run.completed, arrival.still !== null, arrival.settled]);
                if (!(run.completed && arrival.settled) || log.length < 5) requestAnimationFrame(note);
                else window.sceneDone = true;
              };
              requestAnimationFrame(note);
            }""")
            page.wait_for_function("cerler.run?.completed")
            snap("meta")
            page.wait_for_function("window.sceneDone", timeout=30000)
            scene_clock(page.evaluate("window.sceneLog"))
            before = state()
            print(before[:-1], flush=True)
            assert before[2] and before[5] > 100
            tap('[data-action="review"]')
            page.wait_for_function("cerler.replay.time>.55", timeout=12000)
            tap("#replayPlay")
            snap("inicio")
            assert page.evaluate("cerler.replay.paused")
            tap("#replayRate")
            assert page.evaluate("cerler.replay.rate===.5")
            bar = page.locator("#replayTime").bounding_box()
            page.touchscreen.tap(
                bar["x"] + 0.59 * bar["width"], bar["y"] + 0.5 * bar["height"]
            )
            page.wait_for_function(
                "cerler.replay.time > cerler.replay.take.end*.5", timeout=5000
            )
            for i in range(5):
                if i:
                    tap('[data-action="replayView"]')
                page.wait_for_function("!cerler.dirty")
                snap("camara-" + str(i))
                result = page.evaluate("""() => {
                  const {replay:r,rig,run}=cerler,s=r.take.pose;
                  return [r.view,r.time,run.ticks,rig.cam.position.toArray(),s.speed,s.clock,cerler.resort.stats.skiers,cerler.pacer.target];
                }""")
                assert result[0] == i and all(x is not None for x in result[3]), result
                print(result, flush=True)
            # Una puerta fallada es el primer momento. Desde ella, el botón sigue
            # a la vista y lleva al siguiente, que deja la vista de puerta.
            if page.evaluate("cerler.replay.moments[0].gate !== undefined"):
                tap("#replayMoment")
                page.wait_for_function("cerler.replay.gate && cerler.replay.view===3")
                assert page.locator("#replayTrain").is_visible()
                assert page.locator("#replayMoment").is_visible()
            tap("#replayMoment")
            page.wait_for_function("cerler.replay.highlight && !cerler.replay.paused")
            assert page.evaluate("!cerler.replay.gate")
            assert not page.locator("#replayTrain").is_visible()
            page.wait_for_function(
                "Math.abs(cerler.replay.time-cerler.replay.moment.time)<.18"
            )
            snap("momento")
            page.wait_for_function("!cerler.replay.highlight && cerler.replay.paused")
            assert page.evaluate(
                "Math.abs(cerler.replay.time-cerler.replay.moment.to)<.01"
            )
            assert before == state()
            page.set_viewport_size({"width": 844, "height": 390})
            page.wait_for_function("cerler.w>cerler.h")
            bar = page.locator("#replayTime").bounding_box()
            page.touchscreen.tap(
                bar["x"] + bar["width"] * 0.56, bar["y"] + bar["height"] * 0.5
            )
            tap("#replayPlay")
            page.wait_for_function("!cerler.replay.paused")
            page.wait_for_timeout(450)
            page.evaluate("window.dispatchEvent(new Event('blur'))")
            assert page.evaluate("cerler.replay.paused && !cerler.dialog.opened")
            snap("apaisado")
            with page.expect_download(timeout=40000) as downloaded:
                tap("#replaySave")
            downloaded.value.save_as(opts.salida / "foto.png")
            tap('[data-action="replayBack"]')
            assert page.evaluate(
                "!cerler.replay.active && cerler.dialog.opened==='finish'"
            )
            assert before == state()
            if not opts.libre:
                # La puerta usa el reloj de simulación, sin las penalizaciones.
                idx = page.locator("#practiceGate").input_value()
                # La puerta elegida en «Parciales» es un momento más de la bajada.
                tap('#dialog [data-action="review"]')
                page.wait_for_function("cerler.replay.active")
                for _ in range(8):
                    if page.evaluate("!!cerler.replay.gate"):
                        break
                    tap("#replayMoment")
                page.wait_for_function("cerler.replay.gate && cerler.replay.paused")
                assert page.evaluate("cerler.replay.gate.index") == int(idx)
                assert page.locator("#replayTrain").is_visible()
                # Se para al pasar la puerta o, si se golpeó, cuando vuelve el palo.
                assert page.evaluate(
                    "cerler.replay.time===cerler.replay.gate.end && cerler.replay.view===3"
                )
                verify_gate()
                snap("puerta")
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_function("cerler.w<cerler.h && !cerler.dirty")
                verify_gate()
                snap("puerta-vertical")
                assert before == state()
                tap("#replayTrain")
                page.wait_for_function("cerler.run.drill && !cerler.replay.active")
                assert page.evaluate("cerler.run.drill.index") == int(idx)
                tap("#pauseBtn")
                tap('#dialog [data-action="summary"]')
                assert before == state()
            tap('#dialog [data-action="restart"]')
            page.wait_for_function("cerler.run.clock>0")
            assert page.evaluate(
                "!cerler.run.completed && !cerler.replay.active && cerler.run.take.count<50"
            )
            assert not errors, errors[:5]
            print("Repetición correcta", flush=True)
        except Exception:
            print(errors[:5], flush=True)
            snap("fallo")
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--salida", type=Path, required=True)
    p.add_argument("--fps", default="auto")
    p.add_argument("--motor", default="chromium")
    p.add_argument("--nvidia", action="store_true")
    p.add_argument("--libre", action="store_true")
    p.add_argument("--software", action="store_true")
    main(p.parse_args())
