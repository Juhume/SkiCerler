"""Comprueba los consejos de la carga y el enlace de reto.

Sólo en táctil y en la edición web, de uno en uno y cada uno una vez: jugar
en el ordenador, girar el teléfono si está en vertical y, en el iPhone,
instalar la web para quitar las barras de Safari. Girar el teléfono con el
consejo a la vista pasa al siguiente. Ninguno puede tapar la salida rápida,
el rótulo ni el pie de la carga en ningún tamaño de teléfono. En la portada
del iPhone, el botón de pantalla completa abre la hoja de instalar. Abierta
desde la pantalla de inicio no sale nada. Un enlace ?reto=ampriu abre esa
contrarreloj Sin ayudas, sin portada.

  node herramientas/servir.mjs --port 4173
  uv run --no-project --with playwright==1.66.0 python pruebas/aviso_ordenador.py
"""

import argparse
import shutil
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright
from zonas_tactiles import SCREENS

PHONE = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
)
IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
)
# Sin GPU: la carga sigue su curso por el camino del procesador.
ARGS = ["--disable-gpu", "--disable-webgl"]
READY = "window.cerler?.stage.classList.contains('ready')"
SHOWN = "!document.getElementById('bootDesk').hidden"
CLOSED = "document.getElementById('bootDesk').hidden"
STEP = "document.getElementById('bootDesk').dataset.step"
TITLE = "#bootDeskTitle"
# La tarjeta entra con un pequeño salto: se mide cuando ya ha llegado.
SETTLE = "Promise.all(document.getElementById('bootDesk').getAnimations().map(a=>a.finished)).then(()=>true)"

GEOMETRY = """([top,side,bottom]) => {
  const $=s=>document.querySelector(s), box=el=>el.getBoundingClientRect();
  const card=$('#bootDesk'), issues=[];
  const r=box(card), w=innerWidth, h=innerHeight;
  const apart=(a,b)=>a.right<=b.left+.5||a.left>=b.right-.5||a.bottom<=b.top+.5||a.top>=b.bottom-.5;
  if(r.top<top-.5||r.left<side-.5||r.right>w-side+.5||r.bottom>h-bottom+.5) issues.push('área segura');
  if(card.scrollWidth>card.clientWidth+1||card.scrollHeight>card.clientHeight+1) issues.push('desborda');
  for(const b of card.querySelectorAll('button')){
    if(b.hidden) continue;
    const q=box(b);
    if(q.height<43.9||q.width<43.9) issues.push('toque '+b.id);
    if(q.left<r.left-.5||q.right>r.right+.5||q.top<r.top-.5||q.bottom>r.bottom+.5) issues.push('fuera '+b.id);
    if(!b.contains(document.elementFromPoint(q.left+q.width/2,q.top+q.height/2))) issues.push('tapado '+b.id);
  }
  for(const id of ['bootPlay','modelWord','modelHeight','boot']){
    const el=document.getElementById(id);
    if(el.hidden||!box(el).width) continue;
    if(!apart(box(el),r)) issues.push('tapa '+id);
  }
  const title=$('#bootDeskTitle'), line=parseFloat(getComputedStyle(title).lineHeight);
  return {rect:[r.left,r.top,r.width,r.height].map(Math.round),
          lines:Math.round(box(title).height/line), issues};
}"""

# La hoja de instalar cuelga del botón, dentro de la pantalla y sin barra.
POPOVER = """() => {
  const pop=document.getElementById('homePop'), button=document.querySelector('#bar .fs');
  const p=pop.getBoundingClientRect(), b=button.getBoundingClientRect(), issues=[];
  if(pop.hidden) issues.push('cerrada');
  if(button.getAttribute('aria-expanded')!=='true') issues.push('aria');
  if(p.top<b.bottom||p.left<0||p.right>innerWidth+.5||p.bottom>innerHeight+.5) issues.push('fuera');
  if(pop.scrollHeight>pop.clientHeight+1) issues.push('desborda');
  const close=pop.querySelector('.close').getBoundingClientRect();
  if(close.width<43.9||close.height<43.9) issues.push('toque');
  if(pop.querySelectorAll('.homeSteps li').length!==2) issues.push('pasos');
  return issues;
}"""

