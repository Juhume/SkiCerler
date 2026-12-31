"""Comprueba la carga HTTP de Cerler sin publicar ni abrir un puerto."""

import argparse
import os
import shutil
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("dist", nargs="?", type=Path, default=Path("dist"))
parser.add_argument(
    "--url", help="Probar la entrega HTTPS del mismo dist/ con un perfil aislado."
)
parser.add_argument(
    "--motor", choices=("chromium", "firefox", "webkit"), default="chromium"
)
parser.add_argument(
    "--caso",
    choices=(
        "pista",
        "libre",
        "aprendizaje",
        "jornada",
        "montana",
        "montana-directa",
        "perfil",
        "montana-incidencias",
        "visita",
        "explora",
        "travesia",
        "anterior",
        "clasica",
    ),
    default="pista",
)
parser.add_argument(
    "--alternativo", action="store_true", help="Desactivar DecompressionStream."
)
parser.add_argument(
    "--nvidia", action="store_true", help="Probar con la GPU dedicada en Linux."
)
parser.add_argument("--movil", action="store_true")
parser.add_argument("--reducir", action="store_true")
opts = parser.parse_args()
root = opts.dist.resolve()
case = opts.caso
base = opts.url.rstrip("/") + "/" if opts.url else "https://cerler.test/"
if not base.startswith("https://"):
    parser.error("Se esperaba un origen HTTPS.")
requested = []
errors = []
files = {}


def serve(route):
    url = route.request.url
    path = urlparse(url).path.lstrip("/") or "index.html"
    file = (root / path).resolve()
    if not url.startswith(base) or root not in file.parents or not file.is_file():
        errors.append("Petición imprevista " + url)
        return route.abort()
    files[path] = file.stat().st_size
    requested.append(path)
    if case == "montana-incidencias" and path == "recursos/panoramica.webp" and requested.count(path) == 1:
        # La primera descarga llega truncada. Debe quedar un mapa vectorial usable.
        return route.fulfill(status=200, content_type="image/webp", body=b"")
    if opts.url:
        route.continue_()
    else:
        route.fulfill(path=file)


def total():
    return sum(files[key] for key in requested)


def desde_perfil(report):
    """Comprobar el enlace HTTPS sin descargar ni arrancar el juego antes del clic."""
    report.on("pageerror", lambda e: errors.append(str(e)))
    report.goto(base + "Pendientes-Cerler.html")
    report.locator("#pista").select_option("perdiz-blanca")
    report.locator("button[value='10']").click()
    report.locator("#mover").fill("613")
    assert requested == ["Pendientes-Cerler.html"], requested
    with report.expect_popup() as popup:
        report.locator("#esquiar").click()
    return popup.value


def learning(page):
    """Probar las decisiones de una primera partida, incluida la ayuda al parar."""

    def choose(selector):
        elem = page.locator("#dialog " + selector).first
        elem.click()
        assert elem.get_attribute("aria-pressed") == "true", selector
        assert elem.evaluate("(e) => e === document.activeElement"), selector

    page.locator("#tune").click()
    page.locator("#dialog .prefs summary").click()
    choose('[data-session="free"]')
    # En esquí libre no hay puertas que penalizar.
    assert page.locator("#guideTip").text_content() == "Te ayuda a girar y frenar."
    choose('[data-difficulty="libre"]')
    assert page.locator("#guideTip").text_content() == "Todo depende de ti."
    choose('[data-snow="dura"]')
    assert "agarre" in page.locator("#snowTip").text_content()
    choose('[data-camera="chase"]')
    assert page.locator("#dialog .prefs").evaluate("e => e.open")
    page.keyboard.press("Escape")
    assert "Sin ayudas" in page.locator("#snowName").text_content()
    stored = page.evaluate("localStorage.getItem('cerler.v1.options')")
    page.locator('#bar [data-action="records"]').click()
    choose('[data-difficulty="guia"]')
    choose('[data-snow="suelta"]')
    assert page.evaluate("""() => {
        const c = cerler.dialog.category
        return c.mode==='guia' && c.surface==='suelta' &&
          cerler.mode==='libre' && cerler.surface==='dura'
    }""")
    page.keyboard.press("Escape")
    assert stored == page.evaluate("localStorage.getItem('cerler.v1.options')")
    page.keyboard.press("Enter")
    page.wait_for_function("cerler.run?.clock>0")
    assert page.evaluate("""() => {
        const a=cerler, s=a.run
        if(!s.freeSki || s.mode!=='libre' || !a.chase || s.surface!=='dura') return false
        const h=document.querySelector('#firstHint')
        // Aislar el reloj de la ayuda de la pendiente de la salida.
        const atRest={...s,speed:0,brake:0,tuck:0,airborne:false,clock:9}
        a.stoppedAt=null
        a.rideHint(atRest)
        if(!h.hidden) return false
        atRest.clock+=2
        a.rideHint(atRest)
        if(h.hidden || !/impuls/i.test(h.textContent)) return false
        a.rideHint({...atRest,brake:1})
        return h.hidden && a.stoppedAt===null
    }""")
    print(
        "Configuración, filtros, selección de ayuda y aviso de impulso verificados",
        flush=True,
    )


