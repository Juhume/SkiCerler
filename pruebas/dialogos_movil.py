"""Verifica los mandos de pausa y meta en los mismos tamaños que el HUD."""

import argparse
import base64
import json
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright
from zonas_tactiles import LOCALES, SCREENS

# El jugador usa la guía del juego. Acelerar únicamente las llamadas al reloj
# del esquiador, sin modificar tiempos, trayectoria ni pasos por las puertas.
RUN = """(view) => {
  const a=cerler;
  a.freeSki=view==='libre';
  a.play(true);
  if (view==='pausa') return a.action('pause');
  a.count=-1;
  for(let i=0;i<120*90&&!a.run.completed;i++)
    a.run.advance(1/120,{tuck:true,brake:false,jump:false,steer:0,digital:true});
  if (a.dialog.opened!=='finish' || !a.run.take) throw Error('Sin resultado');
}"""

MEASURE = """([view,top,side,bottom])=>{
    const a=cerler, stage=a.stage, box=el=>el.getBoundingClientRect();
    a.resize();
    const modal=document.getElementById('dialog');
    modal.scrollTop=0;
    for(const child of modal.querySelectorAll('.quickOptions,.rideOptions')) child.scrollTop=0;
    const issues=[],sizes={};
    // Pausa y meta son hojas a sangre: el fondo llega al borde del cristal y
    // es el contenido el que respeta la muesca y la barra de inicio.
    const pad=getComputedStyle(modal), px=k=>modal.classList.contains('lateral')?parseFloat(pad['padding'+k]):0;
    const full=box(modal), rect={top:full.top,left:full.left+px('Left'),right:full.right-px('Right'),bottom:full.bottom};
    const inner={...rect,top:full.top+px('Top'),bottom:full.bottom-px('Bottom')};
    const safe=(r)=>r.top>=top-.5&&r.left>=side-.5&&r.right<=stage.clientWidth-side+.5&&
      r.bottom<=stage.clientHeight-bottom+.5;
    if(!safe(inner))issues.push('área segura');
    for(const target of [modal,...modal.querySelectorAll('.quickOptions,.rideOptions')])
      if(target.scrollWidth>target.clientWidth+1) issues.push('ancho '+target.className);
    // El botón de la tarjeta de consejo cambia con la bajada: practicar la
    // puerta, repetir el tramo o probar el paso siguiente.
    const card=view==='libre'?[]:[...modal.querySelectorAll('#splitGoal button')].map(b=>b.dataset.action);
    const actions=modal.querySelectorAll('button:not(.close),select,.close,label:has([type=checkbox])');
    for(const item of actions){
      const r=box(item);
      // Lo que guarda un desplegable cerrado conserva su caja, pero no se ve.
      if(!r.width||item.closest('details:not([open])')) continue;
      const name=item.classList.contains('close')?'cerrar':item.dataset.action||item.dataset.camera||item.dataset.difficulty||
        item.querySelector('input')?.dataset.toggle||item.nodeName;
      const visible=safe(r)&&r.top>=rect.top-.5&&r.bottom<=rect.bottom+.5 &&
        [r.top+1,r.bottom-1].every(y=>item.contains(document.elementFromPoint(r.left+r.width/2,y)));
      if(name!=='SELECT')sizes[name]=[Math.round(r.width),Math.round(r.height),visible];
      const main=view==='pausa'?['cerrar','resume','restart','photo','recover','guia','libre','chase','pov']:
        view==='libre'?['cerrar','restart','review']:['cerrar','restart','review',...card];
      if(main.includes(name)){
        if(!visible) issues.push(name+' oculto');
        if(r.width<43.95||r.height<43.95) issues.push(name+' pequeño');
        if(item.scrollWidth>item.clientWidth+1||item.scrollHeight>item.clientHeight+1)
          issues.push(name+' recortado');
      }
    }
    for(const key of (view==='pausa'?['resume','restart','photo','recover','guia','libre','chase','pov']:
      view==='libre'?['review','restart']:['review','restart',...card]))
      if(!sizes[key])issues.push(key+' ausente');
    // «En pausa» comparte fila con tres botones.
    const title=modal.querySelector('h2');
    if(view==='pausa'&&box(title).height>1.5*parseFloat(getComputedStyle(title).lineHeight)) issues.push('título partido');
    return {issues,sizes};
}"""


def main(o):
    o.salida.mkdir(parents=True, exist_ok=True)
    records, errors = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("google-chrome"),
            args=["--disable-gpu", "--disable-webgl"],
        )
        page = browser.new_page(
            viewport={"width": 390, "height": 740},
            is_mobile=True,
            device_scale_factor=1,
            has_touch=True,
            reduced_motion="reduce",
            locale=LOCALES[o.idioma],
        )
        page.set_default_timeout(120000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(
            """localStorage.setItem('cerler.v1.options',JSON.stringify({track:1290234898}));"""
        )
        client = page.context.new_cdp_session(page)
        page.goto(o.url + "#cpu", wait_until="commit")
        page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
        assert page.evaluate("document.documentElement.lang") == o.idioma
        page.evaluate(
            "async ()=>{await document.fonts.ready;window.requestAnimationFrame=()=>0}"
        )
        if o.css:
            page.add_style_tag(path=o.css)
        for view in o.vistas:
            page.evaluate(RUN, view)
            for width, height, top, side, bottom in SCREENS:
                page.set_viewport_size({"width": width, "height": height})
                client.send(
                    "Emulation.setSafeAreaInsetsOverride",
                    {
                        "insets": {
                            "top": top,
                            "bottom": bottom,
                            "left": side,
                            "right": side,
                        }
                    },
                )
                row = page.evaluate(MEASURE, [view, top, side, bottom])
                key = f"{view}-{width}x{height}"
                records.append({"id": key, **row})
                if row["issues"] or width in (320, 760, 844, 390):
                    if row["issues"]:
                        print(key, " / ".join(row["issues"]), flush=True)
                    if o.capturas:
                        image = client.send("Page.captureScreenshot", {"format": "png"})

                        (o.salida / (key + ".png")).write_bytes(
                            base64.b64decode(image["data"])
                        )
        browser.close()
    failed = sum(bool(row["issues"]) for row in records)
    (o.salida / "paneles.json").write_text(
        json.dumps({"records": records, "errors": errors}, indent=2, ensure_ascii=False)
    )
    print(
        len(records),
        "situaciones,",
        failed,
        "con problemas.",
        len(errors),
        "errores JS.",
    )
    assert not failed and not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173/")
    parser.add_argument("--salida", required=True, type=Path)
    parser.add_argument("--css", type=Path)
    parser.add_argument("--idioma", choices=sorted(LOCALES), default="es")
    views = ["pausa", "meta", "segunda", "libre"]
    parser.add_argument("--vistas", nargs="+", choices=views, default=views)
    parser.add_argument("--capturas", action="store_true")
    main(parser.parse_args())
