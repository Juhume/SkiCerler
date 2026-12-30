"""Planos de los visitantes con reloj fijo, sin abrir servidor ni medir rendimiento.

Ejemplo desde la raíz con un servidor de la edición web ya iniciado

    python pruebas/visitantes.py --url http://127.0.0.1:4173/ --salida /tmp/visita-personas
"""

import argparse
import base64
import json
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

PILOT = Path(__file__).with_name("planos.js").read_text()
FLAGS = [
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--disable-gpu-compositing",
    "--disable-accelerated-video-decode",
    "--mute-audio",
]
TIMEOUT = 180000

# El observador fija la fase del cable. Para mirar antes del instante cero
# usamos la cámara libre del juego en coordenadas locales del mismo andén.
# Cada terna expresa lateral, distancia hacia la fila y altura sobre la nieve.
REVIEW = ([-2.65, 9.36, 1.85], [-0.38, 10.72, 1.18], 44)
GATE = ([0.5, 5.57, 2.03], [0, 8.85, 0.94], 44)
PLATFORM = {
    "cola": (-12, [-3.13, 9.12, 2.1], [-0.47, 10.72, 1.04], 45),
    "guantes": (-32.3, *REVIEW),
    "guantes-despues": (-32.1, *REVIEW),
    "torno-cerrado": (-7.56, *GATE),
    "torno-abriendo": (-7.09, *GATE),
    "torno": (-6.3, *GATE),
    "torno-salida": (-5.5, *GATE),
    "embarque": (-0.5, [3.3, -4.58, 2.1], [0, -2.36, 0.98], 44),
}
LIFT = {"who": "silla", "name": "Cogulla", "light": 1, "from": 24}
PASS = {"who": "duo", "track": 27160513, "light": 2, "free": True}
SCENES = (*PLATFORM, "silla", "bordo", "cruce")

STATION = """
([offset, eye, target, fov]) => {
  const a = window.cerler, w = a.watch, l = w.ride.line, base = l.supports[0], r = a.rig;
  const c = Math.cos(base.yaw), s = Math.sin(base.yaw);
  const at = ([u, v, up]) => {
    const x = base.x + (u + l.r) * c - v * s, z = base.z + (u + l.r) * s + v * c;
    const floor = v < 2 ? base.y - (l.freeGrip ? 0.947 : 0) - 3.285 :
      (r.walkways?.floor(x, z) ?? a.dem.get(x, z));
    return r.p.clone().set(x, floor + up, z);
  };
  r.look(at(eye), at(target));
  r.orient(fov);
  // En exploración ninguna silla está seleccionada. No añadir a bordo
  // compañeros de viaje que aún se están sentando en el andén.
  const state = {...w.state, chair: null, seconds: w.ride.place(0).seconds + offset, still: true};
  a.resort.prepare(r.cam, state);
  a.render.render(r.cam, state);
  const {sitting, waiting, waitPoses} = a.resort.stats;
  const gestures = [];
  for (const [key, batch] of a.resort.batches.groups) {
    if (!batch.used) continue;
    if (key.startsWith('companero')) throw Error('Acompañante de viaje fuera de la subida');
    if (!key.startsWith('embarque') || +key.slice(8) < sitting) continue;
    const {reach, turn} = batch.model.waiting;
    const feet = r.p.clone().setFromMatrixPosition(batch.model.transform).project(r.cam);
    gestures.push({reach, turn, x: feet.x, y: feet.y});
  }

  // Los mismos créditos de Foto que en planos.js, sobre una copia privada.
  const src = a.render.canvas, out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const g = out.getContext('2d', {alpha: false});
  g.drawImage(src, 0, 0);
  const sz = Math.max(9, Math.ceil(out.width / 118));
  g.font = '500 ' + sz + 'px sans-serif';
  g.textAlign = 'right';
  g.fillStyle = 'rgba(255,255,255,.94)';
  g.shadowColor = 'rgba(0,0,0,.98)';
  g.shadowBlur = 3;
  g.shadowOffsetY = 1;
  const text = [
    'Cerler  ·  IGN/PNOA  ·  Copernicus GLO-30  ·  © OpenStreetMap  ·  CHMv2 Meta/WRI',
    '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
  ];
  text.forEach((s, j) =>
    g.fillText(s, out.width - sz, out.height - sz * (2.25 - 1.25 * j), out.width - 2 * sz)
  );
  const gates = Array.from(l.lower.gates).filter((_, j) => j % 4 === 3);
  return {gestures, gates, waiting, waitPoses, sitting, clock: state.seconds, size: [src.width, src.height],
          pose: r.p.toArray(), image: out.toDataURL('image/jpeg', 0.962).split(',')[1]};
}
"""

