"""Comprueba el botón atrás y los cambios de # con la página abierta.

Atrás sube un nivel dentro de una bajada: de la carrera a la pausa y de la
pausa a la portada, sin salir de la web. Otra # en la misma pestaña se abre
como una visita nueva. Un enlace ?reto= sigue saliendo directo a la pista.
Sin publicar ni abrir un puerto, con el motor de procesador:

  npm run build:web
  uv run --no-project --with playwright==1.66.0 python pruebas/historial.py
"""

import argparse
import shutil
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("dist", nargs="?", type=Path, default=Path("dist"))
opts = parser.parse_args()
root = opts.dist.resolve()
base = "https://cerler.test/"
errors = []
READY = "window.cerler?.stage.classList.contains('ready') && document.getElementById('splash').hidden"


def serve(route):
    url = route.request.url
    path = urlparse(url).path.lstrip("/") or "index.html"
    file = (root / path).resolve()
    if not url.startswith(base) or root not in file.parents or not file.is_file():
        errors.append("Petición imprevista " + url)
        return route.abort()
    route.fulfill(path=file)


def open_page(browser):
    page = browser.new_page(viewport={"width": 1032, "height": 600})
    page.set_default_timeout(120000)
    page.context.route("https://**/*", serve)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)
    return page


def back(page, expected):
    page.evaluate("history.back()")
    page.wait_for_function(expected)


with sync_playwright() as pw:
    chrome = shutil.which("google-chrome") or shutil.which("chromium")
    browser = pw.chromium.launch(
        headless=True,
        executable_path=chrome,
        args=["--disable-dev-shm-usage", "--disable-gpu", "--disable-webgl"],
    )
    page = open_page(browser)
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_function(READY + " && !cerler.flight?.active && cerler.view==='home'")
    # La marca desaparece si la página se vuelve a cargar o se abandona.
    page.evaluate("window.marca = 1")
    entries = page.evaluate("history.length")
    page.keyboard.press("Enter")
    page.wait_for_function("cerler.view==='race' && cerler.run?.clock>0")
    assert page.evaluate("history.state?.cerler && history.length") == entries + 1
    back(page, "cerler.dialog.opened==='pause'")
    assert page.evaluate("window.marca===1 && cerler.view==='race' && !cerler.run.completed")
    print("Atrás en plena bajada · pausa", flush=True)
    # Continuar vuelve a dejar la entrada: atrás pausa otra vez.
    page.locator("#dialog button.primary[data-action='resume']").click()
    page.wait_for_function("!cerler.dialog.opened && history.state?.cerler")
    back(page, "cerler.dialog.opened==='pause'")
    back(page, "cerler.view==='home'")
    assert page.evaluate("window.marca") == 1
    print("Atrás en la pausa · portada, en la misma página", flush=True)
    # Una # nueva en la misma pestaña abre esa entrada igual que en frío.
    with page.expect_navigation():
        page.evaluate("location.hash = '#jornada'")
    page.wait_for_function(READY + " && cerler.view==='day'")
    assert page.evaluate("window.marca") is None
    with page.expect_navigation():
        page.evaluate("history.back()")
    page.wait_for_function(READY + " && cerler.view==='home' && !location.hash")
    print("Cambio de # · Jornada y, al volver, la portada", flush=True)
    page.close()

    page = open_page(browser)
    page.goto(base + "?reto=ampriu", wait_until="domcontentloaded")
    page.wait_for_function(
        "window.cerler && cerler.view==='race' && cerler.course.def.slug==='ampriu' && cerler.run?.clock>0"
    )
    back(page, "cerler.dialog.opened==='pause'")
    assert page.evaluate("location.search") == "?reto=ampriu"
    print("Reto de Ampriu · sale directo y atrás lo pausa", flush=True)
    page.close()
    browser.close()
assert not errors, errors