def mountain_incidents(page):
    """Compartir una preparación en curso, reintentar sin worker y jugar sin espacio local."""
    page.evaluate("""() => {
        const get = window.fetch;
        window.attempts = 0;
        window.fetch = async (...args) => {
            if (new URL(args[0], location.href).pathname.endsWith('jornada.bin') && ++window.attempts === 1) {
                await new Promise(resolve => window.resumeRequest = resolve);
                return new Response('', {status:503});
            }
            return get(...args);
        };
        const put = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
            if (key === 'cerler.v1.remontes') throw new DOMException('Lleno','QuotaExceededError');
            return put.call(this, key, value);
        };
    }""")
    page.locator("#mountainBtn").click()
    page.wait_for_function("!!window.resumeRequest")
    page.wait_for_function("!cerler.mountain.loadingPanorama")
    assert not page.evaluate("!!cerler.mountain.panorama")
    page.locator("#openStop").select_option("castanesa")
    page.locator("#atlasZoom").click()
    assert page.evaluate("!cerler.mountain.overview && cerler.mountain.point.stop==='castanesa'")
    assert page.locator("#openGo").is_disabled()
    page.keyboard.press("Escape")
    assert page.evaluate("!cerler.mountain.pending && !cerler.dialog.opened")
    page.keyboard.press("b")
    page.wait_for_function("!!cerler.mountain.panorama?.naturalWidth")
    assert requested.count("recursos/panoramica.webp") == 2
    assert page.locator("#openGo").is_disabled()
    page.locator("#openStop").select_option("ampriu")
    page.evaluate("resumeRequest()")
    page.wait_for_function("cerler.mountain.failed")
    assert page.evaluate("attempts===1 && !cerler.run && !cerler.mountain.course")
    assert "Reintentar" in page.locator("#openGo").text_content()
    page.locator("#openGo").click()
    page.wait_for_function("!!cerler.mountain.course")
    assert page.evaluate(
        "attempts===2 && !cerler.day.depot.worker && !cerler.mountain.pending"
    )
    # La elección hecha en el mapa sigue siendo válida tras reintentar.
    assert page.locator("#openStop").input_value() == "ampriu"
    page.locator("#openGo").click()
    page.wait_for_function(
        "document.querySelectorAll('#liftOptions button').length===2"
    )
    # Mando estándar. En Ampriu RB elige la segunda silla. La misma
    # pulsación no debe además acelerar el viaje al cambiar de contexto.
    page.evaluate("""() => {
        const pad=window.testPad={mapping:'standard',connected:true,axes:[0,0],buttons:[]};
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[null,pad]});
        pad.buttons[5]={pressed:true};
    }""")
    page.wait_for_function("cerler.day.ride && cerler.day.time>0")
    assert page.evaluate("cerler.day.selected.name==='Basibé' && cerler.day.rate===1")
    page.evaluate("testPad.buttons[5].pressed=false")
    page.wait_for_function("cerler.input.chairKeys===0")
    page.evaluate("testPad.buttons[5].pressed=true")
    page.wait_for_function("cerler.day.rate===4")
    page.evaluate("testPad.buttons[3]={pressed:true}")
    page.wait_for_function("cerler.view==='race' && cerler.mountain.stamps.size===1")
    # El primer guardado que falla avisa una vez, con el motivo.
    page.wait_for_function(
        "document.querySelector('#notice').textContent.startsWith('Tu navegador no deja guardar')"
    )
    assert page.evaluate("localStorage.getItem('cerler.v1.remontes')===null")
    page.keyboard.press("b")
    assert "1 / 9" in page.locator(".atlasPass b").text_content()
    page.locator('#dialog [data-action="home"]').click()
    assert page.evaluate("!cerler.mountain.course && !cerler.mountain.pending")
    assert requested.count("terreno/jornada.bin") == 1, requested
    print(
        "Montaña · interrupción, reintento, navegador sin workers y sin almacenamiento",
        flush=True,
    )


