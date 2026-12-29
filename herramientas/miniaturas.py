"""Fotografiar el vestuario 3D del juego, con el mismo sombreado de WebGL.

Ejecutar tras compilar el modelo y volver a compilar para incluir las hojas.
Cada categoría se guarda en WebP con alfa en una cuadrícula de 3 × 2.
"""

import argparse
import base64
import os
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--nvidia", action="store_true")
parser.add_argument("--destino", type=Path, default=ROOT / "datos")
opt = parser.parse_args()
env = os.environ.copy()
if opt.nvidia:
    env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")

CAPTURE = """
(piece) => {
  const panel = cerler.dialog.wardrobe;
  panel.select(piece);
  const ids = [...panel.panel.querySelectorAll('[data-design]')]
    .map(btn=>btn.dataset.design).filter(Boolean);
  if(ids.length!==6 || !panel.model.studio) throw Error('Se requieren seis diseños y WebGL');
  const w=360, h=288, shot=document.createElement('canvas'), atlas=document.createElement('canvas');
  shot.width=w*3;
  shot.height=h*3;
  atlas.width=w*3;
  atlas.height=h*2;
  const ctx=atlas.getContext('2d');
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality='high';
  for(const [i,id] of ids.entries()){
    panel.model.sample(shot,id,piece);
    ctx.drawImage(shot,i%3*w,Math.floor(i/3)*h,w,h);
    const pixels=ctx.getImageData(i%3*w,Math.floor(i/3)*h,w,h).data;
    let opaque=0,partial=0,clear=0;
    for(let k=3;k<pixels.length;k+=4){
      if(pixels[k]===255)opaque++;
      else if(!pixels[k]) clear++;
      else partial++;
    }
    if(opaque<700 || clear<1200 || partial<120)throw Error('Cobertura anómala en '+piece+' '+id);
  }
  if(cerler.render.gpu.getContext().getError())throw Error('Error de WebGL al fotografiar '+piece);
  return atlas.toDataURL('image/webp',.947);
}
"""

with sync_playwright() as pw, TemporaryDirectory() as work:
    chrome = os.getenv("CERLER_BROWSER") or which("google-chrome") or which("chromium")
    browser = pw.chromium.launch(
        executable_path=chrome,
        headless=True,
        env=env,
        args=["--use-gl=angle", "--use-angle=gl"] if opt.nvidia else [],
    )
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.set_default_timeout(180_000)
    page.goto((ROOT / "index.html").as_uri() + "#webgl")
    page.wait_for_function(
        "window.cerler?.full && cerler.stage.classList.contains('ready')"
    )
    page.locator("#wardrobeBtn").click()
    page.wait_for_function("cerler.dialog.wardrobe?.rack.size === 6")
    pieces = page.locator("[data-piece]").evaluate_all("bs=>bs.map(b=>b.dataset.piece)")
    if len(set(pieces)) != 9:
        raise ValueError(f"Se esperaban nueve hojas, recibidas {pieces}")
    for piece in pieces:
        src = page.evaluate(CAPTURE, piece)
        if errors or not src.startswith("data:image/webp;base64,"):
            raise RuntimeError(errors or "WebP no disponible")
        content = base64.b64decode(src.split(",", 1)[1])
        (Path(work) / f"equipo-{piece}.webp").write_bytes(content)
        print(f"{piece} · {len(content):,} bytes", flush=True)
    browser.close()
    opt.destino.mkdir(exist_ok=True, parents=True)
    for path in Path(work).glob("*.webp"):
        (opt.destino / path.name).write_bytes(path.read_bytes())
