"""Una jornada conectada en un contexto temporal, desde archivo local o la web.

Las llegadas largas avanzan pasos de la misma simulación, sin cambiar x, z, d,
la nieve ni el reloj. Con --medir se usa un ensayo distinto a velocidad real.
"""

import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

if __package__:
    from .contrarrelojes import contrarrelojes
    from .frecuencias import capture
else:
    from contrarrelojes import contrarrelojes
    from frecuencias import capture

ROOT = Path(__file__).resolve().parents[1]
PISTAS = contrarrelojes()
parser = argparse.ArgumentParser()
parser.add_argument("--nvidia", action="store_true")
parser.add_argument(
    "--motor", choices=["chromium", "firefox", "webkit"], default="chromium"
)
parser.add_argument("--movil", action="store_true")
parser.add_argument("--ligero", action="store_true")
parser.add_argument("--url")
parser.add_argument("--completa", action="store_true")
parser.add_argument(
    "--incidencias",
    action="store_true",
    help="Interrupción de carga, reintento sin Worker y guardado no disponible",
)
parser.add_argument("--capturas", type=Path)
parser.add_argument(
    "--cambio-malla",
    type=Path,
    help="Guarda los pasos de un cambio de calidad forzado en Robellons",
)
parser.add_argument(
    "--medir",
    type=Path,
    help="Descensos completos a tiempo real, con los intervalos entre imágenes en JSON",
)
parser.add_argument(
    "--frecuencias",
    action="store_true",
    help="Con --medir, registrar también CPU y, con --nvidia, GPU en Linux",
)
parser.add_argument("--pantalla", nargs=2, type=int)
opt = parser.parse_args()
if opt.cambio_malla and (opt.incidencias or opt.medir):
    parser.error(
        "El cambio de malla se comprueba por separado de las pruebas de incidencias y cadencia"
    )
if opt.incidencias and (opt.ligero or opt.medir):
    parser.error(
        "--incidencias comprueba la descarga independiente de la nieve de Jornada"
    )
if opt.frecuencias and not opt.medir:
    parser.error("--frecuencias requiere --medir")
url = (
    opt.url or (ROOT / ("Cerler-ligero.html" if opt.ligero else "index.html")).as_uri()
)


def say(*s):
    print(*s, flush=True)


def launch(pw):
    engine = getattr(pw, opt.motor)
    env = dict(os.environ)
    config = {}
    if opt.motor == "chromium":
        chrome = os.environ.get("CERLER_BROWSER") or next(
            (
                x
                for x in ("/usr/bin/google-chrome", "/usr/bin/chromium")
                if Path(x).exists()
            ),
            None,
        )
        flags = ["--no-sandbox", "--disable-dev-shm-usage"]
        if opt.nvidia:
            flags += ["--use-gl=angle", "--use-angle=gl"]
            env.update(
                __NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia"
            )
        else:
            flags += ["--disable-gpu", "--disable-webgl"]
        config = {"args": flags, "executable_path": chrome}
    return engine.launch(headless=True, env=env, **config)


def click(css):
    item = page.locator(css).first
    if opt.movil:
        item.tap()
    else:
        item.click()


def wait(expr):
    page.wait_for_function(
        "() => {const a=window.cerler;return a&&(" + expr + ")}", timeout=95000
    )


def state(expr):
    return page.evaluate("() => {const a=window.cerler;return " + expr + "}")


def shot(name):
    if opt.capturas:
        opt.capturas.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(opt.capturas / (name + ".png")), timeout=60000)


def ready():
    if opt.url:
        # La portada HTTP aplaza el relieve hasta elegir destino. Preparar
        # la misma malla de 4 m que en disco antes del tramo cronometrado.
        wait("a.view==='home' && a.stage.classList.contains('ready')")
        page.evaluate("window.cerler.requestTerrain?.()")
    wait(
        "a.view==='home' && a.stage.classList.contains('ready') && (a.full||a.data.mini)"
    )
    say("Navegador", state('[a.render.mode,a.w,a.h,a.gpuName||"",a.touch]'))
    if opt.nvidia:
        assert state("a.render.gpu!==undefined&&/NVIDIA/.test(a.gpuName)")
    assert state(
        """a.data.mini || !performance.getEntriesByType('resource').some(r =>
           ['jornada.js','jornada.bin'].includes(new URL(r.name).pathname.split('/').pop()))"""
    )


