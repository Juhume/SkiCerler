"""Pierde el contexto WebGL mientras carga la estación y comprueba que se abre.

Tres casos, sin publicar ni abrir un puerto:
  vuelve       se pierde mientras llegan los datos y vuelve al segundo y medio;
  no-vuelve    se pierde y no vuelve: la estación se abre en el modo compatible;
  preparacion  se pierde justo después de crear el motor y vuelve después.

  npm run build:web
  uv run --no-project --with playwright==1.66.0 python pruebas/contexto_carga.py [--nvidia]

Sin --nvidia, Chrome dibuja WebGL con SwiftShader. La dirección lleva #webgl
para que el juego no lo cambie por su motor de procesador.
"""

import argparse
import json
import os
import shutil
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("dist", nargs="?", type=Path, default=Path("dist"))
parser.add_argument("--caso", choices=("vuelve", "no-vuelve", "preparacion"), action="append")
parser.add_argument("--nvidia", action="store_true", help="Probar con la GPU dedicada en Linux.")
opts = parser.parse_args()
root = opts.dist.resolve()
base = "https://cerler.test/"

# Guarda la extensión antes de perder el contexto: con el contexto perdido,
# getExtension ya no la devuelve.
LOSE = """(plan) => {
  const create = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const gl = create.call(this, kind, ...rest);
    if (kind !== 'webgl2' || !gl || this.id !== 'vista' || window.perdida) return gl;
    const ext = gl.getExtension('WEBGL_lose_context');
    const log = (window.perdida = { lost: 0, repeated: 0, restored: 0 });
    // El juego repite el aviso si la pérdida llega antes que sus controles.
    this.addEventListener('webglcontextlost', (e) => (e.isTrusted ? log.lost++ : log.repeated++));
    this.addEventListener('webglcontextrestored', () => log.restored++);
    const lose = () => {
      ext.loseContext();
      if (plan.restore !== null) setTimeout(() => ext.restoreContext(), plan.restore);
    };
    if (plan.when === 'carga') setTimeout(lose, 0);
    else {
      // Three lee los atributos al crear el motor: perder el contexto en
      // cuanto termina ese paso, con la estación aún preparándose.
      const read = gl.getContextAttributes;
      gl.getContextAttributes = function () {
        gl.getContextAttributes = read;
        setTimeout(lose, 0);
        return read.call(this);
      };
    }
    return gl;
  };
}"""

PLANS = {
    "vuelve": {"when": "carga", "restore": 1500},
    "no-vuelve": {"when": "carga", "restore": None},
    "preparacion": {"when": "motor", "restore": 1500},
}


def run(browser, case):
    errors, requested = [], []

    def serve(route):
        url = route.request.url
        path = urlparse(url).path.lstrip("/") or "index.html"
        file = (root / path).resolve()
        if not url.startswith(base) or root not in file.parents or not file.is_file():
            errors.append("Petición imprevista " + url)
            return route.abort()
        requested.append(path)
        route.fulfill(path=file)

    page = browser.new_page(viewport={"width": 1032, "height": 600})
    page.set_default_timeout(120000)
    page.add_init_script(f"({LOSE})({json.dumps(PLANS[case])})")
    page.context.route("https://**/*", serve)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)
    page.goto(base + "#webgl", wait_until="domcontentloaded")
    page.wait_for_function(
        "window.cerler?.stage.classList.contains('ready') || document.getElementById('splash')?.dataset.phase==='error'"
    )
    assert page.evaluate("!!window.cerler"), (case, errors, page.locator("#boot").text_content())
    assert page.evaluate("window.perdida.lost === 1"), page.evaluate("window.perdida")
    if case == "no-vuelve":
        state = page.evaluate("[!cerler.render.gpu, cerler.stage.classList.contains('cpu'), cerler.quality]")
        assert state == [True, True, "baja"], state
        result = "modo compatible tras 5 s sin contexto"
    else:
        page.wait_for_function("window.perdida.restored === 1 && !cerler.contextLost")
        assert page.evaluate("cerler.render.mode") == "WebGL 2"
        # Tras recuperarlo, la portada vuelve a dibujar fotogramas.
        frame = page.evaluate("cerler.lastFrame")
        page.wait_for_function(f"cerler.lastFrame > {frame}")
        result = "WebGL recuperado"
        if case == "preparacion":
            # La pérdida llegó antes que los controles: el juego repitió el aviso.
            assert page.evaluate("window.perdida.repeated") == 1, page.evaluate("window.perdida")
    page.wait_for_function("document.getElementById('splash').hidden")
    assert page.evaluate("cerler.view") == "home"
    assert not errors, errors
    print(case, "·", result, "·", len(requested), "solicitudes", flush=True)
    page.close()


with sync_playwright() as pw:
    setup = {"executable_path": shutil.which("google-chrome") or shutil.which("chromium")}
    setup["args"] = ["--disable-dev-shm-usage"]
    if opts.nvidia:
        setup["env"] = dict(os.environ, __NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
        setup["args"] += ["--use-gl=angle", "--use-angle=gl"]
    else:
        setup["args"] += ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    browser = pw.chromium.launch(headless=True, **setup)
    for case in opts.caso or PLANS:
        run(browser, case)
    browser.close()
