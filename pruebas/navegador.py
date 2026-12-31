"""Prueba desde archivo o desde la web con un perfil aislado del navegador."""

import argparse
import json
import os
import time
from html import escape
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

if __package__:
    from .frecuencias import capture
else:
    from frecuencias import capture

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument(
    "--motor", choices=["chromium", "firefox", "webkit"], default="chromium"
)
parser.add_argument("--cpu", action="store_true")
parser.add_argument("--ligero", action="store_true")
parser.add_argument(
    "--realismo", action="store_true", help="Telesillas, luz y esquí libre"
)
parser.add_argument("--movil", action="store_true")
parser.add_argument("--pantalla", nargs=2, type=int, metavar=("ANCHO", "ALTO"))
parser.add_argument("--calidad", choices=["auto", "baja", "media", "alta"])
parser.add_argument("--completa", action="store_true")
parser.add_argument(
    "--montana",
    action="store_true",
    help="40 segundos desde Gallinero, con tráfico y mando virtual",
)
parser.add_argument(
    "--medir",
    type=Path,
    help="En bajadas completas, guarda un JSON por pista con la cadencia real y el coste de JavaScript",
)
parser.add_argument("--practica", action="store_true")
parser.add_argument(
    "--frecuencias",
    action="store_true",
    help="Guardar frecuencias de CPU y, con --nvidia, de la GPU 0 en --medir (Linux)",
)
parser.add_argument(
    "--paisaje",
    action="store_true",
    help="Estación, capas, embarques, esquiador y exportación PNG",
)
parser.add_argument(
    "--incrustado",
    action="store_true",
    help="Prueba la edición incrustada tras ejecutar npm run build",
)
parser.add_argument(
    "--sensacion",
    action="store_true",
    help="Controles graduales, sonido, cámara y tipos de nieve",
)
parser.add_argument("--nieve", choices=["pista", "dura", "suelta"], default="pista")
parser.add_argument("--nvidia", action="store_true")
parser.add_argument("--capturas", type=Path)
parser.add_argument("--sin-ayudas", action="store_true")
ROUTES = {
    "ampriu": (1290234898, 5),
    "labert": (27153891, 13),
    "cogulla": (27160513, 14),
    "marmotas": (27161171, 17),
}
parser.add_argument("--pista", choices=[*ROUTES, "todas"], default="cogulla")
parser.add_argument("--directorio", type=Path, default=ROOT)
parser.add_argument(
    "--url", help="Dirección de la web completa en lugar del archivo local"
)
opt = parser.parse_args()
if opt.url and (opt.ligero or opt.incrustado):
    parser.error("Las pruebas de --ligero e --incrustado usan los archivos locales")
remote = urlparse(opt.url or "")
if opt.frecuencias and not ((opt.completa or opt.montana) and opt.medir):
    parser.error(
        "--frecuencias requiere --medir y una de las opciones --completa o --montana"
    )


def output(*args):
    print(*args, flush=True)


def shoot(name):
    if opt.capturas:
        opt.capturas.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(opt.capturas / (name + ".png")), timeout=30000)


def wait(expr, timeout=30000):
    page.wait_for_function(expr, timeout=timeout)


def click(sel):
    button = page.locator(sel).first
    if opt.movil:
        button.tap()
    else:
        button.click()


def state(expr):
    return page.evaluate("() => {const a=window.cerler;return " + expr + "}")


def startup():
    if opt.url:
        # La portada HTTP no descarga el detalle hasta que se elige una pista.
        # Estas pruebas necesitan la malla de 4 m para comparar las escenas.
        wait("window.cerler?.stage.classList.contains('ready')", 75000)
        page.evaluate("window.cerler.requestTerrain?.()")
    wait("window.cerler && (window.cerler.full || window.cerler.data.mini)", 75000)
    if opt.calidad:
        page.locator("#quality").select_option(opt.calidad, force=True)
    page.wait_for_timeout(450)
    output("Plataforma", state('[a.render.mode,a.w,a.h,a.gpuName||"",a.touch]'))
    assert state('a.stage.classList.contains("ready")')
    assert state("a.view") == "home"
    assert state("!a.render.gpu || !a.render.gpu.getContext().getError()"), (
        "Error de WebGL en la portada"
    )
    assert not any(external), external


def embedded():
    # Un marco sin allow-same-origin no tiene almacenamiento local. El foco
    # solo debe pasar al juego al interactuar con él y volver con un clic fuera.
    view = escape((opt.directorio / "datos/Vista.html").read_text(encoding="utf-8"))
    with TemporaryDirectory() as work:
        host = Path(work) / "marco.html"
        host.write_text(
            '<!doctype html><meta charset="utf-8"><button id="fuera">Fuera</button>'
            '<iframe sandbox="allow-scripts" style="display:block;border:0;width:100%;height:630px" '
            f'srcdoc="{view}"></iframe>',
            encoding="utf-8",
        )
        page.goto(host.as_uri(), timeout=65000)
        frame = page.frames[-1]
        frame.wait_for_function(
            'window.cerler?.stage.classList.contains("ready")', timeout=65000
        )
        assert frame.evaluate("cerler.data.frame && !document.hasFocus()")
        assert frame.evaluate("cerler.watch.active && cerler.watch.paused")
        frame.locator("#observerSki").click()
        frame.wait_for_function("cerler.run?.clock>.2")
        assert frame.evaluate("document.activeElement===cerler.stage")
        page.keyboard.press("c")
        frame.wait_for_function("cerler.chase")
        page.keyboard.down("ArrowLeft")
        frame.wait_for_function("cerler.run.steer<-.45")
        page.keyboard.up("ArrowLeft")
        page.keyboard.down("Space")
        frame.wait_for_function("cerler.run.charge>.35")
        page.keyboard.up("Space")
        frame.wait_for_function("cerler.run.jumps>0")
        page.locator("#fuera").click()
        frame.wait_for_function("cerler.dialog.opened==='pause'")
        assert not frame.evaluate("document.hasFocus()")
        frame.locator('.primary[data-action="resume"]').click()
        frame.wait_for_function("!cerler.dialog.opened")
        output("Giro, salto y pausa sin almacenamiento en un marco aislado.")