CHALLENGE = """() => {
  const a=cerler;
  return a.view==='race' && a.course.def.slug==='ampriu' && a.mode==='libre' &&
    a.surface==='pista' && !a.freeSki && !a.run.freeSki;
}"""


def phone(browser, width=390, height=844, share=None, agent=PHONE, standalone=False, seen=()):
    ctx = browser.new_context(
        viewport={"width": width, "height": height},
        is_mobile=True,
        has_touch=True,
        device_scale_factor=1,
        user_agent=agent,
    )
    # Fijar si hay menú de compartir: Chrome de escritorio no lo tiene.
    script = "delete Navigator.prototype.share;"
    # Safari del iPhone no tiene pantalla completa para la página.
    if agent == IPHONE:
        script += "delete Element.prototype.requestFullscreen;delete Element.prototype.webkitRequestFullscreen;"
    if standalone:
        script += "Object.defineProperty(Navigator.prototype,'standalone',{get:()=>true});"
    for key in seen:
        script += f"localStorage.setItem('cerler.v1.{key}','true');"
    if share == "ok":
        script += "navigator.share=async(data)=>{window.shared=data};"
    elif share == "abort":
        script += "navigator.share=async()=>{throw new DOMException('cancelado','AbortError')};"
    ctx.add_init_script(script)
    return ctx


def hold(page):
    """Retiene la estación para que la carga no termine durante los toques.

    Soltada, deja pasar también lo que se pida después."""
    held, gate = [], {"open": False}

    def stop(route):
        if gate["open"]:
            route.continue_()
        else:
            held.append(route)

    def release():
        gate["open"] = True
        for route in held:
            route.continue_()

    page.route("**/recursos/estacion.bin*", stop)
    return release


def watch(page, errors):
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))


def step(page, name):
    page.wait_for_function(f"{STEP}==='{name}' && !document.getElementById('bootDesk').hidden")


def flag(page, key):
    return page.evaluate(f"localStorage.getItem('cerler.v1.{key}')")


