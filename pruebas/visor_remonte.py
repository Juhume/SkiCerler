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
url = (Path(__file__).resolve().parents[1] / "Ver-remonte.html").as_uri()


def check_profiles(page):
    # El desplazamiento es del conjunto de la silla. El cambio de postura
    # pertenece a cada esquiador y solo es posible al final de la subida.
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
        frames = page.evaluate("""()=>{
          const get=id=>document.getElementById(id);
          const range=get('demoScrub'),seat=get('liftCar'),guard=get('liftGuard');
          const pose=el=>el.getAttribute('transform').match(/-?[\\d.]+/g).map(Number);
          return [0,3400,6880,6900,7648,8240,8830,Number(range.max)].map(ms=>{
            range.value=ms;
            range.dispatchEvent(new Event('input',{bubbles:true}));
            const boxes=[...get('liftPassengers').children].map(r=>r.getBoundingClientRect());
            const bodies=[...get('liftPassengers').children].map(r=>pose(r.querySelector('[data-bone=torso]')));
            const bounds=get('splash').getBoundingClientRect();
            const bottom=get('boot').getBoundingClientRect().top;
            return {phase:get('splash').dataset.phase,chair:pose(seat),guard:pose(guard)[0],bodies,
              visible:boxes.every(b=>b.width>1&&b.left>bounds.left-1&&b.right<bounds.right+1&&b.bottom<bottom)};
          });
        }""")
        assert all(frame["visible"] for frame in frames), (width, height, frames)
        assert frames[0]["chair"][1] > frames[1]["chair"][1] > frames[2]["chair"][1]
        assert frames[0]["chair"][0] < frames[1]["chair"][0] < frames[2]["chair"][0]
        assert frames[2]["phase"] != "ready" and frames[3]["phase"] == "ready"
        assert all(f["guard"] == 0 for f in frames[:4])
        assert frames[4]["guard"] == -80
        for rider in [0, 1]:
            seated = frames[0]["bodies"][rider]
            assert all(f["bodies"][rider] == seated for f in frames[:4])
            assert frames[4]["bodies"][rider][:2] == seated[:2]
            assert frames[6]["bodies"][rider][1] < seated[1] - 45
            assert frames[-1]["bodies"][rider][0] > seated[0] + 370
    print(
        "OK · Dos perfiles, llegada y salida en seis tamaños, de móvil a ultrapanorámico.",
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
    check_profiles(page)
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