def realism():
    """Cambios de luz, subida a bordo y esquí libre a través de la interfaz."""

    # Verificar en la tarjeta la conmutación de filtro. El nivel efectivo y
    # la identidad de la textura son dos comprobaciones independientes.
    assert state("""(() => {
        const {gpu, surfaceFilter:f}=a.render;
        if(!gpu || f.full<=1)return true;
        const gl=gpu.getContext(), ext=gpu.extensions.get('EXT_texture_filter_anisotropic');
        const quick=f.current===1;
        const maps=f.maps.map(t=>{
            gpu.initTexture(t);
            return {t,handle:gpu.properties.get(t).__webglTexture,version:t.version};
        });
        try {
            for(const use of [false,true,true,false]){
                f.apply(use);
                for(const {t,handle,version} of maps){
                    if(!handle || gpu.properties.get(t).__webglTexture!==handle || t.version!==version)
                        return false;
                    gpu.state.activeTexture(gl.TEXTURE0);
                    gpu.state.bindTexture(gl.TEXTURE_2D,handle,gl.TEXTURE0);
                    const value=gl.getTexParameter(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT);
                    if(value!==(use?1:f.full))return false;
                }
            }
            return gl.getError()===gl.NO_ERROR;
        } finally {f.apply(quick)}
    })()""")

    def light(index):
        wait(f"cerler.lighting.id==={index} && cerler.render.lighting.id==={index}")
        assert state("a.sports.player.lighting===a.lighting")
        assert state(
            "[...document.querySelectorAll('select[data-light]')].every(e=>+e.value===a.lighting.id)"
        )

    light(1)
    page.keyboard.press("t")
    light(2)
    click("#tune")
    wait("cerler.dialog.opened==='settings'")
    click('#dialog [data-session="free"]')
    wait("cerler.freeSki")
    click("#dialog .prefs summary")
    assert page.locator('#dialog [data-toggle="company"]').is_checked()
    click('#dialog [data-toggle="company"]')
    wait("!cerler.company")
    click('#dialog [data-toggle="company"]')
    wait("cerler.company")
    page.locator("#dialog select[data-light]").select_option("0")
    light(0)
    click("#dialog .close")
    assert state("a.freeSki")
    page.keyboard.press("l")
    wait("!cerler.freeSki")
    page.keyboard.press("l")
    wait("cerler.freeSki")
    click("#exploreBtn")
    wait("cerler.view==='explore' && !cerler.rig.motion")
    click("#placeBtn")
    click('#placeList [data-place="15"]')
    wait("!cerler.rig.motion && !cerler.dirty")
    assert state("a.currentLift==='Sarrau' && a.resort.stats.terminals>0")
    shoot("sarrau")
    click("#placeBtn")
    click("#tourBtn")
    wait("cerler.watch.ride && cerler.watch.active")
    assert state("a.watch.ride.line.data.name==='Sarrau'")
    if not state("a.watch.paused"):
        start = state("a.watch.time")
        wait(f"cerler.watch.time>{start}+.125")
        click("#observerToggle")
    wait("cerler.watch.paused")
    page.locator("#observer select[data-light]").select_option("3")
    light(3)
    output("Vistas de Sarrau, ajustes y luz cubiertos")
    lines = []
    for i in range(9):
        if i:
            click('#observer [data-action="watchNext"]')
        wait("cerler.watch.paused && !cerler.dirty")
        name = state("a.watch.ride.line.data.name")
        assert name not in lines, lines
        lines.append(name)
        page.locator("#observerTime").evaluate("""e=>{
            e.value=e.max*.37;e.dispatchEvent(new Event('input',{bubbles:true}));
        }""")
        wait("!cerler.dirty && Math.abs(cerler.watch.time/cerler.watch.end-.37)<.0008")
        assert state("""(() => {
            const w=a.watch,p=w.ride.place(w.time).point;
            const x=a.rig.p.x-p.x,z=a.rig.p.z-p.z;
            return !w.ride.onboard&&x*Math.cos(p.yaw)+z*Math.sin(p.yaw)>1&&
              a.resort.batches.groups.get('companero0')?.used===1 &&
              a.resort.stats.chairs3d>0;
        })()"""), name
        if name == "Castanesa":
            shoot("ascenso")
        click("#observerSki")
        wait("cerler.watch.ride.onboard && !cerler.dirty")
        assert state("""(() => {
            const w=a.watch,p=w.ride.place(w.time).point;
            const angle=w.reduced?0:p.pitch;
            const y=p.y-1.855*Math.cos(angle)+.343*Math.sin(angle);
            return Math.abs(a.rig.p.y-y)<.0002 && w.state.chair.eyes;
        })()"""), name
        if name == "El Molino":
            assert state("""(() => {
                if(!a.render.gpu || a.render.quality==='baja')return true;
                const f=a.render.forestShadows,u=a.render.u;
                return f?.count>1000&&u.canopyDepth.value?.isDepthTexture&&u.canopyPixel.value>0&&
                       f.sun.equals(u.sun.value)&&u.canopyVP.value.elements.every(Number.isFinite);
            })()""")
            shoot("a-bordo")
        page.keyboard.press("c")
        wait("!cerler.watch.ride.onboard && !cerler.dirty")
        if i == 0:
            page.keyboard.press("t")
            light(0)
    output("Remontes recorridos", lines)
    for _ in range(9):
        if state("a.watch.ride.line.data.name==='Cogulla'"):
            break
        click('#observer [data-action="watchNext"]')
    wait("!!cerler.watch.ride.course && cerler.watch.ride.course.slug==='cogulla'")
    page.locator("#observerTime").evaluate("""e=>{
        e.value=e.max;e.dispatchEvent(new Event('input',{bubbles:true}));
    }""")
    wait("cerler.watch.paused && !cerler.dirty")
    shoot("desembarque")
    click("#observerArrival")
    wait("cerler.view==='race' && !cerler.watch.active && cerler.run.clock>.22", 45000)
    assert state("a.course.def.slug==='cogulla' && a.state.freeSki && !a.state.guide")
    assert state("a.state.company===a.party && a.party.count===7")
    assert state(
        "a.run.freeSki && !a.sports.gates.mesh.visible && !a.sports.shadows.mesh.visible && !a.sports.ghost.mesh.visible"
    )
    for item in ["#gateScore", "#timer", "#meter", "#raceInfo", "#balance"]:
        assert not page.locator(item).is_visible(), item
    assert page.locator("#velocity").is_visible()
    shoot("libre")
    page.keyboard.press("v")
    wait("cerler.photo.active && !cerler.dirty")
    frozen = state("[a.run.x,a.run.z,a.run.clock]")
    page.locator("#photo select[data-light]").select_option("1")
    light(1)
    wait("cerler.photo.active && !cerler.dirty")
    assert state("[a.run.x,a.run.z,a.run.clock]") == frozen
    assert not state("a.sports.gates.mesh.visible")
    page.keyboard.press("Escape")
    wait("cerler.dialog.opened==='pause'")
    click('#dialog [data-toggle="company"]')
    wait("!cerler.company")
    click('#dialog [data-action="photo"]')
    wait("cerler.photo.active && !cerler.dirty")
    assert state("!a.resort.state.company && Number.isFinite(a.resort.state.seconds)")
    assert state("[a.run.x,a.run.z,a.run.clock]") == frozen
    page.keyboard.press("Escape")
    wait("cerler.dialog.opened==='pause'")
    click('#dialog [data-action="home"]')
    wait("cerler.view==='home' && !cerler.dialog.opened")
    assert state("a.freeSki && !a.state.freeSki")
    page.keyboard.press("l")
    wait("!cerler.freeSki")
    click("#playBtn")
    wait("cerler.view==='race' && cerler.sports.gates.mesh.visible")
    assert page.locator("#timer").is_visible()
    # En contrarreloj no hay gente con quien chocar: solo lo construido.
    assert state("!a.state.company && !a.party && !a.run.collision()")
    layers = state("""(() => {
        if(!a.render.gpu)return null;
        const u=a.render.u, image=u.trail.value.image;
        const w=image.width*image.height*4;
        return [image.depth,image.data.length===2*w,
               image.data.subarray(0,w).some(x=>x!==0),
               image.data.subarray(w).some(x=>x!==0),
               a.render.gpu.getContext().getError()];
    })()""")
    assert layers is None or layers == [2, True, True, True, 0], layers
    output("Esquí libre, regreso a contrarreloj y cuatro iluminaciones verificados")


