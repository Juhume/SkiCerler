"""Navegación real en Chrome. Usar --movil para repetirla con toques.

Ejecutar tras compilar, con un perfil temporal y sin servidor. Se navega con
los mandos de la página. Para llegar a meta se adelantan los pasos del juego.
Para probar la cancelación se retrasa una respuesta del cargador de nieve.
"""

import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from contrarrelojes import contrarrelojes

ROOT = Path(__file__).resolve().parents[1]
PISTAS = contrarrelojes()
MODES = ["home", "mountain", "day", "explore", "cine"]
SIZES = {
    "movil": [
        (280, 653),
        (300, 540),
        (320, 480),
        (320, 568),
        (480, 320),
        (568, 320),
        (844, 390),
        (390, 844),
    ],
    "escritorio": [(716, 700), (1024, 768), (1440, 900), (1280, 800)],
}

# is_visible() también da verdadero para un botón fuera del área de juego,
# tapado por otra capa o cuyo rótulo se desborda al botón siguiente.
LAYOUT = """selector => {
  const issues = [], boxes = [];
  for (const el of document.querySelectorAll(selector)) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect();
    const name = el.id || el.dataset.action || el.dataset.destination || el.className;
    if (r.width < 1 || r.height < 1 || r.top < -.5 || r.left < -.5 ||
        r.right > innerWidth + .5 || r.bottom > innerHeight + .5)
      issues.push(name + ' fuera del área visible');
    const panel = el.closest('#dialog')?.getBoundingClientRect();
    if (panel && (r.left < panel.left - .5 || r.right > panel.right + .5 ||
                  r.top < panel.top - .5 || r.bottom > panel.bottom + .5))
      issues.push(name + ' fuera del diálogo');
    if (!el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
      issues.push(name + ' tapado');
    if (el.matches('button') && el.scrollWidth > el.clientWidth + 1)
      issues.push(name + ' recortado');
    for (const [other, b] of boxes)
      if (Math.min(r.right,b.right) - Math.max(r.left,b.left) > .5 &&
          Math.min(r.bottom,b.bottom) - Math.max(r.top,b.top) > .5)
        issues.push(name + ' sobre ' + other);
    boxes.push([name,r]);
  }
  return issues;
}"""