def hub(stop):
    wait("a.view==='day' && !a.day.ride && a.day.log.stop===" + json.dumps(stop))
    assert state("!a.dialog.opened&&!a.dem.snow&&!a.day.pending")
    assert state(
        """document.querySelector('#modes [aria-pressed="true"]').id==='dayBtn'"""
    )
    assert state("a.day.series.hidden")
    assert state(
        "a.day.options.length>0&&a.day.options.every(r=>r.from===a.day.log.stop)"
    )
    assert state("!a.render.gpu||!a.render.gpu.getContext().getError()")
    assert not errors, errors
    seen.add(stop)
    shot("base-" + stop)


def travel(key, stop, *, fork=None, exercise=False, auto=False):
    n = state("a.day.log.entries.length")
    before = state(
        "[a.day.log.meters,a.day.log.drop,a.day.log.seconds,a.day.log.lifts]"
    )
    click('[data-route="' + key + '"]')
    wait("a.day.selected.key===" + json.dumps(key))
    click("#dayGo")
    expected = key
    if key.startswith("lift-"):
        wait("a.day.ride && a.state.chair?.id===a.day.selected.id&&a.day.time>0")
        assert state("a.day.ride.line.data.id===a.day.selected.id")
        if exercise:
            click("#chairSound")
            wait(
                "a.audio.enabled && a.audio.lift===a.day.ride.line && a.audio.wind.v.gain.value>0.0001"
            )
            click("#chairPause")
            paused = state("a.day.time")
            click("#chairCamera")
            click("#chairSpeed")
            page.wait_for_timeout(160)
            assert state("a.day.paused&&a.state.chair.eyes&&a.day.rate===4")
            assert state("a.day.time") == paused
            wait("a.audio.layers.every(l=>l.v.gain.value<0.0005)")
            shot("a-bordo")
            click("#chairPause")
            wait("a.day.time>" + str(paused))
            wait("a.audio.wind.v.gain.value>0.001")
            page.keyboard.press("m")
            assert state("!a.audio.enabled")
            assert (
                page.locator("#chairSound").get_attribute("aria-label")
                == "Activar sonido"
            )
        if auto:
            # Último segundo del cable para cubrir también la llegada automática.
            page.evaluate("cerler.day.time=cerler.day.ride.duration-0.6")
        else:
            click("#chairEnd")
    else:
        wait("a.view==='race'&&a.run?.clock>0&&a.sports.run")
        assert state("a.run.course.route.key") == key
        assert state(
            "a.run.freeSki&&a.run.history.length===0&&a.state.company===a.party&&a.state.guide===0"
        )
        if exercise:
            page.keyboard.press("p")
            wait("a.dialog.opened==='pause'")
            clock = state("a.run.clock")
            click('#dialog [data-action="photo"]')
            wait("a.photo.active")
            page.keyboard.press("Escape")
            wait("a.dialog.opened==='pause'")
            assert state("a.run.clock") == clock
            click('#dialog [data-action="resume"]')
            wait("!a.dialog.opened")
            if key == "mirador":
                # Mantener cada giro medio segundo y soltar otro medio.
                # La duración se mide en pasos, independiente de la máquina.
                total = page.evaluate("""() => {
                  const s=cerler.run;
                  while(s.clock<3)s.step();
                  for (const steer of [-1,1,-1,1,-1,1]) {
                    for(let i=0;i<60;i++)s.step({steer});
                    for(let i=0;i<60;i++)s.step();
                  }
                  return [s.turns.current,s.turns.total,s.turns.next];
                }""")
                assert total == [6, 6, -1], total
                wait(
                    "!a.day.series.hidden && a.day.series.textContent.includes('6 seguidos')"
                )
                assert state("a.day.series.textContent.includes('izquierda')")
                shot("virajes")
        if fork:
            # La elección se hace por el control real durante la aproximación.
            # Con 75 salidas puede haber otros cruces antes. Seguir de frente
            # hasta el que lleva a la pista pedida.
            page.evaluate(
                """key => {const a=cerler,s=a.run;
              const here=()=>s.approaching&&s.fork.choices.some(c=>c.route.key===key);
              while (!here() && !s.completed && s.clock<300) s.step();
              window.beforeSwitch={tracks:a.sports.tracks,snow:a.dem.snow,run:s,party:a.party};
            }""",
                fork,
            )
            wait("a.run.approaching&&!document.querySelector('#fork').hidden")
            side = state(
                "a.run.fork.choices.findIndex(c=>c.route.key==="
                + json.dumps(fork)
                + ")"
            )
            assert side >= 0
            shot("cruce-" + key)
            if opt.movil:
                click(f'[data-turn="{side}"]')
            else:
                page.keyboard.press("q" if side == 0 else "e")
            assert state("a.run.choice") == side
            page.evaluate("""() => {const a=cerler,s=a.run,initial=s.course;
              while (s.course===initial && !s.completed && s.clock<300) s.step();
            }""")
            wait("a.course.route?.key===" + json.dumps(fork))
            assert state(
                "a.sports.tracks===beforeSwitch.tracks&&a.dem.snow===beforeSwitch.snow&&a.run===beforeSwitch.run&&a.party===beforeSwitch.party"
            )
            page.evaluate("delete window.beforeSwitch")
            expected = fork
        # Se dibuja un fotograma al otro lado de la ventana móvil y otro
        # cerca de la estación. El resto de los pasos usa el mismo integrador.
        if key in ("perdiz", "basibe-azul", "barranco-oeste"):
            for f in (0.45, 0.84):
                page.evaluate(
                    """fraction=>{const s=cerler.run;
                while(s.d<s.course.length*fraction&&!s.completed&&s.clock<400)s.step()}""",
                    f,
                )
                wait("a.sports.run.d>=a.run.course.length*" + str(f - 0.025))
                assert state("!a.render.gpu||!a.render.gpu.getContext().getError()")
        result = page.evaluate("""()=>{const s=cerler.run;
          while(!s.completed && s.clock<450 && s.recovered<3)s.step();
          return [s.completed,s.recovered,s.meters,s.course.route.key,s.drop,s.clock];
        }""")
        assert result[0:2] == [True, 0] and result[3] == expected, (key, result)
    hub(stop)
    assert state("a.day.log.entries.length") == n + 1
    assert state("a.day.log.last.key") == expected
    after = state("[a.day.log.meters,a.day.log.drop,a.day.log.seconds,a.day.log.lifts]")
    if key.startswith("lift-"):
        assert after[:3] == before[:3] and after[3] == before[3] + 1
    else:
        assert abs(after[0] - before[0] - result[2]) < 0.00001
        assert after[1] > before[1] and after[2] > before[2] and after[3] == before[3]
    assert state(
        'JSON.stringify(a.day.log.data())===localStorage.getItem("cerler.v1.jornada")'
    )
    say(n + 1, expected, "→", stop, round(after[0]), "m", round(after[1]), "m↓")


