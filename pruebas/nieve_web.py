"""Mide en el navegador tres cosas de la montaña que no se ven sin dibujarla.

  contorno  Pone una lámina gris y opaca entre la cámara y el esquiador, donde
            iría la nube. Con la oclusión aplicada al final aparecía en ella, a
            lápiz, el contorno de la figura.
  cubierto  Con el cielo cubierto, el cielo es la única luz: tiene que acercarse
            al brillo de la nieve y nadie proyecta una sombra recortada.
  bosque    En el perfil más ligero, el bosque del valle tiene lindes. Teñir la
            nieve según el porcentaje de arbolado dejaba manchas de acuarela.

Sin publicar ni abrir un puerto:

  npm run build:web
  uv run --no-project --with playwright==1.66.0 --with pillow python pruebas/nieve_web.py [--nvidia] [--salida CARPETA]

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
  const step = (ms = 1000 / 60) => {
    clock = Math.max(clock, a.lastFrame) + ms;
    a.dirty = true;
    a.tick(clock, false);
  };
  a.count = 0;
  const { contact } = a.render;
  // La lámina reutiliza el cuadrado de la oclusión. Es transparente, no
  // escribe profundidad y va en el mismo grupo y orden que la nube: detrás de
  // lo translúcido de la estación, como los cables o la malla de las redes.
  const veil = contact.creases.children[0].clone();
  veil.onBeforeRender = () => {};
  veil.material = a.sports.plume.mesh.material.clone();
  veil.material.uniforms = {};
  veil.material.vertexShader = 'void main(){gl_Position=vec4(position.xy*.6,0.,1.);}';
  veil.material.fragmentShader = 'void main(){gl_FragColor=vec4(.62,.62,.62,1.);}';
  veil.material.depthTest = false;
  veil.renderOrder = 3;
  const { begin } = contact;
  window.shoot = ({ late, covered, light = 1, body = true, slow }) => {
    if (slow) {
      a.render.budget = null;
      a.render.profile({ quality: 'media', slow });
    }
    if (a.render.lighting.id !== light) a.setLight(light);
    contact.begin = function (...x) {
      begin.apply(this, x);
      // Sin la sombra proyectada, pero con la penumbra de debajo.
      if (!body) a.render.u.rider.value.w = 0;
      if (!late) return;
      this.creases.visible = false;
      this.buffer.resolveDepthBuffer = true;
      this.uniforms.settled.value = 0;
    };
    a.render.objects.remove(veil);
    if (covered) a.render.objects.add(veil);
    // El mismo instante en todas: sólo cambia lo que se pide.
    for (let i = 0; i < 4; i++) step(0.001);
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


def linear(level):
    c = level / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(picture, box):
    w, h = picture.size
    r, g, b = ImageStat.Stat(picture.crop([round(v * s) for v, s in zip(box, (w, h, w, h))])).median
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)


def shade(with_body, without):
    """Fracción de luz que quita la sombra en el punto donde más se nota."""
    w, h = with_body.size
    # Sólo la nieve de la mitad inferior. Arriba, un cartel o una roca lejana
    # puede terminar de cargar entre una toma y la otra.
    near = (0, h // 2, w, h)
    dark, clear = (
        p.convert("L").crop(near).resize((w // 4, h // 8), Image.BOX) for p in (with_body, without)
    )
    pairs = zip(dark.tobytes(), clear.tobytes())
    return max(1 - linear(a) / linear(b) for a, b in pairs if b > 150)


def blurred(picture, box):
    """Contraste entre bosque y nieve, y parte que no es ni una cosa ni otra."""
    w, h = picture.size
    tones = sorted(picture.convert("L").crop([round(v * s) for v, s in zip(box, (w, h, w, h))]).tobytes())
    low, high = tones[len(tones) // 10], tones[len(tones) * 9 // 10]
    between = sum(0.3 < (t - low) / max(1, high - low) < 0.7 for t in tones)
    return high - low, between / len(tones)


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
    for name, order in {
        "vista": {},
        "vista-sin-sombra": {"body": False},
        "final": {"late": True, "covered": True},
        "antes": {"covered": True},
        "cubierto": {"light": 3},
        "cubierto-sin-sombra": {"light": 3, "body": False},
        "bosque": {"slow": 2},
    }.items():
        data = page.evaluate("shoot", order)
        shots[name] = Image.open(io.BytesIO(base64.b64decode(data.split(",")[1]))).convert("RGB")
        if opts.salida:
            opts.salida.mkdir(parents=True, exist_ok=True)
            shots[name].save(opts.salida / f"nieve-{name}.png")
    assert not errors, errors
    browser.close()

seen = {name: outline(shots[name]) for name in ("antes", "final")}
print(f"Contorno sobre la lámina: {seen['antes']} niveles; con la oclusión al final, {seen['final']}")
# Si con el orden antiguo tampoco se viera, la prueba no estaría mirando nada.
assert seen["final"] > 12, "la escena no enseña el defecto que vigila"
assert seen["antes"] < 6, "la oclusión dibuja el contorno de quien está detrás de la nieve"

sky = luminance(shots["cubierto"], (0.02, 0.01, 0.98, 0.09))
snow = luminance(shots["cubierto"], (0.04, 0.7, 0.3, 0.95))
sunny, cloudy = (shade(shots[name], shots[name + "-sin-sombra"]) for name in ("vista", "cubierto"))
print(f"Cubierto: cielo {sky:.2f}, nieve {snow:.2f}. La sombra quita un {cloudy:.0%}; al sol, un {sunny:.0%}")
assert 0.7 < sky / snow < 1.15, "el cielo cubierto no puede alumbrar una nieve así"
assert sunny > 0.3, "la escena no enseña la sombra que vigila"
assert cloudy < 0.12, "con el cielo cubierto se recorta la sombra del cuerpo"

# La colina del fondo de Labert, por encima del cambio de rasante.
contrast, between = blurred(shots["bosque"], (0.417, 0.345, 0.736, 0.433))
print(f"Bosque en el perfil ligero: un {between:.1%} a medio camino entre copa y nieve")
assert contrast > 90, "la escena no enseña el bosque que vigila"
assert between < 0.075, "el bosque lejano se emborrona sobre la nieve"
