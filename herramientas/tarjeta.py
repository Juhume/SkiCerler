"""Genera datos/tarjeta.jpg, la imagen que acompaña a los enlaces compartidos.

Es un fotograma real de una bajada, sin interfaz, con el rótulo «CERLER» de la
portada detrás de las montañas. El rótulo sale de los trazados de #summitName
de la propia página, con su inclinación, su máscara y el velo superior de la
portada (#fade). Lo que tapa el cielo se averigua dibujando el mismo instante
sin la malla del cielo sobre negro y sobre blanco: la diferencia es el cielo.

Se ejecuta una vez, sobre la compilación web y con una GPU real:

  npm run build:web
  uv run --no-project --with playwright==1.66.0 --with pillow \\
      python herramientas/tarjeta.py --nvidia --muestras /tmp/tarjeta

--muestras guarda además la tarjeta a 1200×630, el tamaño de un tuit, una
pantalla de móvil y el recorte cuadrado central que usan algunas apps.
La compilación copia datos/tarjeta.jpg con su ?v=. Si cambia la escena,
hay que revisar el texto alternativo de herramientas/sitio.mjs.
"""

import argparse
import base64
import io
import json
import os
import shutil
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://cerler.test/"
WIDTH, HEIGHT = 1200, 630
TRACKS = {"labert": 27153891, "cogulla": 27160513, "marmotas": 27161171, "ampriu": 1290234898}

PREPARE = r"""async () => {
  const a = cerler;
  a.setQuality('ultra');
  await a.requestTerrain();
  a.play(false);
  a.action('pause');
  await new Promise((go) => setTimeout(go, 400));
  return {full: !!a.full, fine: !!a.fineLight, light: a.lighting.title, ultra: a.render.ultra};
}"""

# Pasos fijos de 1/60 s: «↑» toda la bajada y «↓» con giro desde la frenada.
STEP = r"""([until, brakeAt, brakeFor, steer]) => {
  const a = cerler, keep = {steer: 0, digital: true, tuck: 1, brake: 0, jump: false};
  let guard = 0;
  while ((a.count > 0 || a.run.clock < until) && guard++ < 60 * 90 && !a.run.completed) {
    const t = a.run.clock;
    a.input.held = t >= brakeAt && t < brakeAt + brakeFor
      ? {steer, digital: true, tuck: 0, brake: 1, jump: false} : keep;
    a.updateRide(1 / 60);
  }
  return {clock: a.run.clock, speed: Math.round(a.run.speed * 3.6)};
}"""

# Cuatro muestras desplazadas por imagen, como «Guardar PNG». Después, el
# mismo instante sin cielo sobre negro y sobre blanco.
SHOT = r"""async ([scale, warm]) => {
  const a = cerler, render = a.render, canvas = render.canvas, gpu = render.gpu;
  const draw = () => {
    a.state.seconds = a.raceSeconds;
    a.resort.prepare(a.rig.cam, a.state);
    render.render(a.rig.cam, a.state);
  };
  for (let i = 0; i < warm; i++) {
    draw();
    await new Promise((go) => setTimeout(go, 25));
  }
  const offsets = [[-0.125, -0.375], [0.375, -0.125], [-0.375, 0.125], [0.125, 0.375]];
  const take = () => {
    const file = document.createElement('canvas');
    file.width = canvas.width;
    file.height = canvas.height;
    const c = file.getContext('2d');
    for (const [i, offset] of offsets.entries()) {
      render.exportOffset = offset;
      draw();
      c.globalAlpha = 1 / (i + 1);
      c.drawImage(canvas, 0, 0);
    }
    return file;
  };
  const kept = {};
  gpu.getClearColor({ copy(color) { kept.color = color.clone(); return this; } });
  const alpha = gpu.getClearAlpha();
  render.exportScale = scale;
  render.resize(a.w, a.h);
  try {
    const photo = take();
    render.sky.visible = false;
    gpu.setClearColor(0x000000, 1);
    const dark = take();
    gpu.setClearColor(0xffffff, 1);
    const light = take();
    const { width: w, height: h } = photo;
    const d = dark.getContext('2d').getImageData(0, 0, w, h).data;
    const l = light.getContext('2d').getImageData(0, 0, w, h);
    const p = l.data;
    for (let i = 0; i < p.length; i += 4) {
      const v = (p[i] - d[i] + p[i + 1] - d[i + 1] + p[i + 2] - d[i + 2]) / 3;
      p[i] = p[i + 1] = p[i + 2] = Math.max(0, Math.round(v));
      p[i + 3] = 255;
    }
    light.getContext('2d').putImageData(l, 0, 0);
    return { photo: photo.toDataURL('image/png'), sky: light.toDataURL('image/png') };
  } finally {
    render.sky.visible = true;
    gpu.setClearColor(kept.color, alpha);
    render.exportOffset = null;
    render.exportScale = 0;
    render.resize(a.w, a.h);
  }
}"""