def mountain(page):
    def click(selector):
        elem = page.locator(selector).first
        if opts.movil:
            elem.tap()
        else:
            elem.click()

    def check(expression):
        assert page.evaluate("()=>{const a=cerler; return " + expression + "}"), (
            expression,
            errors,
        )

    original = page.evaluate("""() => {
        const a=cerler
        window.originalGame={
          course:a.course,mode:a.mode,surface:a.surface,freeSki:a.freeSki,
          log:JSON.stringify(a.day.log.entries),records:JSON.stringify(a.records)
        }
        return a.course.def.name
    }""")
    if case == "montana":
        assert "recursos/panoramica.webp" not in requested
        click("#mountainBtn")
    page.wait_for_function(
        "cerler.dialog.opened==='mountain' && !!cerler.mountain.course"
    )
    assert requested.count("terreno/jornada.bin") == 1
    check("a.mountain.stops.size===15 && !a.day.active && !a.run")
    page.wait_for_function("!!cerler.mountain.panorama?.naturalWidth")
    check("!a.mountain.north && a.mountain.point.stop==='pico'")
    assert page.locator("#atlasPanorama").get_attribute("aria-pressed") == "true"
    # El cielo no es una salida. Una etiqueta sobre él sí puede serlo.
    page.locator("#atlas").click(position={"x": 20, "y": 8})
    check("a.mountain.point.stop==='pico'")
    plano = page.locator("#atlas").bounding_box()

    def tocar(u, v):
        x, y = plano["x"] + plano["width"] * u, plano["y"] + plano["height"] * v
        if opts.movil:
            page.touchscreen.tap(x, y)
        else:
            page.mouse.click(x, y)

    # La base de Castanesa queda al fondo del valle de la izquierda y
    # Ampriu cerca del centro. Probar un rótulo y un punto de embarque.
    tocar(0.13, 0.65)
    check("a.mountain.point.stop==='castanesa'")
    assert abs(page.locator("#atlas").bounding_box()["y"] - plano["y"]) < 1
    tocar(0.506, 0.53)
    check("a.mountain.point.stop==='ampriu'")
    click("#atlasZoom")
    check("!a.mountain.overview && a.mountain.point.stop==='ampriu'")
    click("#atlasNorth")
    check("a.mountain.north && !a.mountain.overview && a.mountain.point.stop==='ampriu'")
    click("#atlasZoom")
    check("a.mountain.overview && a.mountain.point.stop==='ampriu'")
    tocar(0.33, 0.077)
    check("a.mountain.point.stop==='molino'")
    click("#atlasPanorama")
    check("a.mountain.point.stop==='molino'")
    # Un atajo prepara una salida de Montaña libre. No inicia una bajada
    # ni cambia la posición del jugador hasta que se confirma en el plano.
    page.select_option("#openStop", "pista-quebrantahuesos")
    assert "36,2° en 50 m" in page.locator("#atlasHint span").text_content()
    click("#slopeToggle")
    check("a.mountain.point.from===209 && !a.run && !a.mountain.active")
    page.evaluate("() => {window.testStart = cerler.mountain.point}")
    click("#atlasNorth")
    check("a.mountain.north && !a.mountain.overview && a.mountain.point===window.testStart")
    click("#atlasZoom")
    click("#atlasPanorama")
    check("!a.mountain.north && a.mountain.overview && a.mountain.point===window.testStart")
    click("#atlasZoom")
    assert "Esquiar el tramo" in page.locator("#openGo").text_content()
    click("#slopeToggle")
    check("a.mountain.point.from===0")
    page.select_option("#openStop", "pista-infantil")
    assert page.locator("#slopeToggle").is_hidden()
    page.select_option("#openStop", "pico")
    if page.evaluate("!!cerler.render.gpu"):
        # Cambiar de punto mientras se prepara la primera cámara debe cancelar
        # el trabajo antiguo sin modificar la salida, la sesión ni la nieve.
        page.select_option("#openStop", "ampriu")
        page.select_option("#openStop", "pico")
        page.wait_for_function("!cerler.warming")
        check("!a.mountain.course.spawn && !a.run && !a.dem.snow && !a.mountain.active")
        check(
            "[...a.render.raceGround().pool.values()].some(p => p.snow === a.mountain.course.snow.tag)"
        )
    assert "Perdiz Blanca" in page.locator("#atlasInfo").inner_text()
    click("#valleyToggle")
    check("a.mountain.point.valley && !a.mountain.stops.get('pico').valley")
    click("#atlasNorth")
    click("#atlasPanorama")
    check("a.mountain.point.valley && !a.run && !a.mountain.active")
    assert "Bajar al valle" in page.locator("#openGo").text_content()
    if opts.movil:
        click("#openGo")
    else:
        page.locator("#openGo").press("Enter")
    page.wait_for_function("cerler.run?.clock>.24")
    check(
        "a.mountain.active && a.run.freeSki && a.run.mode==='libre' && a.run.meters>0 && a.run.course.open && a.dem.snow===a.run.snow"
    )
    check("a.run.itinerary.next.name==='Colladeta' && a.run.itinerary.count===0")
    assert "Colladeta" in page.locator("#liftBearing").text_content()
    click("#openAtlas")
    frozen = page.evaluate("cerler.run.ticks")
    page.wait_for_timeout(225)
    assert page.evaluate("cerler.run.ticks") == frozen
    click("#valleyToggle")
    click("#openGo")
    page.wait_for_function("cerler.run.ticks>" + str(frozen))
    check("!a.run.itinerary && a.run.mode==='libre'")
    # Ejecutar la misma secuencia en todas las cadencias. El indicador se
    # evalúa antes de que transcurran cuatro segundos sin cambiar de lado.
    series = page.evaluate("""() => {
        const a=cerler;
        a.action('restart');
        a.count=-1;
        a.run.advance(2);
        for(let i=0;i<5;i++){
            a.run.advance(.5,{steer:i%2 ? .8 : -.8,digital:true});
            a.run.advance(.42);
        }
        a.updateRide(0);
        const box=document.querySelector('#turnSeries'), r=box.getBoundingClientRect();
        return [a.run.turns.current,a.run.recovered,box.innerText,!box.hidden &&
            r.width>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight];
    }""")
    assert series[:2] == [5, 0] and "5 seguidos" in series[2] and series[3], series
    page.keyboard.press("v")
    page.wait_for_function("cerler.photo.active")
    page.keyboard.press("Escape")
    click('#dialog [data-action="mountain"]')
    page.locator("#openStop").focus()
    page.keyboard.press("b")
    check("a.dialog.opened==='pause'")
    # Consultar una pala en mitad de otra bajada. Elegir un tramo en el
    # perfil cambia la preselección del plano. Solo el botón de esquiar
    # debe sustituir la partida y su posición.
    frozen = page.evaluate("window.runInMap=cerler.run; cerler.run.ticks")
    click('#dialog [data-action="mountain"]')
    page.select_option("#openStop", "pista-tempestades")
    click("#atlasProfile")
    click("#sectionProfile button[value='10']")
    page.locator("#sectionDistance").fill("155")
    click("#sectionChoose")
    check("a.mountain.point.from===130 && a.run===window.runInMap")
    click("#atlasNorth")
    check("a.mountain.point.segment.span===10 && a.mountain.point.from===130")
    click("#atlasPanorama")
    check("a.mountain.point.segment.where===155 && a.run===window.runInMap")
    page.keyboard.press("Escape")
    check("a.dialog.opened==='pause' && a.run===window.runInMap")
    assert page.evaluate("cerler.run.ticks") == frozen
    click('#dialog [data-action="mountain"]')
    check("a.mountain.point.current && a.run===window.runInMap")
    click("#atlasZoom")
    click("#atlasNorth")
    check("a.mountain.north && a.mountain.point.current && a.run===window.runInMap")
    check("!a.mountain.overview")
    click("#atlasZoom")
    assert page.evaluate("cerler.run.ticks") == frozen
    # Un punto libre en la ladera sin indicaciones ni accesos cercanos.
    page.locator("#atlas").click(position={"x": 20, "y": 17})
    check("!a.mountain.point.stop && !a.mountain.point.current")
    page.evaluate("() => {window.testStart = cerler.mountain.point}")
    click("#atlasPanorama")
    check("a.mountain.point===window.testStart && a.run===window.runInMap")
    assert requested.count("recursos/panoramica.webp") == 1
    click("#openGo")
    page.wait_for_function("cerler.run?.clock>0 && !cerler.dialog.opened")
    check("a.run.offTrail===1 && a.run.recovered===0 && a.run.x < -2900")
    check("a.mountain.bestTurns===5 && a.challenge.goal===6")
    click("#pauseBtn")
    assert "Suelta · Sin ayudas" in page.locator("#dialog .eyebrow").text_content()
    click('#dialog [data-action="resume"]')
    page.evaluate("window.beforeRestart=cerler.mountain.total+cerler.run.meters")
    page.keyboard.press("r")
    page.wait_for_function("cerler.mountain.total>=beforeRestart && cerler.run.clock>0")
    click("#openAtlas")
    page.locator("#openStop").select_option("ampriu")
    click("#openGo")
    page.wait_for_function(
        "document.querySelectorAll('#liftOptions button').length===2"
    )
    check("!a.mountain.lifts.hidden")
    # Mantener la referencia dentro de la página. Devolver el esquiador a
    # Playwright serializaría también los millones de cotas de la estación.
    page.evaluate("() => {window.beforeLift=cerler.run}")
    if opts.movil:
        click("#liftOptions button")
    else:
        page.keyboard.press("e")
    page.wait_for_function("cerler.view==='day' && !!cerler.day.ride")
    click("#chairBack")
    check(
        "a.view==='race' && a.run===beforeLift && !a.mountain.stamps.size && !a.day.ride"
    )
    click("#liftOptions button:nth-child(2)")
    page.wait_for_function("cerler.view==='day' && !!cerler.day.ride")
    check("a.day.selected.name==='Basibé'")
    click("#chairPause")
    check("a.day.paused")
    click("#chairCamera")
    check("a.day.ride.onboard")
    click("#chairSpeed")
    check("a.day.rate===4")
    click("#chairEnd")
    page.wait_for_function("cerler.view==='race' && cerler.run?.clock>0")
    check(
        "!a.day.ride && a.run!==beforeLift && a.run.x>1450 && a.mountain.stamps.has(a.day.selected.id) && a.mountain.elapsed>=a.day.tour.duration"
    )
    check("JSON.parse(localStorage.getItem('cerler.v1.remontes')).length===1")
    check("a.mountain.bestTurns===5 && a.challenge.goal===6")
    click("#openAtlas")
    click('#dialog [data-action="home"]')
    check(
        "!a.day.active && !a.mountain.active && a.view==='home' && !a.dem.snow && !a.mountain.traffic && !a.run && !a.party && !document.querySelector('#atlas')"
    )
    check(
        "a.course===originalGame.course && a.rig.course===a.course && a.sports.course===a.course && a.mode===originalGame.mode && a.freeSki===originalGame.freeSki && a.surface===originalGame.surface"
    )
    check(
        "originalGame.log===JSON.stringify(a.day.log.entries) && originalGame.records===JSON.stringify(a.records)"
    )
    assert requested.count("terreno/jornada.bin") == 1
    print(
        "Montaña · mapa, pausa, foto, polvo, dos embarques, subida y vuelta a",
        original,
        flush=True,
    )


