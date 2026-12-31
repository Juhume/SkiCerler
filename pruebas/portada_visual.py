"""Verifica la portada en Chrome con el juego local, sin red ni GPU dedicada."""

import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from contrarrelojes import contrarrelojes

ROOT = Path(__file__).resolve().parents[1]
PISTAS = contrarrelojes()
# Comprobar rectángulos reales evita depender de una captura de una máquina concreta.
LAYOUT = """() => {
  const a = cerler, errors = [], controls = [];
  const names = ['descentBtn','mountainBtn','dayBtn','exploreBtn','cineStart'];
  for (const id of [...names, 'brand','audioBtn','helpBtn','playBtn','tune',
                    'coursesBtn','prevCourse','nextCourse','routesBtn','summitName']) {
    if (!document.getElementById(id).getClientRects().length) errors.push(id+' oculto');
  }
  const selectors = '#brand,#modes button,#bar .tools>*,.pisteRail button,'+
    '#courseTitle,.pisteFacts,#homeProfile .profileHead,#homeProfile .profileGraph,'+
    '#homeProfile .profileFoot,#profileBtn,#playBtn,#tune,#homeBest,'+
    '#dragHint,#routesBtn,#credits,#topPin span,#endPin span,#summitName';
  for (const el of document.querySelectorAll(selectors)) {
    const b = el.getBoundingClientRect();
    if (!b.width || getComputedStyle(el).visibility === 'hidden') continue;
    const name = el.id || el.dataset.action || el.className || el.parentElement.id;
    if (b.left < -0.5 || b.top < -0.5 || b.right > a.w+.5 || b.bottom > a.h+.5)
      errors.push(name+' fuera del marco');
    if (el.matches('button,label')) {
      const hit = document.elementFromPoint((b.left+b.right)/2, (b.top+b.bottom)/2);
      if (!el.contains(hit)) errors.push(name+' tapado');
      if (el.matches('button') && el.scrollWidth > el.clientWidth+1) errors.push(name+' recortado');
    }
    for (const [other,r] of controls) {
      if (Math.min(b.right,r.right)-Math.max(b.left,r.left) > .5 &&
          Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top) > .5)
        errors.push(name+' sobre '+other);
    }
    controls.push([name,b]);
  }
  for (let i=0; i<=48; i++) {
    const {x,z} = a.course.at(i*a.course.length/48);
    const q = a.rig.project(x,a.dem.base(x,z)+1,z);
    if (!q || q.x < 5 || q.y < 5 || q.x > a.w-5 || q.y > a.h-5) {
      errors.push('trazado fuera del marco');
      break;
    }
    for (const [name,r] of controls)
      if (r.left < q.x && q.x < r.right && r.top < q.y && q.y < r.bottom)
        errors.push('trazado tapado por '+name);
  }
  return [...new Set(errors)];
}"""


