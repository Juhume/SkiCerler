"""Repetir escenas de la web ya compilada y contrastar WebGL, Three y V8.

taskset -c 1,3,5,7 nice -n 17 python pruebas/recursos_web.py \
    --url 'http://127.0.0.1:48189/#webgl' --salida /tmp/recursos-cpu --gc-todas

Se usa Chrome con SwiftShader salvo petición explícita de --hardware.
No mide velocidad. Se ejecuta un cuadro de la aplicación por transición.
El informe separa los contadores de Three, los objetos WebGL observables
y la memoria de V8. Ninguna de estas medidas equivale al uso físico de VRAM.
Para aislar los modelos animados, repetir con --catalogo --vueltas 2 y
otro directorio de salida. Se volverá a dibujar la misma secuencia horaria.
Con --contexto se aíslan las restauraciones y se identifican las texturas
que siguen asociadas a gestores de Three del contexto anterior.
"""

import argparse
import itertools
import json
import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

TRACKS = [
    (27153891, "media"),
    (27160513, "alta"),
    (27161171, "baja"),
    (1290234898, "media"),
]
CONTEXT_TRACKS = [(1290234898, "baja"), (27153891, "media")]

# En el modo de diagnóstico se observan también los WeakRef creados por
# WebGLTextures.track, incluidas las texturas de reserva internas de Three.
# La sonda no llama a dispose ni cambia el resultado de deref.
TEXTURES = r"""
(() => {
  const refs=[];
  window.WeakRef=class extends WeakRef {
    constructor(obj){
      super(obj);
      if (obj?.isTexture) refs.push(this);
    }
  };
  window.describeTextures=(r,ids,active,epoch)=>{
    const mapped=[];
    const names=new Map();
    const properties=r.gpu.properties;
    for (const [k,u] of Object.entries(r.u)) if (u.value?.isTexture) names.set(u.value,'u.'+k);
    names.set(r.resort.batches.material.uniforms.designs.value,'designs');
    if (r.blankShadow) names.set(r.blankShadow,'blankShadow');
    const seen=new Set();
    for (const ref of refs) {
      const t=ref.deref();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      const w=t.image?.width, h=t.image?.height;
      const name=names.get(t) ||
        (t.isDepthTexture && w===1 && h===1 ? 'shadow1x1' : t.isDepthTexture ? 'depth' : 'other');
      const owner={name,texture:t.id,width:w,height:h,
        compare:t.compareFunction,dispose:t._listeners?.dispose?.length||0};
      const glTex=properties.has(t) && properties.get(t).__webglTexture;
      const record=active.get(ids.get(glTex));
      if (record) record.owner=owner;
      mapped.push(owner);
    }
    const previous=[];
    for (const [id,v] of active) if (v.kind==='Texture' && v.epoch<epoch && v.ref.deref()) {
      previous.push({id,epoch:v.epoch,step:v.step,owner:v.owner||null});
    }
    return {mapped,previous};
  };
})();
"""

