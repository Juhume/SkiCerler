"""Comprueba el reproductor A/B, los controles de audio y los gráficos en local."""

import argparse
import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--archivo", type=Path, default=root / "Velocidad-Cerler.html")
parser.add_argument("--capturas", type=Path)
opts = parser.parse_args()


def check(browser):
    page = browser.new_page(viewport={"width": 1120, "height": 920})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request", lambda r: errors.append(r.url) if r.url.startswith("http") else None
    )
    page.goto(opts.archivo.resolve().as_uri(), timeout=120000)

    def frame():
        page.wait_for_function("active.readyState>=2 && !active.seeking", timeout=30000)
        assert page.locator("video:visible").count() == 1
        assert page.evaluate(
            "active.videoWidth===960 && active.videoHeight===600 && Math.abs(active.duration-8)<.03"
        )
        assert page.locator("#status").is_hidden()

    frame()
    assert page.evaluate(
        "active.muted && active.paused && speed.every(v=>Math.round(v)===70)"
    )
    assert page.locator(".percent").all_text_contents() == ["+20 %", "+50 %"]
    page.locator("#angle").select_option("35")
    assert page.locator(".percent").all_text_contents() == ["+21 %", "+78 %"]
    page.locator("#angle").select_option("20")
    page.locator("#timeline").fill("186")
    frame()
    for control in (
        "[data-era=antes]",
        "[data-camera=seguimiento]",
        "[data-era=ahora]",
        "[data-camera=ojos]",
    ):
        page.locator(control).click()
        frame()
        assert page.evaluate("Math.abs(active.currentTime-3.1)<.017 && active.paused")
        assert page.locator(control).get_attribute("aria-pressed") == "true"
    page.locator("#sound").click()
    page.locator("#hit").click()
    page.wait_for_function("active.currentTime>3.32 && !active.muted")
    page.locator("[data-era=antes]").click()
    frame()
    page.wait_for_function("!active.paused && !active.muted && active.currentTime>3.35")
    assert page.evaluate("Array.from(pool.values()).filter(v=>!v.paused).length===1")
    page.locator("#play").click()
    page.locator("#sound").click()
    assert page.evaluate("active.paused && active.muted")
    page.locator("[data-era=ahora]").click()
    page.locator("#timeline").fill("0")
    frame()
    if opts.capturas:
        opts.capturas.mkdir(parents=True, exist_ok=True)
    for width in [1120, 728, 390, 360, 320, 280]:
        page.set_viewport_size({"width": width, "height": 920})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), width
        if opts.capturas and width in [1120, 390]:
            page.screenshot(path=opts.capturas / (str(width) + ".png"), full_page=True)
    page.locator("#method summary").click()
    assert page.locator("#film").is_visible()
    assert not errors, errors
    page.close()
    print(
        "Las cuatro tomas, el cambio de vista en marcha y en pausa, el audio y el gráfico de 280 a 1120 px funcionan sin red."
    )


with sync_playwright() as pw:
    chrome = os.environ.get("CERLER_BROWSER") or shutil.which("google-chrome")
    browser = pw.chromium.launch(
        headless=True, executable_path=chrome, args=["--disable-gpu"]
    )
    try:
        check(browser)
    finally:
        browser.close()
