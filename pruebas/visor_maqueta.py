"""Verifica los controles de la vista lenta sin abrir el juego completo."""

import argparse
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument(
    "--motor", choices=("chromium", "firefox", "webkit"), default="chromium"
)
opt = parser.parse_args()
url = (Path(__file__).resolve().parents[1] / "Ver-maqueta.html").as_uri()


MODEL = """()=>{
  const get=id=>document.getElementById(id);
  const range=get('demoScrub'),sheets=[...document.querySelectorAll('#modelSpin canvas')];
  const box=el=>el.getBoundingClientRect();
  return [0,3400,6880,6900,7950,Number(range.max)].map(ms=>{
    range.value=ms;
    range.dispatchEvent(new Event('input',{bubbles:true}));
    const bounds=box(get('splash')),word=box(get('modelWord')),foot=box(get('boot'));
    return {phase:get('splash').dataset.phase,
      seen:sheets.filter(s=>Number(s.style.opacity)>0.6).length,
      drum:Number(get('modelDrum').style.transform.match(/-?[\\d.]+/)[0]),
      camera:get('modelTable').style.transform,
      inside:[word,foot].every(b=>b.width>1&&b.left>=bounds.left&&b.right<=bounds.right&&b.top>=bounds.top&&b.bottom<=bounds.bottom),
      clear:word.bottom<foot.top};
  });
}"""


def check_model(page):
    # Las láminas se apoyan durante la carga y la cámara solo vuela al final.
    for width, height in [
        (320, 480),
        (390, 844),
        (568, 320),
        (728, 450),
        (1032, 600),
        (2560, 1080),
    ]:
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate(
            "()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))"
        )
        frames = page.evaluate(MODEL)
        assert all(f["inside"] and f["clear"] for f in frames), (width, height, frames)
        seen = [f["seen"] for f in frames]
        # Veinte láminas y las diecinueve sombras que dejan en la de abajo.
        assert seen == sorted(seen) and seen[0] < seen[1] < seen[2] == 39, seen
        assert frames[0]["drum"] == 0 and frames[2]["drum"] == -19
        assert frames[2]["phase"] != "ready" and frames[3]["phase"] == "ready"
        assert len({f["camera"] for f in frames[3:]}) == 3
    print(
        "OK · Veinte láminas, cota y vuelo en seis tamaños, de móvil a ultrapanorámico.",
        flush=True,
    )


def check(browser, reduced):
    page = browser.new_page(
        viewport={"width": 360 if reduced else 1100, "height": 644 if reduced else 680},
        reduced_motion="reduce" if reduced else "no-preference",
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request",
        lambda r: (
            errors.append(r.url) if r.url.startswith(("http:", "https:")) else None
        ),
    )
    page.goto(url)
    button = page.locator("#demoButton")

    def state():
        return page.evaluate("""() => {
          const bar=document.querySelector('#bootMeter');
          return [document.querySelector('#splash').dataset.phase,
            document.querySelector('#bootCount').innerText.trim(),
            bar.getAttribute('aria-valuenow'),bar.getAttribute('aria-valuemax'),
            document.querySelector('#demoButton span').innerText.trim()];
        }""")

    if reduced:
        assert state()[-1] == "Avanzar", state()
        button.focus()
        # El visor arranca a mitad de camino con movimiento reducido.
        # Se recorre hasta el principio y después se hace un ciclo completo.
        for _ in range(12):
            if state()[0] == "terrain":
                break
            page.keyboard.press("Enter")
        assert state()[0] == "terrain" and state()[2] is None
        phases = []
        for _ in range(18):
            phase, counter, n, maximum, label = state()
            if not phases or phases[-1] != phase:
                phases.append(phase)
            if phase == "textures":
                assert counter.endswith(" / 17") and int(counter.split()[0]) + 1 == int(
                    n
                ), state()
            if phase != "terrain":
                assert maximum == "20" and 0 < int(n) <= 20, state()
            if phase == "ready" and label == "Repetir":
                assert label == "Repetir" and n == "20"
                break
            page.keyboard.press("Enter")
        assert phases == ["terrain", "textures", "station", "render", "ready"], phases
        print("OK · Avance manual con Intro y movimiento reducido.", phases, flush=True)
    else:
        assert state()[-1] == "Pausa", state()
        button.click()
        paused = state()
        assert paused[-1] == "Seguir", paused
        page.wait_for_timeout(450)
        assert state() == paused
        button.click()
        page.wait_for_function(
            "document.querySelector('#splash').dataset.phase==='ready' && document.getElementById('demoScrub').value===document.getElementById('demoScrub').max",
            timeout=60000,
        )
        assert state()[2:] == ["20", "20", "Repetir"], state()
        button.click()
        assert state()[0] in ("terrain", "textures") and state()[-1] == "Pausa", state()
        print("OK · Pausa, continuación y repetición.", flush=True)
    check_model(page)
    assert not errors, errors
    page.close()


with sync_playwright() as pw:
    config = {}
    if opt.motor == "chromium":
        chrome = shutil.which("google-chrome") or shutil.which("chromium")
        if chrome:
            config["executable_path"] = chrome
        config["args"] = ["--disable-gpu"]
    browser = getattr(pw, opt.motor).launch(headless=True, **config)
    try:
        check(browser, True)
        check(browser, False)
    finally:
        browser.close()