def profiles():
    """Cambiar de pista conserva el foco, la geometría y los puntos del perfil."""
    first = state("a.course.def.slug")
    seen_tracks = set()
    for _ in PISTAS:
        slug = state("a.course.def.slug")
        seen_tracks.add(slug)
        assert page.locator("#landing").get_attribute("data-course") == slug
        assert state(
            "a.course.def.skill===document.querySelector('#courseSkill').textContent"
        )
        section = page.locator("#homeDistance")
        folded = page.locator("#profileBtn").is_visible()
        if folded:
            click("#profileBtn")
            assert section.is_visible()
        if section.is_visible():
            section.focus()
            for key, end in [("Home", 0), ("End", -1)]:
                page.keyboard.press(key)
                assert state(f"""(()=>{{
                   const p=a.homeProfile.point;
                   const [x,z]=a.course.path.at({end});
                   return Math.hypot(p.x-x,p.z-z)<0.02;
                }})()""")
            area = section.bounding_box()
            x = area["x"] + area["width"] * 0.4
            y = area["y"] + area["height"] / 2
            if opt.movil:
                page.touchscreen.tap(x, y)
            else:
                page.mouse.move(x, y)
                assert page.locator("#homeSample").is_visible()
            assert state(
                "Math.abs(a.homeProfile.slider.value / a.homeProfile.section.length - 0.4)<0.015"
            )
            shot("perfil-" + slug)
        if folded:
            click("#profileBtn")
            assert (
                not section.is_visible()
                and not page.locator("#homeSample").is_visible()
            )
        button = page.locator("#nextCourse")
        button.focus()
        page.keyboard.press("Enter")
        assert state("document.activeElement.id==='nextCourse'")
        # La distribución HTTP trae por separado las cotas del siguiente
        # descenso. El foco debe seguir en la flecha al terminar la petición.
        wait("!a.selection")
        assert state("document.activeElement.id==='nextCourse'")
        assert state("a.course.def.slug") != slug
    assert seen_tracks == {slug for slug, _ in PISTAS}
    assert state("a.course.def.slug") == first
    click("#prevCourse")
    wait("!a.selection")
    assert state("a.course.def.slug") != first
    click("#nextCourse")
    wait("!a.selection")
    assert state("a.course.def.slug") == first
    click("#coursesBtn")
    assert page.locator("#dialog .courseProfile polyline").count() == len(PISTAS)
    page.keyboard.press("Escape")
    wait("!a.dialog.opened")


