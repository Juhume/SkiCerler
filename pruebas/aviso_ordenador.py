"""Comprueba el aviso del ordenador en la carga y el enlace de reto.

El aviso sale una vez, sólo en táctil y en la edición web. No puede tapar la
salida rápida, el rótulo ni el pie de la carga en ningún tamaño de teléfono.
Un enlace ?reto=ampriu abre esa contrarreloj Sin ayudas, sin portada.

  node herramientas/servir.mjs --port 4173
  uv run --no-project --with playwright==1.66.0 python pruebas/aviso_ordenador.py
"""

import argparse
import shutil

from playwright.sync_api import sync_playwright
from zonas_tactiles import SCREENS

PHONE = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
)
# Sin GPU: la carga sigue su curso por el camino del procesador.
ARGS = ["--disable-gpu", "--disable-webgl"]
READY = "window.cerler?.stage.classList.contains('ready')"
SHOWN = "!document.getElementById('bootDesk').hidden"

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
  const text=$('#bootDeskText'), line=parseFloat(getComputedStyle(text).lineHeight);
  return {rect:[r.left,r.top,r.width,r.height].map(Math.round),
          lines:Math.round(box(text).height/line), issues};
}"""

CHALLENGE = """() => {
  const a=cerler;
  return a.view==='race' && a.course.def.slug==='ampriu' && a.mode==='libre' &&
    a.surface==='pista' && !a.freeSki && !a.run.freeSki;
}"""


def phone(browser, width=390, height=844, share=None):
    ctx = browser.new_context(
        viewport={"width": width, "height": height},
        is_mobile=True,
        has_touch=True,
        device_scale_factor=1,
        user_agent=PHONE,
    )
    # Fijar si hay menú de compartir: Chrome de escritorio no lo tiene.
    script = "delete Navigator.prototype.share;"
    if share == "ok":
        script += "navigator.share=async(data)=>{window.shared=data};"
    elif share == "abort":
        script += "navigator.share=async()=>{throw new DOMException('cancelado','AbortError')};"
    ctx.add_init_script(script)
    return ctx


def watch(page, errors):
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))


def main(o):
    base = o.url.rstrip("/") + "/"
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("google-chrome"), args=ARGS)

        # Reto en el teléfono: aviso sin salida rápida, enlace copiado y
        # llegada directa a la salida de Ampriu.
        ctx = phone(browser)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=base)
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        page.goto(base + "?reto=ampriu", wait_until="commit")
        page.wait_for_function(SHOWN)
        assert page.locator("#bootPlay").is_hidden(), "el reto no necesita salida rápida"
        assert page.evaluate("localStorage.getItem('cerler.v1.ordenador')") == "true"
        assert page.locator("#bootDeskSend").inner_text() == "Copiar enlace"
        page.click("#bootDeskSend")
        page.wait_for_function("document.getElementById('bootDeskText').textContent==='Enlace copiado.'")
        assert page.evaluate("navigator.clipboard.readText()") == base + "?reto=ampriu"
        # La carga puede retrasar el temporizador: basta con que se cierre.
        page.wait_for_function("document.getElementById('bootDesk').hidden")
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
        print("Reto en el teléfono · aviso, enlace copiado, salida directa y una sola vez.")

        # Sin reto: el aviso convive con la salida rápida y se cierra.
        ctx = phone(browser)
        page = ctx.new_page()
        page.set_default_timeout(150000)
        watch(page, errors)
        page.goto(base, wait_until="commit")
        page.wait_for_function(SHOWN)
        assert page.locator("#bootPlay").inner_text() == "Salida rápida · Esquí libre"
        page.click("#bootDeskStay")
        assert page.locator("#bootDesk").is_hidden()
        assert page.locator("#bootPlay").is_visible()
        ctx.close()

        # Con menú de compartir: «Enviármelo» envía la dirección y cierra.
        # Cancelar el menú deja el aviso como estaba.
        for share in ("ok", "abort"):
            ctx = phone(browser, share=share)
            page = ctx.new_page()
            watch(page, errors)
            page.goto(base + "?reto=ampriu", wait_until="commit")
            page.wait_for_function(SHOWN)
            assert page.locator("#bootDeskSend").inner_text() == "Enviármelo"
            page.click("#bootDeskSend")
            page.wait_for_timeout(300)
            if share == "ok":
                assert page.locator("#bootDesk").is_hidden()
                assert page.evaluate("window.shared.url") == base + "?reto=ampriu"
            else:
                # El reto puede terminar de cargar en esos 300 ms y la carga
                # se funde con la tarjeta: se mira el estado, no si se ve.
                assert page.evaluate(
                    "!document.getElementById('bootDesk').hidden && "
                    "!document.getElementById('bootDeskSend').hidden && "
                    "document.getElementById('bootDeskText').textContent==='Se disfruta más en el ordenador.'"
                )
            ctx.close()
        print("Compartir · envío, cancelación y cierre con «Seguir aquí».")

        # En el ordenador no hay aviso y el reto también va directo.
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
        print("Ordenador · sin aviso, reto directo y nombre desconocido a la portada.")

        # Geometría en los tamaños de teléfono y tableta del HUD.
        bad = 0
        for width, height, top, side, bottom in SCREENS:
            ctx = phone(browser, width, height)
            page = ctx.new_page()
            watch(page, errors)
            cdp = ctx.new_cdp_session(page)
            cdp.send(
                "Emulation.setSafeAreaInsetsOverride",
                {"insets": {"top": top, "bottom": bottom, "left": side, "right": side}},
            )
            page.goto(base, wait_until="commit")
            page.wait_for_function(SHOWN)
            page.evaluate("document.fonts.ready.then(()=>true)")
            row = page.evaluate(GEOMETRY, [top, side, bottom])
            if row["issues"]:
                bad += 1
                print(width, height, row, flush=True)
            elif o.detalle:
                print(width, height, row["rect"], row["lines"], "líneas")
            ctx.close()
        browser.close()
    errors = [e for e in errors if "net::ERR_ABORTED" not in e]
    print(f"Aviso del ordenador · {len(SCREENS)} tamaños, {bad} con problemas. {len(errors)} errores JS.")
    assert not bad and not errors, errors[:4]


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--detalle", action="store_true")
    main(p.parse_args())
