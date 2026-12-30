"""Ensayo del vestuario de Cerler en Chrome, sin servidor ni perfil personal.

Usa el index.html local. Tras generar la web, --dist carga dist/ desde un
origen HTTPS simulado por Playwright. No se entra en una partida.
"""

import argparse
import os
import re
import shutil
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://cerler.test/"
KEY = "cerler.v1.equipo"
PIECES = ("all", "jacket", "pants", "helmet", "glasses", "gloves", "poles", "skis", "boots")
MODELS = {"arista", "bruma", "umbra", "ritmo", "duna", "orbita"}
FRAMES = {"yellow", "white", "silver", "gold", "black", "white-rave"}
SIZES = [(320, 568), (375, 553), (360, 640), (393, 698), (390, 844), (430, 932), (768, 1024),
         (844, 390), (568, 320), (1920, 1080), (1280, 800)]
LATCH = '[data-ward="latch"]'
SAVE = '[data-ward="save"]'


def options():
    parser = argparse.ArgumentParser(description=__doc__)
    engine = parser.add_mutually_exclusive_group()
    engine.add_argument("--nvidia", action="store_true", help="Usar la GPU dedicada de Linux.")
    engine.add_argument("--cpu", action="store_true", help="Desactivar WebGL y probar el rasterizador.")
    parser.add_argument("--movil", action="store_true", help="Usar Chrome táctil y pulsaciones con el dedo.")
    parser.add_argument("--capturas", type=Path, metavar="DIR")
    parser.add_argument("--dist", type=Path, nargs="?", const=ROOT / "dist", metavar="DIR")
    args = parser.parse_args()
    if args.dist:
        args.dist = args.dist.resolve()
    if not ((args.dist or ROOT) / "index.html").is_file():
        parser.error("Falta index.html en " + str(args.dist or ROOT))
    if args.capturas:
        args.capturas.mkdir(parents=True, exist_ok=True)
    return args


def chrome(args):
    flags = ["--disable-dev-shm-usage", "--disable-background-networking"]
    env = dict(os.environ)
    if args.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
        flags += ["--use-gl=angle", "--use-angle=gl"]
    elif args.cpu:
        flags += ["--disable-gpu", "--disable-webgl"]
    return {
        "headless": True,
        "executable_path": shutil.which("google-chrome") or shutil.which("chromium"),
        "args": flags,
        "env": env,
    }


# El id de la miniatura debe corresponder a la pestaña actual aunque una
# imagen anterior termine de descodificarse después del cambio de pestaña.
READY = """() => {
    const w=cerler.dialog.wardrobe;
    if (!w || w.frame || w.motion || !w.canvas.width || w.model.part!==w.pose) return false;
    const buttons=[...document.querySelectorAll('#dialog .wRack [data-design]')];
    return buttons.length===6 && buttons.every(b =>
        w.rack.get(w.piece+'-'+b.dataset.design)===b.querySelector('canvas'));
}"""

# Huella para comparar las imágenes de esta ejecución. No comparamos contra
# una captura dorada ni exigimos un número concreto de píxeles por modelo.
PICTURE = """c => {
    const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let coverage=0, edge=0, hash=0;
    for (let i=0; i<pixels.length; i+=4) {
        const a=pixels[i+3];
        if (a>128) coverage++;
        if (a>15 && a<240) edge++;
        if (a) hash=Math.imul(hash ^ i ^ (pixels[i]<<16 | pixels[i+1]<<8 | pixels[i+2]),16777619);
    }
    const area=c.width*c.height;
    return {hash,coverage:coverage/area,edge:edge/Math.sqrt(area),
        smooth:getComputedStyle(c).imageRendering==='auto'};
}"""

