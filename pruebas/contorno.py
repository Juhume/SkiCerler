"""Comprueba que la oclusión no dibuja a quien queda detrás de la nieve en el aire.

Pone una lámina gris y opaca entre la cámara y el esquiador, donde iría la
nube. Con la oclusión aplicada al final aparecía en ella, a lápiz, el contorno
de la figura. Sin publicar ni abrir un puerto:

  npm run build:web
  uv run --no-project --with playwright==1.66.0 --with pillow python pruebas/contorno.py [--nvidia] [--salida CARPETA]

Sin --nvidia, Chrome dibuja WebGL con SwiftShader.
"""

import argparse
import base64
import io
import os
import shutil
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image, ImageChops, ImageFilter, ImageStat
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("dist", nargs="?", type=Path, default=Path("dist"))
parser.add_argument("--nvidia", action="store_true", help="Probar con la GPU dedicada en Linux.")
parser.add_argument("--salida", type=Path, help="Guardar las imágenes comparadas.")
opts = parser.parse_args()
root = opts.dist.resolve()
base = "https://cerler.test/"
WIDTH, HEIGHT = 720, 450

SCENE = """async () => {
  const a = cerler;
  a.nextFrame = () => {};
  a.setQuality('alta');
  a.chase = true;
  await a.selectCourse(27153891);
  a.play(false);
  let clock = performance.now();
  const step = () => {
    clock = Math.max(clock, a.lastFrame) + 1000 / 60;
    a.dirty = true;
    a.tick(clock, false);
  };
  a.count = 0;
  const { contact } = a.render;
  // La lámina reutiliza el cuadrado de la oclusión. Es transparente, no
  // escribe profundidad y se dibuja con el mismo orden que la nube.
  const veil = contact.creases.children[0].clone();
  veil.onBeforeRender = () => {};
  veil.material = a.sports.plume.mesh.material.clone();
  veil.material.uniforms = {};
  veil.material.vertexShader = 'void main(){gl_Position=vec4(position.xy*.6,0.,1.);}';
  veil.material.fragmentShader = 'void main(){gl_FragColor=vec4(.62,.62,.62,1.);}';
  veil.material.depthTest = false;
  veil.renderOrder = 3;
  const { begin } = contact;
  window.shoot = (late, covered) => {
    contact.begin = function (...x) {
      begin.apply(this, x);
      if (!late) return;
      this.creases.visible = false;
      this.buffer.resolveDepthBuffer = true;
      this.uniforms.settled.value = 0;
    };
    a.render.scene.remove(veil);
    if (covered) a.render.scene.add(veil);
    step();
    return document.getElementById('vista').toDataURL('image/png');
  };
  for (let i = 0; i < 12; i++) step();
  const gl = a.render.gpu.getContext();
  return { settled: contact.uniforms.settled.value, film: a.render.u.film.value, error: gl.getError() };
}"""


def serve(route):
    path = urlparse(route.request.url).path.lstrip("/") or "index.html"
    file = (root / path).resolve()
    if root not in file.parents or not file.is_file():
        return route.abort()
    route.fulfill(path=file)


def outline(picture):
    """Lo más oscuro que asoma en la lámina frente a su propio entorno."""
    w, h = picture.size
    x, y = round(0.26 * w), round(0.26 * h)
    grey = picture.convert("L").crop((x, y, w - x, h - y)).filter(ImageFilter.BoxBlur(1))
    line = ImageChops.subtract(grey.filter(ImageFilter.BoxBlur(12)), grey)
    return ImageStat.Stat(line).extrema[0][1]


with sync_playwright() as pw:
    setup = {"executable_path": shutil.which("google-chrome") or shutil.which("chromium")}
    setup["args"] = ["--disable-dev-shm-usage"]
    if opts.nvidia:
        setup["env"] = dict(os.environ, __NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
        setup["args"] += ["--use-gl=angle", "--use-angle=gl"]
    else:
        setup["args"] += ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    browser = pw.chromium.launch(headless=True, **setup)
    page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT}, locale="es-ES")
    page.set_default_timeout(180000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.context.route("https://**/*", serve)
    page.goto(base + "#webgl", wait_until="domcontentloaded")
    page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
    state = page.evaluate(SCENE)
    assert state == {"settled": 1, "film": 1, "error": 0}, state
    shots = {}
    for name, late, covered in (("vista", 0, 0), ("final", 1, 1), ("antes", 0, 1)):
        data = page.evaluate("([late, covered]) => shoot(late, covered)", [late, covered])
        shots[name] = Image.open(io.BytesIO(base64.b64decode(data.split(",")[1]))).convert("RGB")
        if opts.salida:
            opts.salida.mkdir(parents=True, exist_ok=True)
            shots[name].save(opts.salida / f"contorno-{name}.png")
    assert not errors, errors
    browser.close()

seen = {name: outline(picture) for name, picture in shots.items()}
print(f"Contorno sobre la lámina: {seen['antes']} niveles; con la oclusión al final, {seen['final']}")
# Si con el orden antiguo tampoco se viera, la prueba no estaría mirando nada.
assert seen["final"] > 12, "la escena no enseña el defecto que vigila"
assert seen["antes"] < 6, "la oclusión dibuja el contorno de quien está detrás de la nieve"