def landscape():
    def settled():
        wait(
            'cerler.view==="explore" && !cerler.rig.motion && !cerler.render.refineAt && !cerler.dirty',
            65000,
        )
        if not opt.ligero:
            wait(
                "cerler.dem.tiles.size > 0 && !cerler.dem.pending.size && !cerler.dem.failed.size",
                65000,
            )
            wait("!cerler.dirty && !cerler.render.refineAt", 45000)
        page.wait_for_timeout(175)

    def visit(i, slug, checks):
        if i != 9:
            click("#placeBtn")
            click(f'#placeList [data-place="{i}"]')
        settled()
        stats = state("a.resort.stats")
        for key in checks:
            assert stats.get(key, 0) > 0, (i, key, stats)
        # Con la cámara inmóvil sólo se actualizan vehículos, ruedas y alumnos.
        # El resultado en ese instante tiene que coincidir con una escena completa.
        assert state("""(() => {
            const world=a.resort,groups=world.batches.groups;
            world.move();
            const saved=new Map();
            for(const [key,g] of groups)if(g.used)saved.set(key,g.arr.slice(0,g.used*12));
            world.prepare(a.rig.cam,a.state);
            for(const [key,g] of groups){
                if(!g.used)continue;
                const data=saved.get(key);
                if(data?.length!==g.used*12||!data.every((v,k)=>g.arr[k]===v))return false;
                saved.delete(key);
            }
            return !saved.size;
        })()"""), slug
        output(slug, {k: stats[k] for k in checks})
        shoot(slug)

    shoot("inicio")
    click("#exploreBtn")
    visit(9, "bosque", ["trees", "carriers", "pylons", "cables", "signs"])
    time0 = state("a.state.seconds")
    wait(f"cerler.state.seconds>{time0}+.2")
    assert state("a.resort.animate && a.resort.active && a.style===1")
    click("#layerBtn")
    click("#resort")
    wait("!cerler.resort.active && !cerler.state.resort")
    assert state("Object.keys(a.resort.stats).length===0")
    click("#resort")
    click('[data-style="2"]')
    wait("!cerler.resort.active && cerler.style===2")
    assert page.locator("#resort").is_disabled()
    click('[data-style="0"]')
    wait("cerler.resort.active && cerler.style===0")
    shoot("terreno")
    click('[data-style="1"]')
    click("#layers .close")
    # Las redes quedan fuera del campo de visión estrecho en vertical.
    visit(
        10, "cogulla", ["pylons", "carriers", "signs"] + ([] if opt.movil else ["nets"])
    )
    visit(11, "molino", ["houses", "terminals", "carriers", "visitors", "platforms"])
    visit(12, "basibe", ["carriers", "visitors", "platforms", "belts"])
    visit(13, "cota2000", ["houses", "terraces", "visitors"])
    visit(14, "cintas", ["students", "belts"])
    visit(15, "sarrau", ["terminals", "carriers", "platforms"])
    visit(16, "castanesa", ["terminals", "carriers", "platforms", "waiting"])
    click("#placeBtn")
    shoot("lugares")
    click('#placeList [data-place="9"]')
    settled()
    click('#dock [data-mode="walk"]')
    wait("cerler.rig.mode==='walk'")
    assert state("a.walkways.free(a.rig.p.x,a.rig.p.z)")
    assert state("Math.abs(a.rig.p.y-a.walkways.floor(a.rig.p.x,a.rig.p.z)-1.68)<1e-4")
    if not opt.ligero:
        wait("cerler.dem.stepAt(-2471,-486)===.5", 45000)
    shoot("a-pie")
    saved = state("[a.rig.mode,...a.rig.p.toArray(),a.course.def.slug]")
    click("#placeBtn")
    click("#watchBtn")
    wait("cerler.watch.active && cerler.resort.stats.skiers>0")
    assert state("a.watch.course.slug==='labert'")
    if not state("a.watch.paused"):
        moment = state("a.watch.time")
        wait(f"cerler.watch.time>{moment}+.23")
        click("#observerToggle")
    wait("cerler.watch.paused && !cerler.dirty && !cerler.render.refineAt")
    shoot("espectador")
    for route in ["cogulla", "marmotas", "ampriu", "labert"]:
        click('#observer [data-action="watchNext"]')
        wait(f"cerler.watch.course.slug==='{route}' && !cerler.dirty")
        assert state("a.resort.stats.skiers>0")
        # La malla completa del visitante debe quedar por encima del selector.
        assert state("""(() => {
            const model=a.resort.batches.groups.get('esquiando0').model;
            const end=document.querySelector('#observerPanel').offsetTop;
            const v=model.data;
            for(let i=0;i<model.n*7;i+=7){
                const p=a.rig.project(v[i],v[i+1],v[i+2]);
                if(!p||p.x<0||p.x>a.w||p.y<0||p.y>=end)return false;
            }
            return true;
        })()"""), route
    page.locator("#observerTime").evaluate(
        """el=>{el.value='9.5';el.dispatchEvent(new Event('input',{bubbles:true}))}"""
    )
    wait("cerler.watch.time===9.5 && !cerler.dirty")
    assert state("a.watch.wake.tracks.samples.length>10")
    angle = state("a.rig.yaw")
    page.keyboard.press("ArrowRight")
    assert state("a.rig.yaw") != angle
    click("#observerExit")
    wait("!cerler.watch.active && !cerler.dirty")
    assert state("[a.rig.mode,...a.rig.p.toArray(),a.course.def.slug]") == saved
    output("Seguimiento de las cuatro pistas, pausa, rebobinado y vuelta a pie.")
    click("#descentBtn")
    click("#playBtn")
    wait("cerler.run?.clock>.45", 35000)
    click('#raceActions [data-action="camera"]')
    wait("cerler.chase && cerler.sports.player.n>4000")
    shoot("seguimiento")
    click("#pauseBtn")
    wait("cerler.dialog.opened==='pause'")
    shoot("pausa")
    frozen = "[a.run.x,a.run.y,a.run.z,a.run.clock,a.run.next,a.run.history.length,a.state.seconds]"
    frame = state(frozen)
    click('#dialog [data-action="photo"]')
    wait("cerler.photo.active && !cerler.dirty && cerler.sports.player.n>10000")
    assert state("""(() => {
        const p=a.sports.player;
        if(!a.render.gpu)return p.ridge?.length===129;
        const u=p.mesh.material.uniforms;
        return u.nearbyHeight.value?.isDataTexture && u.distantHeight.value?.isDataTexture &&
           p.geo.getAttribute('finish')?.count>=p.n&&p.geo.getAttribute('seam')?.count>=p.n&&
           p.appearance.some((v,i)=>i%7===3&&v===-1)
    })()""")
    assert not page.locator("#ride").is_visible()
    page.keyboard.press("Shift+Tab")
    assert state('document.activeElement.dataset.action==="photoIn"')
    page.keyboard.press("Tab")
    assert state('document.activeElement.id==="photoClose"')
    for angle in ["front", "side", "back"]:
        click(f'#photo [data-action="{angle}"]')
        wait("!cerler.dirty")
        assert state(frozen) == frame
        assert state("""a.sports.player.joints.every(p=>{
            const q=p.clone().applyMatrix4(a.sports.player.transform).project(a.rig.cam);
            return Math.abs(q.x)<1&&Math.abs(q.y)<1&&q.z<1
        })""")
        shoot("foto-" + angle)
    joints = state("a.sports.player.joints.map(p=>p.toArray())")
    light0 = state("a.lighting.id")
    page.keyboard.press("t")
    wait(f"cerler.lighting.id==={(light0 + 1) % 4}&&!cerler.dirty")
    assert state("a.sports.player.joints.map(p=>p.toArray())") == joints
    assert state(frozen) == frame
    shoot("foto-tarde")
    page.locator("#photo [data-light]").select_option(str(light0))
    wait(f"cerler.lighting.id==={light0}&&!cerler.dirty")
    assert state(frozen) == frame
    click('#photo [data-action="photoIn"]')
    wait("cerler.photo.factor<1")
    click('#photo [data-action="front"]')
    orient = state("a.photo.azimuth")
    page.keyboard.press("ArrowRight")
    wait("!cerler.dirty")
    assert state("a.photo.azimuth") != orient
    initial_size = state("[a.render.canvas.width,a.render.canvas.height]")
    with page.expect_download(timeout=40000) as incoming:
        click("#photoSave")
    download = incoming.value
    assert download.suggested_filename == "Cerler-cogulla.png"
    raw = download.path().read_bytes()
    assert raw.startswith(b"\x89PNG\r\n\x1a\n") and len(raw) > 10000
    w, h = [int.from_bytes(raw[k : k + 4], "big") for k in (16, 20)]
    assert state("[a.render.canvas.width,a.render.canvas.height]") == initial_size
    assert w * h >= 2245000 and abs(w / h - state("a.w/a.h")) < 0.004
    output("Foto PNG", w, h, len(raw))
    if opt.capturas:
        download.save_as(opt.capturas / "foto-limpia.png")
    assert state(frozen) == frame
    click("#photoClose")
    wait('cerler.dialog.opened==="pause" && !cerler.photo.active')
    click('[data-action="resume"]')
    wait(f"cerler.run.clock>{frame[3]}+.1")
    page.keyboard.press("v")
    wait("cerler.photo.active")
    page.keyboard.press("Escape")
    wait('cerler.dialog.opened==="pause" && !cerler.photo.active')
    click('#dialog [data-action="home"]')
    wait("cerler.view==='home'")
    assert not state("a.dem.failed.size")