# El punto de activación de cada control debe ser suyo, incluso cuando hay
# elementos flotantes sobre el lienzo. En horizontal estrecho el botón de
# restablecer se omite deliberadamente, pero la tecla Inicio sigue disponible.
LAYOUT = """() => {
    const panel=document.querySelector('#dialog'), bounds=panel.getBoundingClientRect();
    const problems=[];
    const near=(a,b)=>a>=b-1;
    const contains=(a,b)=>near(b.left,a.left)&&near(b.top,a.top)&&near(a.right,b.right)&&near(a.bottom,b.bottom);
    if (!contains({left:0,top:0,right:innerWidth,bottom:innerHeight},bounds)) problems.push('panel fuera de pantalla');
    if (!near(panel.clientWidth,panel.scrollWidth)||!near(panel.clientHeight,panel.scrollHeight)) problems.push('panel desbordado');
    for (const e of panel.querySelectorAll('button,#kitPreview,.wSample canvas')) {
        const r=e.getBoundingClientRect();
        if (e.hidden && e.dataset.ward==='latch') continue;
        if (!r.width && e.dataset.ward==='front' && innerWidth>innerHeight) continue;
        const id=e.getAttribute('aria-label')||e.innerText||e.closest('button')?.dataset.design;
        const target=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        if (!contains(bounds,r)||r.width<1||r.height<1||getComputedStyle(e).visibility!=='visible')
            problems.push([id,'fuera del panel o invisible']);
        else if (!(e.closest('button')??e).contains(target)) problems.push([id,'tapado por',target?.outerHTML.slice(0,90)]);
        if (e.matches('button') && (!id?.trim() || e.disabled)) problems.push([id,'inactivo o sin nombre']);
    }
    // Un rótulo puede quedar cortado o montado sobre el vecino aunque su botón
    // siga dentro del panel. Medir el texto dibujado, no la caja.
    for (const e of panel.querySelectorAll('button,.wState')) {
        const box=e.getBoundingClientRect(), text=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
        while (box.width && text.nextNode()) {
            const range=document.createRange();
            range.selectNodeContents(text.currentNode);
            for (const r of range.getClientRects())
                if (r.width>1 && (r.left<box.left-1 || r.right>box.right+1)) problems.push([text.currentNode.data,'texto cortado']);
        }
    }
    return problems;
}"""