def free_run(page):
    # La bajada usa la pista, física y detección de obstáculos reales.
    # Un reloj controlado permite repetir las mismas pulsaciones en móvil.
    status = page.evaluate("""async () => {
        const a = cerler;
        await a.selectCourse(1290234898);
        a.mode = 'guia';
        a.company = false;
        a.freeSki = true;
        a.play(true);
        a.run.advance(3);
        for(let i=0; i<6; i++) {
            a.run.advance(.5, {steer: i%2 ? 1 : -1, digital: true});
            a.run.advance(.5);
        }
        a.count = -1;
        a.updateRide(0);
        // Consultar el indicador antes de que otro fotograma pueda agotar
        // la ventana de cuatro segundos para encadenar la curva siguiente.
        const box=document.querySelector('#turnSeries'), el=box.getBoundingClientRect();
        return [box.innerText, !box.hidden && getComputedStyle(box).visibility==='visible' &&
            el.width>0 && el.height>0 && el.left>=0 && el.top>=0 &&
            el.right<=innerWidth && el.bottom<=innerHeight, a.run.recovered,
            a.challenge.goal, a.bestSeries, a.day.log.bestTurns];
    }""")
    assert "6 seguidos" in status[0] and "izquierda" in status[0], status
    assert status[1:] == [True, 0, 3, 0, 0], status
    series = page.locator("#turnSeries")
    page.evaluate("cerler.run.advance(90)")
    page.wait_for_function("cerler.dialog.opened==='finish'")
    assert "Has enlazado 6 virajes" in page.locator("#dialog").inner_text()
    assert page.evaluate("""() => {
        const a=cerler;
        return +localStorage.getItem('cerler.v1.'+a.seriesKey)===6 &&
          !a.best && !a.day.log.bestTurns && !a.run.recovered;
    }""")
    page.get_by_role("button", name="Volver al inicio", exact=True).click()
    assert "6 virajes" in page.locator("#homeBest").text_content()
    page.locator('#bar [data-action="records"]').click()
    assert "Mejor serie · 6 virajes" in page.locator("#dialog").inner_text()
    page.locator('#dialog [data-action="play"]').click()
    assert page.evaluate("cerler.challenge.goal===7 && cerler.run.turns.best===0")
    page.locator("#pauseBtn").click()
    toggle = page.locator('#dialog [data-toggle="turns"]')
    if not toggle.is_visible():
        page.locator("#dialog .prefs summary").click()
    toggle.uncheck()
    assert page.evaluate("!cerler.showTurns")
    assert page.evaluate("""() => {
        const a = cerler;
        a.action('resume');
        a.action('restart');
        a.run.advance(3);
        a.run.advance(.5, {steer: 1, digital: true});
        a.updateRide(0);
        return a.run.turns.total===1 && document.querySelector('#turnSeries').hidden;
    }""")
    assert page.evaluate("""() => {
        const a=cerler;
        a.turnBests.clear();
        if (a.bestSeries!==6) return false;
        a.surface='dura';
        if (a.bestSeries) return false;
        a.surface='pista';
        a.mode='libre';
        if (a.bestSeries) return false;
        a.mode='guia';
        a.freeSki=false;
        a.play(true);
        return !a.run.turns && !a.best && a.bestSeries===6;
    }""")
    assert series.is_hidden() and page.locator("#timer").is_visible()
    print("Seis virajes en Ampriu, objetivo siguiente, ajustes y marcas independientes")