RIDE = """
(onboard) => {
  const a = window.cerler, w = a.watch, r = a.rig, p = w.ride.place(w.time).point;
  w.seat(onboard);
  w.manual = true;
  w.pause(true);
  r.r = 0.77;
  r.yaw = p.yaw - (onboard ? 0.92 : 2.67);
  r.pitch = onboard ? -0.02 : -0.16;
  const frame = window.sampleSki(0);
  frame.actors = [...a.resort.batches.groups]
    .filter(([k, v]) => v.used && /^(companero|viajeroPropio)/.test(k)).map(([k]) => k);
  return frame;
}
"""


def launch(pw, url, size, errors, cpu=False):
    chrome = shutil.which("google-chrome") or shutil.which("chromium")
    browser = pw.chromium.launch(
        headless=True,
        executable_path=chrome,
        args=["--disable-gpu", "--disable-webgl", "--mute-audio"] if cpu else FLAGS,
        timeout=TIMEOUT,
    )
    page = browser.new_page(
        viewport=dict(zip(["width", "height"], size)), reduced_motion="reduce"
    )
    page.set_default_timeout(TIMEOUT)
    page.on("pageerror", lambda e: errors.append(str(e)))
    renderer = (
        "CPU"
        if cpu
        else page.evaluate("""() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        const name = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        return name;
    }""")
    )
    assert cpu or "swiftshader" in (renderer or "").lower(), renderer
    page.goto(url.split("#")[0] + ("#cpu" if cpu else "#webgl"), wait_until="commit")
    page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
    assert page.evaluate(
        "!cerler.render.gpu"
        if cpu
        else "!!cerler.render.gpu && /swiftshader/i.test(cerler.gpuName)"
    )
    return browser, page, renderer


def prepare(page, quality, shot):
    # El paso fijo de planos.js sólo mueve el reloj simulado.
    return page.evaluate(
        PILOT, {"quality": quality, "shot": shot, "fps": 30, "seconds": 3.5}
    )


def capture(page, options, report, errors):
    plans = options.planos
    if any(name != "cruce" for name in plans):
        report["lift"] = prepare(page, options.calidad, LIFT)
        page.evaluate("""() => {
            const a = cerler, base = a.watch.ride.line.supports[0];
            a.dem.request(base.x, base.z, 2, a.render.quality, true);
        }""")
        page.wait_for_function(
            "!cerler.dem.pending.size && !cerler.dem.wanted.length", polling=250
        )
        assert page.evaluate("!cerler.dem.failed.size")

    for name in SCENES:
        if name not in plans:
            continue
        if name in PLATFORM:
            params = PLATFORM[name]
            frame = page.evaluate(STATION, params)
            frame["camera"] = params
            assert frame["waiting"] > 0
            assert frame["waitPoses"] == len(frame["gestures"])
            if name in ("torno-cerrado", "torno-salida"):
                assert frame["gates"] == [0, 0, 0, 0]
            if name == "torno-abriendo":
                assert all(0.25 < frame["gates"][j] < 0.75 for j in (0, 1, 3))
                assert frame["gates"][2] == 0
            if name == "torno":
                assert frame["gates"] == [1, 1, 0, 1]
            if name == "embarque":
                assert frame["sitting"] == 3, frame["sitting"]
            else:
                assert frame["waitPoses"] > 0
                if name == "cola" or (name.startswith("guantes") and not options.cpu):
                    assert max(g["reach"] for g in frame["gestures"]) > 0.98
        elif name == "cruce":
            info = report["pass"] = prepare(page, options.calidad, PASS)
            assert info["moment"]["kind"] == "Cruce"
            frame = page.evaluate(
                "t => window.sampleSki(t)", info["moment"]["time"] - info["start"]
            )
            assert page.evaluate("cerler.replay.duo")
            assert frame["close"] > 0
        else:
            frame = page.evaluate(RIDE, name == "bordo")
            assert len(frame["actors"]) == 3
        assert not errors, errors
        data = base64.b64decode(frame.pop("image"), validate=True)
        assert data.startswith(b"\xff\xd8") and data.endswith(b"\xff\xd9")
        dest = options.salida / (name + ".jpg")
        dest.write_bytes(data)
        report["frames"][name] = frame
        (options.salida / "visita.json").write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n"
        )
        print(dest, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True)
    parser.add_argument("--salida", required=True, type=Path)
    parser.add_argument(
        "--pantalla", nargs=2, type=int, default=[900, 564], metavar=("ANCHO", "ALTO")
    )
    parser.add_argument(
        "--cpu",
        action="store_true",
        help="Renderizador de CPU del juego en vez de SwiftShader",
    )
    parser.add_argument("--calidad", choices=["media", "alta"], default="media")
    parser.add_argument("--planos", choices=SCENES, nargs="+", default=SCENES)
    o = parser.parse_args()
    o.salida.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser, page, renderer = launch(pw, o.url, o.pantalla, errors, o.cpu)
        try:
            print(renderer, flush=True)
            report = {
                "browser": browser.version,
                "renderer": renderer,
                "viewport": o.pantalla,
                "quality": o.calidad,
                "frames": {},
            }
            capture(page, o, report, errors)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
