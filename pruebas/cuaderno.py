"""Comprueba la lectura del registro y de las capturas incrustadas sin conexión."""

import argparse
import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument(
    "--directorio", type=Path, default=Path(__file__).resolve().parents[1]
)
parser.add_argument("--capturas", type=Path)
parser.add_argument(
    "--motor", choices=["chromium", "firefox", "webkit"], default="chromium"
)
opt = parser.parse_args()
root = opt.directorio.resolve()
lines = (root / "DECISIONES.md").read_text(encoding="utf-8").splitlines()
notes = [
    line.split("|")[1].strip()
    for line in lines
    if line.startswith("| ") and not line.startswith(("| Decisión |", "| ---"))
]
assert len(notes) == len(set(notes))


def check(browser, width):
    page = browser.new_page(
        viewport={"width": width, "height": 920}, has_touch=width <= 480
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request",
        lambda r: (
            errors.append(r.url) if r.url.startswith(("http://", "https://")) else None
        ),
    )
    page.goto((root / "Cuaderno-Cerler.html").as_uri(), timeout=65000)
    page.evaluate("document.fonts.ready.then(()=>true)")
    assert page.locator("article").count() == len(notes)
    assert page.evaluate("rows.map(r=>r[1])") == notes
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    count = page.locator("#scenes button").count()
    assert count > 0
    for i in range(count):
        page.wait_for_function(
            "[previous,current].every(i=>i.complete&&i.naturalWidth===1120&&i.naturalHeight===686)"
        )
        assert (
            page.evaluate(
                "document.querySelector(location.hash || byId('context').hash)?.tagName"
            )
            == "ARTICLE"
        )
        if i == 0 and opt.capturas:
            opt.capturas.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(opt.capturas / f"cuaderno-{width}.png"))
        page.locator("#next").click()
    assert (
        page.locator("#scenes .active").inner_text()
        == page.locator("#scene-title").inner_text()
    )
    page.locator("#modes button").last.click()
    assert page.locator("#range").input_value() == "0"
    page.locator("#range").press("ArrowRight")
    assert page.locator("#range").input_value() == "1"
    slider = page.locator("#range").bounding_box()
    left = slider["x"]
    middle = slider["y"] + slider["height"] * 0.5
    page.mouse.move(left + 16, middle)
    page.mouse.down()
    page.mouse.move(left + 0.76 * slider["width"], middle, steps=6)
    page.mouse.up()
    assert 68 <= int(page.locator("#range").input_value()) <= 84
    page.locator("#modes button").first.click()
    assert page.locator("#range").input_value() == "100"
    page.locator("#find").fill("suspension")
    assert 0 < page.locator("article:visible").count() < len(notes)
    page.locator("#find").fill("ninguna_entrada")
    assert page.locator("#empty").is_visible()
    page.locator("#reset").click()
    page.locator("#group").select_option("0")
    assert page.locator(".group:visible").count() == 1
    page.locator("#context").click()
    assert page.locator("article:target").is_visible()
    assert page.locator("article:visible").count() == len(notes)
    if opt.capturas:
        page.screenshot(path=str(opt.capturas / f"registro-{width}.png"))
    assert not errors, errors
    print(
        opt.motor, width, "px ·", len(notes), "decisiones y", count, "pares de capturas"
    )
    page.close()


with sync_playwright() as pw:
    executable = os.getenv("CERLER_BROWSER")
    if opt.motor == "chromium" and not executable:
        executable = shutil.which("google-chrome") or shutil.which("chromium")
    browser = getattr(pw, opt.motor).launch(headless=True, executable_path=executable)
    try:
        for width in (1250, 728, 375, 320):
            check(browser, width)
    finally:
        browser.close()