def exercise():
    shoot("inicio")
    click("#helpBtn")
    wait('cerler.dialog.opened==="help"')
    click("#dialog .close")
    click("#exploreBtn")
    wait('cerler.view==="explore" && !cerler.rig.motion')
    shoot("explorar")
    click("#profBtn")
    wait("!cerler.rig.motion && cerler.profiles.current?.id===27160513")
    assert state("a.profiles.data.peak") == 22.3
    click("#steepest")
    assert state("a.profiles.slider.value") == "778"
    shoot("perfil")
    page.locator("#trackSelect").select_option(index=0)
    wait("!cerler.rig.motion")
    assert state("a.profiles.current.id") != 27160513
    click("#profPanel .close")
    click("#layerBtn")
    click('[data-style="2"]')
    click("#paths")
    click("#curves")
    click("#layers .close")
    wait("cerler.state.style===2 && cerler.state.paths && cerler.state.contours")
    click("#placeBtn")
    click('#placeList [data-place="1"]')
    wait("!cerler.rig.motion")
    shoot("cogulla")
    click('#dock [data-mode="walk"]')
    if not opt.ligero:
        wait("cerler.dem.tiles.size>=3 && cerler.dem.stepAt(-2241,852)===.5", 45000)
    wait(
        "Math.abs(cerler.rig.p.y-cerler.dem.get(cerler.rig.p.x,cerler.rig.p.z)-1.68)<.01"
    )
    output(
        "Cabeza y terreno",
        state(
            "[a.rig.p.y,a.dem.get(a.rig.p.x,a.rig.p.z),a.dem.stepAt(a.rig.p.x,a.rig.p.z)]"
        ),
    )
    h = state("a.rig.p.y")
    assert 2366 < h < 2376
    pos = state("[a.rig.p.x,a.rig.p.z]")
    page.keyboard.down("w")
    page.wait_for_timeout(370)
    page.keyboard.up("w")
    assert state("[a.rig.p.x,a.rig.p.z]") != pos
    click('#dock [data-mode="fly"]')
    h = state("a.rig.p.y")
    page.keyboard.down("e")
    page.wait_for_timeout(360)
    page.keyboard.up("e")
    assert state("a.rig.p.y") > h
    click('#dock [data-mode="orbit"]')
    click("#descentBtn")
    click("#tune")
    wait('cerler.dialog.opened==="settings"')
    click('[data-difficulty="libre"]')
    assert state("a.mode") == "libre"
    click('[data-difficulty="guia"]')
    click('[data-camera="chase"]')
    click("#dialog .primary")
    wait("cerler.run?.clock>.2", 35000)
    assert state("a.chase")
    shoot("esquiador")
    click("#pauseBtn")
    t = state("a.run.clock")
    page.wait_for_timeout(410)
    assert state("a.run.clock") == t
    click('[data-action="resume"]')
    wait(f"cerler.run.clock>{t}+.1")
    click('[data-action="camera"]')
    shoot("primera_persona")
    assert not state("a.chase")
    if opt.movil:
        pos = page.locator('[data-key="Space"]').bounding_box()
        if opt.motor == "chromium":
            client = page.context.new_cdp_session(page)
            client.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchStart",
                    "touchPoints": [{"x": pos["x"] + 8, "y": pos["y"] + 12}],
                },
            )
            page.wait_for_timeout(420)
            client.send(
                "Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}
            )
        else:
            page.keyboard.down("Space")
            page.wait_for_timeout(420)
            page.keyboard.up("Space")
    else:
        page.keyboard.down("Space")
        page.wait_for_timeout(470)
        page.keyboard.up("Space")
    wait("cerler.run.jumps>0")
    assert state("a.run.maxJump") > 0
    output("Salto", state("a.run.maxJump"))
    click('#raceActions [data-action="restart"]')
    assert state("a.run.clock") < 1
    click("#pauseBtn")
    click('#dialog [data-action="home"]')
    assert state("a.view") == "home"
    if not opt.ligero:
        assert state("a.dem.failed.size") == 0


