"""Comprueba la salida rápida y el panel opcional con una pantalla táctil."""

import argparse
import json
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright
from tactil_web import browser_for

# Pasos de 1/120 s con Arista, guía e Impulso. Con las cotas actualizadas
# en 068fad3 son 19,025 s. La superficie anterior daba 2281 pasos.
AMPRIU = 2283


def main(opts):
    opts.salida.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = browser_for(pw, opts)
        errors = []
        page = browser.new_page(
            viewport={"width": 360, "height": 740},
            has_touch=True,
            is_mobile=opts.motor != "firefox",
            device_scale_factor=2,
        )
        page.set_default_timeout(120000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "console",
            lambda m: errors.append(m.text[:300]) if m.type == "error" else None,
        )
        page.add_init_script("""
        localStorage.setItem('cerler.v1.options', JSON.stringify({track:27160513,quality:'baja',chase:true}));
        localStorage.setItem('cerler.v1.jornada',JSON.stringify({preservar:[12,19]}));
        window.initialStorage=JSON.stringify(localStorage);
        """)

        def snap(key):
            page.screenshot(path=opts.salida / (key + ".png"))

        def tap(locator):
            locator.tap(timeout=10000)

        ready = "window.cerler?.stage?.classList.contains('ready')"
        try:
            if "rapida" in opts.casos:
                # Asegura que el toque llegue durante la descarga aun desde localhost.
                def delayed(route):
                    page.wait_for_timeout(650)
                    route.continue_()

                page.route("**/recursos/estacion.bin*", delayed)
                page.goto(opts.url, wait_until="commit")
                play = page.locator("#bootPlay")
                play.wait_for(state="visible", timeout=6000)
                snap("salida")
                tap(play)
                page.wait_for_function(ready)
                page.wait_for_function("cerler.run?.clock>0", timeout=10000)
                assert page.evaluate(
                    "cerler.run.freeSki && !window.cerlerProbe && !document.getElementById('medidas')"
                )
                snap("esqui")
                tap(page.locator("#pauseBtn"))
                assert page.evaluate("cerler.dialog.opened==='pause'")
                page.unroute("**/recursos/estacion.bin*", delayed)
                print("Salida rápida, pausa y panel ausente por defecto")
            for scene in [s for s in opts.casos if s != "rapida"]:
                query = "?medir=" + scene
                if scene == "sesion":
                    query += "&minutos=" + str(opts.minutos)
                page.goto(urljoin(opts.url, query), wait_until="commit")
                page.wait_for_function(ready)
                panel = page.locator("#medidas")
                if scene == "1":
                    assert not page.locator("#medirInfo").is_visible()
                    tap(page.locator("#medirAbrir"))
                    assert not panel.locator(".start").is_visible()
                else:
                    snap(scene + "-inicio")
                    tap(panel.locator(".start"))
                    page.wait_for_function("cerlerProbe.started && cerler.run?.clock>0")
                    finished = "!!cerler.dialog.opened && !document.querySelector('#medirInfo').hidden"
                    if scene == "sesion":
                        finished = "document.querySelector('#medirEstado').textContent.startsWith('Completada')"
                    page.wait_for_function(
                        finished, timeout=max(250000, 60000 * (opts.minutos + 1))
                    )
                    assert page.evaluate(
                        "window.initialStorage===JSON.stringify(localStorage)"
                    )
                snap(scene + "-fin")
                with page.expect_download(timeout=10000) as downloaded:
                    tap(page.locator("#medirGuardar"))
                name = opts.salida / (scene + ".json")
                downloaded.value.save_as(name)
                r = json.loads(name.read_text())
                assert r["trial"] == ("manual" if scene == "1" else scene)
                assert r["automaticInput"] == (scene != "1")
                if scene != "1":
                    run = r["result"]
                    track = next(x for x in r["phases"] if x["key"] == "pista")
                    assert track["interval"]["n"] and track["cpu"]["n"]
                    if scene == "sesion":
                        session = r["session"]
                        assert session["reason"] == "Completada"
                        assert session["end"] - session["start"] >= 60000 * opts.minutos
                        assert session["runs"][0]["ticks"] == AMPRIU, session
                        assert len(r["minutes"]) >= opts.minutos
                        assert page.evaluate(
                            "!cerler.keys.size && !cerler.pressed.size"
                        )
                    elif scene == "bosque":
                        assert 30 <= run["clock"] < 31, run
                    else:
                        assert (
                            run["completed"]
                            and r["marks"]["control"] >= r["marks"]["step"]
                        )
                        assert r["inputs"]["received"] >= 1
                        if scene == "ampriu":
                            assert run["ticks"] == AMPRIU and run["passed"] == 4, run
                            if observation := r.get("observation"):
                                end = next(
                                    e["data"] for e in observation["events"]
                                    if e["code"] == "bajada.finish"
                                )
                                assert end["ticks"] == run["ticks"]
                                assert end["passed"] == run["passed"]
                    print(scene, run, track["draws"], r["marks"], flush=True)
                assert not errors, errors[:5]
        except Exception:
            print(errors[:5], flush=True)
            snap("fallo")
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--salida", required=True, type=Path)
    p.add_argument(
        "--casos",
        nargs="+",
        default=["rapida", "1", "ampriu", "bosque"],
        choices=["rapida", "1", "ampriu", "bosque", "cogulla", "sesion"],
    )
    p.add_argument("--software", action="store_true")
    p.add_argument("--minutos", type=int, default=1, choices=range(1, 31))
    p.add_argument("--nvidia", action="store_true")
    p.add_argument(
        "--motor", default="chromium", choices=["chromium", "webkit", "firefox"]
    )
    main(p.parse_args())
