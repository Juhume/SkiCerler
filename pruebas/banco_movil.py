"""Mide la web de producción sin cambiar ni el reloj ni el paso de física.

Con servidor local, por ejemplo node herramientas/servir.mjs
python pruebas/banco_movil.py --movil --salida .cache/medidas
"""

import argparse
import json
import os
import shutil
from contextlib import nullcontext
from pathlib import Path

from frecuencias import capture
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PROBE = (ROOT / "fuentes/diagnostico.js").read_text()
SCENES = {
    "arranque": 27160513,
    "ampriu": 1290234898,
    "bosque": 27153891,
    "cogulla": 27160513,
}


def args():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--salida", type=Path, required=True)
    p.add_argument("--veces", type=int, default=3)
    p.add_argument("--movil", action="store_true")
    p.add_argument("--nvidia", action="store_true")
    p.add_argument("--pantalla", nargs=2, type=int)
    p.add_argument("--dpr", type=float)
    p.add_argument(
        "--calidad", choices=["auto", "media", "baja", "alta", "ultra"], default="auto"
    )
    p.add_argument(
        "--escenas",
        nargs="+",
        choices=list(SCENES),
        default=["arranque", "ampriu", "bosque"],
    )
    p.add_argument("--mbps", type=float, default=50)
    p.add_argument("--rtt", type=int, default=40)
    p.add_argument("--caliente", action="store_true")
    p.add_argument("--frecuencias", action="store_true")
    p.add_argument("--libre", action="store_true")
    p.add_argument(
        "--rapida", action="store_true", help="Tocar Salida rápida en la portada móvil."
    )
    p.add_argument(
        "--bosque-movil",
        action="store_true",
        help="No forzar la descarga del valle en Labert.",
    )
    p.add_argument("--capturas", action="store_true")
    p.add_argument("--traza", action="store_true")
    p.add_argument("--segundos", type=float, default=10)
    p.add_argument("--objetivo", type=int, default=0)
    return p.parse_args()


def launch(pw, opts):
    env = dict(os.environ)
    flags = ["--disable-dev-shm-usage", "--enable-gpu", "--enable-precise-memory-info"]
    if getattr(opts, "software", False):
        flags = ["--disable-dev-shm-usage", "--disable-gpu", "--disable-webgl"]
    elif getattr(opts, "swiftshader", False):
        flags += [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ]
    elif os.name == "posix" and env.get("DISPLAY"):
        flags += ["--use-gl=angle", "--use-angle=gl"]
    if opts.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
    exe = (
        os.getenv("CERLER_BROWSER")
        or shutil.which("google-chrome")
        or shutil.which("chromium")
    )
    return pw.chromium.launch(headless=True, executable_path=exe, env=env, args=flags)


def enable_trace(client):
    events = []
    client.on("Tracing.dataCollected", lambda data: events.extend(data["value"]))
    client.send(
        "Tracing.start",
        {
            "categories": "v8,devtools.timeline,disabled-by-default-v8.gc",
            "transferMode": "ReportEvents",
        },
    )
    client.send(
        "HeapProfiler.startSampling",
        {
            "samplingInterval": 65536,
            "includeObjectsCollectedByMajorGC": True,
            "includeObjectsCollectedByMinorGC": True,
        },
    )
    return events


def end_trace(client, page, events):
    report = client.send("HeapProfiler.stopSampling")["profile"]
    end = []
    client.on("Tracing.tracingComplete", lambda event: end.append(True))
    client.send("Tracing.end")
    for _ in range(120):
        if end:
            break
        page.wait_for_timeout(100)
    assert end
    gc = [
        r["dur"] / 1000
        for r in events
        if r.get("name") in {"MinorGC", "MajorGC"} and "dur" in r
    ]
    return {
        "allocationSamples": len(report["samples"]),
        "sampledBytes": sum(x["size"] for x in report["samples"]),
        "gcCount": len(gc),
        "gcMs": round(sum(gc), 2),
        "longestGcMs": round(max(gc, default=0), 2),
    }