# Una persona puede jugar con teclado o controles táctiles. Para repetir la
# misma prueba, este piloto observa la posición y emite eventos de teclado.
# Nunca escribe en la simulación, en los resultados ni en el reloj.
PILOT = """() => {
 window.pilotReport=null;
 const a=window.cerler,held=new Set();
 const emit=(key,down)=>{
    if(held.has(key)===down)return;
    window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code:key,bubbles:true,cancelable:true}));
    if(down)held.add(key);else held.delete(key);
 };
 const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
 let count=0,lastD=0; const times=[];
 const start=performance.now();
 function drive(){
   const s=a.run;
   if(s.completed){
     for(const k of [...held])emit(k,false);
     window.pilotReport={fps:count*1000/(performance.now()-start),samples:times};
     return;
   }
   count++;
   const d=s.d,speed=s.speed;
   const look=7+speed*.87;
   const target=a.course.at(d+look,a.course.racingLine(d+look));
   const aim=Math.atan2(target.x-s.x,s.z-target.z);
   const err=wrap(aim-s.yaw);
   const arc=wrap(a.course.at(d+look+12).yaw-s.yaw);
   const turn=err*3.1-s.turn*.26;
   emit('ArrowLeft',turn<-.067);
   emit('ArrowRight',turn>.067);
   emit('ArrowDown',speed>20.3||Math.abs(arc)*speed>11);
   emit('ArrowUp',!held.has('ArrowDown'));
   emit('Space',d>a.course.def.jumpAt&&d<a.course.def.jumpAt+10);
   if(d-lastD>170){lastD=d;times.push([s.clock,d,speed,s.pass]);}
   requestAnimationFrame(drive);
 }
 requestAnimationFrame(drive);
}"""