def main(o):
    base = o.url.rstrip("/") + "/"
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("google-chrome"), args=ARGS)

        # Reto en el teléfono: consejo sin salida rápida, enlace copiado,
        # luego girar el móvil y llegada directa a la salida de Ampriu.
        ctx = phone(browser)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=base)
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        release = hold(page)
        page.goto(base + "?reto=ampriu", wait_until="commit")
        step(page, "ordenador")
        assert page.locator("#bootPlay").is_hidden(), "el reto no necesita salida rápida"
        assert flag(page, "ordenador") == "true" and flag(page, "girar") is None
        assert page.locator(TITLE).inner_text().lower() == "juega en el ordenador"
        assert page.locator("#bootDeskSend").inner_text() == "Copiar enlace"
        page.click("#bootDeskSend")
        page.wait_for_function("document.getElementById('bootDeskSend').textContent==='Enlace copiado'")
        assert page.evaluate("navigator.clipboard.readText()") == base + "?reto=ampriu"
        step(page, "girar")
        assert page.locator(TITLE).inner_text().lower() == "gira el móvil"
        assert page.locator("#bootDeskSend").is_hidden()
        page.click("#bootDeskStay")
        page.wait_for_function(CLOSED)
        release()
        page.wait_for_function(READY)
        page.wait_for_function(CHALLENGE)
        # Una sola vez: al volver ya no aparece.
        page.reload(wait_until="commit")
        page.wait_for_function("document.getElementById('bootMeter')")
        page.wait_for_timeout(800)
        assert page.locator("#bootDesk").is_hidden()
        page.wait_for_function(READY)
        assert page.locator("#bootDesk").is_hidden()
        ctx.close()
        print("Reto en el teléfono · ordenador, enlace copiado, girar, salida directa y una sola vez.")

        # Sin reto: los consejos conviven con la salida rápida y se cierran.
        ctx = phone(browser)
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        release = hold(page)
        page.goto(base, wait_until="commit")
        step(page, "ordenador")
        assert page.locator("#bootPlay").inner_text() == "Salida rápida · Esquí libre"
        page.click("#bootDeskStay")
        step(page, "girar")
        page.click("#bootDeskStay")
        page.wait_for_function(CLOSED)
        assert page.locator("#bootPlay").is_visible()
        release()
        ctx.close()

        # Con menú de compartir: «Enviármelo» envía la dirección y pasa al
        # siguiente consejo. Cancelar el menú deja la tarjeta como estaba.
        for share in ("ok", "abort"):
            ctx = phone(browser, share=share)
            page = ctx.new_page()
            watch(page, errors)
            release = hold(page)
            page.goto(base + "?reto=ampriu", wait_until="commit")
            step(page, "ordenador")
            assert page.locator("#bootDeskSend").inner_text() == "Enviármelo"
            page.click("#bootDeskSend")
            if share == "ok":
                step(page, "girar")
                assert page.evaluate("window.shared.url") == base + "?reto=ampriu"
            else:
                page.wait_for_timeout(300)
                assert page.evaluate(
                    f"{STEP}==='ordenador' && !document.getElementById('bootDesk').hidden && "
                    "!document.getElementById('bootDeskSend').hidden && "
                    "document.getElementById('bootDeskText').hidden"
                )
            release()
            ctx.close()
        print("Compartir · envío, cancelación y cierre con «Seguir aquí».")

        # iPhone: ordenador, girar y, al tumbarlo, cómo instalarlo. Una vez.
        ctx = phone(browser, agent=IPHONE)
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        release = hold(page)
        page.goto(base, wait_until="commit")
        step(page, "ordenador")
        page.click("#bootDeskStay")
        step(page, "girar")
        # Girar el teléfono cumple el consejo y pasa al siguiente.
        page.set_viewport_size({"width": 844, "height": 390})
        step(page, "inicio")
        assert page.locator(TITLE).inner_text().lower() == "instálalo como una app"
        assert page.locator("#bootDesk .homeSteps li").count() == 2
        assert page.locator("#bootDeskSend").is_hidden()
        assert page.locator("#bootDeskStay").inner_text() == "Entendido"
        assert flag(page, "girar") == "true" and flag(page, "inicio") == "true"
        page.click("#bootDeskStay")
        page.wait_for_function(CLOSED)
        release()
        # En la portada, el botón de pantalla completa abre la hoja de
        # instalar. El de la travesía no sirve en el iPhone y se oculta.
        page.wait_for_function(READY)
        full = page.locator("#bar .fs")
        assert full.is_visible(), "el iPhone conserva el botón de pantalla completa"
        assert page.evaluate("[...document.querySelectorAll('.fs')].every(b=>b.hidden===!b.closest('#bar'))")
        full.click()
        page.wait_for_function("!document.getElementById('homePop').hidden")
        assert not page.evaluate(POPOVER), page.evaluate(POPOVER)
        # Al girar con la hoja abierta, sigue colgando de su botón.
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(400)
        assert not page.evaluate(POPOVER), page.evaluate(POPOVER)
        page.click("#homePop .close")
        assert page.locator("#homePop").is_hidden()
        assert full.get_attribute("aria-expanded") == "false"
        full.click()
        assert page.locator("#homePop").is_visible()
        full.click()
        assert page.locator("#homePop").is_hidden()
        page.reload(wait_until="commit")
        page.wait_for_function("document.getElementById('bootMeter')")
        page.wait_for_timeout(800)
        assert page.locator("#bootDesk").is_hidden()
        ctx.close()

        # Recomendado ya el ordenador otro día, sale girar y luego instalar.
        ctx = phone(browser, agent=IPHONE, seen=("ordenador",))
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        release = hold(page)
        page.goto(base + "?reto=ampriu", wait_until="commit")
        step(page, "girar")
        page.click("#bootDeskStay")
        step(page, "inicio")
        page.click("#bootDeskStay")
        page.wait_for_function(CLOSED)
        release()
        page.wait_for_function(READY)
        page.wait_for_function(CHALLENGE)
        ctx.close()

        # Abierta desde la pantalla de inicio: ni consejos ni botón.
        ctx = phone(browser, agent=IPHONE, standalone=True)
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        page.goto(base, wait_until="commit")
        page.wait_for_function(READY)
        assert page.locator("#bootDesk").is_hidden()
        assert flag(page, "ordenador") is None and flag(page, "girar") is None
        assert page.locator("#bar .fs").is_hidden()
        # El manifiesto y los iconos con los que se instala.
        href = page.get_attribute('link[rel="manifest"]', "href")
        manifest = page.request.get(base + href)
        assert manifest.ok and manifest.headers["content-type"].startswith("application/manifest+json")
        data = manifest.json()
        folder = base + href.rsplit("/", 1)[0] + "/"
        assert data["display"] == "fullscreen" and urljoin(folder, data["start_url"]) == base
        touch = page.get_attribute('link[rel="apple-touch-icon"]', "href")
        for src in [base + touch] + [urljoin(folder, i["src"]) for i in data["icons"]]:
            icon = page.request.get(src)
            assert icon.ok and icon.headers["content-type"] == "image/png", src
        ctx.close()
        print("iPhone · girar al tumbarlo, instalar, hoja del botón de pantalla completa y web instalada sin consejos.")

        # En el ordenador no hay consejos y el reto también va directo.
        ctx = browser.new_context(viewport={"width": 1280, "height": 720})
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        page.goto(base + "?reto=ampriu", wait_until="commit")
        page.wait_for_function(READY)
        assert page.locator("#bootDesk").is_hidden()
        page.wait_for_function(CHALLENGE)
        # Un nombre que no existe abre la portada de siempre.
        page.goto(base + "?reto=tobogan", wait_until="commit")
        page.wait_for_function(READY)
        assert page.evaluate("cerler.view==='home'")
        ctx.close()
        print("Ordenador · sin consejos, reto directo y nombre desconocido a la portada.")

        # Geometría en los tamaños de teléfono y tableta del HUD con cada
        # consejo: el del ordenador, girar (teléfono en vertical) e instalar.
        bad = 0
        passes = [
            ("ordenador", {}),
            ("girar o inicio", {"agent": IPHONE, "seen": ("ordenador",)}),
            ("inicio", {"agent": IPHONE, "seen": ("ordenador", "girar")}),
        ]
        for label, options in passes:
            for width, height, top, side, bottom in SCREENS:
                ctx = phone(browser, width, height, **options)
                page = ctx.new_page()
                watch(page, errors)
                cdp = ctx.new_cdp_session(page)
                cdp.send(
                    "Emulation.setSafeAreaInsetsOverride",
                    {"insets": {"top": top, "bottom": bottom, "left": side, "right": side}},
                )
                # Con la estación retenida, el consejo se mide sobre la carga.
                # Sin retenerla, un equipo rápido funde la carga antes de medir
                # y el lienzo del juego queda encima de los botones.
                release = hold(page)
                page.goto(base, wait_until="commit")
                page.wait_for_function(SHOWN)
                page.evaluate("document.fonts.ready.then(()=>true)")
                page.evaluate(SETTLE)
                row = page.evaluate(GEOMETRY, [top, side, bottom])
                shown = page.evaluate(STEP)
                expected = label
                if label == "girar o inicio":
                    expected = "girar" if height > width and width < 600 else "inicio"
                if shown != expected:
                    row["issues"].append(f"consejo {shown}")
                if row["issues"]:
                    bad += 1
                    print(width, height, shown, row, flush=True)
                elif o.detalle:
                    print(width, height, shown, row["rect"], row["lines"], "líneas")
                release()
                ctx.close()
        browser.close()
    errors = [e for e in errors if "net::ERR_ABORTED" not in e]
    print(
        f"Consejos de la carga · {len(SCREENS)} tamaños con cada consejo, {bad} con problemas. {len(errors)} errores JS."
    )
    assert not bad and not errors, errors[:4]


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--detalle", action="store_true")
    main(p.parse_args())
