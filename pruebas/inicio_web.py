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
    "--url", help="Probar la entrega HTTPS del mismo dist/ con un perfil aislado."
)
parser.add_argument(
    "--motor", choices=("chromium", "firefox", "webkit"), default="chromium"
)
parser.add_argument(
    "--caso",
    choices=(
        "pista",
        "libre",
        "jornada",
        "visita",
        "explora",
        "travesia",
        "anterior",
        "clasica",
    ),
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
base = opts.url.rstrip("/") + "/" if opts.url else "https://cerler.test/"
if not base.startswith("https://"):
    parser.error("Se esperaba un origen HTTPS.")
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
    if opts.url:
        route.continue_()
    else:
        route.fulfill(path=file)


def total():
    return sum(files[key] for key in requested)


def free_run(page):
    # La bajada usa la pista, física y detección de obstáculos reales.
    # Un reloj controlado permite repetir las mismas pulsaciones en móvil.
    status = page.evaluate("""() => {
        const a = cerler;
        a.selectCourse(1290234898);
        a.mode = 'guia';
        a.company = false;
        a.freeSki = true;
        a.play(true);
        a.run.advance(3);
        for(let i=0; i<6; i++) {
            a.run.advance(.5, {steer: i%2 ? 1 : -1, digital: true});
            a.run.advance(.5);
        }
        a.count = -1;
        a.updateRide(0);
        // Consultar el indicador antes de que otro fotograma pueda agotar
        // la ventana de cuatro segundos para encadenar la curva siguiente.
        const box=document.querySelector('#turnSeries'), el=box.getBoundingClientRect();
        return [box.innerText, !box.hidden && getComputedStyle(box).visibility==='visible' &&
            el.width>0 && el.height>0 && el.left>=0 && el.top>=0 &&
            el.right<=innerWidth && el.bottom<=innerHeight, a.run.recovered,
            a.challenge.goal, a.bestSeries, a.day.log.bestTurns];
    }""")
    assert "6 seguidos" in status[0] and "izquierda" in status[0], status
    assert status[1:] == [True, 0, 3, 0, 0], status
    series = page.locator("#turnSeries")
    page.evaluate("cerler.run.advance(90)")
    page.wait_for_function("cerler.dialog.opened==='finish'")
    assert "Has enlazado 6 virajes" in page.locator("#dialog").inner_text()
    assert page.evaluate("""() => {
        const a=cerler;
        return +localStorage.getItem('cerler.v1.'+a.seriesKey)===6 &&
          !a.best && !a.day.log.bestTurns && !a.run.recovered;
    }""")
    page.get_by_role("button", name="Volver al inicio", exact=True).click()
    assert "6 virajes" in page.locator("#homeBest").text_content()
    page.locator('#bar [data-action="records"]').click()
    assert "Mejor serie · 6 virajes" in page.locator("#dialog").inner_text()
    page.locator('#dialog [data-action="play"]').click()
    assert page.evaluate("cerler.challenge.goal===7 && cerler.run.turns.best===0")
    page.locator("#pauseBtn").click()
    toggle = page.locator('#dialog [data-toggle="turns"]')
    if not toggle.is_visible():
        page.locator("#dialog .prefs summary").click()
    toggle.uncheck()
    assert page.evaluate("!cerler.showTurns")
    assert page.evaluate("""() => {
        const a = cerler;
        a.action('resume');
        a.action('restart');
        a.run.advance(3);
        a.run.advance(.5, {steer: 1, digital: true});
        a.updateRide(0);
        return a.run.turns.total===1 && document.querySelector('#turnSeries').hidden;
    }""")
    assert page.evaluate("""() => {
        const a=cerler;
        a.turnBests.clear();
        if (a.bestSeries!==6) return false;
        a.surface='dura';
        if (a.bestSeries) return false;
        a.surface='pista';
        a.mode='libre';
        if (a.bestSeries) return false;
        a.mode='guia';
        a.freeSki=false;
        a.play(true);
        return !a.run.turns && !a.best && a.bestSeries===6;
    }""")
    assert series.is_hidden() and page.locator("#timer").is_visible()
    print("Seis virajes en Ampriu, objetivo siguiente, ajustes y marcas independientes")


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
    if case in {"pista", "libre", "explora", "travesia", "clasica", "anterior"}:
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
            if case == "libre":
                free_run(page)
            elif case == "travesia":
                page.locator("#cineStart").click()
                page.wait_for_function("cerler.journey.run?.d>0.1")
                assert requested.count("terreno/jornada.bin") == 1, requested
                assert not any(key.endswith(".mp3") for key in requested)
                page.keyboard.press("m")
                page.wait_for_function("cerler.journey.ui.music?.currentTime>0")
                assert "terreno/altura.mp3" in requested, requested
                page.keyboard.press("m")
            elif case == "explora":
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