def exercise(page, opt):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    device = "movil" if opt.movil else "escritorio"
    key = page.keyboard.press

    def state(expr):
        return page.evaluate("() => {const a=cerler; return " + expr + "}")

    def wait(expr):
        page.wait_for_function("() => {const a=window.cerler;return a&&(" + expr + ")}")
        assert not errors, errors[:2]

    def click(selector):
        button = page.locator(selector).first
        if opt.movil:
            button.tap()
        else:
            button.click()
        assert not errors, (selector, errors[:2])

    def shot(name):
        if opt.capturas:
            opt.capturas.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=opt.capturas / f"{device}-{name}.png")

    def layout(selector):
        issues = page.evaluate(LAYOUT, selector)
        assert not issues, (page.viewport_size, state("a.view"), issues)

    def resize(w, h):
        page.set_viewport_size({"width": w, "height": h})
        wait(f"a.w==={w} && a.h==={h}")

    def view(name):
        wait(f"a.view==='{name}' && !a.dialog.opened")

    def dialog(name):
        wait(f"a.dialog.opened==='{name}'")
        assert state("a.dialog.panel.scrollWidth <= a.dialog.panel.clientWidth + 1"), (
            name,
            page.viewport_size,
        )

    def focused(selector):
        assert page.evaluate("s => document.activeElement.matches(s)", selector), (
            selector,
            state("document.activeElement.outerHTML.slice(0,150)"),
        )

    def bar(name):
        view(name)
        assert (
            page.locator("#modes button:visible").evaluate_all(
                "buttons => buttons.map(b => b.dataset.action)"
            )
            == MODES
        )
        assert (
            page.locator('#modes [aria-pressed="true"]').get_attribute("data-action")
            == name
        )
        extra = {
            "home": "#wardrobeBtn,#coursesBtn,#tune,#playBtn",
            "explore": "#placeBtn,#profBtn,#layerBtn,#dock button",
            "day": "#dayGo,#daySettings,#dayMap,#dayLog",
        }[name]
        for w, h in SIZES[device]:
            resize(w, h)
            layout("#brand,#modes button,#bar .round,#bar .illumination," + extra)
            if w in (280, 320, 568, 1280):
                shot(f"{name}-{w}x{h}")
        print("Cinco modos visibles y pulsables en", name, SIZES[device], flush=True)

    def modes(current):
        click('#dialog [data-action="modes"]')
        dialog("modes")
        assert (
            page.locator("#modeChoices button").evaluate_all(
                "buttons => buttons.map(b => b.dataset.destination)"
            )
            == MODES
        )
        focused(f'[data-destination="{current}"]')
        assert page.locator("#modeChoices b").all_text_contents() == [
            "Descenso",
            "Montaña libre",
            "Jornada",
            "Explorar",
            "Travesía",
        ]
        layout('#modeChoices button,#dialog .close,#dialog [data-action="switchMode"]')
        assert state("a.dialog.panel.scrollHeight <= a.dialog.panel.clientHeight + 1")

    def pause_actions():
        dialog("pause")
        layout(".pauseActions button,#dialog .modeShortcut,#dialog .close")

    def choose(name):
        click(f'#modeChoices [data-destination="{name}"]')
        dialog("modes")
        assert (
            page.locator('#modeChoices [aria-pressed="true"]').get_attribute(
                "data-destination"
            )
            == name
        )
        layout('#modeChoices button,#dialog .close,#dialog [data-action="switchMode"]')
        click('#dialog [data-action="switchMode"]')

    def finish():
        wait("a.view==='race' && !a.dialog.opened && a.run.clock>0")
        assert page.evaluate("""() => {
          const s = cerler.run;
          while (!s.completed && s.clock < 450 && s.recovered < 4) s.step();
          return s.completed;
        }""")

    def home():
        bar("home")
        click("#helpBtn")
        dialog("help")
        click('#dialog [data-action="about"]')
        dialog("about")
        key("Escape")
        dialog("help")
        focused('#dialog [data-action="about"]')
        key("Escape")
        focused("#helpBtn")
        click("#credits")
        dialog("about")
        click("#dialog .close")
        focused("#credits")
        click("#wardrobeBtn")
        dialog("wardrobe")
        kit = state("a.kit")
        click('[data-piece="gloves"]')
        click(".wRack [data-design]")
        key("Escape")
        focused("#wardrobeBtn")
        assert state("a.kit") == kit
        click("#coursesBtn")
        dialog("courses")
        assert page.locator(".courseOption").count() == len(PISTAS)
        key("Escape")
        focused("#coursesBtn")
        click("#nextCourse")
        click("#prevCourse")
        if page.locator("#profileBtn").is_visible():
            click("#profileBtn")
        page.locator("#homeDistance").focus()
        key("u")
        dialog("wardrobe")
        key("Escape")
        focused("#wardrobeBtn")
        if page.locator("#profileBtn").is_visible():
            key("Escape")
            assert page.locator("#profileBtn").get_attribute("aria-expanded") == "false"
        click("#routesBtn")
        key("Escape")
        assert not state("a.flight.mapped")
        view("home")

    def explore():
        click("#exploreBtn")
        bar("explore")
        for button, panel in (
            ("placeBtn", "placeList"),
            ("layerBtn", "layers"),
            ("profBtn", "profPanel"),
        ):
            page.locator("#" + button).focus()
            key("Enter")
            assert page.locator("#" + panel).is_visible()
            assert page.locator("#" + button).get_attribute("aria-expanded") == "true"
            key("Escape")
            focused("#" + button)
            assert page.locator("#" + button).get_attribute("aria-expanded") == "false"
            view("explore")
        if opt.movil:
            click("#profBtn")
        for mode in ("fly", "walk", "orbit"):
            click(f'#dock [data-mode="{mode}"]')
            wait(f"a.rig.mode==='{mode}'")
            if opt.movil and mode == "fly":
                assert not page.locator("#profPanel").is_visible()
                click("#mapBtn")
                for size in ((280, 653), (320, 480), (480, 320), (390, 844)):
                    resize(*size)
                    layout(
                        "#stick,#elevator button,#mapCanvas,#mapTools button,"
                        "#placeBtn,#profBtn,#dock button"
                    )
                click('#minimap [data-action="toggleMap"]')
        if page.locator("#mapBtn").is_visible():
            click("#mapBtn")
        click("#mapCanvas")
        assert page.locator("#placeBtn span").inner_text() == "Punto libre"
        click('#minimap [data-action="toggleMap"]')
        assert page.locator("#mapBtn").is_visible()
        for selector in ("#watchBtn", "#tourBtn"):
            click("#placeBtn")
            click(selector)
            wait("a.watch.active")
            click("#observerToggle")
            if selector == "#tourBtn":
                click("#observerSki")
                assert state("a.watch.ride.onboard")
                click("#observerExit")
            else:
                key("Escape")
            wait("!a.watch.active && a.view==='explore'")
        click("#profBtn")
        # Las fichas de pista abren el mapa de Montaña libre. Los cuatro
        # circuitos cronometrados llevan a la salida de Descenso.
        tracks = page.locator("#trackSelect")
        circuit = tracks.input_value()
        trail = tracks.locator('option[value^="pista-"]').first.get_attribute("value")
        tracks.select_option(trail)
        click("#skiFromMap")
        dialog("mountain")
        assert page.locator("#openStop").input_value() == trail
        if opt.movil:
            resize(320, 480)
        wait("a.mountain.course && !a.mountain.pending")
        layout("#dialog .close,#atlasNorth,#atlasPanorama,#atlasZoom,#openStop,#openGo")
        click("#atlasNorth")
        assert state("a.mountain.north")
        assert page.locator("#openStop").input_value() == trail
        click("#atlasPanorama")
        assert not state("a.mountain.north")
        assert page.locator("#openStop").input_value() == trail
        assert page.locator("#atlasZoom").evaluate("""button => {
          const b = button.getBoundingClientRect();
          const map = document.querySelector('#atlas').getBoundingClientRect();
          return b.left >= map.left && b.right <= map.right &&
                 b.top >= map.top && b.bottom <= map.bottom;
        }""")
        shot("mapa-pista")
        click("#atlasZoom")
        assert state("a.mountain.overview")
        click("#atlasZoom")
        assert not state("a.mountain.overview")
        if opt.movil:
            resize(390, 844)
        key("Escape")
        view("explore")
        focused("#skiFromMap")
        assert tracks.input_value() == trail
        tracks.select_option(circuit)
        click("#skiFromMap")
        view("home")
        key("2")
        wait("a.view==='explore' && a.rig.mode==='fly'")
        click("#exploreBtn")
        assert state("a.rig.mode==='fly'")
        key("b")
        dialog("mountain")
        key("Escape")
        assert state("a.rig.mode==='fly' && !a.mountain.active")
        click("#cineStart")
        wait("a.journey.active && !a.journey.pending && !a.journey.failure")
        click("#cinePause")
        click("#cineList")
        key("Escape")
        click("#cineSettings")
        key("Escape")
        assert state("a.journey.active && !a.journey.ui.opened")
        click("#cineExit")
        view("home")

    def descent():
        click("#coursesBtn")
        click('[data-circuit="1290234898"]')
        click("#tune")
        click('[data-session="race"]')
        click('#dialog [data-difficulty="guia"]')
        click('#dialog [data-action="play"]')
        wait("a.view==='race' && !a.run.freeSki && a.run.clock>0")
        click("#pauseBtn")
        dialog("pause")
        page.evaluate("window.pausedRun=cerler.run")
        before = state("a.run.ticks")
        for k in ("b", "g", "j", "1"):
            key(k)
            dialog("pause")
        click('.pauseActions [data-action="season"]')
        dialog("season")
        key("Escape")
        dialog("pause")
        focused('.pauseActions [data-action="season"]')
        click('#dialog [data-action="help"]')
        key("Escape")
        dialog("pause")
        key("u")
        dialog("wardrobe")
        click('[data-ward="save"]')
        dialog("pause")
        focused('#dialog [data-action="wardrobe"]')
        click('#dialog [data-action="photo"]')
        wait("a.photo.active")
        key("Escape")
        dialog("pause")
        for size in (
            [(280, 653), (320, 480), (480, 320), (390, 844)]
            if opt.movil
            else [(1024, 768)]
        ):
            resize(*size)
            pause_actions()
            shot(f"pausa-{size[0]}x{size[1]}")
            modes("home")
            shot(f"modos-{size[0]}x{size[1]}")
            key("Escape")
            focused("#dialog .modeShortcut")
        modes("home")
        key("Shift+Tab")
        focused("#dialog .close")
        key("Shift+Tab")
        focused('#dialog [data-action="switchMode"]')
        key("Tab")
        focused("#dialog .close")
        choose("mountain")
        dialog("mountain")
        key("Escape")
        dialog("modes")
        key("Escape")
        dialog("pause")
        assert state("a.run===window.pausedRun && a.run.ticks") == before
        key("p")
        finish()
        dialog("finish")
        shot("meta")
        record = state("a.best.time")
        # El selector de puertas está dentro de «Parciales».
        click("#dialog .splitDetail summary")
        page.locator("#practiceGate").select_option("2")
        click('#dialog [data-action="courses"]')
        dialog("courses")
        key("Escape")
        dialog("finish")
        assert page.locator("#practiceGate").input_value() == "2"
        # La meta no lleva Modos: abajo ya están Cambiar pista y Volver al inicio.
        assert page.locator('#dialog [data-action="modes"]').count() == 0
        if not page.locator("#dialog .splitDetail").evaluate("d => d.open"):
            click("#dialog .splitDetail summary")
        click('#dialog .practiceRow [data-action="practice"]')
        wait("a.run.drill?.index===2")
        finish()
        dialog("practiceEnd")
        modes("home")
        key("Escape")
        key("Escape")
        dialog("finish")
        assert state("a.best.time") == record
        # Esc cierra la meta y deja ver la montaña. Otra vez, la reabre.
        key("Escape")
        assert state("a.dialog.opened") is None and state("a.view") == "race"
        key("Escape")
        dialog("finish")
        click('#dialog [data-action="home"]')
        view("home")
        click('#bar [data-action="records"]')
        dialog("records")
        click('[data-difficulty="libre"]')
        click('[data-snow="dura"]')
        key("Escape")
        assert state("a.mode==='guia' && a.surface==='pista'")
        key("l")
        click("#playBtn")
        wait("a.run.freeSki && a.run.clock>0")
        finish()
        dialog("finish")
        assert "virajes" in page.locator("#dialog").inner_text()
        assert page.locator('#dialog [data-action="modes"]').count() == 0
        click('#dialog [data-action="home"]')
        view("home")
        key("j")
        view("day")
        click("#descentBtn")
        view("home")
        assert state("a.freeSki && a.course.def.slug==='ampriu'")
        key("l")

    def day():
        key("j")
        bar("day")
        click("#dayMap")
        dialog("dayMap")
        click("#dayZoom")
        click("#dayZoom")
        key("Escape")
        focused("#dayMap")
        click("#daySettings")
        click('#dialog [data-toggle="turns"]')
        click('#dialog [data-toggle="turns"]')
        click("#dialog .primary")
        click("#dayGo")
        wait("a.day.ride")
        for k in ("p", "c", "f", "b", "g"):
            key(k)
        assert state("a.day.ride && a.day.paused && a.day.rate===4 && !a.dialog.opened")
        key("Escape")
        assert state("!a.day.ride && !a.day.log.entries.length")
        click("#dayGo")
        click("#chairEnd")
        wait("a.day.log.stop==='mirador'")
        click('[data-route="mirador"]')
        # Retener la respuesta real hasta después de cerrar el mapa. Aunque
        # llegue entonces, ya no debe iniciar una bajada por sorpresa.
        page.evaluate("""() => {
          const delay = new Promise(resolve => window.releaseSnow = resolve);
          cerler.day.depot.warm = function(group) {
            delete this.warm;
            const snow = this.warm(group);
            return delay.then(() => snow);
          };
        }""")
        click("#dayGo")
        assert page.locator("#dayGo").is_disabled()
        click("#mountainBtn")
        dialog("mountain")
        key("b")
        page.evaluate("window.releaseSnow()")
        view("day")
        assert not state("a.day.pending")
        assert page.locator("#dayGo").is_enabled()
        assert state("a.day.active && a.day.selected.key==='mirador'")
        click("#dayGo")
        wait("a.view==='race' && a.run.clock>0")
        key("Escape")
        if opt.movil:
            resize(480, 320)
            pause_actions()
            shot("pausa-jornada")
            resize(320, 480)
        pause_actions()
        modes("day")
        choose("day")
        dialog("pause")
        if opt.movil:
            resize(390, 844)
        click('#dialog [data-action="dayReturn"]')
        assert state("a.day.log.entries.length===1 && a.day.selected.key==='mirador'")
        click("#dayGo")
        finish()
        wait("a.view==='day' && a.day.log.descents===1")
        history = state("a.day.log.data()")
        click("#dayLog")
        click("#dayZones summary")
        click('#dialog [data-action="dayCard"]')
        dialog("dayCard")
        key("Escape")
        dialog("dayLog")
        assert page.locator("#dayZones").evaluate("el=>el.open")
        click('#dialog [data-action="dayConfirm"]')
        key("Escape")
        key("g")
        wait("a.journey.active && !a.day.active")
        key("Escape")
        view("home")
        click("#dayBtn")
        assert state("a.day.log.data()") == history
        click("#exploreBtn")
        view("explore")
        click("#brand")
        view("home")

    def mountain():
        saved = state("[a.day.log.data(),a.course.def.id,a.freeSki]")
        click("#dayBtn")
        key("b")
        dialog("mountain")
        page.locator("#openStop").select_option("molino")
        wait("!a.mountain.pending && !a.mountain.failed")
        click("#openGo")
        wait(
            "a.view==='race' && a.mountain.active && !a.day.active && a.mountain.liftIds.length"
        )
        click("#liftOptions button")
        wait("a.day.ride && a.mountain.active")
        click("#chairBack")
        wait("a.view==='race' && a.mountain.active && !a.day.ride")
        click("#liftOptions button")
        click("#chairEnd")
        wait("a.view==='race' && a.mountain.active && a.mountain.stamps.size")
        click("#openAtlas")
        if opt.movil:
            resize(280, 653)
        dialog("mountain")
        layout("#dialog .close,#openStop,.atlasActions button")
        shot("mapa-activo")
        key("Escape")
        view("race")
        if opt.movil:
            resize(390, 844)
        key("Escape")
        if opt.movil:
            resize(480, 320)
            pause_actions()
            shot("pausa-montana")
            resize(280, 653)
        pause_actions()
        click('#dialog [data-action="mountain"]')
        key("Escape")
        dialog("pause")
        modes("mountain")
        choose("explore")
        view("explore")
        assert state("!a.mountain.active && !a.day.active && !a.dem.snow")
        click("#descentBtn")
        assert state("[a.day.log.data(),a.course.def.id,a.freeSki]") == saved

    page.goto(opt.archivo.resolve().as_uri(), wait_until="domcontentloaded")
    wait("a.stage.classList.contains('ready') && (a.full || a.data.mini)")
    page.evaluate("document.fonts.ready")
    print(device, state("a.render.mode"), flush=True)
    for test in (home, explore, descent, day, mountain):
        if not opt.caso or test.__name__ in opt.caso:
            print("Comprobando", test.__name__, flush=True)
            try:
                test()
            except Exception:
                if not page.is_closed():
                    shot(f"fallo-{test.__name__}")
                    print(
                        "Estado al fallar",
                        state(
                            "[a.view,a.dialog.opened,a.day.selected?.key,"
                            "document.activeElement?.outerHTML.slice(0,120)]"
                        ),
                        errors[:2],
                    )
                raise
            view("home")
            assert not state("a.dialog.parents.length")
    assert not errors, errors
    print("OK · navegación en", device, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archivo", type=Path, default=ROOT / "Cerler-ligero.html")
    parser.add_argument("--movil", action="store_true")
    parser.add_argument("--nvidia", action="store_true")
    parser.add_argument("--capturas", type=Path)
    parser.add_argument(
        "--caso",
        action="append",
        choices=["home", "explore", "descent", "day", "mountain"],
    )
    options = parser.parse_args()
    flags = [
        "--disable-dev-shm-usage",
        "--mute-audio",
        "--disable-background-networking",
    ]
    env = dict(os.environ)
    if options.nvidia:
        flags += ["--use-gl=angle", "--use-angle=gl"]
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
    else:
        flags += ["--disable-gpu", "--disable-webgl"]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CERLER_BROWSER", "/usr/bin/google-chrome"),
            args=flags,
            env=env,
        )
        try:
            page = browser.new_page(
                viewport={"width": 390, "height": 844}
                if options.movil
                else {"width": 1280, "height": 800},
                has_touch=options.movil,
                is_mobile=options.movil,
                reduced_motion="reduce",
            )
            page.set_default_timeout(145_000)
            exercise(page, options)
        finally:
            browser.close()