def exercise(page, options):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def wait(expr):
        page.wait_for_function("() => {const a=window.cerler;return a&&(" + expr + ")}")
        assert not errors, errors[:2]

    def click(selector):
        item = page.locator(selector).first
        if options.movil:
            item.tap()
        else:
            item.click()

    def shot(name):
        if options.capturas:
            options.capturas.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=options.capturas / (name + ".png"))

    def check():
        wait("a.view==='home'&&!a.dirty&&!a.flight.active&&!a.render.refineAt")
        course = page.locator("#courseTitle").text_content()
        issues = page.evaluate(LAYOUT)
        assert not issues, (course, page.viewport_size, issues)
        assert page.locator('#bar [data-action="records"]').is_visible(), course
        # Un cartel que taparía los mandos se queda en su punto, sin rótulo.
        for pin in ("#topPin", "#endPin"):
            label = page.locator(pin + " span").is_visible()
            bare = page.locator(pin + ".bare").count() == 1
            assert label != bare, (course, pin)
        return course

    def profile():
        if not page.locator("#homeDistance").is_visible():
            click("#profileBtn")
        page.locator("#homeDistance").focus()

    def outside(view):
        wait(f"a.view==='{view}'")
        for selector in ("#landing", "#alpineSky", "#endpoints"):
            assert not page.locator(selector).is_visible(), (selector, view)
        assert page.locator("#modes button:visible").count() == (
            5 if view in ("day", "explore") else 0
        ), view
        assert page.locator("#flightLabels .flightName").count() == 0

    page.goto(
        options.archivo.resolve().as_uri() + "#cpu", wait_until="domcontentloaded"
    )
    wait(
        "a.stage.classList.contains('ready')&&document.querySelector('#splash').hidden"
    )
    page.evaluate("document.fonts.ready")
    assert not page.evaluate("cerler.flight.active")
    assert (
        page.locator("#modes [aria-pressed=true]").get_attribute("id") == "descentBtn"
    )
    assert page.locator("#mountainBtn").get_attribute("aria-keyshortcuts") == "B"
    # Bajo cada modo, qué se hace. Sin cifras.
    assert page.locator("#modes small").all_inner_texts() == [
        "Contrarreloj", "Sin meta", "Sube y baja", "Vuela o camina", "Mira o esquía"
    ]
    layout = "movil" if options.movil else "escritorio"
    seen = set()
    for _ in PISTAS:
        course = check()
        seen.add(course)
        shot(layout + "-" + course)
        profile()
        check()
        if options.movil:
            box = page.locator("#homeDistance").bounding_box()
            page.touchscreen.tap(
                box["x"] + box["width"] * 0.4, box["y"] + box["height"] / 2
            )
            assert page.evaluate(
                "Math.abs(cerler.homeProfile.slider.value / cerler.homeProfile.section.length - .4) < .02"
            )
            shot("perfil-" + course)
        page.keyboard.press("End")
        assert page.locator("#homeSample").is_visible()
        page.keyboard.press("Home")
        assert page.locator("#homeDistance").input_value() == "0"
        if page.locator("#profileBtn").is_visible():
            click("#profileBtn")
        page.locator("#nextCourse").focus()
        page.keyboard.press("Enter")
        assert page.evaluate("document.activeElement.id==='nextCourse'")
    assert seen == {title for _, title in PISTAS}

    click("#routesBtn")
    wait("a.state.air?.tracks.length>0&&a.flight.tags.length>0&&!a.dirty")
    assert page.locator("#routesBtn").get_attribute("aria-pressed") == "true"
    shot(layout + "-trazados")
    yaw = page.evaluate("cerler.rig.yaw")
    w, h = page.viewport_size["width"], page.viewport_size["height"]
    if options.movil:
        # El gesto genera una secuencia táctil nativa con captura del puntero.
        # El dedo se para antes de soltar. Si se suelta en pleno movimiento,
        # Chrome deja una inercia en marcha y el toque siguiente solo la
        # detiene, sin llegar a ser clic: se perdían 6 de cada 8.
        cdp = page.context.new_cdp_session(page)
        end = {"x": w * 0.72, "y": h * 0.49}
        for event, points in (
            ("touchStart", [{"x": w * 0.60, "y": h * 0.47}]),
            ("touchMove", [end]),
            ("touchMove", [end]),
            ("touchEnd", []),
        ):
            cdp.send("Input.dispatchTouchEvent", {"type": event, "touchPoints": points})
            if event == "touchMove":
                page.wait_for_timeout(200)
        cdp.detach()
        page.wait_for_function("yaw => Math.abs(cerler.rig.yaw - yaw) > .01", arg=yaw)
    else:
        page.mouse.move(w * 0.6, h * 0.47)
        page.mouse.down()
        page.mouse.move(w * 0.68, h * 0.49)
        page.mouse.up()
    assert abs(page.evaluate("cerler.rig.yaw") - yaw) > 0.01
    click("#descentBtn")
    assert page.locator("#routesBtn").get_attribute("aria-pressed") == "false"
    for selector, dialog in (
        ("#helpBtn", "help"),
        ('#bar [data-action="records"]', "records"),
        ("#coursesBtn", "courses"),
        ("#tune", "settings"),
        ("#mountainBtn", "mountain"),
    ):
        click(selector)
        wait(f"a.dialog.opened==='{dialog}'")
        if dialog == "settings":
            click("#dialog .prefs summary")
            click('#dialog [data-difficulty="libre"]')
        page.keyboard.press("Escape")
        wait("!a.dialog.opened")
    click("#audioBtn")
    assert page.evaluate("cerler.audio.enabled")
    page.keyboard.press("m")
    assert not page.evaluate("cerler.audio.enabled")
    light = page.evaluate("cerler.lighting.id")
    page.keyboard.press("t")
    assert page.evaluate("cerler.lighting.id") != light
    page.keyboard.press("l")
    assert page.locator("#modeName").inner_text() == "Esquí libre"
    assert page.locator("#snowName").inner_text() == "Sin ayudas"
    for w, h in (
        [(320, 568), (568, 320), (844, 390), (390, 844)]
        if options.movil
        else [(1024, 768), (1280, 720), (1920, 1080), (2560, 1600), (1280, 800)]
    ):
        page.set_viewport_size({"width": w, "height": h})
        wait(f"a.w==={w}&&a.h==={h}")
        check()
        shot(f"libre-{w}x{h}")
    for key, view in (("b", "mountain"), ("1", "explore"), ("j", "day"), ("g", "cine")):
        profile()
        page.keyboard.press(key)
        if view == "mountain":
            wait("a.dialog.opened==='mountain'")
        else:
            outside(view)
        page.keyboard.press("Escape")
        wait("a.view==='home'&&!a.dialog.opened")
    if options.movil:
        click("#playBtn")
    else:
        page.locator("#stage").focus()
        page.keyboard.press("Enter")
    outside("race")
    wait("a.run?.freeSki&&a.run.clock>0")
    print("Portada verificada en", layout, "con las", len(PISTAS), "pistas y los cinco modos")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archivo", type=Path, default=ROOT / "Cerler-ligero.html")
    parser.add_argument("--movil", action="store_true")
    parser.add_argument("--capturas", type=Path)
    opt = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CERLER_BROWSER", "/usr/bin/google-chrome"),
            args=["--disable-gpu", "--disable-webgl", "--mute-audio"],
        )
        try:
            page = browser.new_page(
                viewport={"width": 390, "height": 844}
                if opt.movil
                else {"width": 1280, "height": 800},
                has_touch=opt.movil,
                reduced_motion="reduce",
            )
            page.set_default_timeout(120_000)
            exercise(page, opt)
        finally:
            browser.close()