# No guardar referencias fuertes a objetos de la aplicación ni de WebGL.
# Un recurso que V8 recoja sin delete se descuenta por separado. Tras perder
# el contexto sus envoltorios JS ya no representan recursos activos del driver.
OBSERVER = r"""
(() => {
  localStorage.setItem('cerler.v1.options', JSON.stringify({
    quality:'baja', track:1290234898, freeSki:false, audio:false
  }));
  let epoch=0, step='inicio', loss, lost=0, restored=0;
  const active=new Map(), ids=new WeakMap(), retired=[], counts={}, seenGroups=new Set();
  let serial=0;
  const proto=WebGL2RenderingContext.prototype;
  for (const kind of ['Texture','Buffer','VertexArray','Program','Shader','Framebuffer',
                      'Renderbuffer','Sampler','Query','TransformFeedback','Sync']) {
    const make=kind==='Sync' ? 'fenceSync' : 'create'+kind, drop='delete'+kind;
    const create=proto[make], remove=proto[drop];
    if (!create || !remove) continue;
    const counter=counts[kind]={made:0, disposed:0, collected:0};
    proto[make]=function(...args) {
      const obj=create.apply(this,args);
      if (obj && this.canvas.id==='vista') {
        const id=++serial;
        ids.set(obj,id);
        active.set(id,{ref:new WeakRef(obj),kind,epoch,step});
        counter.made++;
      }
      return obj;
    };
    proto[drop]=function(obj) {
      if (obj && active.delete(ids.get(obj))) counter.disposed++;
      return remove.call(this,obj);
    };
  }
  window.addEventListener('webglcontextlost',event=>{
    if (event.target.id==='vista') { lost++; epoch++; seenGroups.clear(); }
  },true);
  window.addEventListener('webglcontextrestored',event=>{
    if (event.target.id==='vista') restored++;
  },true);
  function watch(name,obj) {
    if (obj) retired.push({name,ref:new WeakRef(obj),epoch,step});
  }
  function previous() {
    const {sports,render}=cerler;
    for (const key of ['gates','tracks','shadows']) {
      const b=sports[key];
      watch(key,b);
      watch(key+'.geo',b.geo);
      watch(key+'.mesh',b.mesh);
      watch(key+'.material',b.mesh.material);
    }
    watch('raceMap',render.raceMap);
    watch('gateWind',render.gateWind);
  }
  function listeners(r) {
    const seen=new Set(), totals={}, extra={};
    function check(v,label) {
      if (!v || seen.has(v)) return;
      seen.add(v);
      const n=v._listeners?.dispose?.length||0;
      const k=v.isMaterial?'material':v.isBufferGeometry?'geometry':v.isTexture?'texture':'target';
      totals[k]=(totals[k]||0)+n;
      if (n>1) extra[label]=n;
    }
    const lens=r.contact?.lens;
    const scenes={main:r.scene, objects:r.objects, resort:r.resort.batches.scene,
      rider:r.characterShadows.scene, forest:r.forestShadows?.scene, clouds:r.cloudLayer.draw,
      contact:r.contact.scene, edges:r.contact.edges, reduce:lens?.reduce,
      measure:lens?.measure, accumulate:lens?.accumulate};
    for (const [label,scene] of Object.entries(scenes)) scene?.traverse(obj=>{
      check(obj.geometry,label+'.geo.'+obj.id);
      for (const mat of [].concat(obj.material||[])) check(mat,label+'.mat.'+mat.id);
    });
    for (const [name,u] of Object.entries(r.u))
      if (u.value?.isTexture) check(u.value,'u.'+name);
    for (const [i,t] of [r.resort.batches.target,r.characterShadows.target,r.forestShadows?.target,
      r.contact.buffer,...(lens?.buffers||[]),...(r.cloudLayer.buffers||[])].entries()) check(t,'target.'+i);
    return {totals,extra};
  }
  function groups(r) {
    const uploads=[];
    let active=0;
    for (const [name,group] of r.resort.batches.groups) {
      const g=group.mesh?.geometry;
      if (!g?._listeners?.dispose?.length) continue;
      active++;
      if (seenGroups.has(g.id)) continue;
      seenGroups.add(g.id);
      // Varios atributos pueden compartir un mismo InterleavedBuffer.
      const buffers=new Set(Object.values(g.attributes).map(a=>a.data||a));
      if (g.index) buffers.add(g.index);
      uploads.push({name:String(name),geometry:g.id,buffers:buffers.size});
    }
    return {active,uploads};
  }
  function snapshot() {
    const a=cerler,r=a.render,g=r.gpu,gl=g.getContext();
    const live={},stale={},survivors={},byStep={};
    for (const [id,v] of active) {
      if (!v.ref.deref()) {
        counts[v.kind].collected++;
        active.delete(id);
        continue;
      }
      const bucket=v.epoch===epoch ? live : stale;
      bucket[v.kind]=(bucket[v.kind]||0)+1;
      const key=v.epoch+'.'+v.step+'.'+v.kind;
      byStep[key]=(byStep[key]||0)+1;
    }
    for (let i=retired.length-1;i>=0;i--) {
      const v=retired[i];
      if (!v.ref.deref()) retired.splice(i,1);
      else survivors[v.name]=(survivors[v.name]||0)+1;
    }
    const errors=[];
    for (let i=0;i<8;i++) { const e=gl.getError(); if (!e) break; errors.push(e); }
    return {step,epoch,lost,restored,view:a.view,photo:a.photo.active,
      dialog:a.dialog.opened||null,slug:a.course.def.slug,quality:a.quality,
      three:{...g.info.memory,programs:g.info.programs.length},
      cache:{tiles:a.dem.tiles.size,courses:a.courses.size,pages:r.batches.pages.length,
        blocks:r.stats.cached,objects:r.objects.children.length},
      live,stale,survivors,byStep,counts,listeners:listeners(r),groups:groups(r),
      textureInfo:window.describeTextures?.(r,ids,active,epoch),errors};
  }
  function draw() {
    const a=cerler;
    // Ejecutar el mismo tick que la aplicación, incluso en pausa. Mantener
    // la cuenta atrás lejos de cero mientras se inspecciona la escena.
    a.dirty=true;
    a.tick(a.lastFrame+16,false);
    const gl=a.render.gpu.getContext();
    gl.finish();
    if (a.dirty || gl.isContextLost()) throw Error('Cuadro pendiente o sin contexto en '+step);
  }
  window.resourceTest={
    snapshot,draw,previous, phase(value){step=value},
    async start(){
      const a=cerler;
      // Detener sólo el bucle animado. Siguen activos RAF de la interfaz,
      // callbacks de preparación, red, eventos de contexto y los workers.
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>fn===a.nextFrame?0:raf(fn);
      await new Promise(resolve=>raf(()=>raf(resolve)));
      a.home();
      await a.requestTerrain();
      if (!a.full && !a.data.mini) throw Error('Relieve incompleto');
    },
    async course([id,q]){
      const a=cerler;
      if (a.course.def.id!==id) previous();
      a.setQuality(q);
      await a.selectCourse(id,true);
      if (a.view!=='race'||a.course.def.id!==id) throw Error('No entró en '+id);
      draw();
    },
    photo(){
      cerler.photo.enter();
      if (!cerler.photo.active) throw Error('No se abrió la foto');
      draw();
    },
    explore(){
      const a=cerler;
      a.photo.leave();
      a.setQuality('baja');
      a.explore(false);
      a.rig.bookmark(9,false);
      draw();
    },
    clock(seconds){
      const a=cerler;
      a.lastFrame=1000*seconds-16;
      draw();
      if (a.state.seconds!==seconds || a.view!=='explore') throw Error('Reloj inesperado');
    },
    home(){
      const a=cerler;
      a.photo.leave();
      a.setQuality('baja');
      a.home();
      draw();
    },
    lose(){
      const g=cerler.render.gpu;
      for (const key of ['info','properties','state','renderLists','bindingStates','extensions'])
        watch('gpu.'+key,g[key]);
      loss=g.getContext().getExtension('WEBGL_lose_context');
      if (!loss) throw Error('No está disponible WEBGL_lose_context');
      loss.loseContext();
    },
    restore(){loss.restoreContext();loss=null},
    recovered(){
      const a=cerler;
      if (a.contextLost || a.dialog.opened!=='pause') throw Error('Pausa perdida');
      const t=a.run.ticks;
      draw();
      if (a.run.ticks!==t) throw Error('Avanzó la simulación durante la pausa');
      const g=a.render.gpu;
      if (!g.info.memory.geometries||!g.info.memory.textures||!g.info.render.calls)
        throw Error('No se reconstruyó la escena');
    }
  };
})();
"""