with sync_playwright() as pw:
    setup = {}
    if opts.motor == "chromium":
        setup["executable_path"] = shutil.which("google-chrome") or shutil.which(
            "chromium"
        )
        setup["args"] = ["--disable-dev-shm-usage"]
        if opts.nvidia:
            setup["env"] = dict(
                os.environ,
                __NV_PRIME_RENDER_OFFLOAD="1",
                __GLX_VENDOR_LIBRARY_NAME="nvidia",
            )
            setup["args"] += ["--use-gl=angle", "--use-angle=gl"]
        else:
            setup["args"] += ["--disable-gpu", "--disable-webgl"]
    browser = getattr(pw, opts.motor).launch(headless=True, **setup)
    page = browser.new_page(
        viewport={"width": 390, "height": 844}
        if opts.movil
        else {"width": 1032, "height": 600},
        has_touch=opts.movil,
        reduced_motion="reduce" if opts.reducir else "no-preference",
    )
    page.set_default_timeout(120000)
    if opts.alternativo:
        page.add_init_script("window.DecompressionStream = undefined")
    if case == "montana-incidencias":
        page.add_init_script("window.Worker = undefined")
        if not opts.reducir:
            # Sin fotogramas durante el vuelo, la portada debe seguir
            # abriéndose cuando el terreno ya está listo.
            page.add_init_script("""{
              const draw = window.requestAnimationFrame.bind(window);
              window.requestAnimationFrame = fn => draw(function waitForFlight(time) {
                if (document.getElementById('bootSkip')?.hidden === false) {
                  window.vueloInterrumpido = true;
                  return draw(waitForFlight);
                }
                fn(time);
              });
            }""")
    page.context.route("https://**/*", serve)
    if case == "perfil":
        page = desde_perfil(page)
        page.set_default_timeout(120000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None
    )
    if case != "perfil":
        page.goto(
            base
            + {
                "jornada": "#jornada",
                "visita": "#telesilla",
                "montana-directa": "#montana",
            }.get(case, ""),
            wait_until="domcontentloaded",
        )
    page.wait_for_function(
        "window.cerler?.stage.classList.contains('ready') || document.getElementById('splash')?.dataset.phase==='error'"
    )
    assert page.evaluate("!!window.cerler"), (
        errors,
        requested,
        page.locator("#boot").text_content(),
    )
    if case != "anterior":
        page.wait_for_function("document.getElementById('splash').hidden")
    if case == "montana-incidencias" and not opts.reducir:
        assert page.evaluate("!document.getElementById('splash').classList.contains('melting')")
        if opts.movil:
            assert page.evaluate("!window.vueloInterrumpido && !document.querySelector('#splash canvas')")
            print("Maqueta táctil liberada sin vuelo de las láminas", flush=True)
        else:
            assert page.evaluate("window.vueloInterrumpido")
            print("Portada disponible tras interrumpir el vuelo", flush=True)
    if case == "anterior":
        page.wait_for_function("cerler.full")
    if case in {
        "pista",
        "libre",
        "aprendizaje",
        "explora",
        "travesia",
        "clasica",
        "anterior",
        "montana",
        "montana-incidencias",
    }:
        page.wait_for_function("!cerler.flight?.active")
        assert page.evaluate("cerler.view==='home'")
        print(
            "Portada",
            len(requested),
            "solicitudes",
            total(),
            "bytes de archivos, sin compresión HTTP",
            flush=True,
        )
        if case != "anterior":
            assert not any(key.startswith("terreno/") for key in requested), requested
            if case != "clasica":
                assert requested.count("recursos/estacion.bin") == 1, requested
                # Cada motor consume una sola copia de cada mapa.
                textures = [k for k in requested if k.endswith(".webp")]
                assert len({k.replace("/m_", "/") for k in textures}) == 17, textures
                assert len(textures) == len(set(textures)), textures
            if case == "montana":
                mountain(page)
            elif case == "montana-incidencias":
                mountain_incidents(page)
            elif case == "aprendizaje":
                learning(page)
            elif case == "libre":
                free_run(page)
            elif case == "travesia":
                page.locator("#cineStart").click()
                page.wait_for_function("cerler.journey.run?.d>0.1")
                assert requested.count("terreno/jornada.bin") == 1, requested
                assert not any(key.endswith(".mp3") for key in requested)
                page.keyboard.press("m")
                page.wait_for_function("cerler.journey.ui.music?.currentTime>0")
                assert "terreno/altura.mp3" in requested, requested
                page.keyboard.press("m")
            elif case == "explora":
                page.locator("button[data-action='explore']").first.click()
                page.wait_for_function("cerler.view==='explore'")
            else:
                page.keyboard.press("Enter")
                page.wait_for_function("cerler.view==='race'&&cerler.run?.clock>0")
    if case == "montana-directa":
        mountain(page)
    if case == "perfil":
        page.wait_for_function("cerler.dialog.opened==='mountain' && !!cerler.mountain.course")
        assert page.locator("#openStop").input_value() == "pista-perdiz-blanca"
        assert "613–623 m" in page.locator("#atlasHint").inner_text()
        assert page.evaluate("cerler.mountain.point.from===588 && !cerler.run")
        page.locator("#openGo").click()
        page.wait_for_function("cerler.view==='race' && cerler.mountain.active && !cerler.dialog.opened")
        assert page.evaluate("cerler.mountain.startTrail.key==='perdiz-blanca'")
        print("Del perfil web al tramo de Perdiz Blanca, metros 613 a 623", flush=True)
    else:
        assert "Pendientes-Cerler.html" not in requested, requested
    if case == "jornada":
        page.wait_for_function("cerler.view==='day'")
        page.evaluate("async ()=>{await cerler.day.depot.load()}")
        assert requested.count("terreno/jornada.bin") == 1, requested
    elif case == "visita":
        page.wait_for_function("cerler.view==='explore'&&cerler.watch.active")
    page.wait_for_function("cerler.dem.detailed")
    # Una bajada de ordenador tampoco pide los anillos del valle ni el plano.
    racing = page.evaluate(
        "!cerler.render.compact && cerler.view==='race' && !cerler.day.active && !cerler.mountain.active"
    )
    if racing:
        page.wait_for_function("!cerler.loadingTerrain")
        assert "recursos/mapa.webp" not in requested, requested
        # Con WebGL, la luz de 2 m no se pide al empezar: llega con los esquís
        # en marcha y se sube con la imagen quieta, por ejemplo en la pausa.
        if page.evaluate("!!cerler.render.gpu"):
            page.wait_for_function("cerler.fineLight || !!cerler.lightReady")
            assert requested.count("recursos/luz.webp") == 1, requested
            assert requested.index("terreno/base.bin") < requested.index("recursos/luz.webp"), requested
            if page.evaluate("!cerler.run.completed && !cerler.dialog.opened"):
                page.wait_for_timeout(300)
                assert page.evaluate("!cerler.fineLight && cerler.render.u.lightSize.value<4097")
                page.evaluate("cerler.action('pause')")
            page.wait_for_function("cerler.fineLight && cerler.render.u.lightSize.value===4097")
    if (racing or page.evaluate("!!cerler.details")) and case not in {"explora", "anterior", "clasica"}:
        assert "terreno/valle.bin" not in requested, requested
        assert page.evaluate("cerler.dem.grids[0].step===4")
        if case == "visita":
            page.evaluate("cerler.watch.action('watchBack')")
            page.wait_for_function("!cerler.watch.active && cerler.full")
        await_valley = """async () => {
            const a = cerler, grid = a.dem.grids[0];
            await Promise.all([a.requestTerrain(), a.requestTerrain()]);
            return grid === a.dem.grids[0] && !!a.resort.models &&
                a.dem.grids.map(g=>g.step).join('/') === '4/8/32';
        }"""
        assert page.evaluate(await_valley)
        assert requested.count("terreno/valle.bin") == 1
        assert requested.count("recursos/mapa.webp") == 1
    page.wait_for_function("cerler.full")
    assert requested.count("recursos/luz.webp") <= 1, requested
    file = "terreno/base.js" if case in {"anterior", "clasica"} else "terreno/base.bin"
    assert requested.count(file) == 1, requested
    assert page.evaluate("cerler.dem.grids[0].step===4")
    assert not errors, errors
    print(
        case,
        opts.motor,
        page.evaluate("cerler.render.mode"),
        "· detalle activo ·",
        total(),
        "bytes solicitados en total",
        flush=True,
    )
    browser.close()
