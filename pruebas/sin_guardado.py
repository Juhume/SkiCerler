"""Juega con un navegador que no deja guardar nada y comprueba el aviso único.

Con --movil prueba también la edición web sin espacio para guardar, donde la
carga deja un consejo en la portada: el aviso espera a que se cierre.

  npm run build -- --rapido && npm run build:web -- --rapido
  uv run --no-project --with playwright==1.66.0 python pruebas/sin_guardado.py [--movil]
"""

import argparse
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
AVISO = "Tu navegador no deja guardar datos a esta web."
# Así se comporta Chrome con los datos de los sitios bloqueados: ya leer
# `localStorage` lanza un error, antes incluso de intentar guardar.
BLOQUEO = """
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  get() { throw new DOMException('Bloqueado', 'SecurityError'); },
});
"""

# Sin espacio, o en la navegación privada de un Safari antiguo: se lee, pero
# no se guarda. Los consejos sí salen.
LLENO = """
Storage.prototype.setItem = () => { throw new DOMException('Sin espacio', 'QuotaExceededError'); };
"""
TELEFONO = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
)
BASE = "https://cerler.test/"
CONSEJO = "!!document.querySelector('#stage > #bootDesk:not([hidden])')"
# La página apunta cuándo sale el aviso y cuándo se va: medirlo desde la prueba
# llega tarde con el equipo cargado.
APUNTAR = """t => {
  const n = document.querySelector('#notice'), seen = window.visto = { at: 0, out: 0, times: 0 };
  let on = false;
  const look = () => {
    const now = !n.hidden && n.textContent.startsWith(t);
    if (now === on) return;
    on = now;
    seen[on ? 'at' : 'out'] = performance.now();
    seen.times += on;
  };
  new MutationObserver(look).observe(n, { attributes: true, childList: true });
  look();
}"""


def exercise(page, options):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(BLOQUEO)
    page.goto(options.archivo.resolve().as_uri() + "#cpu", wait_until="domcontentloaded")
    page.wait_for_function(
        "window.cerler?.stage.classList.contains('ready') && document.querySelector('#splash').hidden"
    )
    # Sale con la portada a la vista, una sola vez y con el motivo.
    page.wait_for_function(
        "t => !document.querySelector('#notice').hidden && document.querySelector('#notice').textContent.startsWith(t)",
        arg=AVISO,
    )
    assert not errors, errors[:2]
    box = page.locator("#notice").bounding_box()
    w, h = page.viewport_size["width"], page.viewport_size["height"]
    assert box["x"] >= 0 and box["x"] + box["width"] <= w and box["y"] + box["height"] <= h, box
    if options.capturas:
        options.capturas.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=options.capturas / f"aviso-{w}x{h}.png")
    page.evaluate("cerler.message('')")
    # Los guardados siguientes fallan sin repetir el aviso.
    page.evaluate("cerler.saveOptions()")
    page.evaluate("cerler.setKit(cerler.kit)")
    page.wait_for_timeout(300)
    assert page.locator("#notice").is_hidden() or AVISO not in page.locator("#notice").text_content()
    page.evaluate("cerler.dialog.show('season')")
    page.wait_for_function("cerler.dialog.opened==='season'")
    assert "sesión" not in page.locator("#dialog").text_content()
    page.keyboard.press("Escape")
    page.wait_for_function("!cerler.dialog.opened")
    assert not errors, errors[:2]
    # Quien llega por un reto va a la salida sin portada: allí lo ve. El reto
    # no admite «#» en la dirección; sin WebGL, el juego elige solo la CPU.
    page.goto(options.archivo.resolve().as_uri() + "?reto=cogulla", wait_until="domcontentloaded")
    page.wait_for_function("window.cerler?.view==='race' && cerler.run && document.querySelector('#splash').hidden")
    # No tapa la cuenta atrás: espera a la meta o a que se deje la bajada.
    page.wait_for_timeout(2500)
    assert AVISO not in page.locator("#notice").text_content()
    if options.capturas:
        page.screenshot(path=options.capturas / f"reto-{w}x{h}.png")
    if options.movil:
        page.evaluate("cerler.action('home')")
        view = "home"
    else:
        # La guía lleva la bajada simulada hasta la meta.
        page.evaluate("() => { const a = cerler; a.mode = 'guia'; a.play(true); a.run.advance(3); a.run.advance(150); }")
        view = "race"
        page.wait_for_function("cerler.dialog.opened==='finish'")
    page.wait_for_function(
        "([t, v]) => cerler.view===v && !document.querySelector('#notice').hidden && document.querySelector('#notice').textContent.startsWith(t)",
        arg=[AVISO, view],
    )
    if options.capturas:
        page.screenshot(path=options.capturas / f"{'portada' if options.movil else 'meta'}-{w}x{h}.png")
    assert not errors, errors[:2]
    print("Aviso único sin almacenamiento a", f"{w}x{h}", flush=True)


