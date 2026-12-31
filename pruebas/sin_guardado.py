"""Juega con un navegador que no deja guardar nada y comprueba el aviso único."""

import argparse
import os
from pathlib import Path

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
            for size in ([(390, 844), (844, 390)] if opt.movil else [(1280, 800)]):
                page = browser.new_page(
                    viewport={"width": size[0], "height": size[1]},
                    has_touch=opt.movil,
                    reduced_motion="reduce",
                )
                page.set_default_timeout(120_000)
                exercise(page, opt)
                page.close()
        finally:
            browser.close()