# Compone sobre el recorte ya elegido. Las medidas siguen a Flight.mask
# (vuelo.js): el rótulo se hunde un 7,7 % de su alto bajo la cresta que deja
# por encima el 23 % central de las columnas.
COMPOSE = r"""async ([photoSrc, skySrc, o]) => {
  const load = (src) => new Promise((ok, ko) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = ko;
    im.src = src;
  });
  const [photo, skyShot] = await Promise.all([load(photoSrc), load(skySrc)]);
  const W = photo.width, H = photo.height, k = W / o.width;
  const layer = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  };
  // Cielo: la diferencia entre negro y blanco. El viñeteado la rebaja hasta
  // un 15 % en las esquinas; por encima de eso ya es cielo pleno.
  const sky = layer(), s = sky.getContext('2d');
  s.drawImage(skyShot, 0, 0);
  const field = s.getImageData(0, 0, W, H), f = field.data;
  const values = [];
  for (let i = 0; i < f.length; i += 4 * 97) values.push(f[i]);
  values.sort((x, y) => x - y);
  const full = Math.max(1, values[Math.floor(values.length * 0.995)]);
  for (let i = 0; i < f.length; i += 4) {
    const v = Math.min(1, Math.max(0, (f[i] / full - 0.04) / 0.78));
    f[i] = f[i + 1] = f[i + 2] = 255;
    f[i + 3] = Math.round(255 * v);
  }
  s.putImageData(field, 0, 0);
  // Cresta: primera fila tapada de cada columna central.
  const ridge = [];
  for (let x = Math.floor(W * 0.26); x < W * 0.74; x += Math.max(1, Math.round(k))) {
    let y = 0;
    while (y < H && f[4 * (y * W + x) + 3] > 127) y++;
    ridge.push(y / k);
  }
  ridge.sort((x, y) => x - y);
  const level = ridge[Math.floor(ridge.length * 0.23)];
  const top = Math.min(Math.max(level - 28, 5), 0.038 * o.height);
  const lean = Math.tan((7 * Math.PI) / 180);
  // En el recorte cuadrado central el rótulo, inclinado, deja un margen.
  const square = (o.square * o.height) / (4.89 + lean);
  const cap = o.cap || Math.min((level - top) * 1.087, o.height * 0.223, o.width * 0.234, square);
  const width = cap * 4.89;
  const y = o.top ?? level - 0.923 * cap;
  // Letras, con la máscara vertical de la portada.
  const word = layer(), c = word.getContext('2d');
  const box = document.getElementById('summitName');
  const [, , vw, vh] = box.getAttribute('viewBox').split(/\s+/).map(Number);
  const sx = (width / vw) * k, sy = (cap / vh) * k;
  const t = -lean;
  c.setTransform(sx, 0, t * sy, sy, (o.width / 2 - width / 2 - (t * cap) / 2) * k, y * k);
  c.fillStyle = '#fff';
  for (const node of box.children) {
    const shape = node.tagName === 'use' ? document.querySelector(node.getAttribute('href')) : node;
    const shift = Number(node.getAttribute('x') || 0);
    c.save();
    c.translate(shift, 0);
    c.fill(new Path2D(shape.getAttribute('d')), shape.getAttribute('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero');
    c.restore();
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-in';
  const fade = c.createLinearGradient(0, y * k, 0, (y + cap) * k);
  fade.addColorStop(0, '#000');
  fade.addColorStop(0.45, '#000');
  fade.addColorStop(1, '#000c');
  c.fillStyle = fade;
  c.fillRect(0, 0, W, H);
  // La sombra de #brand (estilo.css), drop-shadow(0 2px 5px #11243373) en
  // Barlow de 35 px, a la escala del rótulo. La montaña también la tapa.
  const shade = layer(), d = shade.getContext('2d');
  if (o.shadow) {
    const scale = (o.shadow * cap * k) / (0.7 * 35);
    d.filter = `blur(${2.5 * scale}px)`;
    d.drawImage(word, 0, 2 * scale);
    d.filter = 'none';
    d.globalCompositeOperation = 'source-in';
    d.fillStyle = '#11243373';
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-in';
    d.drawImage(sky, 0, 0);
  }
  c.drawImage(sky, 0, 0);
  // Foto, velo superior de #fade, sombra y rótulo, en el orden de la portada.
  const out = layer(), r = out.getContext('2d');
  r.drawImage(photo, 0, 0);
  if (o.veil) {
    const veil = r.createLinearGradient(0, 0, 0, H);
    veil.addColorStop(0, '#071d34e8');
    veil.addColorStop(0.11, '#123858bb');
    veil.addColorStop(0.23, '#23649863');
    veil.addColorStop(0.42, '#23649800');
    r.globalAlpha = o.veil;
    r.fillStyle = veil;
    r.fillRect(0, 0, W, H);
    r.globalAlpha = 1;
  }
  r.drawImage(shade, 0, 0);
  r.globalAlpha = 0.985;
  r.drawImage(word, 0, 0);
  return { image: out.toDataURL('image/png'), level, cap, top: y, width: width + cap * lean };
}"""