def mountain():
    if opt.nieve != state("a.surface"):
        click("#tune")
        click(f'[data-snow="{opt.nieve}"]')
        click("#dialog .close")
    click("#mountainBtn")
    wait("!!cerler.mountain.course", 120000)
    click("#valleyToggle")
    shoot("montana-mapa")
    page.evaluate((ROOT / "pruebas" / "mando_valle.js").read_text())
    page.evaluate((ROOT / "pruebas" / "medicion.js").read_text())
    click("#openGo")
    wait("cerler.run?.clock >= 40 || cerler.run?.recovered>0", 85000)
    report = page.evaluate("window.endMeasurement()")
    report["browser"] = b.version
    report["course"] = "montana"
    report["traffic"] = state("a.party.count")
    report["visibleMax"] = page.evaluate("window.skiersSeen")
    row = report["descent"]
    output(
        "Gallinero",
        row["fps"],
        "FPS",
        row["p95"],
        "ms P95",
        row["settings"],
        row["distance"],
        "m",
        report["visibleMax"],
        "esquiadores visibles como máximo",
    )
    if opt.medir:
        opt.medir.mkdir(exist_ok=True, parents=True)
        (opt.medir / "montana.json").write_text(json.dumps(report, indent=2))
    shoot("montana-esquiando")
    assert state("a.mountain.active && a.company && a.run.itinerary && a.input.active")
    assert report["mode"] == "libre" and report["surface"] == opt.nieve
    assert report["traffic"] > 100 and report["visibleMax"] > 0
    assert report["recoveries"] == 0 and row["distance"] > 250
    assert row["speedErrorMax"] <= 0.501 and row["motionErrorP95"] < 0.08
    click("#openAtlas")
    shoot("montana-huella")
    click('#dialog [data-action="home"]')
    assert state("!a.mountain.active && !a.dem.snow && !a.party && a.view==='home'")


def complete(name):
    rid, total = ROUTES[name]
    click("#coursesBtn")
    click(f'[data-circuit="{rid}"]')
    wait(f'cerler.view==="home" && cerler.course.def.id==={rid}')
    assert state("a.course.gates.length") == total
    shoot(name + "-portada")
    if opt.sin_ayudas or opt.nieve != state("a.surface"):
        click("#tune")
        if opt.sin_ayudas:
            click('[data-difficulty="libre"]')
        click(f'[data-snow="{opt.nieve}"]')
        click("#dialog .close")
    assert state("a.mode") == ("libre" if opt.sin_ayudas else "guia")
    assert state("a.surface") == opt.nieve
    assert state("!a.best")
    if opt.medir:
        page.evaluate((ROOT / "pruebas" / "medicion.js").read_text())
    click("#playBtn")
    wait('cerler.run && cerler.view==="race"')
    page.evaluate(PILOT)
    start = time.monotonic()
    wait('cerler.dialog.opened==="finish" && !!window.pilotReport', 160000)
    output("Bajada", name, round(time.monotonic() - start, 1), "s reales")
    output("Informe", json.dumps(page.evaluate("window.pilotReport")))
    if opt.medir:
        measurements = page.evaluate("window.endMeasurement()")
        measurements["browser"] = b.version
        measurements["course"] = name
        opt.medir.mkdir(exist_ok=True, parents=True)
        (opt.medir / (name + ".json")).write_text(json.dumps(measurements, indent=2))
        metrics = measurements["descent"]
        assert metrics["speedErrorMax"] <= 0.501, metrics
        assert (
            metrics["motionErrorP95"] is not None and metrics["motionErrorP95"] < 0.08
        ), metrics
        timing = metrics["browser"]
        assert timing and timing["seconds"] >= 10, metrics
        assert timing["secondP95"] < 0.12 and timing["hudSecondP95"] < 0.52, timing
        output(
            "Cadencia",
            name,
            metrics["fps"],
            "FPS",
            metrics["p95"],
            "ms P95",
            metrics["over25"],
            "intervalos > 25 ms",
            metrics["settings"],
        )
    r = state("({...a.last,frames:a.last.frames.length})")
    output("Resultados", r)
    assert (
        r["pass"] == total
        and len(r["splits"]) == 3
        and r["jumps"] > 0
        and r["recovered"] == 0
    ), r
    shoot(name + "-meta")
    if opt.practica:
        # Revisar un giro desde su estado original y volver a consultarlo sin
        # escribir una marca de contrarreloj desde el entrenamiento.
        gate = 3 if name == "ampriu" else total - 3
        page.locator("#practiceGate").select_option(str(gate))
        expect = state("a.finishedRun.entries[" + str(gate) + "].motion")
        click('[data-action="practice"]')
        wait("cerler.run.drill && cerler.count>0")
        assert state("a.run.speed") == expect["speed"]
        assert state("a.run.d") == expect["d"]
        assert state("a.run.next") == gate
        wait('cerler.dialog.opened==="practiceEnd"', 45000)
        assert state("a.best.time") == r["time"]
        assert state("a.run.outcomes.length") == 1
        shoot(name + "-practica")
        click('#dialog [data-action="restart"]')
        wait("cerler.run.drill && cerler.count>0")
        assert state("a.run.speed") == expect["speed"]
        click("#pauseBtn")
        click('#dialog [data-action="summary"]')
        assert state("a.run.completed && !a.run.drill")
        assert state("a.dialog.opened") == "finish"
        click('#dialog [data-action="courses"]')
        click("#dialog .close")
        assert state("a.dialog.opened") == "finish"
        assert state("a.best.time") == r["time"]
    click('#dialog [data-action="restart"]')
    wait("cerler.run.clock>3")
    assert state("a.prior.time") == r["time"]
    wait("cerler.sports.ghost.mesh.visible", 25000)
    shoot(name + "-rival")
    click("#pauseBtn")
    click('#dialog [data-action="home"]')
    page.reload()
    startup()
    assert state("a.best.time") == r["time"]
    click('[data-action="records"]')
    assert state("a.dialog.opened") == "records"
    shoot(name + "-marcas")
    # Un tiempo en la otra modalidad o en otra pista no puede ocupar este récord.
    click('[data-difficulty="guia"]' if opt.sin_ayudas else '[data-difficulty="libre"]')
    assert state("!a.dialog.category.record && a.dialog.category.mode!==a.mode")
    assert state("a.best.time") == r["time"]
    click('[data-difficulty="libre"]' if opt.sin_ayudas else '[data-difficulty="guia"]')
    assert state("a.dialog.category.record.time") == r["time"]
    click('[data-snow="suelta"]' if opt.nieve != "suelta" else '[data-snow="dura"]')
    assert state("!a.dialog.category.record && a.dialog.category.surface!==a.surface")
    assert state("a.best.time") == r["time"]
    click(f'[data-snow="{opt.nieve}"]')
    assert state("a.dialog.category.record.time") == r["time"]
    click("#dialog .close")
    assert state("a.course.def.id") == rid