def cover(saved=False):
    """El estado de la jornada se entiende también sin pasar el ratón."""
    active = page.locator('#modes [aria-pressed="true"]')
    assert active.count() == 1 and active.get_attribute("id") == "descentBtn"
    assert page.locator("#dayDetail").is_visible()
    assert "76 itinerarios y 9 remontes" in page.locator("#dayDetail").inner_text()
    assert page.locator("#dayBtn .resumeDay").is_visible() == saved
    assert page.locator("#dayBtn").get_attribute("aria-keyshortcuts") == "J"
    shot("inicio-guardado" if saved else "inicio")
    if not saved and page.locator("#nextCourse").is_visible():
        profiles()
    if saved or not opt.movil:
        return
    initial = page.viewport_size
    if initial["height"] > 515 and initial["width"] <= 405:
        for selector in ("#dayBtn", "#coursesBtn"):
            assert page.locator(selector).bounding_box()["height"] >= 44
    page.set_viewport_size({"width": 568, "height": 320})
    wait("a.w===568 && a.h===320")
    for opener, selector, count, label in [
        ("#coursesBtn", "#dialog .courseOption", len(PISTAS), "pistas-horizontal"),
        ("#tune", '#dialog [data-action="play"]', 1, "ajustes-horizontal"),
    ]:
        click(opener)
        controls = page.locator(selector)
        controls.first.wait_for()
        assert controls.count() == count
        wait("""document.fonts.status==='loaded'""")
        assert controls.evaluate_all("""buttons=>buttons.every(b=>{
          const r=b.getBoundingClientRect();
          return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth &&
            b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        })"""), label
        shot(label)
        page.keyboard.press("Escape")
        wait("!a.dialog.opened")
    page.set_viewport_size(initial)
    wait(f"a.w==={initial['width']} && a.h==={initial['height']}")