def after_tip(browser, options, size):
    """El consejo de la carga y el aviso, uno detrás de otro."""
    root, errors = options.web.resolve(), []
    page = browser.new_page(
        viewport={"width": size[0], "height": size[1]},
        is_mobile=True,
        has_touch=True,
        user_agent=TELEFONO,
        locale="es-ES",
        # Una orientación retira el consejo de golpe y la otra, con su animación.
        reduced_motion="reduce" if size[0] < size[1] else "no-preference",
    )
    page.set_default_timeout(120_000)
    page.on("pageerror", lambda e: errors.append(str(e)))

    def serve(route):
        file = (root / (urlparse(route.request.url).path.lstrip("/") or "index.html")).resolve()
        if root in file.parents and file.is_file():
            return route.fulfill(path=file)
        route.abort()

    page.context.route("https://**/*", serve)
    page.add_init_script(LLENO)
    page.goto(BASE + "#cpu", wait_until="commit")
    page.wait_for_function("window.cerler?.unsavedNotice && document.querySelector('#splash').hidden")
    # Mientras el consejo sigue ahí, el aviso no sale encima.
    page.evaluate(APUNTAR, AVISO)
    page.wait_for_timeout(1200)
    assert page.evaluate(CONSEJO) and page.evaluate("!visto.times")
    if options.capturas:
        options.capturas.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=options.capturas / f"consejo-{size[0]}x{size[1]}.png")
    if size[0] < size[1]:
        way = "al responderlo"
        while page.evaluate(CONSEJO):
            assert page.evaluate("!visto.times")
            page.locator("#bootDeskStay").tap()
    else:
        # Esquiar retira el consejo, pero el aviso no tapa la cuenta atrás.
        way = "al volver de esquiar"
        page.evaluate("cerler.action('play')")
        page.wait_for_function(f"cerler.view==='race' && !({CONSEJO})")
        page.wait_for_timeout(1200)
        assert page.evaluate("!visto.times")
        page.evaluate("cerler.action('home')")
    page.wait_for_function("visto.times === 1")
    # Entero, dentro de la pantalla y el tiempo de leerlo.
    box = page.locator("#notice").bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= size[0], box
    assert box["y"] >= 0 and box["y"] + box["height"] <= size[1], box
    if options.capturas:
        page.screenshot(path=options.capturas / f"tras-consejo-{size[0]}x{size[1]}.png")
    page.wait_for_function("visto.out > visto.at")
    assert page.evaluate("visto.out - visto.at") > 7500, page.evaluate("visto")
    page.evaluate("cerler.saveOptions();cerler.setView('home')")
    page.wait_for_timeout(300)
    assert page.evaluate("visto.times") == 1
    assert not errors, errors[:2]
    print("Aviso después del consejo,", way, "a", f"{size[0]}x{size[1]}", flush=True)
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archivo", type=Path, default=ROOT / "Cerler-ligero.html")
    parser.add_argument("--web", type=Path, default=ROOT / "dist")
    parser.add_argument("--movil", action="store_true")
    parser.add_argument("--capturas", type=Path)
    opt = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CERLER_BROWSER", "/usr/bin/google-chrome"),
            args=["--disable-gpu", "--disable-webgl", "--mute-audio"],
        )
        try:
            for size in ([(390, 844), (844, 390)] if opt.movil else [(1280, 800)]):
                page = browser.new_page(
                    viewport={"width": size[0], "height": size[1]},
                    has_touch=opt.movil,
                    locale="es-ES",
                    reduced_motion="reduce",
                )
                page.set_default_timeout(120_000)
                exercise(page, opt)
                page.close()
                if opt.movil:
                    after_tip(browser, opt, size)
        finally:
            browser.close()
