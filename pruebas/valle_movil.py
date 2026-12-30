"""Ruta táctil al valle sobre un sitio ya compilado.

python pruebas/valle_movil.py --url http://127.0.0.1:48198/ --salida /tmp/valle --acelerar

Chrome usa el renderizador de CPU. Playwright pulsa los botones y apoya el
dedo en el lienzo. El piloto de valle_movil.js sintetiza los pointermove.
El reloj de la bajada es manual y la física del juego avanza a 120 Hz.
Con --acelerar se omite la espera entre lotes de tiempo simulado.
Con --postal se valida la flecha en Cota 2000, el giro de pantalla y el
contenido de la postal descargada. Esta variante requiere Pillow.
"""

import argparse
import hashlib
import json
import shutil
import time
from pathlib import Path
from urllib.parse import urldefrag, urlsplit

from playwright.sync_api import sync_playwright

STOPS = ["Colladeta", "Cota 2000", "Robellons", "Les Pllanes", "El Molino"]
MOLINO = 19138503
CARD = '#dialog button[data-action="mountainCard"]'
READY = """window.cerler?.dialog.opened === 'mountain' && !!cerler.mountain.course
    && !!document.querySelector('#openGo:enabled') && cerler.stage.classList.contains('ready')"""


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def check_postcard(page, options, report, save):
    from PIL import Image

    def viewport(width, height):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("cerler.w === innerWidth && cerler.h === innerHeight")
        page.evaluate("valleyTest.draw()")

    before = page.evaluate("valleyTest.state()")
    atlas = page.evaluate("valleyTest.pixels('#atlas')")
    page.locator(CARD).tap()
    page.wait_for_function("cerler.dialog.opened === 'valleyCard'")
    card = page.evaluate("cerler.mountain.card")
    arrival = page.evaluate("valleyTest.arrival()")
    s = arrival["s"]
    assert [p["name"] for p in card["passages"]] == ["Gallinero", *STOPS]
    assert [round(p["clock"] * 120) for p in card["passages"][1:]] == [
        event["tick"] for event in arrival["reached"]
    ]
    assert card["trace"] == [
        *arrival["trace"],
        [s["x"], s["z"], s["y"], s["recovered"]],
    ]
    assert all(card[key] == s[key] for key in ["meters", "recovered", "maxSpeed"])
    label = page.locator("#valleyCard").get_attribute("aria-label")
    assert str(round(s["meters"])) in label and "Cinco pasos" in label
    expected = page.evaluate("valleyTest.pixels('#valleyCard')")
    record = report["postal"] = {
        "texto": label,
        "parciales": card["passages"],
        "puntos": len(card["trace"]),
        "controles": {},
        "pixeles": expected,
    }
    for label, width, height in [
        ("vertical", 390, 844),
        ("escritorio", 1280, 720),
        ("horizontal", 844, 390),
    ]:
        viewport(width, height)
        save("postal-" + label)
        controls = page.evaluate("valleyTest.layout()")
        record["controles"][label] = controls
        assert all(c["visible"] and c["available"] for c in controls.values()), (
            label,
            controls,
        )
        assert page.evaluate("valleyTest.pixels('#valleyCard')") == expected

    # Pulsar de verdad en apaisado, no descargar el lienzo desde la prueba.
    with page.expect_download() as downloaded:
        page.locator('#dialog [data-action="mountainSave"]').tap()
    file = downloaded.value
    assert file.suggested_filename == "Cerler-Gallinero-El-Molino.png"
    path = options.salida / file.suggested_filename
    file.save_as(path)
    with Image.open(path) as png:
        assert png.format == "PNG" and png.size == (1080, 1350)
        assert hashlib.sha256(png.convert("RGBA").tobytes()).hexdigest() == expected
    record["archivo"] = path.name
    record["bytes"] = path.stat().st_size
    page.locator('#dialog > button[data-action="dismiss"]').tap()
    page.wait_for_function(READY)
    save("mapa-horizontal")
    viewport(390, 844)
    after = page.evaluate("valleyTest.state()")
    for key in ["run", "trace", "hint", "seen", "stamps", "lifts", "samples"]:
        assert before[key] == after[key], key
    assert page.locator("#openStop").input_value() == "here"
    assert page.locator("#valleyToggle").get_attribute("aria-pressed") == "true"
    record["mapaIgual"] = page.evaluate("valleyTest.pixels('#atlas')") == atlas
    save("mapa-restaurado")
    assert record["mapaIgual"]