def test(browser, context, opts, scene, warm, filename):
    p = context.new_page()
    p.set_default_timeout(180000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "console", lambda m: errors.append(m.text[:250]) if m.type == "error" else None
    )
    client = context.new_cdp_session(p)
    client.send("Network.enable")
    client.send("Performance.enable")
    if opts.mbps:
        client.send(
            "Network.emulateNetworkConditions",
            {
                "offline": False,
                "latency": opts.rtt,
                "downloadThroughput": int(opts.mbps * 125000),
                "uploadThroughput": int(opts.mbps * 125000),
            },
        )
    events = enable_trace(client) if opts.traza else None
    net, partial = {}, {}

    def received(e):
        size = e.get(
            "encodedDataLength", e.get("response", {}).get("encodedDataLength", 0)
        )
        if size > 0:
            partial.setdefault(e["requestId"], []).append((e["timestamp"], size))

    client.on("Network.responseReceived", received)
    client.on("Network.dataReceived", received)
    client.on(
        "Network.loadingFinished",
        lambda e: net.update(
            {e["requestId"]: (e["timestamp"], e["encodedDataLength"])}
        ),
    )
    # El perfil frío sólo tiene la elección de pista. El arranque predeterminado
    # de Cogulla en Auto se comprueba sin ninguna preferencia guardada.
    settings = {"track": SCENES[scene], "quality": opts.calidad, "freeSki": opts.libre}
    if scene == "arranque" and opts.calidad == "auto" and not opts.libre:
        settings = {}
    p.add_init_script(
        PROBE
        + "\n"
        + """
      localStorage.clear();
      const settings = """
        + json.dumps(settings)
        + """;
      if(Object.keys(settings).length) localStorage.setItem('cerler.v1.options',JSON.stringify(settings));
      window.measureBoot = {};
      Object.defineProperty(window,'cerler',{configurable:true,set(a) {
        Object.defineProperty(window,'cerler',{configurable:true,writable:true,value:a});
        if(a.quality==='media'&&!a.pacer) a.render.tune=()=>{};
        cerlerProbe.attach(a,{target:"""
        + str(opts.objetivo)
        + """});
      }});
      new MutationObserver((_,observer)=>{
        const splash=document.getElementById('splash');
        if(!splash)return;
        measureBoot[splash.dataset.phase]??=performance.now();
        const skip=document.getElementById('bootSkip');
        if(skip&&!skip.hidden&&splash.dataset.phase==='ready')skip.click();
        if(!window.cerler)return;
        observer.disconnect();
      }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-phase','hidden','class']});
    """
    )
    p.goto(opts.url, wait_until="commit")
    quick_ski = opts.rapida or opts.url.endswith("#libre")
    if quick_ski:
        quick = p.locator("#bootPlay")
        if opts.movil:
            quick.tap(timeout=3000)
        else:
            quick.click(timeout=3000)
    p.wait_for_function("window.cerler && cerlerProbe.marks.ready")
    print(
        filename.stem,
        "listo",
        p.evaluate("[cerler.gpuName,cerlerProbe.marks.ready]"),
        flush=True,
    )
    assert p.evaluate("!!cerler.render.gpu"), "Falta WebGL 2"
    assert p.evaluate("cerler.course.def.id") == SCENES[scene]
    if scene == "bosque":
        p.evaluate(
            """async full=>{const a=cerler;await a.requestTerrain(full);
              if(!(a.full||(!full&&a.dem.detailed)))throw Error('Sin relieve');}""",
            not opts.bosque_movil,
        )
        p.evaluate("""()=>{
          const a=cerler;
          a.setLight(1);
          a.chase=false;
          a.mode='guia';
          a.play(true);
          const s=a.run;
          s.place(968,70/3.6);
          s.clock=20;
          s.ticks=2400;
          s.next=s.course.gates.filter(b=>b.d<968).length;
          s.splitTimes=[18];
          s.splitSpeeds=[s.speed];
          a.resetCamera=true;
        }""")
        p.wait_for_function("cerler.run.clock>20")
        p.wait_for_function(f"cerler.run.clock>={20 + opts.segundos}")
    else:
        if quick_ski:
            assert p.evaluate("!!cerler.run?.freeSki"), (
                "La salida rápida no abrió la pista"
            )
        if not p.evaluate("!!cerler.run"):
            if opts.movil:
                p.locator("#playBtn").tap()
            else:
                p.locator("#playBtn").click()
        p.wait_for_function("cerler.view==='race' && !!cerler.run")
        if opts.movil:
            rect = p.locator('#rideKeys [data-key="ArrowUp"]').bounding_box()
            assert rect
            client.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchStart",
                    "touchPoints": [
                        {
                            "id": 1,
                            "x": rect["x"] + rect["width"] / 2,
                            "y": rect["y"] + rect["height"] / 2,
                        }
                    ],
                },
            )
        else:
            p.keyboard.down("ArrowUp")
        p.wait_for_function("cerlerProbe.marks.control>0 && cerler.run.tuck>0")
        if scene == "arranque":
            p.wait_for_function("cerler.run.clock>2")
        else:
            p.wait_for_function(
                "cerler.run.completed && cerler.dialog.opened==='finish'",
                timeout=360000,
            )
        if opts.movil:
            client.send(
                "Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}
            )
        else:
            p.keyboard.up("ArrowUp")
    report = p.evaluate("""()=> {
      const r=cerlerProbe.report();
      r.boot=measureBoot;
      r.full=!!cerler.full;
      r.observer={start:performance.timeOrigin};
      return r;
    }""")
    report["heap"] = client.send("Runtime.getHeapUsage")
    perf = {
        e["name"]: e["value"] for e in client.send("Performance.getMetrics")["metrics"]
    }
    report["process"] = {
        k: round(perf[k], 5)
        for k in [
            "TaskDuration",
            "ScriptDuration",
            "LayoutDuration",
            "RecalcStyleDuration",
            "JSHeapUsedSize",
        ]
        if k in perf
    }
    report["completedBytesCDP"] = sum(n for _, n in net.values())

    def transferred(ms):
        if ms is None or ms > report["elapsed"]:
            return None
        deadline = perf["NavigationStart"] + ms / 1000
        finished = {k: n for k, (stamp, n) in net.items() if stamp <= deadline}
        chunks = sum(
            n
            for k, events in partial.items()
            if k not in finished
            for stamp, n in events
            if stamp <= deadline
        )
        return sum(finished.values()) + chunks

    report["bytesCDP"] = {
        key: transferred(ms)
        for key, ms in {
            "ready": report["marks"]["ready"],
            "control": report["marks"].get("control"),
            "minute": 60000,
            "total": report["elapsed"],
        }.items()
    }
    report["test"] = {
        "scene": scene,
        "mobile": opts.movil,
        "quality": opts.calidad,
        "cache": "caliente" if warm else "fria",
        "mbps": opts.mbps,
        "rtt": opts.rtt,
        "browser": browser.version,
        "free": opts.libre or quick_ski,
        "quick": quick_ski,
        "valley": scene == "bosque" and not opts.bosque_movil,
        "url": opts.url,
    }
    if opts.traza:
        report["trace"] = end_trace(client, p, events)
    if opts.capturas:
        p.screenshot(path=filename.with_suffix(".png"))
    assert not errors, errors[:5]
    filename.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    p.close()
    piste = next((x for x in report["phases"] if x["key"] == "pista"), {})
    print(
        filename.stem,
        "control",
        report["marks"].get("control"),
        report["bytes"],
        piste.get("fps"),
        piste.get("interval"),
        flush=True,
    )


def main():
    opts = args()
    opts.salida.mkdir(parents=True, exist_ok=True)
    width, height = opts.pantalla or ((390, 844) if opts.movil else (1920, 1080))
    with (
        sync_playwright() as pw,
        capture(opts.salida, opts.nvidia) if opts.frecuencias else nullcontext(),
    ):
        for i in range(1, opts.veces + 1):
            for scene in opts.escenas:
                browser = launch(pw, opts)
                try:
                    context = browser.new_context(
                        viewport={"width": width, "height": height},
                        is_mobile=opts.movil,
                        has_touch=opts.movil,
                        device_scale_factor=opts.dpr or (2 if opts.movil else 1),
                    )
                    for warm in [False, True] if opts.caliente else [False]:
                        filename = opts.salida / (
                            scene
                            + ("-caliente-" if warm else "-fria-")
                            + str(i)
                            + ".json"
                        )
                        test(browser, context, opts, scene, warm, filename)
                finally:
                    browser.close()


if __name__ == "__main__":
    main()