def journey():
    cover()
    original = state("[a.course.def.id,a.freeSki,a.mode,a.surface]")
    click("#dayBtn")
    hub("molino")
    click('[data-base="ampriu"]')
    hub("ampriu")
    click('[data-base="molino"]')
    page.evaluate("""()=>{
      const proto=CanvasRenderingContext2D.prototype;
      window.labelsOnMap=[];
      window.printLabel=proto.fillText;
      proto.fillText=function(text,...args){
        if(this.canvas.id==='dayWide')labelsOnMap.push(text);
        return printLabel.call(this,text,...args);
      };
    }""")
    click("#dayMap")
    wait("a.dialog.opened==='dayMap'")
    assert state(
        "Object.values(a.day.network.stops).every(name=>window.labelsOnMap.includes(name))"
    )
    page.evaluate(
        "CanvasRenderingContext2D.prototype.fillText=window.printLabel;delete window.printLabel;delete window.labelsOnMap"
    )
    shot("plano")
    click("#dayZoom")
    assert state("""(()=>{const p=document.querySelector('#dayWindow');
      return p.scrollWidth>p.clientWidth && p.scrollHeight>p.clientHeight && p.scrollTop<p.clientHeight;
    })()""")
    shot("lupa")
    # El plano se puede mover con ratón tras acercar y recupera su escala.
    if not opt.movil:
        room = page.locator("#dayWindow").bounding_box()
        x, y = room["x"] + room["width"] * 0.68, room["y"] + room["height"] * 0.52
        left = state("document.querySelector('#dayWindow').scrollLeft")
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x - 56, y - 15, steps=4)
        page.mouse.up()
        assert state("document.querySelector('#dayWindow').scrollLeft") > left + 40
    click("#dayZoom")
    assert state("!document.querySelector('#dayWindow').classList.contains('zoom')")
    page.keyboard.press("Escape")
    click("#daySettings")
    click('#dialog [data-toggle="turns"]')
    assert state("!a.showTurns")
    click('#dialog [data-toggle="turns"]')
    assert state("a.showTurns")
    click('#dialog [data-difficulty="libre"]')
    assert state("a.mode==='libre'")
    click('#dialog [data-difficulty="guia"]')
    click("#dialog .primary")
    travel("lift-19138503", "mirador", exercise=True)
    travel("mirador", "cota", exercise=True)
    click("#dayMap")
    click("#wayHome summary")
    assert page.locator("#wayHome li b").all_text_contents() == [
        "Fontanals",
        "Camino Les Pllanes",
        "Les Pllanes",
    ]
    wait("document.querySelector('#dayLegend span').textContent==='Vuelta'")
    assert state(
        "document.querySelector('#dayWide').getAttribute('aria-label').includes('El Molino')"
    )
    shot("vuelta")
    click('[data-action="dayGuide"]')
    assert state("a.day.log.homeward && a.day.selected.key==='fontanals'")
    checkpoint = state("a.day.log.data()")
    assert state("a.day.log.bestTurns===6 && a.day.log.turns===6 && a.day.goal===7")
    click("#dayLog")
    assert page.locator("#dayTechnique b").all_text_contents() == ["6", "6", "7"]
    assert page.locator("#dayZones li.visited").count() == 3
    shot("resumen")
    click('#dialog [data-action="dayCard"]')
    wait('a.dialog.opened==="dayCard"')
    shot("postal-mirador")
    if opt.movil:
        initial = page.viewport_size
        page.set_viewport_size({"width": 568, "height": 320})
        wait("a.w===568 && a.h===320")
        assert page.locator("#dialog").evaluate("""dialog =>
            dialog.scrollHeight <= dialog.clientHeight + 1 &&
            dialog.scrollWidth <= dialog.clientWidth + 1 &&
            [...dialog.querySelectorAll('button, canvas')].every(node=>{
                const r=node.getBoundingClientRect();
                return r.top >= 0 && r.bottom <= innerHeight && r.left>=0 && r.right<=innerWidth &&
                  node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
            })""")
        shot("postal-horizontal")
        page.set_viewport_size(initial)
        wait(f"a.w==={initial['width']} && a.h==={initial['height']}")
    page.keyboard.press("Escape")
    assert state('a.dialog.opened==="dayLog"')
    click('#dialog [data-action="home"]')
    wait('a.view==="home"')
    assert state("[a.course.def.id,a.freeSki,a.mode,a.surface]") == original
    page.reload(wait_until="domcontentloaded", timeout=115000)
    ready()
    cover(saved=True)
    page.keyboard.press("j")
    hub("cota")
    assert state("a.day.log.data()") == checkpoint
    assert state("a.day.goal===7 && a.day.log.turns===6")
    assert state("a.day.log.homeward && a.day.selected.key==='fontanals'")
    # Apartarse de la sugerencia y comprobar que la vuelta se recalcula.
    travel("lift-19138392", "cogulla", auto=True)
    assert state(
        "a.day.log.homeward && a.day.selected===a.day.returnTrip[0] && a.day.selected.from==='cogulla'"
    )
    click("#dayMap")
    click("#wayHome summary")
    click('[data-action="dayGuide"]')
    assert state("!a.day.log.homeward")
    travel("cogulla", "cota")
    if opt.completa:
        travel("fontanals", "robellons", fork="robellons")
        travel("lift-19138365", "cota")
        travel("ardillas", "rincon")
        travel("lift-27153584", "cielo")
        travel("farnuserals", "cota")
        travel("lift-19138537", "sarrau")
        travel("sarrau", "collado")
        travel("ampriu", "gallinero", fork="gallinero")
        travel("lift-19200708", "pico")
        travel("perdiz", "ampriu")
        travel("lift-19138545", "basibe")
        travel("basibe-azul", "castanesa", fork="basibe-nou")
        travel("lift-991503599", "alto")
        travel("alto-azul", "ampriu")
        travel("lift-24307927", "collado")
        travel("barranco-oeste", "cota")
        assert state("a.day.log.lifts") == 9
        assert len(seen) == 15, seen
    click("#dayMap")
    click("#wayHome summary")
    click('[data-action="dayGuide"]')
    travel("fontanals", "robellons", fork="robellons")
    assert state("a.day.log.homeward && a.day.selected.key==='camino'")
    travel("camino", "rincon")
    assert state("a.day.log.homeward && a.day.selected.key==='pllanes'")
    travel("pllanes", "molino")
    assert state("!a.day.log.homeward && !a.day.returnTrip.length")
    click("#dayLog")
    shot("resumen-final")
    if opt.completa:
        click("#dayZones summary")
        assert page.locator("#dayZones li.visited").count() == 15
        shot("zonas")
        click('#dialog [data-action="dayCard"]')
        shot("postal")
        with page.expect_download(timeout=16000) as writing:
            click('#dialog [data-action="dayDownload"]')
        png = writing.value
        assert png.suggested_filename == "Cerler-Mi-jornada.png"
        with png.path().open("rb") as f:
            start = f.read(24)
        assert start[:8] == bytes.fromhex("89504e470d0a1a0a")
        assert int.from_bytes(start[16:20], "big") == 1600
        assert int.from_bytes(start[20:24], "big") == 1000
        if opt.capturas:
            png.save_as(opt.capturas / png.suggested_filename)
        click('#dialog [data-action="dayLog"]')
        assert state('a.dialog.opened==="dayLog"')
    say(
        "Final",
        state(
            "[a.day.log.lifts,a.day.log.descents,a.day.log.meters,a.day.log.drop,a.day.log.maxSpeed]"
        ),
    )
    click('#dialog [data-action="dayConfirm"]')
    page.keyboard.press("Escape")
    assert state("a.day.log.entries.length>0")
    click("#dayLog")
    click('#dialog [data-action="dayConfirm"]')
    click('#dialog [data-action="dayFresh"]')
    hub("molino")
    assert state("!a.day.log.entries.length && !a.day.log.drop && !a.day.log.meters")
    assert state("!a.day.log.turns && !a.day.log.bestTurns && a.day.goal===3")
    click("#dayLog")
    assert page.locator("#dayZones li.visited").count() == 1
    assert page.locator('#dialog [data-action="dayCard"]').count() == 0
    page.keyboard.press("Escape")
    click("#exploreBtn")
    wait("a.view==='explore'&&!a.day.active")
    click("#descentBtn")
    click("#playBtn")
    wait('a.view==="race"&&a.run?.clock>0')
    assert state("!a.run.freeSki&&a.run.course.gates.length>0&&a.state.guide===1")
    assert state("a.day.series.hidden")
    # El apoyo de cada esquí solo se muestra si se pide en los ajustes.
    assert state("a.pressure.length===2 && !a.technique && document.getElementById('balance').hidden")
    page.keyboard.press("p")
    click('#dialog [data-action="home"]')
    click("#dayBtn")
    hub("molino")
    click('#bar [data-action="records"]')
    click('#dialog [data-action="compete"]')
    wait('a.view==="race"&&a.run?.clock>0')
    assert state("!a.day.active && !a.run.freeSki && !a.course.route")
    assert not errors, errors


