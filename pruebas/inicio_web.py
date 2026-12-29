"""Comprueba la carga HTTP de Cerler sin publicar ni abrir un puerto."""

import argparse
import os
import shutil
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("dist", nargs="?", type=Path, default=Path("dist"))
parser.add_argument(
    "--motor", choices=("chromium", "firefox", "webkit"), default="chromium"
)
parser.add_argument(
    "--caso",
    choices=("pista", "jornada", "visita", "explora", "anterior", "clasica"),
    default="pista",
)
parser.add_argument(
    "--alternativo", action="store_true", help="Desactivar DecompressionStream."
)
parser.add_argument(
    "--nvidia", action="store_true", help="Probar con la GPU dedicada en Linux."
)
parser.add_argument("--movil", action="store_true")
parser.add_argument("--reducir", action="store_true")
opts = parser.parse_args()
root = opts.dist.resolve()
case = opts.caso
base = "https://cerler.test/"
requested = []
errors = []
files = {}


def serve(route):
    url = route.request.url
    path = urlparse(url).path.lstrip("/") or "index.html"
    file = (root / path).resolve()
    if not url.startswith(base) or root not in file.parents or not file.is_file():
        errors.append("Petición imprevista " + url)
        return route.abort()
    files[path] = file.stat().st_size
    requested.append(path)
    route.fulfill(path=file)


def total():
    return sum(files[key] for key in requested)


with sync_playwright() as pw:
    setup = {}
    if opts.motor == "chromium":
        setup["executable_path"] = shutil.which("google-chrome") or shutil.which(
            "chromium"
        )
        setup["args"] = ["--disable-dev-shm-usage"]
        if opts.nvidia:
            setup["env"] = dict(
                os.environ,
                __NV_PRIME_RENDER_OFFLOAD="1",
                __GLX_VENDOR_LIBRARY_NAME="nvidia",
            )
            setup["args"] += ["--use-gl=angle", "--use-angle=gl"]
        else:
            setup["args"] += ["--disable-gpu", "--disable-webgl"]
    browser = getattr(pw, opts.motor).launch(headless=True, **setup)
    page = browser.new_page(
        viewport={"width": 390, "height": 844}
        if opts.movil
        else {"width": 1032, "height": 600},
        has_touch=opts.movil,
        reduced_motion="reduce" if opts.reducir else "no-preference",
    )
    page.set_default_timeout(120000)
    if opts.alternativo:
        page.add_init_script("window.DecompressionStream = undefined")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None
    )
    page.route("https://**/*", serve)
    page.goto(
        base + {"jornada": "#jornada", "visita": "#telesilla"}.get(case, ""),
        wait_until="domcontentloaded",
    )
    page.wait_for_function(
        "window.cerler?.stage.classList.contains('ready') || document.getElementById('splash')?.dataset.phase==='error'"
    )
    assert page.evaluate("!!window.cerler"), (
        errors,
        requested,
        page.locator("#boot").text_content(),
    )
    if case != "anterior":
        page.wait_for_function("document.getElementById('splash').hidden")
    if case == "anterior":
        page.wait_for_function("cerler.full")
    if case in {"pista", "explora", "clasica", "anterior"}:
        page.wait_for_function("!cerler.flight?.active")
        assert page.evaluate("cerler.view==='home'")
        print(
            "Portada",
            len(requested),
            "solicitudes",
            total(),
            "bytes de archivos, sin compresión HTTP",
            flush=True,
        )
        if case != "anterior":
            assert not any(key.startswith("terreno/") for key in requested), requested
            if case != "clasica":
                assert requested.count("recursos/estacion.bin") == 1, requested
                assert len([k for k in requested if k.endswith(".webp")]) == 17, (
                    requested
                )
            if case == "explora":
                page.locator("button[data-action='explore']").first.click()
                page.wait_for_function("cerler.view==='explore'")
            else:
                page.keyboard.press("Enter")
                page.wait_for_function("cerler.view==='race'&&cerler.run?.clock>0")
    if case == "jornada":
        page.wait_for_function("cerler.view==='day'")
        page.evaluate("async ()=>{await cerler.day.depot.load()}")
        assert requested.count("terreno/jornada.bin") == 1, requested
    elif case == "visita":
        page.wait_for_function("cerler.view==='explore'&&cerler.watch.active")
    page.wait_for_function("cerler.full&&cerler.dem.detailed")
    file = "terreno/base.js" if case in {"anterior", "clasica"} else "terreno/base.bin"
    assert requested.count(file) == 1, requested
    assert page.evaluate("cerler.dem.grids[0].step===4")
    assert not errors, errors
    print(
        case,
        opts.motor,
        page.evaluate("cerler.render.mode"),
        "· detalle activo ·",
        total(),
        "bytes solicitados en total",
        flush=True,
    )
    browser.close()