def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1])))


def encode(image):
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def window(size, zoom, center, top):
    """Rectángulo del fotograma que ocupa la tarjeta, en píxeles del original."""
    w, h = size[0] / zoom, size[1] / zoom
    x = min(max(center * size[0] - w / 2, 0), size[0] - w)
    y = min(max(top * size[1], 0), size[1] - h)
    return tuple(round(v) for v in (x, y, x + w, y + h))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--dist", type=Path, default=ROOT / "dist")
    p.add_argument("--nvidia", action="store_true", help="dibujar con la GPU NVIDIA de un portátil híbrido")
    p.add_argument("--pista", default="labert", choices=sorted(TRACKS))
    p.add_argument("--luz", type=int, default=2, help="luz de las opciones de la bajada")
    p.add_argument("--frena", type=float, default=18.2, help="segundo en que empieza a frenar")
    p.add_argument("--dura", type=float, default=0.7, help="segundos de frenada")
    p.add_argument("--giro", type=float, default=1)
    p.add_argument("--instante", type=float, default=19)
    p.add_argument("--escala", type=float, default=2, help="píxeles dibujados por píxel de la tarjeta")
    p.add_argument("--zoom", type=float, default=1.12)
    p.add_argument("--centro", type=float, default=0.52, help="centro horizontal del recorte, de 0 a 1")
    p.add_argument("--arriba", type=float, default=0, help="borde superior del recorte, de 0 a 1")
    p.add_argument("--alto", type=float, default=0, help="alto del rótulo en la tarjeta; 0 lo encaja")
    p.add_argument("--techo", type=float, default=None, help="borde superior del rótulo en la tarjeta")
    p.add_argument("--velo", type=float, default=1, help="intensidad del velo superior de la portada")
    p.add_argument("--sombra", type=float, default=1, help="sombra de #brand a la escala del rótulo; 0 la quita")
    p.add_argument("--destino", type=Path, default=ROOT / "datos" / "tarjeta.jpg")
    p.add_argument("--muestras", type=Path, help="carpeta para las vistas de comprobación")
    p.add_argument("--reusar", action="store_true", help="recomponer con el fotograma y el cielo de --muestras")
    o = p.parse_args()
    if o.reusar and not o.muestras:
        p.error("--reusar necesita --muestras")

    root = o.dist.resolve()
    errors = []

    def serve(route):
        url = route.request.url
        path = urlparse(url).path.lstrip("/") or "index.html"
        file = (root / path).resolve()
        if not url.startswith(BASE) or root not in file.parents or not file.is_file():
            errors.append("Petición imprevista " + url)
            return route.abort()
        route.fulfill(path=file)

    env = dict(os.environ)
    flags = ["--enable-gpu", "--ignore-gpu-blocklist"]
    if o.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
        flags += ["--use-gl=angle", "--use-angle=gl"]
    options = {"track": TRACKS[o.pista], "mode": "guia", "light": o.luz, "quality": "auto",
               "guide": False, "chase": True, "stable": False}
    with sync_playwright() as pw:
        chrome = os.getenv("CERLER_BROWSER") or shutil.which("google-chrome") or shutil.which("chromium")
        browser = pw.chromium.launch(headless=True, executable_path=chrome, env=env, args=flags)
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
        page.context.route("https://**/*", serve)
        saved = json.dumps(json.dumps(options))
        page.add_init_script(f"try{{localStorage.setItem('cerler.v1.options', {saved})}}catch(e){{}}")
        page.set_default_timeout(240000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        if o.reusar:
            page.goto(BASE, wait_until="domcontentloaded")
            photo = Image.open(o.muestras / "fotograma.png").convert("RGB")
            sky = Image.open(o.muestras / "cielo.png").convert("RGB")
            ready, state = {"light": "fotograma guardado"}, {}
        else:
            page.goto(BASE, wait_until="commit")
            page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
            page.wait_for_function("document.getElementById('splash').hidden && !cerler.flight?.active")
            ready = page.evaluate(PREPARE)
            if not ready["ultra"] or not ready["full"]:
                raise RuntimeError(f"La bajada no está en Ultra con el valle: {ready}")
            state = page.evaluate(STEP, [o.instante, o.frena, o.dura, o.giro])
            shot = page.evaluate(SHOT, [o.escala, 30])
            photo, sky = decode(shot["photo"]).convert("RGB"), decode(shot["sky"]).convert("RGB")
        box = window(photo.size, o.zoom, o.centro, o.arriba)
        layout = {"width": WIDTH, "height": HEIGHT, "cap": o.alto, "top": o.techo, "veil": o.velo,
                  "shadow": o.sombra, "square": 0.9}
        made = page.evaluate(COMPOSE, [encode(photo.crop(box)), encode(sky.crop(box)), layout])
        browser.close()
    if errors:
        raise RuntimeError(errors)
    card = decode(made["image"]).convert("RGB").resize((WIDTH, HEIGHT), Image.LANCZOS)
    o.destino.parent.mkdir(parents=True, exist_ok=True)
    card.save(o.destino, "JPEG", quality=86, optimize=True, subsampling="4:2:0")
    size = o.destino.stat().st_size
    print(f"{o.destino} · {size:,} bytes · {state} · {ready['light']}")
    print("rótulo", {k: round(v, 1) for k, v in made.items() if k != "image"})
    if size > 300_000:
        raise SystemExit("La tarjeta pasa de 300 KB")
    if o.muestras:
        o.muestras.mkdir(parents=True, exist_ok=True)
        if not o.reusar:
            photo.save(o.muestras / "fotograma.png")
            sky.save(o.muestras / "cielo.png")
        card.save(o.muestras / "tarjeta-1200.png")
        card.resize((506, 265), Image.LANCZOS).save(o.muestras / "tarjeta-tuit.png")
        card.resize((343, 180), Image.LANCZOS).save(o.muestras / "tarjeta-movil.png")
        side = (WIDTH - HEIGHT) // 2
        card.crop((side, 0, side + HEIGHT, HEIGHT)).save(o.muestras / "tarjeta-cuadrada.png")


main()