def interruptions():
    # Perfil temporal. Simular una desconexión que acaba después de abandonar
    # la salida y otra mientras el usuario espera. Después se descarga la
    # superficie real y se hacen los mismos pasos sin el trabajador.
    page.evaluate("""() => {
      const d=cerler.day.depot;
      window.fetchSnow=d.download;
      d.code=null;
      d.download=()=>new Promise((resolve,reject)=>{window.offline=reject});
    }""")
    click("#dayBtn")
    hub("molino")
    travel("lift-19138503", "mirador")
    click("#dayGo")
    wait("a.day.pending&&window.offline")
    click("#descentBtn")
    page.evaluate("window.offline(Error('sin red'))")
    wait("!a.day.active && !a.day.depot.loading")
    assert not errors, errors
    page.keyboard.press("j")
    hub("mirador")
    click("#dayGo")
    wait("!!(a.day.pending&&a.day.depot.loading)")
    page.evaluate("window.offline(Error('sin red'))")
    wait(
        "!a.day.pending&&document.getElementById('dayGo').textContent.includes('Reintentar')"
    )
    assert state("a.day.log.lifts===1&&!a.day.log.meters")
    # La expresión de asignación devuelve una función. Encapsularla para
    # que Playwright no intente llamarla sin el contexto del depósito.
    page.evaluate("() => { cerler.day.depot.download=window.fetchSnow }")
    click("#dayGo")
    wait("a.run?.clock>0")
    assert state("!a.day.depot.worker")
    page.keyboard.press("p")
    click('#dialog [data-action="dayReturn"]')
    hub("mirador")
    assert state("!a.day.log.meters&&!a.day.log.descents")
    page.keyboard.press("Enter")
    wait("a.run?.clock>0")
    page.evaluate("""()=>{
      Storage.prototype.setItem=()=>{throw new Error('sin espacio')};
      const s=cerler.run;
      while(!s.completed && s.clock<60)s.step();
    }""")
    hub("cota")
    assert state(
        "a.day.log.descents===1&&document.getElementById('notice').textContent.includes('ventana')"
    )
    assert not errors, errors
    say(
        "OK · Cancelación, reintento sin Worker, vuelta al punto de partida y almacenamiento no disponible"
    )