def sensation():
    mix = page.evaluate((ROOT / "pruebas" / "mezcla.js").read_text())
    assert mix[0]["peak"] == 0 and mix[-1]["peak"] < 1e-5, mix
    assert all(mix[k]["rms"] > mix[k - 1]["rms"] for k in range(1, 5)), mix
    assert 0 < mix[5]["rms"] < mix[3]["rms"], mix
    assert mix[6]["ratio"] < 0.94 and mix[7]["ratio"] > 1.06, mix
    assert max(step["peak"] for step in mix) < 1, mix
    # Mando virtual inyectado sólo en esta pestaña de prueba. Los botones
    # táctiles del navegador se comprueban por separado en exercise().
    page.evaluate("""() => {
       const pad=window.testPad={mapping:'standard',connected:true,axes:[0,0],
         buttons:Array.from({length:16},()=>({pressed:false,value:0})),
         vibrationActuator:{playEffect:(mode,params)=>{
           window.pulses.push([mode,params.duration]);return Promise.resolve('complete');
         }}};
       window.pulses=[];
       Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[null,pad]});
       localStorage.setItem('cerler.v1.cogulla.libre',JSON.stringify({time:122.37}));
       localStorage.setItem('cerler.v1.ski2.cogulla.libre.dura',JSON.stringify({time:91.2}));
       localStorage.setItem('cerler.v1.ski4.cogulla.libre.dura',JSON.stringify({time:82.19}));
       localStorage.setItem('cerler.v1.ski3.cogulla.libre.dura',JSON.stringify({time:85.41}));
    }""")
    click("#tune")
    click('[data-difficulty="libre"]')
    click('[data-snow="suelta"]')
    click('[data-snow="dura"]')
    click('[data-camera="chase"]')
    shoot("preferencias")
    click(".prefs summary")
    click('[data-toggle="sound"]')
    assert state("a.audio.enabled")
    assert state("a.recordKey") == "ski6.cogulla.libre.dura"
    assert state(
        "a.legacy===122.37 && a.rollingStart===91.2 && a.priorPhysics===82.19 && a.category(a.mode,a.surface).earlier===85.41 && !a.best"
    )
    assert state("!a.showMeter && a.meter.panel.hidden")
    if state("!!a.render.gpu"):
        page.locator("#dialog [data-quality]").select_option("alta", force=True)
        assert state("a.quality==='alta' && !a.render.budget")
        page.locator("#dialog [data-quality]").select_option("auto", force=True)
        assert state("a.quality==='auto' && !!a.render.budget")
    else:
        assert page.locator("#dialog [data-quality] option[value=auto]").count() == 0
    click("#dialog .primary")
    wait("cerler.view==='race' && !cerler.dirty && cerler.count>0")
    assert state("a.run.speed===0 && a.speedValue.textContent==='0'")
    page.keyboard.press("i")
    wait("cerler.showMeter && cerler.meter.sensor.textContent.startsWith('0,0 km/h')")
    assert page.locator("#telemetry").is_visible()
    assert state("""(() => {
        const panel=a.meter.panel.getBoundingClientRect();
        return ['#firstHint','#score','#raceActions','#raceInfo','#meter'].every(id=>{
          const element=document.querySelector(id);
          if(!element.getClientRects().length)return true;
          const r=element.getBoundingClientRect();
          return panel.left>=r.right||panel.right<=r.left||panel.top>=r.bottom||panel.bottom<=r.top;
        });
    })()""")
    wait("cerler.meter.rate.textContent.match(/^[0-9]+ FPS/)!==null")
    wait("cerler.run?.clock>.2", 35000)
    assert state(
        """Math.abs(Number(a.meter.sensor.textContent.split(' ')[0].replace(',','.'))-3.6*a.sports.run.speed)<.050001"""
    )
    assert state(
        """a.meter.size.textContent.startsWith(a.render.canvas.width+' × '+a.render.canvas.height)"""
    )
    shoot("instrumentos")
    assert state("a.run.surface==='dura' && a.run.condition.name==='Dura'")
    wait("cerler.audio.wind.v.gain.value>.0001")
    page.keyboard.down("Shift")
    page.keyboard.down("ArrowLeft")
    wait("cerler.run.steer<-.25")
    assert state("a.input.current().steer") == -0.41
    page.keyboard.up("ArrowLeft")
    page.keyboard.up("Shift")
    wait("Math.abs(cerler.run.steer)<.06")
    w, h = state("[a.w,a.h]")
    x, y = round(w * 0.42), round(h * 0.56)
    span = max(62, min(w * 0.14, 132))
    end = round(x + 0.69 * span)
    if opt.movil and opt.motor == "chromium":
        session = page.context.new_cdp_session(page)

        def finger(kind, x, y):
            session.send(
                "Input.dispatchTouchEvent",
                {
                    "type": kind,
                    "touchPoints": [] if kind == "touchEnd" else [{"x": x, "y": y}],
                },
            )

        finger("touchStart", x, y)
        finger("touchMove", end, y)
    else:
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(end, y)
    wait(
        "cerler.run.pressure>.63 && cerler.audio.left.v.gain.value>cerler.audio.right.v.gain.value"
    )
    level = state("a.input.current().steer")
    output("Giro analógico y carga izquierda", level, state("a.run.pressure"))
    assert 0.53 < level < 0.68
    assert state("!!a.input.drag")
    shoot("giro-gradual")
    if opt.movil and opt.motor == "chromium":
        finger("touchEnd", 0, 0)
    else:
        page.mouse.up()
    wait("!cerler.input.drag && cerler.input.current().steer===0")
    # Una pérdida de foco o una pausa cancela la pulsación. Soltar Espacio
    # dentro del menú no debe provocar un salto al volver a la pista.
    page.keyboard.down("Space")
    wait("cerler.run.charge>.22")
    page.evaluate("testPad.buttons[9].pressed=true")
    wait("cerler.dialog.opened==='pause'")
    page.keyboard.up("Space")
    page.evaluate("testPad.buttons[9].pressed=false")
    wait("cerler.audio.layers.every(layer=>layer.v.gain.value<.0005)")
    t = state("a.run.clock")
    click('[data-toggle="stable"]')
    click('[data-toggle="technique"]')
    click('[data-toggle="vibration"]')
    assert state("a.run.clock") == t
    click('[data-action="resume"]')
    wait(f"cerler.run.clock>{t + 0.1}")
    assert state("!a.run.airborne && !a.run.wasHeld && a.run.charge===0")
    # El apoyo de cada esquí viene apagado de serie: el interruptor lo muestra.
    wait('!document.querySelector("#balance").hidden')
    page.evaluate("""() => {
        testPad.axes[0]=-.81;
        testPad.buttons[6].value=.52;
        testPad.buttons[2].pressed=true;
    }""")
    wait("cerler.run.brake>.28 && !cerler.chase && cerler.run.pressure<.43")
    assert state("a.input.current().brake>0 && a.input.current().brake<.52")
    page.evaluate("""() => {
        testPad.axes[0]=0;
        testPad.buttons[2].pressed=false;
        testPad.buttons[6].value=0;
        testPad.buttons[7].value=.91;
        testPad.buttons[0].pressed=true;
    }""")
    wait("cerler.run.charge>=.49 && cerler.run.tuck>.6")
    page.evaluate("testPad.buttons[0].pressed=false")
    wait("cerler.run.airborne && cerler.run.airTime>.17")
    airborne = state(
        "[a.run.load,a.audio.left.v.gain.value,a.audio.right.v.gain.value,a.audio.wind.v.gain.value]"
    )
    output("Vuelo, carga, canales I, D y viento", airborne)
    assert max(airborne[:3]) < 0.001 and airborne[3] > 0.0001
    wait("cerler.run.jumps>0")
    assert page.evaluate("pulses.some(([mode,d])=>mode==='dual-rumble'&&d===115)")
    page.evaluate("testPad.connected=false")
    wait("cerler.dialog.opened==='pause'")
    click('#dialog [data-action="home"]')
    click('[data-action="records"]')
    assert "Versión anterior" in page.locator("#dialog").inner_text()
    assert "Salida lanzada" in page.locator("#dialog").inner_text()
    assert "Física anterior" in page.locator("#dialog").inner_text()
    assert "Giros anteriores" in page.locator("#dialog").inner_text()
    click("#dialog .close")
    page.reload()
    startup()
    assert state(
        "a.surface==='dura' && a.technique===true && a.mode==='libre' && !a.audio.enabled && !a.best"
    )
    assert state("a.legacy") == 122.37
    assert state("a.rollingStart===91.2 && a.showMeter && !a.best")
    output("Preferencias, sonido, pausa, mando virtual y persistencia correctos.")


