"""Comprueba que la ayuda se cambia en la pausa y se propone en la meta.

En Esquí libre y en Jornada cambia sin dejar de bajar. En contrarreloj pide
salir otra vez, porque cada ayuda tiene su tabla de marcas: marcarla y seguir no
toca la bajada. La meta propone la guía a quien falla muchas puertas sin ella.
Sin publicar ni abrir un puerto, con el motor de procesador:

  npm run build:web
  uv run --no-project --with playwright==1.66.1 python pruebas/ayuda.py
"""

import argparse
import shutil
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("dist", nargs="?", type=Path, default=Path("dist"))
parser.add_argument("--caso", choices=["race", "free", "day", "finish", "names"], help="sólo una parte")
opts = parser.parse_args()
root = opts.dist.resolve()
base = "https://cerler.test/"
READY = "window.cerler?.stage.classList.contains('ready') && document.getElementById('splash').hidden"
AMPRIU = 1290234898
GUIDED, FREE = '#dialog [data-difficulty="guia"]', '#dialog [data-difficulty="libre"]'
AGAIN = "#dialog .assistAgain"


class Visit:
    """Una página en Ampriu, sin la primera descarga de otra pista."""

    def __init__(self, browser, size=(1032, 600), lang="es-ES", phone=False):
        self.errors = []
        self.ctx = browser.new_context(
            viewport=dict(zip(("width", "height"), size)), locale=lang, has_touch=phone, is_mobile=phone
        )
        self.ctx.add_init_script(
            "for(const k of ['ordenador','girar','inicio'])localStorage.setItem('cerler.v1.'+k,'true')"
        )
        self.ctx.route("https://**/*", self.serve)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(120000)
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda m: self.errors.append(m.text[:180]) if m.type == "error" else None)
        self.page.goto(base, wait_until="domcontentloaded")
        self.page.wait_for_function(READY + " && cerler.view==='home'")
        self.page.evaluate("async id=>{await cerler.selectCourse(id)}", AMPRIU)
        # Cargar por procesador tarda; una hoja o un botón, no.
        self.page.set_default_timeout(25000)

    def serve(self, route):
        path = urlparse(route.request.url).path.lstrip("/") or "index.html"
        file = (root / path).resolve()
        if not route.request.url.startswith(base) or root not in file.parents or not file.is_file():
            self.errors.append("Petición imprevista " + route.request.url)
            return route.abort()
        route.fulfill(path=file)

    def get(self, expression):
        return self.page.evaluate("()=>{const a=cerler;return " + expression + "}")

    def act(self, orders):
        self.page.evaluate("()=>{const a=cerler;" + orders + "}")

    def click(self, selector):
        self.page.locator(selector).click()

    def ride(self, mode="guia", free=False, steps=240):
        """Sale y baja un poco, sin esperar al reloj."""
        self.act(
            f"a.dialog.hide();a.mode='{mode}';a.freeSki={str(free).lower()};a.surface='pista';a.play(true);a.count=-1;"
            f"for(let i=0;i<{steps};i++)a.run.step({{steer:0,brake:false,tuck:false,jump:false}});window.before=a.run"
        )

    def pause(self):
        self.act("a.action('pause')")
        assert self.get("a.dialog.opened") == "pause"

    def chosen(self):
        return self.page.evaluate(
            "[...document.querySelectorAll('#dialog [data-difficulty][aria-pressed=\"true\"]')].map(b=>b.dataset.difficulty)"
        )

    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()