def mesh_switch():
    assert state("!!a.render.gpu && a.render.budget?.level===0"), (
        "Se necesita WebGL en Auto de escritorio"
    )
    # Este ensayo sintético exige que la malla de partida sea la de Alta.
    # El piloto de rendimiento mide por separado la adaptación automática.
    page.evaluate("""() => {
      const r = cerler.render;
      r.budget.begin();
      r.budget.starting = false;
      r.budget.level = 0;
      r.tune = () => {};
    }""")
    click("#dayBtn")
    hub("molino")
    travel("lift-19138503", "mirador")
    travel("mirador", "cota")
    click('[data-route="fontanals"]')
    click("#dayGo")
    wait("a.view==='race' && a.run?.clock>0")
    page.evaluate("""()=>{
      const a=window.cerler,s=a.run;
      while(!s.approaching && s.clock<60)s.step();
      s.choose(s.fork.choices.findIndex(c=>c.route.key==='robellons'));
      while(s.d<346 && s.clock<120)s.step();
      a.resetCamera=true;
    }""")
    wait("a.run.d>=360")
    assert state("a.course.route.key==='robellons' && a.render.budget.level===0")
    rows = page.evaluate((ROOT / "pruebas/cambio_malla.js").read_text())
    opt.cambio_malla.parent.mkdir(parents=True, exist_ok=True)
    opt.cambio_malla.write_text(json.dumps(rows, indent=2))
    for start, end, cells in ((3, 120, 16), (120, len(rows), 32)):
        part = rows[start:end]
        first = next(r for r in part if r["cell"] == cells)
        assert all(r["cell"] == cells for r in part if r["i"] >= first["i"])
        say(
            "Cambio",
            part[0]["quality"],
            "en",
            round(part[0]["d"], 1),
            "m · preparación en",
            first["i"] - start,
            "imágenes · máximo",
            max(r["generated"] for r in part),
            "bloques y",
            round(max(r["js"] for r in part), 1),
            "ms de JS",
        )
    assert state("!a.run.recovered && !a.render.gpu.getContext().getError()")
    assert not errors, errors