def analysis(samples):
    """Comparar la misma cámara tras calentar las cuatro pistas.

    El primer recorrido de cada contexto rellena cachés. Una cifra mayor
    en una sola visita, o el tamaño reservado del heap, no prueban una fuga.
    """
    rows = {}
    for s in samples:
        if not s["label"].startswith("v"):
            continue
        scene = s["label"].split(".")[1]
        rows.setdefault(scene, []).append(s)

    def metrics(s):
        return {
            **s["three"],
            **s["live"],
            "retired": sum(s["survivors"].values()),
            "stale": sum(s["stale"].values()),
            "disposeListeners": sum(s["listeners"]["totals"].values()),
        }

    sequences = {}
    rises = []
    for scene, visits in rows.items():
        # Sólo la portada requiere GC en todas las ejecuciones.
        visits = [s for s in visits if s["gc"]]
        if not visits:
            continue
        points = [metrics(s) for s in visits]
        keys = sorted(set().union(*(point.keys() for point in points)))
        sequences[scene] = {
            "visits": [s["label"] for s in visits],
            "epoch": [s["epoch"] for s in visits],
            **{k: [point.get(k, 0) for point in points] for k in keys},
            "usedBytes": [s["heap"]["usedSize"] for s in visits],
            "storageBytes": [s["heap"].get("backingStorageSize") for s in visits],
        }
        # No mezclar escenas de dos contextos en la prueba de repeticiones.
        warm = [s for s in visits if not s["epoch"]][1:]
        if len(warm) >= 3:
            for k in keys:
                values = [metrics(s).get(k, 0) for s in warm]
                if all(b > a for a, b in itertools.pairwise(values)):
                    rises.append({"scene": scene, "metric": k, "values": values})

    returns = [s for s in rows.get("portada", []) if s["gc"]]
    recovery = [
        {
            "epoch": s["epoch"],
            "label": s["label"],
            "previousContextWrappers": s["stale"],
            "previousObjects": s["survivors"],
            "disposeListeners": s["listeners"],
            "previousTextures": s.get("textureInfo", {}).get("previous", []),
        }
        for s in returns
        if s["epoch"]
    ]
    catalog = []
    for before, after in itertools.pairwise(samples):
        if not after["label"].startswith("e"):
            continue
        models = after["groups"]["uploads"]
        catalog.append(
            {
                "label": after["label"],
                "geometries": after["three"]["geometries"]
                - before["three"]["geometries"],
                "buffers": after["live"]["Buffer"] - before["live"]["Buffer"],
                "newModelBuffers": sum(model["buffers"] for model in models),
                "newModels": [model["name"] for model in models],
            }
        )
    return {
        "series": sequences,
        "increasesAfterWarmup": rises,
        "afterRecovery": recovery,
        "catalog": catalog,
    }