def journey(page, options, report):
    cdp = page.context.new_cdp_session(page)

    def save(name, state=None):
        if state is None:
            state = page.evaluate("valleyTest.state()")
        filename = f"{len(report['fotos']) + 1:02}-{name}.png"
        page.screenshot(path=options.salida / filename, animations="disabled")
        report["fotos"][filename] = state
        print(filename, state.get("feedback"), state.get("pace"), flush=True)

    def tap(selector):
        page.locator(selector).tap()

    def touch(start):
        points = []
        if start:
            point = page.evaluate("""() => {
                for (const h of [.48,.6,.4]) {
                    const x=Math.floor(innerWidth/2),y=Math.floor(innerHeight*h);
                    if (document.elementFromPoint(x,y)===document.querySelector('#vista')) return {x,y};
                }
                throw Error('Centro de la pista cubierto');
            }""")
            points.append({**point, "id": 1})
        cdp.send(
            "Input.dispatchTouchEvent",
            {"type": "touchStart" if start else "touchEnd", "touchPoints": points},
        )
        page.wait_for_function("!!cerler.input.drag" if start else "!cerler.input.drag")

    def atlas(state):
        tap("#openAtlas")
        page.wait_for_function(READY)
        assert page.locator("#openStop").input_value() == "here"
        assert page.locator("#valleyToggle").get_attribute("aria-pressed") == "true"
        assert "Seguir esquiando" in page.locator("#openGo").text_content()
        hint = page.locator("#atlasHint span").text_content()
        expected = (
            "Paso 3 de 5 · Robellons"
            if state["run"]["count"] == 2
            else "El Molino · 5 de 5 pasos completados"
        )
        assert hint == expected, hint
        assert state["trace"] > 100 and page.locator("#atlas").is_visible()
        # Con el bucle detenido, enviar igualmente dos cuadros a la aplicación
        # para que una pausa defectuosa no pase inadvertida.
        page.evaluate("""() => {
            for(let i=0;i<2;i++) cerler.tick(cerler.lastFrame + 125, false);
        }""")
        assert page.evaluate("cerler.run.ticks") == state["run"]["ticks"]
        save("mapa-" + str(state["run"]["count"]))
        if options.postal:
            if state["run"]["count"] == 2:
                assert page.locator(CARD).count() == 0
                assert state["bearing"] == "3/5 · Robellons"
            else:
                assert state["cueChecks"] > 1
                check_postcard(page, options, report, save)
        tap("#openGo")
        assert page.evaluate("cerler.run.ticks") == state["run"]["ticks"]
        assert page.evaluate("!cerler.dialog.opened && cerler.mountain.active")
        page.evaluate("valleyTest.draw()")

    page.goto(report["url"], wait_until="commit")
    page.wait_for_function(READY)
    report["inicio"] = page.evaluate(
        Path(__file__).with_suffix(".js").read_text(), options.postal
    )
    print("Preparada Montaña libre", report["inicio"], flush=True)
    # Verificar tanto el acceso directo como la apertura desde el menú.
    tap("#dialog .close")
    tap("#mountainBtn")
    page.wait_for_function(READY)
    assert "Perdiz Blanca" in page.locator("#atlasInfo").inner_text()
    assert "Marcar ruta" in page.locator("#valleyToggle").text_content()
    tap("#valleyToggle")
    assert page.locator("#valleyToggle").get_attribute("aria-pressed") == "true"
    assert "Bajar al valle" in page.locator("#openGo").text_content()
    save("ruta")
    tap("#openGo")
    page.wait_for_function(
        "cerler.mountain.active && !!cerler.run?.itinerary && !cerler.dialog.opened"
    )
    state = page.evaluate("valleyTest.begin()")
    assert state["run"]["next"] == STOPS[0] and STOPS[0] in state["bearing"]
    save("salida", state)
    touch(True)
    count = 0
    while state["run"]["clock"] < 900:
        before = state["run"]["clock"]
        start = time.monotonic()
        state = page.evaluate(
            "seconds => valleyTest.drive(seconds)", 20 if options.acelerar else 0.25
        )
        run = state["run"]
        assert run["clock"] > before and state["deviation"] < 30, run
        assert run["count"] == len(state["seen"])
        if not options.acelerar:
            time.sleep(max(0, run["clock"] - before - (time.monotonic() - start)))
        if run["count"] != count:
            count += 1
            assert [event["name"] for event in state["seen"]] == STOPS[:count]
            event = state["seen"][-1]
            assert event["name"] in event["feedback"]
            assert event["feedback"] == state["feedback"]
            assert (
                f"{count} de 5" in event["feedback"]
                if count < 5
                else "sin rescates" in event["feedback"]
            )
            assert run["next"] == (STOPS[count] if count < 5 else None)
            save(event["name"].lower().replace(" ", "-"), state)
            if count == 2:
                touch(False)
                atlas(state)
                touch(True)
            if count == 5:
                arrival = page.evaluate("valleyTest.arrival()")
                assert arrival["s"]["ticks"] == event["tick"]
                assert arrival["s"]["itinerary"]["count"] == 5
                assert len(arrival["trace"]) > 800
                write_json(options.salida / "llegada.json", arrival)
        if count == 5 and state["liftPanel"]:
            break
    touch(False)
    report["valle"] = state
    assert count == 5 and MOLINO in state["lifts"] and run["speed"] <= 4
    assert not run["recovered"] and not run["history"] and not run["completed"]
    assert run["free"] and run["mode"] == "libre" and run["meters"] > 7000
    assert state["touches"].count("vista") == 2 and state["trace"] > 800
    page.evaluate("valleyTest.draw()")
    save("embarque")
    atlas(state)

    tap(f'#liftOptions [data-action="mountainLift-{MOLINO}"]')
    page.wait_for_function("cerler.view==='day' && !!cerler.day.ride")
    assert "Molino" in page.locator("#chairCaption strong").inner_text()
    tap("#chairCamera")
    tap("#chairSpeed")
    assert page.evaluate("cerler.day.ride.onboard && cerler.day.rate===4")
    page.evaluate("valleyTest.draw()")
    save("silla")
    # Completar con el propio botón de llegada, sin simular el trayecto entero.
    tap("#chairEnd")
    page.wait_for_function(
        "cerler.view==='race' && !cerler.day.ride && !!cerler.run && !cerler.run.itinerary"
    )
    assert page.evaluate("JSON.parse(localStorage.getItem('cerler.v1.remontes'))") == [
        MOLINO
    ]
    page.evaluate("valleyTest.draw()")
    tap("#openAtlas")
    page.wait_for_function(READY)
    assert page.locator(".atlasStamps .visited").count() == 1
    if options.postal:
        assert page.locator(CARD).is_visible()
    save("sello")
    tap('#dialog [data-action="home"]')
    report["salida"] = page.evaluate("valleyTest.finish()")
    assert report["salida"]["stamps"] == [MOLINO]
    trusted = report["salida"]["touches"]
    for action in [
        "mountainBtn",
        "valleyToggle",
        "openGo",
        "openAtlas",
        "chairEnd",
        "home",
    ]:
        assert action in trusted, (action, trusted)
    page.reload(wait_until="commit")
    page.wait_for_function(READY)
    report["recarga"] = page.evaluate("[...cerler.mountain.stamps]")
    assert report["recarga"] == [MOLINO]
    assert "1 / 9" in page.locator(".atlasPass b").text_content()
    assert page.locator(".atlasStamps .visited").count() == 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:48198/")
    parser.add_argument("--salida", type=Path, required=True)
    parser.add_argument(
        "--acelerar", action="store_true", help="Omitir las esperas del reloj simulado"
    )
    parser.add_argument(
        "--postal",
        action="store_true",
        help="Comprobar el rumbo en Cota 2000, la postal y el PNG",
    )
    opts = parser.parse_args()
    opts.salida.mkdir(parents=True, exist_ok=True)
    report = {
        "url": urldefrag(opts.url).url + "#montana",
        "acelerado": opts.acelerar,
        "conPostal": opts.postal,
        "reloj": "Manual. 120 pasos/s. HUD cada 15 pasos. Capturas por hito.",
        "entradas": "Taps y contactos táctiles de Chrome. Pointermove sintético por paso. Botón de fin de silla.",
        "recursos": [],
        "errores": [],
        "fotos": {},
        "ok": False,
    }

    def response(res):
        path = urlsplit(res.url).path
        if "/terreno/" in path:
            report["recursos"].append(
                [path, res.status, res.headers.get("content-length")]
            )

    chrome = shutil.which("google-chrome")
    if not chrome:
        raise FileNotFoundError("Esta prueba requiere google-chrome")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=chrome,
            headless=True,
            args=["--disable-gpu", "--disable-webgl", "--disable-dev-shm-usage"],
        )
        report["chrome"] = browser.version
        page = browser.new_page(
            viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
        )
        page.set_default_timeout(120_000)
        page.on("pageerror", lambda error: report["errores"].append(str(error)))
        page.on("response", response)
        try:
            journey(page, opts, report)
            assert not report["errores"], report["errores"]
            report["ok"] = True
            print("Ruta verificada", report["valle"]["run"], flush=True)
        except Exception as error:
            report["errores"].append(repr(error))
            if not page.is_closed():
                page.screenshot(path=opts.salida / "error.png", timeout=10_000)
                report["estado"] = page.evaluate("window.valleyTest?.state()")
            raise
        finally:
            write_json(opts.salida / "resultado.json", report)
            browser.close()


if __name__ == "__main__":
    main()
