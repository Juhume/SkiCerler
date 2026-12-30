"""Simula red intermitente y cambios de pista rápidos en la web compilada.

La prueba no altera los ficheros ni necesita un servidor externo.
"""

import argparse
import json
from contextlib import suppress
from pathlib import Path

from banco_movil import launch
from playwright.sync_api import sync_playwright

# Retrasar la resolución de una petición ya descargada para poder probar
# el orden inverso sin usar temporizadores que dependan del dispositivo.
INTERRUPT = r"""
// El experimento de cómputo vive fuera del juego. Comprobar la ruta de
// producción en un navegador con la API disponible, pero sin adaptador.
window.gpuAttempts=0;
Object.defineProperty(navigator,'gpu',{configurable:true,value:{
  requestAdapter:async()=>{gpuAttempts++;throw new Error('Adaptador no disponible')}
}});
window.gpuFailed=navigator.gpu.requestAdapter().then(()=>false,()=>true);
const requested=window.requested=[];
const release=window.release={};
const originFetch = window.fetch;
const routeCodes = {labert:27153891,ampriu:1290234898,marmotas:27161171,cogulla:27160513};
window.blocked=new Set([routeCodes.labert,routeCodes.ampriu]);
window.failed=new Set([routeCodes.marmotas]);
window.fetch=async (url,...args)=>{
 const id=Number(/pista-(\d+)\.bin/.exec(String(url))?.[1]);
 if (id) {
   requested.push(id);
   if (failed.delete(id))return new Response('',{status:503});
   if (blocked.has(id))await new Promise(ok=>release[id]=()=>{blocked.delete(id);ok()});
 }
 return originFetch(url,...args);
};
"""

# Reproducir el caso observado en Chrome 113 de Android 14 con ratón
# conectado. El emulador acepta cinco dedos y no anuncia pointer: coarse.
ANDROID = r"""
const originalMatchMedia=window.matchMedia.bind(window);
window.matchMedia=q=>originalMatchMedia(q==='(pointer:coarse)'?'not all':q);
Object.defineProperty(navigator,'maxTouchPoints',{value:5});
Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 14) Chrome/113.0 Mobile'});
WebAssembly.Module=new Proxy(WebAssembly.Module,{
  construct(target,args){
    if(args[0].byteLength>4096)throw RangeError('Compilación síncrona de más de 4 KiB');
    return Reflect.construct(target,args);
  }
});
"""