def measure():
    # Mismos contadores y cálculo de la velocidad que en la contrarreloj.
    # No se avanzan pasos, relojes ni posiciones desde la prueba.
    instrument = (ROOT / "pruebas" / "medicion.js").read_text()
    opt.medir.mkdir(exist_ok=True, parents=True)

    def ski(key, stop, divert=None):
        click(f'[data-route="{key}"]')
        page.evaluate(instrument)
        click("#dayGo")
        wait("a.view==='race'&&a.run?.clock>0")
        if divert:
            wait("a.run?.approaching")
            side = state(
                "a.run.fork.choices.findIndex(c=>c.route.key==="
                + json.dumps(divert)
                + ")"
            )
            assert side >= 0
            click(f'[data-turn="{side}"]')
        page.wait_for_function(
            "()=>cerler.view==='day'||window.cerler?.dialog.opened",
            timeout=300000,
            polling=200,
        )
        result = page.evaluate("window.endMeasurement()")
        hub(stop)
        name = divert or key
        entry = state("a.day.log.entries.at(-1)")
        assert entry["key"] == name
        result.update(browser=browser.version, course=name, start=key, entry=entry)
        (opt.medir / (name + ".json")).write_text(json.dumps(result, indent=2))
        m = result["descent"]
        say(
            name,
            m["fps"],
            "FPS · P95",
            m["p95"],
            "ms · P99",
            m["p99"],
            "ms · >50 ms",
            m["over50"],
            "· duración",
            round(m["elapsed"] / 1000, 1),
            "s",
        )
        assert result["recoveries"] == 0 and m["speedErrorMax"] <= 0.501
        assert m["browser"] and m["browser"]["seconds"] > 10
        assert not errors, errors

    click("#dayBtn")
    hub("molino")
    travel("lift-19138503", "mirador")
    ski("mirador", "cota")
    if opt.completa:
        travel("lift-19138392", "cogulla")
        ski("cogulla", "cota")
    ski("fontanals", "robellons", "robellons")
    if opt.completa:
        ski("camino", "rincon")
        ski("pllanes", "molino")
    say("OK · Bajadas completas a tiempo real")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = launch(pw)
        w, h = opt.pantalla or ((390, 812) if opt.movil else (1280, 800))
        page = browser.new_page(viewport={"width": w, "height": h}, has_touch=opt.movil)
        page.set_default_timeout(65000)
        errors = []
        seen = set()
        page.on(
            "pageerror",
            lambda e: (
                (errors.append(str(e)), say("ERROR", (e.stack or str(e))[:540]))
                if len(errors) < 3
                else None
            ),
        )
        page.on(
            "request",
            lambda r: (
                errors.append(r.url)
                if urlparse(r.url).scheme in {"http", "https"}
                and urlparse(r.url).netloc != urlparse(url).netloc
                else None
            ),
        )
        page.goto(url, wait_until="domcontentloaded", timeout=115000)
        try:
            ready()
            if opt.incidencias:
                interruptions()
            elif opt.cambio_malla:
                mesh_switch()
            elif opt.medir:
                with capture(opt.medir if opt.frecuencias else None, opt.nvidia):
                    measure()
            else:
                journey()
                say("OK · Jornada, desvíos, recarga y vuelta al crono")
        finally:
            browser.close()