def summarize(output, strict=False):
    """Generar un resumen también para una captura interrumpida."""
    data = json.loads((output / "recursos.json").read_text())
    report = analysis(data["samples"])
    report.update(
        complete=data.get("complete", False),
        errors=data["errors"],
        warnings=data["warnings"],
        renderer=data.get("renderer"),
        chrome=data["chrome"],
        url=data["url"],
        samples=len(data["samples"]),
    )
    (output / "resumen.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    )
    print("Crecimiento continuado", report["increasesAfterWarmup"])
    print("Retornos tras restaurar", report["afterRecovery"])
    print("Portada", report["series"].get("portada"))
    for row in report["catalog"]:
        print("Explorar", row)
    if not report["complete"]:
        raise RuntimeError("La captura quedó incompleta")
    if report["errors"] or any(s["errors"] for s in data["samples"]):
        raise RuntimeError("Se produjeron errores de página o WebGL")
    if strict:
        if not report["afterRecovery"]:
            raise RuntimeError("Sin restauraciones para comprobar")
        for row in report["afterRecovery"]:
            if row["previousContextWrappers"] or row["previousObjects"]:
                raise RuntimeError(
                    f"Referencias del contexto anterior tras GC en {row['label']}: "
                    f"{row['previousContextWrappers']} {row['previousObjects']}"
                )
    # Una caché puede retener objetos del circuito elegido. Las mallas de
    # Sports ya sustituidas, su textura y sus materiales deben quedar libres.
    for row in data["samples"]:
        if not row["label"].endswith(".portada"):
            continue
        retired = {
            k: v for k, v in row["survivors"].items() if not k.startswith("gpu.")
        }
        if retired:
            raise RuntimeError(
                f"Recursos de pistas anteriores en {row['label']}: {retired}"
            )


def run(pw, options):
    flags = [
        "--use-gl=angle",
        "--disable-dev-shm-usage",
        "--disable-accelerated-video-decode",
    ]
    if options.hardware:
        flags += ["--enable-gpu", "--use-angle=gl"]
    else:
        flags += ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    chrome = os.getenv("CERLER_BROWSER") or shutil.which("google-chrome")
    if not chrome:
        raise RuntimeError("Indica la ruta de Chrome en CERLER_BROWSER")
    browser = pw.chromium.launch(headless=True, executable_path=chrome, args=flags)
    page = browser.new_page(
        viewport={"width": 320, "height": 208}, device_scale_factor=1
    )
    page.set_default_timeout(180_000)
    cdp = page.context.new_cdp_session(page)
    result = {
        "url": options.url,
        "chrome": browser.version,
        "flags": flags,
        "viewport": page.viewport_size,
        "repetitions": 0 if options.contexto else options.vueltas,
        "restorations": 0 if options.catalogo else options.restauraciones,
        "errors": [],
        "warnings": [],
        "samples": [],
    }
    out = options.salida / "recursos.json"

    def save():
        out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")

    def log(message):
        if message.type in ("error", "warning"):
            key = "errors" if message.type == "error" else "warnings"
            result[key].append(message.text[:500])

    def action(label, method, args=None):
        page.evaluate(
            """async ([name,method,args])=>{
              resourceTest.phase(name);
              await resourceTest[method](args);
            }""",
            [label, method, args],
        )

    def collect(label, gc=False):
        if gc or options.gc_todas:
            cdp.send("HeapProfiler.collectGarbage")
        sample = page.evaluate("resourceTest.snapshot()")
        sample.update(
            label=label,
            gc=gc or options.gc_todas,
            heap=cdp.send("Runtime.getHeapUsage"),
            dom=cdp.send("Memory.getDOMCounters"),
        )
        result["samples"].append(sample)
        print(
            label,
            sample["three"],
            "GL",
            sample["live"].get("Buffer"),
            sample["live"].get("Texture"),
            "V8 MB",
            round(sample["heap"]["usedSize"] / 1e6, 1),
            round(sample["heap"].get("backingStorageSize", 0) / 1e6, 1),
            "retirados",
            sample["survivors"] if sample["gc"] else "-",
            flush=True,
        )
        save()
        if sample["errors"] or result["errors"]:
            raise RuntimeError((sample["errors"], result["errors"][:3]))
        if not sample["live"].get("Buffer"):
            raise RuntimeError("No se observan buffers del lienzo WebGL")

    def home(label):
        action(label, "home")
        page.wait_for_function("!cerler.warming", polling=100)
        collect(label, True)

    def circuit(turn):
        for i, track in enumerate(TRACKS):
            name = f"v{turn}.pista{i}"
            action(name, "course", track)
            collect(name)
            if i in (0, 3):
                name = f"v{turn}.foto{i}"
                action(name, "photo")
                collect(name)
                page.evaluate("cerler.photo.leave()")
        name = f"v{turn}.explorar"
        action(name, "explore")
        collect(name)
        home(f"v{turn}.portada")

    try:
        page.on("pageerror", lambda e: result["errors"].append(str(e)))
        page.on("console", log)
        page.add_init_script((TEXTURES if options.contexto else "") + OBSERVER)
        page.goto(options.url, wait_until="commit")
        page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
        result["renderer"] = page.evaluate("cerler.gpuName")
        if not page.evaluate("!!cerler.render.gpu"):
            raise RuntimeError("Se necesita WebGL 2")
        renderer = result["renderer"].lower()
        software = any(
            k in renderer
            for k in ("swiftshader", "llvmpipe", "softpipe", "lavapipe", "software")
        )
        if (options.hardware and software) or (
            not options.hardware and "swiftshader" not in renderer
        ):
            raise RuntimeError("Renderizador inesperado: " + result["renderer"])
        print(result["renderer"], flush=True)
        action("inicio", "start")
        home("inicio.portada")
        if options.catalogo:
            action("referencia", "explore")
            page.wait_for_function(
                "!cerler.dem.pending.size && !cerler.dem.wanted.length", polling=100
            )
            collect("referencia", True)
            for turn in range(1, options.vueltas + 1):
                for t in (40, 150, 270, 390):
                    label = f"e{turn}.t{t}"
                    action(label, "clock", t)
                    collect(label, True)
            result["complete"] = True
            return
        for turn in range(1, result["repetitions"] + 1):
            circuit(turn)
        for k in range(1, options.restauraciones + 1):
            name = f"r{k}"
            track = (
                CONTEXT_TRACKS[(k - 1) % len(CONTEXT_TRACKS)]
                if options.contexto
                else TRACKS[-1]
            )
            action(name + ".pista", "course", track)
            collect(name + ".pista", True)
            action(name + ".perdido", "lose")
            page.wait_for_function(
                "cerler.contextLost && cerler.dialog.opened==='pause'", polling=50
            )
            action(name + ".restaurando", "restore")
            page.wait_for_function("!cerler.contextLost", polling=50)
            action(name + ".restaurado", "recovered")
            collect(name + ".restaurado", True)
            if options.contexto:
                home(f"v{k}.portada")
            else:
                circuit(options.vueltas + k)
        result["complete"] = True
    finally:
        save()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--url", default="http://127.0.0.1:48189/#webgl")
    parser.add_argument("--salida", type=Path, required=True)
    parser.add_argument("--vueltas", type=int, default=4)
    parser.add_argument("--restauraciones", type=int, default=2)
    parser.add_argument("--hardware", action="store_true")
    parser.add_argument(
        "--exigir-limpieza",
        action="store_true",
        help="Fallar si quedan objetos del contexto anterior al volver a portada",
    )
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument(
        "--contexto",
        action="store_true",
        help="Aislar pérdidas de WebGL alternando Ampriu y Labert y trazar texturas",
    )
    modes.add_argument(
        "--catalogo",
        action="store_true",
        help="Aislar Explorar con cámara y tiempos repetidos",
    )
    parser.add_argument(
        "--gc-todas",
        action="store_true",
        help="Forzar GC también en pista, foto y explorar",
    )
    parser.add_argument(
        "--resumir",
        action="store_true",
        help="Reanalizar recursos.json sin abrir el navegador",
    )
    opts = parser.parse_args()
    opts.salida.mkdir(parents=True, exist_ok=True)
    if not opts.resumir:
        if opts.vueltas < 1 or opts.restauraciones < 0:
            parser.error(
                "Se requiere al menos una vuelta y un número de restauraciones no negativo"
            )
        with sync_playwright() as playwright:
            run(playwright, opts)
    summarize(opts.salida, opts.exigir_limpieza)