with (
    capture(opt.medir if opt.frecuencias else None, opt.nvidia),
    sync_playwright() as pw,
):
    env = dict(os.environ)
    engine = getattr(pw, opt.motor)
    kwargs = {}
    if opt.motor == "chromium":
        binary = next(
            (
                x
                for x in ("/usr/bin/google-chrome", "/usr/bin/chromium")
                if Path(x).exists()
            ),
            None,
        )
        if binary:
            kwargs["executable_path"] = binary
        flags = ["--no-sandbox", "--disable-dev-shm-usage"]
        if opt.cpu:
            flags += ["--disable-gpu", "--disable-webgl"]
        if opt.nvidia:
            env.update(
                __NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia"
            )
            flags += ["--use-gl=angle", "--use-angle=gl"]
        kwargs["args"] = flags
    if os.environ.get("CERLER_BROWSER"):
        kwargs["executable_path"] = os.environ["CERLER_BROWSER"]
    b = engine.launch(headless=True, env=env, **kwargs)
    width, height = opt.pantalla or (390 if opt.movil else 1360, 800)
    page = b.new_page(
        viewport={"width": width, "height": height},
        has_touch=opt.movil,
    )
    bad = []
    external = []
    page.on("pageerror", lambda e: (bad.append(str(e)), output("ERROR", str(e)[:250])))
    page.on(
        "request",
        lambda r: (
            external.append(r.url)
            if r.url.startswith(("http://", "https://"))
            and (urlparse(r.url).scheme, urlparse(r.url).netloc)
            != (remote.scheme, remote.netloc)
            else None
        ),
    )

    def report(msg):
        if msg.type == "error" or (
            msg.type == "warning"
            and ("GL_INVALID" in msg.text or "WebGL: INVALID" in msg.text)
        ):
            output("Navegador", msg.text[:320])
            if any(
                k in msg.text
                for k in (
                    "focus-without-user-activation",
                    "THREE.WebGLProgram",
                    "Shader Error",
                    "WebGL: INVALID",
                    "GL_INVALID_",
                )
            ):
                bad.append(msg.text[:600])

    page.on("console", report)
    url = (
        opt.url
        or (
            opt.directorio.resolve()
            / ("Cerler-ligero.html" if opt.ligero else "index.html")
        ).as_uri()
    )
    if opt.cpu:
        url = url.split("#")[0] + "#cpu"
    try:
        if opt.incrustado:
            embedded()
            kind = "incrustado"
        else:
            page.goto(url, timeout=115000)
            startup()
            if opt.paisaje:
                landscape()
            elif opt.realismo:
                realism()
            elif opt.sensacion:
                sensation()
            elif opt.montana:
                mountain()
            elif opt.completa:
                for name in ROUTES if opt.pista == "todas" else [opt.pista]:
                    complete(name)
            else:
                exercise()
            kind = "móvil" if opt.movil else "escritorio"
        assert not bad and not external, (bad, external)
        output("OK", opt.motor, kind)
    except Exception:
        output(
            "Estado",
            page.evaluate(
                """() => [document.querySelector('#boot')?.innerText,window.cerler?.view,window.cerler?.dialog.opened,window.cerler?.run?.clock]"""
            ),
        )
        shoot("error")
        raise
    finally:
        b.close()