class Wardrobe:
    def __init__(self, page, args):
        self.page, self.args = page, args
        self.errors = []
        page.set_default_timeout(45000)
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("console", self.console)
        if args.dist:
            page.route("**/*", self.serve)

    def serve(self, route):
        url = route.request.url
        relative = unquote(urlsplit(url).path).lstrip("/") or "index.html"
        file = (self.args.dist / relative).resolve()
        if not url.startswith(ORIGIN) or self.args.dist not in file.parents or not file.is_file():
            self.errors.append("Petición imprevista " + url[:160])
            return route.abort()
        route.fulfill(path=file)

    def console(self, msg):
        if msg.type == "error" or (
            msg.type == "warning" and re.search(r"INVALID_(?:OPERATION|ENUM|VALUE)|CONTEXT_LOST|context lost|OUT_OF_MEMORY", msg.text, re.I)
        ):
            self.errors.append(msg.text[:320])

    def check(self):
        assert not self.errors, self.errors
        error = self.page.evaluate("""() => {
            const gl=cerler.render.gpu?.getContext();
            return gl && (gl.isContextLost() || gl.getError());
        }""")
        assert not error, ("Error de WebGL", error)

    def load(self, reload=False):
        page = self.page
        if reload:
            page.reload(wait_until="domcontentloaded", timeout=140000)
        else:
            url = ORIGIN if self.args.dist else (ROOT / "index.html").as_uri()
            page.goto(url, wait_until="domcontentloaded", timeout=140000)
        page.wait_for_function("""() => {
            const s=document.querySelector('#splash');
            return (window.cerler?.stage.classList.contains('ready') && s.hidden)
                || s?.dataset.phase==='error';
        }""", timeout=140000)
        assert page.evaluate("window.cerler?.view==='home'"), self.errors
        gpu = page.evaluate("!!cerler.render.gpu")
        if self.args.cpu or self.args.nvidia:
            assert gpu == self.args.nvidia, page.evaluate("[cerler.render.mode,cerler.gpuName]")
        self.check()
        print("Portada", page.evaluate("cerler.render.mode"), "·", page.url, flush=True)

    def click(self, selector):
        button = self.page.locator(selector)
        if self.args.movil:
            button.tap()
        else:
            button.click()

    def shot(self, name):
        if self.args.capturas:
            self.page.screenshot(path=self.args.capturas / (name + ".png"))

    def ready(self):
        self.page.wait_for_function(READY)
        self.check()

    def open(self, keyboard=False):
        if keyboard:
            self.page.keyboard.press("u")
        else:
            self.click("#wardrobeBtn")
        self.page.wait_for_selector("#kitPreview")
        self.ready()
        assert self.page.evaluate("document.activeElement?.dataset.piece==='all'")

    def closed(self):
        self.page.wait_for_function("""!cerler.dialog.opened && !cerler.dialog.wardrobe &&
            !document.querySelector('#kitPreview') && document.activeElement?.id==='wardrobeBtn'""")
        self.check()

    def tab(self, piece):
        self.click(f'[data-piece="{piece}"]')
        self.ready()
        assert self.page.evaluate("cerler.dialog.wardrobe.piece") == piece
        assert self.page.locator(f'[data-piece="{piece}"]').get_attribute("aria-pressed") == "true"

    def choose(self, model):
        sel = f'[data-design="{model}"]'
        self.click(sel)
        self.ready()
        assert self.page.locator(sel).get_attribute("aria-pressed") == "true", model

    def pose(self, pose):
        self.click(f'[data-pose="{pose}"]')
        self.ready()
        assert self.page.evaluate("cerler.dialog.wardrobe.pose") == pose

    def layout(self):
        problems = self.page.evaluate(LAYOUT)
        assert not problems, (self.page.viewport_size, problems)


    def catalogue(self, piece):
        buttons = self.page.locator(".wRack [data-design]")
        models = buttons.evaluate_all("buttons => buttons.map(b => b.dataset.design)")
        assert set(models) == (FRAMES if piece == "glasses" else MODELS), (piece, models)
        images = self.page.locator(".wRack canvas").evaluate_all("items => items.map(" + PICTURE + ")")
        assert len({photo["hash"] for photo in images}) == len(models), ("Miniaturas repetidas", piece)
        for model, photo in zip(models, images):
            # La cobertura elimina fotos vacías o sin fondo transparente.
            # El número de píxeles de transición se normaliza por longitud.
            assert photo["smooth"] and photo["edge"] > 0.1, ("Sin suavizado", piece, model, photo)
            assert 0.002 < photo["coverage"] < 0.98, ("Encuadre vacío o saturado", piece, model, photo)
        preview = self.page.locator("#kitPreview").evaluate(PICTURE)
        assert preview["smooth"] and preview["coverage"] > 0.001, ("Modelo vacío", piece, preview)
        self.layout()
        self.shot(piece)
        return models

    def camera(self):
        page = self.page
        preview = page.locator("#kitPreview")
        read = "() => {const w=cerler.dialog.wardrobe;return [w.angle,w.el,w.zoom,w.offset]}"
        start = page.evaluate(read)
        before = preview.evaluate(PICTURE)
        self.click('[data-ward="left"]')
        self.ready()
        assert page.evaluate(read)[0] != start[0]
        self.click('[data-ward="right"]')
        self.ready()
        assert page.evaluate(read) == start
        # Arrastrar en proporción a la vista. No anclar el ensayo al tamaño
        # del lienzo ni a la posición del cuadro de diálogo.
        box = preview.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + box["width"] * 0.19, y + box["height"] * 0.08)
        page.mouse.up()
        self.ready()
        rotated = page.evaluate(read)
        assert rotated[0] != start[0] and rotated[1] != start[1]
        assert preview.evaluate(PICTURE)["hash"] != before["hash"]
        self.click('[data-ward="zoom"]')
        self.ready()
        zoomed = page.evaluate(read)
        assert zoomed[2] > 1
        preview.press("ArrowDown")
        self.ready()
        assert page.evaluate(read)[3] != zoomed[3]
        preview.press("ArrowRight")
        self.ready()
        assert page.evaluate(read)[0] != rotated[0]
        preview.press("Home")
        self.ready()
        assert page.evaluate(read) == start
        # El foco circula dentro del panel al pasar sus dos extremos.
        page.keyboard.press("Shift+Tab")
        assert page.locator(SAVE).evaluate("e => e===document.activeElement")
        page.keyboard.press("Tab")
        assert preview.evaluate("e => e===document.activeElement")

    def sizes(self):
        for width, height in SIZES:
            self.page.set_viewport_size({"width": width, "height": height})
            self.page.evaluate("""() => new Promise(resolve =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())))""")
            self.ready()
            self.layout()
            self.shot(f"cierres-{width}x{height}")
        print("Panel y controles accesibles en", len(SIZES), "tamaños", flush=True)

    def latches(self, models):
        page = self.page
        self.pose("closure")
        latch = page.locator(LATCH)
        latch.wait_for(state="visible")
        # Invertir el movimiento en el propio navegador, sin que la latencia
        # de Playwright haga llegar el segundo clic después del fin del giro.
        reversal = latch.evaluate("""async button => {
            const w=cerler.dialog.wardrobe;
            button.click();
            for(let i=0; i<10 && w.motion && w.opened===0; i++)
                await new Promise(requestAnimationFrame);
            const partial=w.opened;
            button.click();
            return [partial, w.motion?.from, w.motion?.to];
        }""")
        assert 0 < reversal[0] < 1 and reversal[1:] == [reversal[0], 0], reversal
        self.ready()
        assert page.evaluate("cerler.dialog.wardrobe.opened===0")
        # La preferencia cambia con el panel ya abierto. Inspeccionar el
        # estado justo al pulsar para detectar cualquier animación residual.
        page.emulate_media(reduced_motion="reduce")
        preview = page.locator("#kitPreview")
        for model in models:
            self.choose(model)
            assert latch.is_visible() and "Abrir" in latch.get_attribute("aria-label")
            closed = preview.evaluate(PICTURE)
            for target in (1, 0):
                state = latch.evaluate("""button => {
                    button.click();
                    const w=cerler.dialog.wardrobe;
                    return [w.opened, !!w.motion, w.unlatched];
                }""")
                assert state == [target, False, bool(target)], (model, state)
                self.ready()
                assert page.evaluate("cerler.dialog.wardrobe.model.opened") == target
                photo = preview.evaluate(PICTURE)
                assert photo["coverage"] > 0.01
                if target:
                    assert "Cerrar" in latch.get_attribute("aria-label")
                    assert photo["hash"] != closed["hash"], ("Cierre inmóvil", model)
                    self.shot("abierta-" + model)
                else:
                    assert abs(photo["coverage"] - closed["coverage"]) < 0.001, ("Cierre sin retorno", model)
        self.choose("")
        assert latch.is_hidden()
        self.choose("bruma")
        self.sizes()
        print("Seis pares de botas, giro reversible y movimiento reducido", flush=True)

    def choice(self):
        return self.page.evaluate("cerler.dialog.wardrobe.choice")

    def accessories(self):
        # El peto oculta la mochila. Al retirarlo debe recuperarse la opción
        # anterior. Pulsar mochila con el peto activo también debe sustituirlo.
        for key, bib, pack in [
            ("bib", True, False), ("bib", False, True),
            ("bib", True, False), ("pack", False, True), ("bib", True, False),
        ]:
            self.click(f'[data-ward="{key}"]')
            self.ready()
            choice = self.choice()
            for item, value in (("pack", pack), ("bib", bib)):
                assert choice[item] == value
                button = self.page.locator(f'[data-ward="{item}"]')
                assert button.get_attribute("aria-pressed") == str(value).lower()
        self.pose("bib")
        self.layout()
        self.shot("peto")
        self.pose("all")

    def mix(self):
        page = self.page
        self.open(keyboard=True)
        self.choose("arista")
        selected = {
            "jacket": "duna", "pants": "umbra", "helmet": "orbita",
            "gloves": "ritmo", "glasses": "white-rave", "poles": "duna",
            "boots": "bruma", "skis": "arista",
        }
        assert set(page.evaluate("Object.keys(cerler.data.wardrobe || {})")) >= set(PIECES)
        assert set(page.locator("[data-piece]").evaluate_all("bs=>bs.map(b=>b.dataset.piece)")) == set(PIECES)
        for piece in PIECES:
            if piece != "all":
                self.tab(piece)
            models = self.catalogue(piece)
            if piece == "boots":
                self.latches(models)
            elif piece != "all":
                self.choose(selected[piece])
            if piece == "jacket":
                self.accessories()
            elif piece == "glasses":
                self.pose("helmet")
            elif piece == "gloves":
                self.pose("grip")
        self.tab("all")
        expected = dict(selected, bib=True, pack=False)
        assert self.choice() == expected, self.choice()
        self.shot("mezcla")
        print("Nueve categorías y 54 miniaturas suavizadas", flush=True)
        return expected

    def stored(self):
        return self.page.evaluate("key => JSON.parse(localStorage.getItem(key))", KEY)

    def save(self, expected):
        self.click(SAVE)
        self.closed()
        assert self.page.evaluate("cerler.kit") == expected
        assert self.page.evaluate("cerler.resort.kit") == expected

    def temporary(self, saved):
        page = self.page
        # Desactivar el acceso sólo al guardar la última mezcla. Restituir la
        # propiedad y leer la selección anterior confirma que no se sobrescribió.
        self.open()
        self.choose("ritmo")
        current = self.choice()
        assert current != saved
        page.evaluate("""() => {
            window.restoreStorage=Object.getOwnPropertyDescriptor(window,'localStorage');
            Object.defineProperty(window,'localStorage',{configurable:true,get(){
                throw new DOMException('Almacenamiento desactivado','SecurityError');
            }});
        }""")
        try:
            self.save(current)
            assert "sesión" in page.locator("#notice").text_content()
            self.open(keyboard=True)
            assert self.choice() == current
            self.click('#dialog [data-action="dismiss"]')
            self.closed()
        finally:
            page.evaluate("""() => {
                Object.defineProperty(window,'localStorage',window.restoreStorage);
                delete window.restoreStorage;
            }""")
        assert self.stored() == saved

    def run(self):
        self.load()
        initial, stored = self.page.evaluate("cerler.kit"), self.stored()
        self.open()
        self.choose("ritmo")
        assert self.choice() != initial
        self.pose("turn")
        self.pose("jump")
        self.pose("all")
        self.camera()
        self.page.keyboard.press("Escape")
        self.closed()
        assert self.page.evaluate("cerler.kit") == initial and self.stored() == stored
        print("Descarte, teclado, arrastre y zoom verificados", flush=True)
        expected = self.mix()
        self.save(expected)
        assert self.stored() == expected
        self.load(reload=True)
        assert self.page.evaluate("cerler.kit") == expected
        self.temporary(expected)
        self.check()
        print("Guardado, recarga, foco y equipación sin almacenamiento verificados", flush=True)


def main():
    args = options()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(**chrome(args))
        try:
            page = browser.new_page(
                viewport={"width": 390, "height": 844} if args.movil else {"width": 1280, "height": 800},
                is_mobile=args.movil, has_touch=args.movil, reduced_motion="no-preference",
                service_workers="block",
            )
            test = Wardrobe(page, args)
            try:
                test.run()
            except Exception:
                if test.errors:
                    print("Errores en el navegador", test.errors, flush=True)
                if not page.is_closed():
                    test.shot("fallo")
                raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
