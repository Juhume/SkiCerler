"""Arranque táctil con WebKit, tres píxeles por punto y recuperación de pestaña.

Requiere Playwright con WebKit. Lee dist/ por defecto. Con --url usa el dominio
real. El perfil emulado permite verificar las reservas de los lienzos y las
rutas de inicio. No reproduce los límites de memoria de un iPhone físico.
"""

import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "dist"
UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
)

PROBE = """
(() => {
  const meter = window.startMeter = {count:0, pixels:0, gl:0, lost:0};
  const scan = () => {
    const paper = [...document.querySelectorAll('#splash canvas')];
    meter.count = Math.max(meter.count, paper.length);
    meter.pixels = Math.max(meter.pixels, paper.reduce((n, c) => n + c.width * c.height, 0));
    if (document.getElementById('splash')?.hidden) observer.disconnect();
  };
  const observer = new MutationObserver(scan);
  observer.observe(document, {subtree:true, attributes:true, attributeFilter:['data-phase','hidden']});
  document.addEventListener('DOMContentLoaded', scan);
  document.addEventListener('webglcontextlost', () => meter.lost++, true);
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
    if (kind === 'webgl2') {
      scan();
      meter.gl++;
    }
    return original.call(this, kind, ...args);
  };
})();
"""


def file_response(route):
    key = urlsplit(route.request.url).path.lstrip("/") or "index.html"
    file = (ROOT / key).resolve()
    if not file.is_relative_to(ROOT) or not file.is_file():
        route.abort()
        return
    route.fulfill(path=file)


def test(browser, url, scenario, w, h):
    offline = not url
    base = url or "https://cerler.test/"
    page = browser.new_page(
        user_agent=UA,
        viewport={"width": w, "height": h},
        device_scale_factor=3,
        has_touch=True,
        is_mobile=True,
        reduced_motion="no-preference",
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("crash", lambda _: errors.append("Página cerrada"))
    page.on(
        "response",
        lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None,
    )
    if offline:
        page.route("https://cerler.test/**", file_response)
    page.set_default_timeout(90000)
    page.add_init_script(PROBE)
    if scenario == "interrumpido":
        # Simular la huella de un proceso expulsado, sin generar otro fallo real.
        page.add_init_script("""if (!sessionStorage.getItem('primera')) {
            sessionStorage.setItem('primera','1');
            sessionStorage.setItem('cerler.arranque.1',String(Date.now()));
            localStorage.setItem('cerler.v1.options', JSON.stringify({quality:'ultra'}));
        }""")
    if scenario == "manual":
        page.add_init_script("""for (const name of ['sessionStorage','localStorage']) {
            Object.defineProperty(window, name, {get() { throw new Error('Bloqueado'); }});
        }""")
        base += "?seguro=1"

    def check(safe):
        page.wait_for_function("""window.cerler?.stage.classList.contains('ready') &&
          document.querySelector('#splash').hidden && !cerler.flight?.active""")
        if scenario != "manual":
            page.wait_for_function("!sessionStorage.getItem('cerler.arranque.1')")
        record = page.evaluate("window.startMeter")
        assert record["count"] == 1 and 0 < record["pixels"] <= 750000, record
        assert record["lost"] == 0 and bool(record["gl"]) != safe, record
        assert page.evaluate(
            "cerler.touch && cerler.render.compact && !document.querySelector('#splash canvas')"
        )
        assert page.evaluate("!!cerler.boot.safe") == safe
        assert page.evaluate("!!cerler.render.gpu") != safe
        assert page.evaluate("cerler.quality") == ("baja" if safe else "auto")
        assert not errors, errors
        print(
            scenario,
            f"{w}×{h}",
            page.evaluate("cerler.render.mode"),
            "· lienzo de carga",
            record["pixels"] * 4,
            "bytes · sin pérdidas de contexto",
            flush=True,
        )

    try:
        page.goto(base, wait_until="domcontentloaded")
        check(scenario != "normal")
        if scenario == "interrumpido":
            page.reload(wait_until="domcontentloaded")
            check(False)
            assert page.evaluate(
                "JSON.parse(localStorage.getItem('cerler.v1.options')).quality === 'ultra'"
            )
        page.locator("#playBtn").tap()
        page.wait_for_function(
            "cerler.view==='race' && cerler.run?.clock>0.3 && cerler.dem.detailed"
        )
        assert not errors and page.evaluate("startMeter.lost===0"), errors
        print("Inicio de bajada con control táctil y relieve detallado", flush=True)
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="Raíz HTTPS de la distribución pública")
    args = parser.parse_args()
    if args.url and not args.url.startswith("https://"):
        parser.error("Se necesita un dominio HTTPS")
    with sync_playwright() as pw:
        browser = pw.webkit.launch(headless=True)
        try:
            test(browser, args.url, "normal", 393, 852)
            test(browser, args.url, "interrumpido", 430, 932)
            test(browser, args.url, "manual", 852, 393)
        finally:
            browser.close()