def race(browser, size, phone):
    v = Visit(browser, size, phone=phone)
    v.ride()
    ticks = v.get("a.run.ticks")
    v.pause()
    assert v.chosen() == ["guia"]
    again = v.page.locator(AGAIN)
    assert not again.is_visible()
    v.click(FREE)
    # El botón aparece entero, aunque la hoja tenga que correrse.
    assert again.is_visible() and v.page.evaluate(
        "s=>{const b=document.querySelector(s).getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight+1}", AGAIN
    )
    assert v.chosen() == ["libre"] and v.get("a.mode") == "guia" and v.get("a.run.mode") == "guia"
    v.click(GUIDED)
    assert not again.is_visible()
    # Marcarla y seguir no cambia nada, y se dice.
    v.click(FREE)
    v.click("#dialog button.primary[data-action='resume']")
    assert v.get("a.run===window.before && a.run.ticks>=%d && a.mode==='guia' && a.run.mode==='guia'" % ticks)
    assert v.page.locator("#notice").inner_text() == "Sigues con guía"
    v.pause()
    assert v.chosen() == ["guia"] and not again.is_visible()
    # Reiniciar, desde cualquiera de los dos botones, sale con la elegida.
    v.click(FREE)
    v.click(AGAIN + " button")
    assert v.get("a.run!==window.before && a.run.mode==='libre' && a.mode==='libre' && a.run.ticks<30 && !a.dialog.opened")
    assert v.get("a.recordKey") == "ski6.ampriu.libre.pista"
    assert v.page.evaluate("JSON.parse(localStorage.getItem('cerler.v1.options')).mode") == "libre"
    v.pause()
    v.click(GUIDED)
    v.click("#dialog .pauseActions [data-action='restart']")
    assert v.get("a.run.mode==='guia' && a.mode==='guia'")
    # Salir con otra marcada la deja puesta para la siguiente.
    v.pause()
    v.click(FREE)
    v.click("#dialog .pauseActions [data-action='home']")
    assert v.get("a.view==='home' && a.mode==='libre'")
    assert v.page.locator("#modeName").inner_text() == "Sin ayudas"
    # Una práctica conserva la ayuda de su bajada.
    v.ride(steps=2400)
    v.act("a.finishedRun=a.run;a.play(true,a.run.entries[1]);a.action('pause')")
    assert v.chosen() == []
    v.close()
    return f"contrarreloj {size[0]}×{size[1]}"


def free(browser):
    v = Visit(browser)
    v.ride(free=True)
    v.pause()
    v.act("Object.assign(a.run.turns,{best:7,total:9,current:3})")
    spot = v.get("[a.run.x,a.run.z,a.run.speed,a.run.clock]")
    v.click(FREE)
    assert v.page.locator(AGAIN).count() == 0
    # La misma bajada, en el mismo sitio, con otra serie. La de antes se guarda.
    assert v.get("a.run===window.before && a.run.mode==='libre' && a.mode==='libre'")
    assert v.get("[a.run.x,a.run.z,a.run.speed,a.run.clock]") == spot
    assert v.get("[a.run.turns.best,a.run.turns.current,a.run.turns.total]") == [0, 0, 9]
    assert v.get("[a.seriesFor('virajes.ampriu.guia.pista'),a.bestSeries,a.challenge.previous]") == [7, 0, 0]
    # Pulsar la que ya está no reinicia la cuenta.
    v.act("a.run.turns.best=2")
    v.click(FREE)
    assert v.get("a.run.turns.best") == 2
    v.click(GUIDED)
    assert v.get("[a.run.mode,a.challenge.previous,a.seriesFor('virajes.ampriu.libre.pista')]") == ["guia", 7, 2]
    v.click("#dialog button.primary[data-action='resume']")
    v.act("for(let i=0;i<600;i++)a.run.step({steer:0,brake:false,tuck:false,jump:false})")
    assert v.get("a.run===window.before && Number.isFinite(a.run.speed) && a.run.d") > 20
    v.close()
    return "Esquí libre"


def day(browser):
    v = Visit(browser)
    # De la base sólo se sale en remonte: las bajadas están arriba.
    v.act("a.mode='guia';a.action('day');a.day.fresh('molino');a.action('dayGo');a.action('chairEnd')")
    v.page.evaluate("async()=>{const d=cerler.day;d.select(d.options.find(r=>!r.lift));await d.go()}")
    v.page.set_default_timeout(25000)
    bend = "a.count=-1;for(let i=0;i<360;i++)a.run.step({steer:0,brake:false,tuck:false,jump:false});"
    v.act(bend + "window.before=a.run;a.action('pause');a.run.turns.best=4")
    v.click(FREE)
    assert v.page.locator(AGAIN).count() == 0
    # Jornada lleva una sola serie para todo el día.
    assert v.get("a.run===window.before && a.run.mode==='libre' && a.mode==='libre' && a.run.turns.best") == 4
    v.click("#dialog button.primary[data-action='resume']")
    d = v.get("a.run.d")
    v.act(bend)
    assert v.get("a.run===window.before && a.run.d") > d
    v.close()
    return "Jornada"


