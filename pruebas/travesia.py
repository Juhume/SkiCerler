"""Prueba de integración desde file://, con y sin los ficheros de terreno."""

import argparse
import os
from pathlib import Path
from struct import unpack

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--nvidia", action="store_true")
parser.add_argument("--movil", action="store_true")
parser.add_argument("--archivo", default="index.html")
parser.add_argument("--reducido", action="store_true")
parser.add_argument("--vuelta", action="store_true")
opt = parser.parse_args()


def run(browser):
    w, h = (390, 844) if opt.movil else (1536, 960)
    page = browser.new_page(
        viewport={"width": w, "height": h},
        has_touch=opt.movil,
        is_mobile=opt.movil,
        device_scale_factor=2 if opt.movil else 1,
        reduced_motion="reduce" if opt.reducido else "no-preference",
    )
    page.set_default_timeout(30000)
    errors = []
    requests = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url[:96]))
    page.on(
        "console", lambda m: errors.append(m.text[:550]) if m.type == "error" else None
    )

    def test(expr):
        return page.evaluate("() => {const a=cerler,t=a.journey;return (" + expr + ")}")

    def wait(expr):
        page.wait_for_function(
            "() => {const a=window.cerler,t=a?.journey;return a&&t&&(" + expr + ")}",
            timeout=60000,
        )
        assert not errors, errors[:2]

    def click(selector):
        item = page.locator(selector).first
        if opt.movil:
            item.tap()
        else:
            item.click()

    def leg(index):
        wait(f"t.leg?.index==={index}&&!t.pending&&!t.fresh")
        assert not test("t.failure")
        assert test("a.render.gpu?.getContext().getError()??0") == 0
        assert test(
            "document.querySelector('#cineLegs [aria-current]').dataset.leg"
        ) == str(index)

    def check_home():
        assert test("a.view==='home'&&!t.active&&!a.day.active")
        assert page.locator("#cineStart").is_visible()
        assert test("a.render.lighting===a.lighting&&a.sports.course===a.course")
        assert test("a.sports.player.lighting===a.lighting")
        assert test("!a.dem.snow && !t.state && !t.ui.playMusic")

    page.goto((ROOT / opt.archivo).as_uri(), timeout=100000)
    wait("a.data.mini||a.full")
    standalone = test("!!a.data.cinema")
    print(opt.archivo, test("[a.render.mode,a.w,a.h,a.gpuName||'']"), flush=True)
    if opt.nvidia:
        assert test("/NVIDIA/.test(a.gpuName)&&!!a.render.gpu")
    else:
        assert test("!a.render.gpu")
    if standalone:
        leg(0)
        assert test("a.dem.grids[0].step") == 4
        page.keyboard.press("Escape")
    check_home()
    # Una jornada con actividad debe seguir intacta después de pasar por
    # los mismos remontes y pistas en Travesía.
    page.evaluate("""() => {
        const d=cerler.day;
        const ride=[...d.network.byKey.values()].find(r=>r.lift&&r.from===d.log.stop);
        if (!d.log.add({key:ride.key})) throw Error('Fallo al registrar el primer remonte');
        d.persist();
    }""")
    assert (
        test("JSON.parse(localStorage.getItem('cerler.v1.jornada')).entries.length")
        == 1
    )
    baseline = test(
        "JSON.stringify([a.records,a.day.log?.data(),localStorage.getItem('cerler.v1.jornada')])"
    )
    click("#cineStart")
    leg(0)
    wait("t.run.d>0.1")
    assert test("a.view==='cine'&&!a.day.active&&t.run===a.run")
    assert test("t.director.mode") == ("seguimiento" if opt.reducido else "cine")
    assert test("t.run.freeSki&&t.run.mode==='guia'")
    assert page.evaluate("""() => {
        const a = cerler, ticks = a.run.ticks;
        const resumed = a.lastFrame = performance.now();
        a.tick(resumed - 180, false);
        return a.lastFrame === resumed && a.run.ticks === ticks;
    }""")
    page.keyboard.press("i")
    wait("!t.ui.meter.panel.hidden && /^\\d+ FPS/.test(t.ui.meter.rate.textContent)")
    wait(
        "t.ui.meter.size.textContent.startsWith(a.render.canvas.width+' × '+a.render.canvas.height+' · ')"
    )
    light_test = opt.nvidia and opt.movil and (standalone or test("a.full"))
    if light_test:
        wait(
            "a.render.u.lightSize.value===2049 && a.render.lights?.full.image.width===4097"
        )
    page.keyboard.press("i")
    assert test("t.ui.meter.panel.hidden")
    if opt.nvidia:
        # Simular la retirada y devolución de WebGL sin recargar la página.
        wait("!t.paused && t.run.d>0.2")
        page.evaluate("""() => {
            const gl = cerler.render.gpu.getContext();
            window.simulateLoss = gl.getExtension('WEBGL_lose_context');
            simulateLoss.loseContext();
        }""")
        wait("a.contextLost && t.paused && !a.input.drag")
        paused_at = test("t.run.ticks")
        page.wait_for_timeout(175)
        page.evaluate("simulateLoss.restoreContext()")
        wait("!a.contextLost && !a.dirty && t.paused")
        assert test("t.run.ticks") == paused_at
        assert test("a.render.gpu.getContext().getError()===0")
        page.keyboard.press("p")
        wait(f"!t.paused && t.run.ticks>{paused_at + 20}")
        print("OK · Pausa y recuperación de WebGL en la misma pista", flush=True)
    # Una carga lenta y varios bloqueos al dibujar no deben esconder
    # los mandos. El reloj de la visita limita cada paso a 120 ms.
    page.evaluate("""async () => {
        const t=cerler.journey;
        await t.go(1);
        const start=performance.now();
        t.frame(0.12,start+12000);
        for(let i=1;i<=3;i++) t.frame(0.12,start+12000+i*4000);
        if(t.ui.hidden || t.ui.visibleFor<5)
            throw Error('Controles ocultos al arrancar');
        if(!t.reduced){
            for(let i=0;i<48;i++) t.ui.idle(.12);
            if(!t.ui.hidden) throw Error('No se ocultaron los mandos');
            t.ui.show();
        }
    }""")
    leg(1)
    assert test("!t.ui.hidden")
    page.keyboard.press("PageUp")
    leg(0)
    wait("t.run.d>0.1")
    click("#cinePause")
    wait("t.paused")
    frozen = test("t.run.ticks")
    page.wait_for_timeout(120)
    assert frozen == test("t.run.ticks")
    page.keyboard.press("h")
    assert test("t.ui.hidden")
    page.keyboard.press("h")
    assert test("!t.ui.hidden")
    click("#cineList")
    assert page.get_by_role("dialog", name="Itinerario").is_visible()
    assert page.locator("#cineLegs button").count() == 21
    page.keyboard.press("Tab")
    assert test("document.querySelector('#cineIndex').contains(document.activeElement)")
    click('#cineLegs [data-leg="8"]')
    leg(8)
    assert test("t.paused&&t.run.d===0&&t.leg.route.key==='cogulla'")
    click("#cineSettings")
    page.select_option("#cineDay", "2")
    page.select_option("#cineReadings", "1")
    assert test("!t.ui.meter.panel.hidden")
    page.select_option("#cineReadings", "0")
    page.select_option("#cineQuality", "alta" if opt.nvidia else "baja")
    assert test("a.render.lighting.id===2")
    if light_test:
        wait("a.render.u.lightSize.value===4097")
        page.select_option("#cineQuality", "auto")
        wait("a.render.u.lightSize.value===2049")
    page.keyboard.press("Escape")
    assert test("t.active&&!t.ui.opened")
    # El desplazamiento conserva los apoyos y respeta la pausa.
    page.locator("#cineSeek").evaluate("""el=>{
      el.value=cerler.journey.leg.start+310;
      for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}))
    }""")
    leg(8)
    assert test(
        "Math.abs(t.run.d/t.run.course.length*t.leg.length-310)<2&&t.run.speed>2"
    )
    assert test("t.paused&&t.run.recovered===0")
    # Un salto inmediato a otra salida anula el trabajo pendiente.
    page.evaluate(
        "()=>{cerler.journey.go(0,.96);cerler.journey.go(14,.83);return cerler.journey.go(8,.21)}"
    )
    leg(8)
    assert test("t.run.course.route.key==='cogulla'")
    print("Búsqueda, cancelación, itinerario, pausa y luz", flush=True)
    click("#cineView")
    assert test("t.director.mode") == ("ojos" if opt.reducido else "seguimiento")
    page.keyboard.press("c")
    if not opt.reducido:
        assert test("t.director.mode==='ojos'")
        page.keyboard.press("c")
    assert test("t.director.mode") == ("seguimiento" if opt.reducido else "cine")
    # En pausa la mirada puede moverse sin hacer avanzar el reloj.
    page.mouse.move(w * 0.53, h * 0.31)
    page.mouse.down()
    page.mouse.move(w * 0.57, h * 0.35, steps=4)
    page.mouse.up()
    assert test("Math.abs(t.director.offset)>.1&&!t.director.drag")
    page.mouse.wheel(0, -120)
    wait("t.director.zoom<1")
    projection = test("a.rig.cam.projectionMatrix.toArray()")
    before = test("[a.render.canvas.width,a.render.canvas.height,t.run.ticks]")
    if light_test:
        page.evaluate("""() => {
            const r = cerler.render, select = r.selectLight.bind(r);
            window.lightSizes = [];
            r.selectLight = full => {
                select(full);
                window.lightSizes.push(r.u.lightSize.value);
            };
        }""")
    with page.expect_download(timeout=60000) as item:
        page.keyboard.press("v")
    download = item.value
    assert "travesia-cogulla" in download.suggested_filename
    with download.path().open("rb") as f:
        header = f.read(24)
        assert header[:8] == b"\x89PNG\r\n\x1a\n"
        width, height = unpack(">II", header[16:])
        assert width * height > 40000
    assert projection == test("a.rig.cam.projectionMatrix.toArray()")
    assert before == test("[a.render.canvas.width,a.render.canvas.height,t.run.ticks]")
    assert test("!a.render.exportOffset&&!a.render.exportScale")
    if light_test:
        assert test("lightSizes.includes(4097) && lightSizes.at(-1)===2049")
        assert test("a.render.gpu.getContext().getError()===0")
    click("#cineSound")
    click("#cineTrack")
    assert test("a.audio.enabled&&t.ui.playMusic&&t.ui.music.paused")
    page.keyboard.press("p")
    wait("!t.paused&&!t.ui.music.paused&&t.ui.music.currentTime>0")
    page.keyboard.down("ArrowLeft")
    wait("t.run.mode==='libre'&&t.hold>0&&t.run.edging.active>0")
    page.keyboard.up("ArrowLeft")
    wait("t.run.mode==='guia'&&t.hold===0")
    page.keyboard.press("r")
    wait("t.locked&&t.run.mode==='libre'")
    page.keyboard.press("r")
    wait("!t.locked&&t.run.mode==='guia'")
    page.mouse.move(w * 0.45, h * 0.59)
    page.mouse.down()
    page.mouse.move(w * 0.55, h * 0.59, steps=3)
    wait("t.run.mode==='libre'&&t.hold>0&&!a.sports.pad.hidden")
    assert test("a.sports.overlay.hidden")
    page.mouse.up()
    wait("t.run.mode==='guia'&&a.sports.pad.hidden")
    if opt.movil:
        session = page.context.new_cdp_session(page)
        for width_px, height_px in ((w, h), (h, w)):
            page.set_viewport_size({"width": width_px, "height": height_px})
            wait(f"a.w==={width_px}&&a.h==={height_px}")
            for event, pos in (("touchStart", 0.45), ("touchMove", 0.55)):
                session.send(
                    "Input.dispatchTouchEvent",
                    {
                        "type": event,
                        "touchPoints": [
                            {"x": width_px * pos, "y": height_px * 0.58, "id": 1}
                        ],
                    },
                )
            wait("a.input.drag?.angle>0.15&&!a.sports.pad.hidden&&t.run.mode==='libre'")
            session.send(
                "Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}
            )
            wait("!a.input.drag&&a.sports.pad.hidden&&t.run.mode==='guia'")
        session.detach()
        page.set_viewport_size({"width": w, "height": h})
        wait(f"a.w==={w}&&a.h==={h}")
        print("OK · Control táctil en vertical y apaisado", flush=True)
    page.evaluate("cerler.journey.ui.hide(); window.dispatchEvent(new Event('blur'))")
    wait("t.paused&&!t.ui.hidden&&t.ui.music.paused&&a.audio.silent")
    print("Cámara, foto", width, height, "sonido, música y control manual", flush=True)
    page.keyboard.press("PageUp")
    leg(7)
    assert test("t.ride&&t.paused&&t.time===0")
    if not opt.reducido:
        click("#cineClimb")
        assert test("t.whole")
        page.evaluate("cerler.journey.time=6.9")
        page.keyboard.press("p")
        wait("t.time>7.23")
        assert test("t.time<25")
        click("#cineClimb")
        assert not test("t.whole")
        page.evaluate("cerler.journey.time=6.9;cerler.journey.until=0")
        wait("t.time>40 && t.director.key==='ojos'")
    else:
        assert page.locator("#cineClimb").is_hidden()
        page.evaluate("cerler.journey.time=6.9")
        page.keyboard.press("p")
        wait("t.time>7.23")
        assert test("t.time<25")
    wait("!t.ui.music.paused")
    page.evaluate("""() => {
      const t=cerler.journey;
      window.musicPauses=0;
      t.ui.music.addEventListener('pause',()=>musicPauses++);
      t.time=t.ride.duration-.055;
    }""")
    leg(8)
    wait("t.run.clock>0")
    page.evaluate("cerler.journey.go(20,.9999)")
    leg(0)
    assert test("t.run.course.route.key==='perdiz'")
    assert test("!t.ui.music.paused && !window.musicPauses")
    if opt.vuelta:
        page.evaluate("cerler.journey.pause(true)")
        for i in range(21):
            page.evaluate("i=>cerler.journey.go(i,.43)", i)
            leg(i)
            assert test("a.rig.cam.matrixWorld.elements.every(Number.isFinite)")
        print("21 tramos dibujados", flush=True)
    page.keyboard.press("Escape")
    check_home()
    assert (
        test(
            "JSON.stringify([a.records,a.day.log?.data(),localStorage.getItem('cerler.v1.jornada')])"
        )
        == baseline
    )
    page.keyboard.press("g")
    leg(0)
    click("#cineExit")
    check_home()
    page.keyboard.press("j")
    wait("a.day.active")
    assert not test("t.active")
    page.evaluate("cerler.home()")
    click("#playBtn")
    wait("a.view==='race'&&a.run && a.run.course===a.course")
    assert not test("t.active")
    if test("a.data.mini"):
        assert all("/terreno/" not in r for r in requests)
    assert all(not r.startswith(("http:", "https:")) for r in requests)
    assert not errors, errors[:3]
    print("OK · Vuelta, salida, Jornada, marcas e inicio de descenso", flush=True)
    page.close()


def main():
    with sync_playwright() as pw:
        exe = os.environ.get("CERLER_BROWSER") or next(
            (
                name
                for name in ("/usr/bin/google-chrome", "/usr/bin/chromium")
                if Path(name).exists()
            ),
            None,
        )
        args = ["--no-sandbox", "--disable-dev-shm-usage"]
        env = dict(os.environ)
        if opt.nvidia:
            args += ["--use-gl=angle", "--use-angle=gl"]
            env.update(
                __NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia"
            )
        else:
            args += ["--disable-gpu", "--disable-webgl"]
        browser = pw.chromium.launch(
            executable_path=exe, headless=True, env=env, args=args
        )
        try:
            run(browser)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