def test(opts):
    opts.salida.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = launch(pw, opts)
        errors = []
        page = browser.new_page(
            viewport={"width": 360, "height": 694},
            has_touch=True,
            is_mobile=True,
            device_scale_factor=1,
        )
        page.set_default_timeout(180000 if opts.swiftshader else 120000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "console",
            lambda m: errors.append(m.text[:500]) if m.type == "error" else None,
        )
        page.add_init_script(INTERRUPT)
        if opts.software:
            page.add_init_script(ANDROID)

        def verify(expression):
            assert page.evaluate(expression), expression

        def wait(expression):
            page.wait_for_function(expression)

        def tap(target):
            page.locator(target).tap(timeout=120000 if opts.swiftshader else 25000)

        def snapshot():
            return page.evaluate("""() => ({
              device:cerler.gpuName,graph:cerler.render.mode,chosen:cerler.course.def.slug,
              ready:Object.keys(cerler.data.ski),detailed:cerler.dem.detailed,
              full:!!cerler.full,quality:cerler.quality,
              light:cerler.render.u?.lightSize.value ?? cerler.render.size,
              bytes:[...performance.getEntriesByType('resource'),...performance.getEntriesByType('navigation')]
                .reduce((n,r)=>n+r.transferSize,0),
              loaded:performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname),
            })""")

        try:
            page.goto(
                opts.url + ("" if opts.software else "#webgl"), wait_until="commit"
            )
            wait("window.cerler?.stage.classList.contains('ready')")
            verify("gpuFailed")
            if opts.software:
                verify("!cerler.render.gpu && !!cerler.render.api")
                verify("cerler.touch && !matchMedia('(pointer:coarse)').matches")
            else:
                verify(
                    "cerler.render.gpu.getContext() instanceof WebGL2RenderingContext"
                )
            verify("gpuAttempts===1 && !!cerler.details")
            verify("requested.join(',')==='27160513'")
            start = snapshot()
            assert 0 < start["bytes"] < 5000000, start
            assert not any(n.startswith("/terreno/") for n in start["loaded"])
            print("Salida", start["device"], start["bytes"], flush=True)
            tap("#prevCourse")
            wait("!!release[27153891]")
            tap("#prevCourse")
            wait("!!release[1290234898]")
            tap("#playBtn")
            verify("cerler.selection?.play && cerler.view==='home'")
            page.evaluate("release[1290234898]()")
            wait("cerler.view==='race' && cerler.run?.clock>0")
            tap("#pauseBtn")
            page.evaluate("release[27153891]()")
            wait("!!cerler.data.ski[27153891]")
            verify(
                "cerler.dialog.opened==='pause' && cerler.course.def.slug==='ampriu'"
            )
            page.evaluate("cerler.requestTerrain(false)")
            near = snapshot()
            assert near["detailed"] and not near["full"] and near["bytes"] < 15000000, (
                near
            )
            assert not {
                "/terreno/valle.bin",
                "/recursos/luz.webp",
                "/recursos/m_luz.webp",
            }.intersection(near["loaded"])
            assert near["loaded"].count("/terreno/base.bin") == 1
            assert near["loaded"].count("/recursos/modelos.bin") == 1
            print("Descenso con dos cambios de pista", near["bytes"], flush=True)
            page.evaluate("cerler.home()")
            page.evaluate("cerler.selectCourse(27161171,true)")
            verify(
                "cerler.course.def.slug==='ampriu' && cerler.view==='home' && !cerler.selection"
            )
            verify("document.getElementById('notice').textContent.includes('Marmotas')")
            page.evaluate("cerler.selectCourse(27161171)")
            verify(
                "cerler.course.def.slug==='marmotas' && requested.filter(v=>v===27161171).length===2"
            )
            page.evaluate("cerler.selectCourse(27153891)")
            verify(
                "cerler.course.def.slug==='labert' && requested.filter(v=>v===27153891).length===1"
            )
            page.evaluate("window.core=cerler.dem.grids[0];void 0")
            page.evaluate(
                "Promise.all([cerler.requestTerrain(),cerler.requestTerrain()])"
            )
            wait("cerler.full && cerler.mobileLight")
            valley = snapshot()
            assert valley["light"] == (1537 if opts.software else 2049), valley
            assert valley["loaded"].count("/terreno/valle.bin") == 1
            assert valley["loaded"].count("/recursos/m_luz.webp") == 1
            assert "/recursos/luz.webp" not in valley["loaded"]
            verify("core===cerler.dem.grids[0]")
            page.evaluate("cerler.setQuality('alta');cerler.requestTerrain()")
            if opts.software:
                high = snapshot()
                assert (
                    high["light"] == 1537 and "/recursos/luz.webp" not in high["loaded"]
                )
                verify("""() => {
                    const a=cerler,r=a.render;
                    if (a.quality!=='alta' || Object.keys(a.details).some(k=>k!=='light')) return false;
                    for(let i=0;i<4;i++) {
                        a.setLight(i);
                        for(const [ptr,source] of r.masks) {
                            const target=new Uint8Array(r.api.memory.buffer,ptr,source.length);
                            for(let j=0;j<source.length;j+=4*571)
                                if (target[j+3]!==source[j+r.lighting.channel]) return false;
                        }
                    }
                    return !document.querySelector('#quality option[value=ultra]');
                }""")
                verify("core===cerler.dem.grids[0]")
            else:
                wait("!cerler.mobileLight")
                high = snapshot()
                assert high["light"] == 4097
                assert high["loaded"].count("/recursos/luz.webp") == 1
                verify("core===cerler.dem.grids[0]")
                page.evaluate("cerler.setQuality('ultra');cerler.requestTerrain()")
                verify(
                    "cerler.quality==='ultra' && cerler.render.ultra && cerler.render.quality==='alta'"
                )
                verify("document.querySelector('#quality').value==='ultra'")
                assert snapshot()["loaded"] == high["loaded"]
                page.evaluate("cerler.setQuality('auto')")
                verify(
                    "!cerler.render.ultra && !!cerler.render.budget && cerler.quality==='auto'"
                )
            verify("gpuAttempts===1")
            assert not errors, errors[:5]
            print("Valle, luz móvil y Alta", valley["bytes"], high["bytes"], flush=True)
            (opts.salida / "red.json").write_text(
                json.dumps(
                    {"start": start, "near": near, "valley": valley, "high": high},
                    indent=2,
                )
            )
        except Exception as error:
            print(error, errors[:5], flush=True)
            with suppress(Exception):
                page.screenshot(path=opts.salida / "fallo.png", timeout=15000)
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    render = p.add_mutually_exclusive_group()
    render.add_argument("--swiftshader", action="store_true")
    render.add_argument("--software", action="store_true")
    p.add_argument("--nvidia", action="store_true")
    p.add_argument("--salida", required=True, type=Path)
    test(p.parse_args())