# Una meta de verdad con las puertas falladas que se piden.
FINISH = """([mode, missed, clean]) => {
  const a = cerler;
  a.dialog.hide();
  Object.assign(a, { mode, freeSki: false, surface: 'pista' });
  a.play(true);
  a.count = -1;
  for (let i = 0; i < 120 * 90 && !a.run.completed; i++)
    a.run.step({ steer: 0, brake: false, tuck: true, jump: false });
  if (a.dialog.opened !== 'finish') throw Error('Sin resultado');
  a.run.outcomes.forEach((gate, i) => Object.assign(gate, { ok: i >= missed, gap: 9 }));
  a.splitReport.goal.gate = 0;
  a.previous = clean ? { ...a.last, penalty: 0, recovered: 0 } : null;
  a.dialog.show('finish');
  return document.querySelector('#splitGoal b')?.textContent;
}"""


def finish(browser):
    v = Visit(browser)
    ask = lambda *case: v.page.evaluate(FINISH, case)
    assert ask("libre", 2, False) == "¿Pruebas con guía?"
    # Una sola puerta se practica. Con guía o con una bajada limpia, también.
    for case in (("libre", 1, False), ("guia", 3, False), ("libre", 3, True)):
        assert ask(*case).startswith("Puerta "), case
    ask("libre", 3, False)
    v.click('#splitGoal [data-action="nextStep"]')
    v.page.wait_for_function("cerler.view==='race' && !cerler.dialog.opened")
    assert v.get("a.mode==='guia' && a.run.mode==='guia' && !a.run.completed && a.course.def.slug") == "ampriu"
    v.close()
    return "propuesta de la meta"


# El orden es el de las flechas de la portada.
MEANINGS = ["", "", "", "Storms", "Marmots", "Bonebreaker"]


def names(browser, lang, size):
    """En inglés la portada dice qué significa el nombre. En español sobra."""
    v = Visit(browser, size, lang)
    line = v.page.locator("#courseMeaning")
    seen = []
    for _ in MEANINGS:
        seen.append(line.text_content() if line.is_visible() else "")
        if seen[-1]:
            # Cabe entre el título y las cifras sin tocarlos.
            title, text, facts = (
                v.page.locator(s).bounding_box() for s in ("#courseTitle", "#courseMeaning", ".pisteFacts")
            )
            assert title["y"] + title["height"] <= text["y"] + 1, (title, text)
            assert text["y"] + text["height"] <= facts["y"], (text, facts)
        slug = v.get("a.course.def.slug")
        v.act("a.action('nextCourse')")
        v.page.wait_for_function("slug=>cerler.course.def.slug!==slug", arg=slug)
    assert seen == (MEANINGS if lang.startswith("en") else [""] * 6), seen
    v.close()
    return f"nombres en {lang} {size[0]}×{size[1]}"


def work(job):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            executable_path=shutil.which("google-chrome") or shutil.which("chromium"),
            args=["--disable-dev-shm-usage", "--disable-gpu", "--disable-webgl"],
        )
        try:
            print("Ayuda ·", job[0](browser, *job[1:]), flush=True)
        except Exception as error:
            print("FALLA ·", job[0].__name__, job[1:], repr(error), flush=True)
            traceback.print_exc()
            return False
        finally:
            browser.close()
    return True


JOBS = [
    (race, (1032, 600), False),
    (race, (390, 660), True),
    (free,),
    (day,),
    (finish,),
    (names, "en-US", (390, 660)),
    (names, "en-US", (667, 320)),
    (names, "es-ES", (1032, 600)),
]
with ThreadPoolExecutor(3) as pool:
    done = list(pool.map(work, [job for job in JOBS if opts.caso in (None, job[0].__name__)]))
assert all(done), "Hay pruebas de la ayuda sin pasar"
