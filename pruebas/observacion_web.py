"""Diagnóstico en la web compilada, en disco y antes del primer dibujo.

Con npm run observar en la raíz, ejecutar
python pruebas/observacion_web.py --salida .cache/observacion-web
"""

import argparse
import json
from pathlib import Path
from statistics import median
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from tactil_web import browser_for

ROOT = Path(__file__).resolve().parents[1]
SECRET = "texto-que-no-debe-aparecer"
READY = "window.cerler?.stage?.classList.contains('ready')"
SNAP = "cerlerObserva.snapshot()"


def read(page):
    report = page.evaluate(SNAP)
    text = json.dumps(report)
    for name in (
        SECRET,
        "cerler.v1.",
        "http://",
        "https://",
        "file://",
        "data:image",
        str(ROOT),
    ):
        assert name not in text, name
    assert report["schema"] == "cerler.observacion/1"
    assert len(report["build"]) == 12 and len(report["session"]) == 16
    return report


def download(page, selector, file):
    with page.expect_download() as job:
        page.locator(selector).click()
    job.value.save_as(file)
    return json.loads(file.read_text())


TRAFFIC = """(() => {
  const send = window.fetch;
  window.testBusiness = [];
  window.fetch = function(url, options) {
    if(url !== '/api/negocio') return send.apply(this, arguments);
    const app = window.cerler;
    const item = {
      early: !document.hidden && !app?.stage.classList.contains('ready'),
      during: !!app && app.view !== 'home' && !app.dialog.opened && !document.hidden,
      bytes: new TextEncoder().encode(options.body).byteLength,
      rows: JSON.parse(options.body)[2], status: null
    };
    window.testBusiness.push(item);
    const response = send.apply(this, arguments);
    response.then(r=>item.status=r.status, ()=>item.status=0);
    return response;
  };
})();"""


def open_game(page, base, enabled, engine, panel, size, business=None, fixed=False):
    """Misma pista, ajustes y tamaño en ambas ramas."""
    tracking = enabled or business in ("solo", "control")
    choice = "si" if business in ("solo", "completo") and enabled else "no"
    page.context.add_init_script(
        f"localStorage.setItem('cerler.estadisticas.1','{choice}')"
    )
    settings = {"track": 1290234898, "quality": "auto"}
    if fixed:
        settings.update(quality="media" if engine == "#webgl" else "baja", fps="60")
    page.context.add_init_script(
        f"localStorage.setItem('cerler.v1.options', JSON.stringify({json.dumps(settings)}))"
    )
    if business:
        page.context.add_init_script(TRAFFIC)
    query = {"mini": "?observar=mini", "abierto": "?observar=1"}
    suffix = (query.get(panel, "") if tracking else "?observar=0") + engine
    if panel == "visor":
        # Abrir el mismo visor en los dos grupos. Sólo cambiar el motor y
        # el registro en la URL de la ventana que realmente va a jugar.
        page.goto(base + "__cerler/")
        page.evaluate(
            """suffix=>{
          const open=window.open;
          window.open=(url,name)=>open.call(window,url+suffix,name,'popup,width=360,height=740');
        }""",
            suffix,
        )
        with page.expect_popup() as popup:
            page.locator("#live").click()
        page = popup.value
        page.set_default_timeout(150000)
        page.set_viewport_size({"width": size[0], "height": size[1]})
    else:
        page.goto(base + suffix, wait_until="commit")
    page.wait_for_function(READY)
    assert page.evaluate("!window.cerlerProbe && cerler.course.def.slug==='ampriu'")
    assert page.evaluate("!!window.cerlerObserva") == tracking
    assert page.evaluate("!!cerler.render.gpu") == (engine == "#webgl")
    assert page.evaluate("[innerWidth,innerHeight]") == list(size)
    if fixed:
        assert page.evaluate("[cerler.quality,cerler.pacer.mode]") == [
            settings["quality"],
            "60",
        ]
    if business:
        assert page.evaluate(
            "document.getElementById('difusion')?.dataset.negocio === '1'"
        ), "Compila con npm run build:negocio"
    if tracking and panel in query:
        assert page.locator("#obsAbrir").is_visible()
        assert page.locator("#obsContenido").is_visible() == (panel == "abierto")
    if engine == "#webgl":
        assert page.evaluate("!cerler.softGL"), "El navegador ha emulado la GPU"
    return page


def check_traffic(page, enabled):
    if enabled:
        page.wait_for_function(
            """testBusiness.some(x=>x.rows.some(r=>r[1]==='meta')) &&
          testBusiness.every(x=>x.status!==null)""",
            timeout=20000,
        )
    posts = page.evaluate("testBusiness")
    events = [entry[1] for item in posts for entry in item["rows"]]
    assert events == (["visita", "inicio", "meta"] if enabled else []), posts
    assert all(item["status"] == 204 for item in posts), posts
    assert len(posts) <= 2 and not any(
        item["during"] or item["early"] for item in posts
    ), posts
    return {
        "posts": len(posts),
        "bytes": sum(item["bytes"] for item in posts),
        "early": sum(item["early"] for item in posts),
        "during": sum(item["during"] for item in posts),
    }


def timed_game(page, enabled):
    """Cadencia de juego normal sin instalar el banco ?medir ni envolver el motor."""
    page.evaluate("""() => {
      window.testRide=null;
      const a=cerler, ready=performance.now();
      const press=down=>a.stage.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',
        {code:'ArrowUp',key:'ArrowUp',bubbles:true}));
      const stamps=[], sent=[];
      let level=0, target=0, turns=0;
      a.play(false);
      press(true);
      const run=a.run;
      function readFrame(t) {
        // Contar sólo los turnos aceptados por el limitador y excluir
        // la cuenta atrás. El segundo reloj se lee al terminar ese turno.
        if (a.lastFrame===t) turns++;
        if (a.lastFrame===t && run.clock>0) {
          stamps.push(t);
          sent.push(performance.now());
          level+=a.render.budget?.level ?? 0;
          target+=a.pacer.active ? a.pacer.target : 0;
        }
        if (!run.completed && !a.dialog.opened) return requestAnimationFrame(readFrame);
        press(false);
        const {clock,d,ticks,pass,recovered,completed}=run;
        const gaps=xs=>xs.slice(1).map((v,i)=>v-xs[i]).sort((a,b)=>a-b);
        const intervals=gaps(stamps), submissions=gaps(sent);
        const round=n=>Math.round(n*100)/100;
        const quantile=(xs,q)=>round(xs[Math.ceil(xs.length*q)-1]);
        const request=performance.getEntriesByType('resource').find(e=>e.name.includes('/estacion.bin'));
        window.testRide={
          result:{clock,meters:d,ticks,passed:pass,recovered,completed},
          row:{ready:round(ready),request:request && round(request.startTime),draws:stamps.length,turns,
            fps:round(1000*intervals.length/(stamps.at(-1)-stamps[0])),
            p95:quantile(intervals,.95),p99:quantile(intervals,.99),max:round(intervals.at(-1)),
            sentP95:quantile(submissions,.95),sentP99:quantile(submissions,.99),
            over50:intervals.filter(ms=>ms>50.5).length,stalls:intervals.filter(ms=>ms>=250).length,
            width:a.render.canvas.width,height:a.render.canvas.height,ticks,
            level:round(level/stamps.length),target:round(target/stamps.length)}
        };
      }
      requestAnimationFrame(readFrame);
    }""")
    page.wait_for_function("!!window.testRide")
    report = page.evaluate("testRide")
    assert report["row"]["draws"] > 1 and report["row"]["fps"] > 0
    return report["result"], {"enabled": enabled, **report["row"]}


def profile_business(page):
    """Cronometrar las transiciones de audiencia en una bajada con permiso."""
    page.evaluate("""() => {
      window.testHooks=[];
      for (const [name,fn] of Object.entries(cerlerDifusion)) {
        cerlerDifusion[name]=function(...args) {
          const begin=performance.now();
          try { return fn.apply(this,args); }
          finally { testHooks.push({name,ms:performance.now()-begin}); }
        };
      }
    }""")
    result, _ = timed_game(page, True)
    assert result["completed"]
    traffic = check_traffic(page, True)
    timings = page.evaluate("testHooks")
    calls = [row["name"] for row in timings]
    assert calls == ["suspend", "start", "finish", "schedule"], calls
    return {
        "juego": result,
        "red": traffic,
        "llamadas": timings,
        "totalMs": sum(row["ms"] for row in timings),
    }


def reset_for_pair(page, enabled):
    """Reproducir el cambio de preferencia de otra pestaña entre bajadas."""
    page.evaluate(
        """async enabled=>{
          await cerler.action('home');
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(cerler.view!=='home'||cerler.dialog.opened) throw Error('No se recuperó la portada');
          testBusiness.length=0;
          const key='cerler.estadisticas.1', newValue=enabled?'si':'no';
          const oldValue=localStorage.getItem(key);
          localStorage.setItem(key,newValue);
          if(newValue!==oldValue) dispatchEvent(new StorageEvent('storage',
            {key,oldValue,newValue,storageArea:localStorage}));
        }""",
        enabled,
    )


def rendering_cpu(cdp):
    """CPU acumulada por los procesos de renderizado de este navegador de pruebas."""
    return {
        proc["id"]: proc["cpuTime"]
        for proc in cdp.send("SystemInfo.getProcessInfo")["processInfo"]
        if proc["type"].lower() == "renderer"
    }


def timed_game_thread(page, enabled):
    """Usar el reloj de CPU del hilo sin añadir lecturas al bucle de dibujo."""
    session = page.context.new_cdp_session(page)

    def sample():
        return {
            entry["name"]: entry["value"]
            for entry in session.send("Performance.getMetrics")["metrics"]
        }

    try:
        session.send("Performance.enable", {"timeDomain": "threadTicks"})
        before = sample()
        result, row = timed_game(page, enabled)
        after = sample()
        session.send("Performance.disable")
    finally:
        session.detach()
    for metric, key in (("ThreadTime", "thread"), ("ScriptDuration", "script")):
        ms = 1000 * (after[metric] - before[metric])
        assert ms > 0, (metric, ms)
        row[key + "Ms"] = round(ms, 3)
        row[key + "PerTurn"] = round(ms / row["turns"], 4)
    return result, row


def verify_timeline(page, out):
    """Comprobar las columnas, el desplazamiento y los filtros con las 384 filas."""
    entries = page.locator("#entries")
    entries.scroll_into_view_if_needed()
    assert entries.get_by_role("columnheader").count() == 5
    assert entries.locator("tbody [role=row]").count() == 384
    aligned = """box => {
      const bounds=nodes=>Array.from(nodes,n=>n.getBoundingClientRect());
      const head=bounds(box.querySelectorAll('th'));
      const cells=bounds(box.querySelectorAll('tbody tr:first-child td'));
      return head.length===5 && cells.length===5 && head.every((h,i)=>
        Math.abs(h.x-cells[i].x)<1 && Math.abs(h.width-cells[i].width)<1);
    }"""
    assert entries.evaluate(aligned)
    page.screenshot(path=out / "cronologia.png")
    page.set_viewport_size({"width": 360, "height": 700})
    entries.scroll_into_view_if_needed()
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    assert entries.evaluate(aligned)
    entries.evaluate(
        "box=>{box.scrollLeft=box.scrollWidth; box.scrollTop=box.scrollHeight}"
    )
    assert entries.evaluate("""box=>{
      const head=box.querySelector('thead').getBoundingClientRect();
      const body=box.getBoundingClientRect();
      return box.scrollLeft>0 && box.scrollTop>0 && Math.abs(head.top-body.top)<2;
    }""")
    page.screenshot(path=out / "cronologia-movil.png")
    page.locator("#filter").fill("bajada.gate")
    assert entries.locator("tbody tr").count() > 200
    page.locator("#filter").fill("noCoincide")
    assert "Sin coincidencias" in entries.inner_text()
    page.locator("#filter").clear()
    assert entries.locator("tbody tr").count() == 384


def test(browser, args):
    out, base = args.salida, args.url.rstrip("/") + "/"
    engine = "#webgl" if args.gpu else "#cpu"
    out.mkdir(parents=True, exist_ok=True)
    opt = "?credencial=" + SECRET
    errors, unexpected = [], []

    def window(w=390, h=744, touch=True, business=False):
        p = browser.new_page(
            viewport={"width": w, "height": h},
            has_touch=touch,
            is_mobile=touch and args.motor != "firefox",
            reduced_motion="reduce",
        )
        p.set_default_timeout(150000)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.context.on(
            "request",
            lambda r: (
                unexpected.append(r.url)
                if (
                    r.method not in ("GET", "HEAD")
                    and not (
                        business
                        and r.method == "POST"
                        and r.url == base + "api/negocio"
                    )
                )
                or (
                    urlsplit(r.url).scheme in ("http", "https")
                    and urlsplit(r.url).netloc != urlsplit(base).netloc
                )
                else None
            ),
        )
        return p

    def log_state(page, phase):
        page.wait_for_function("key => cerlerObserva.phase === key", arg=phase)

    def verify_panel(page):
        for w, h in [(320, 568), (568, 260), (390, 844)]:
            page.set_viewport_size({"width": w, "height": h})
            bounds = page.evaluate("""() => {
              const box=document.querySelector('#observacion'), rect=box.getBoundingClientRect();
              const nodes=[...box.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
              return [rect.left>=0 && rect.top>=0 && rect.right<=innerWidth && rect.bottom<=innerHeight,
                box.scrollWidth <= box.clientWidth, nodes.every(r=>r.height>=44 && r.width>=44 &&
                  r.right<=innerWidth && r.bottom<=innerHeight)];
            }""")
            assert all(bounds), (w, h, bounds)

    if "paneles" in args.casos:
        page = window(1280, 900)
        # Llamar a la actualización real con cada ventana simulada. La prueba
        # no deja instrumentación en las compilaciones ni en otras páginas.
        page.add_init_script("""if (location.pathname==='/__cerler/') {
          const open=window.open, timer=window.setInterval;
          window.requestIdleCallback=fn=>fn();
          window.open=()=>window.testGame=open.call(window, '/?medir=ampriu#cpu',
            '_blank','popup,width=360,height=740');
          window.setInterval=(cb,ms,...a)=>{
            if(ms===1000){window.testUpdate=cb; return 0}
            return timer(cb,ms,...a);
          };
        }""")
        page.goto(base + "__cerler/")
        with page.expect_popup() as opened:
            page.locator("#live").click()
        game = opened.value
        game.set_default_timeout(150000)
        game.on("pageerror", lambda e: errors.append(str(e)))
        game.wait_for_function(READY)
        bench = (ROOT / "pruebas/coste_paneles.js").read_text()
        result = page.evaluate(bench.strip().removesuffix(";"))
        (out / "paneles.json").write_text(json.dumps(result, indent=2))
        print("Medianas con 384 sucesos y 180 ventanas", result, flush=True)
        assert result["events"] == 384
        if game.evaluate("!!cerlerObserva.onPulse"):
            assert result["reused"]
            assert result["activity"]["nodes"] == result["network"]["nodes"] == 0
            verify_timeline(page, out)
        game.close()
        page.close()

    if "perfil" in args.casos:
        # Sólo esta pasada envuelve los métodos. Agrupar las llamadas internas
        # con su llamante para no sumar dos veces el mismo tiempo.
        full = args.negocio == "completo"
        size = (360, 740)
        page = window(*size, business=full)
        if full:
            # El banco ?medir desactiva la recogida de audiencia. Para medir
            # las dos capas, jugar como en la prueba de cadencia sin el banco.
            open_game(
                page, base, True, engine, "cerrado", size, args.negocio, args.fijo
            )
        else:
            page.goto(base + "?medir=ampriu" + engine, wait_until="commit")
            page.wait_for_function(READY)
            if args.gpu:
                assert page.evaluate("!!cerler.render.gpu && !cerler.softGL")
        page.evaluate("""() => {
          const log=cerlerObserva, totals=window.costesCerler={};
          let inside=false;
          for (const key of ['tick','drawn','input','raceEvent','pulse','refresh','checkpoint',
            'resource','event','storage','problem','resolve','begin','end','fail','view','snapshot']) {
            const fn=log[key], row=totals[key]={calls:0,ms:0,max:0};
            log[key]=function(...args) {
              if (inside || log.phase!=='bajada') return fn.apply(this,args);
              inside=true;
              const start=performance.now();
              try {return fn.apply(this,args)}
              finally {
                const ms=performance.now()-start;
                inside=false;
                row.calls++;
                row.ms+=ms;
                row.max=Math.max(row.max,ms);
              }
            }
          }
        }""")
        if full:
            business = profile_business(page)
        else:
            page.locator("#medidas .start").tap()
        log_state(page, "meta")
        report = read(page)
        totals = page.evaluate("costesCerler")
        track = next(p for p in report["phases"] if p["key"] == "bajada")
        draws = track["draws"]
        assert draws > 1 and totals["drawn"]["calls"] == draws
        assert totals["refresh"]["calls"] and totals["pulse"]["calls"]
        recorded = sum(row["ms"] for row in totals.values())
        profile = {
            "build": report["build"],
            "motor": args.motor,
            "renderer": page.evaluate("cerler.gpuName") if args.gpu else "CPU",
            "draws": draws,
            "elapsedMs": track["ms"],
            "recordedMs": recorded,
            "perDrawUs": 1000 * recorded / draws,
            "sharePct": 100 * recorded / track["ms"],
            "methods": totals,
        }
        if full:
            profile.update(business=business, fixed=args.fijo)
            print(
                f"Audiencia · {len(business['llamadas'])} llamadas · "
                f"{business['totalMs']:.2f} ms · {business['red']}",
                flush=True,
            )
        (out / "perfil.json").write_text(json.dumps(profile, indent=2))
        page.close()
        print(
            f"Métodos del registro durante Ampriu · {draws} dibujos · "
            f"{recorded:.2f} de {track['ms']:.1f} ms · {profile['sharePct']:.3f} %",
            flush=True,
        )

    for case in ("juego", "coste"):
        if case not in args.casos:
            continue
        # Alternar el orden de cada pareja. Por defecto cada salida tiene un
        # contexto limpio. El modo de una sola página comparte las cachés y
        # precede las dos bajadas de cada pareja con otra de calentamiento.
        rows = []
        warmups = []
        repeat = case == "juego" and args.misma_pagina
        measure = timed_game_thread if args.cpu_hilo else timed_game
        expected = None
        renderer = "CPU"
        cdp = (
            browser.new_browser_cdp_session()
            if case == "juego" and args.fijo and args.motor == "chromium"
            else None
        )
        size = (1440, 900) if args.escritorio else (360, 740)
        for i in range(args.pares):
            host = None
            for enabled in (
                [False, True] if i % 2 == int(args.invertir) else [True, False]
            ):
                if case == "juego":
                    business = args.negocio in ("solo", "completo") and enabled
                    if not repeat or host is None:
                        viewport = (1280, 900) if args.panel == "visor" else size
                        host = window(
                            *viewport,
                            touch=not args.escritorio,
                            business=args.negocio == "solo" if repeat else business,
                        )
                        page = open_game(
                            host,
                            base,
                            False if repeat else enabled,
                            engine,
                            args.panel,
                            size,
                            "control" if repeat else args.negocio,
                            args.fijo,
                        )
                        if page != host:
                            page.on("pageerror", lambda e: errors.append(str(e)))
                        if repeat:
                            result, warm = timed_game(page, False)
                            warm["business"] = check_traffic(page, False)
                            expected = expected or result
                            assert result["completed"] and result == expected
                            warmups.append(warm)
                    if repeat:
                        reset_for_pair(page, business)
                    if cdp:
                        before = rendering_cpu(cdp)
                    result, row = measure(page, enabled)
                    if repeat:
                        row["ready"] = warmups[-1]["ready"]
                    if cdp:
                        after = rendering_cpu(cdp)
                        cpu = (
                            sum(
                                after[k] - before[k]
                                for k in before.keys() & after.keys()
                            )
                            * 1000
                        )
                        assert cpu > 0
                        row.update(
                            cpuMs=round(cpu, 2), cpuPerTurn=round(cpu / row["turns"], 3)
                        )
                    if args.negocio:
                        row["business"] = check_traffic(page, business)
                    expected = expected or result
                    assert result["completed"] and result == expected, (
                        expected,
                        result,
                    )
                    if enabled:
                        build = page.evaluate("cerlerObserva.identity.build")
                    if args.gpu:
                        renderer = page.evaluate("cerler.gpuName")
                    if args.panel == "visor":
                        assert not host.evaluate("document.hidden")
                        assert host.locator("#freeze").is_visible() == (
                            enabled or args.negocio in ("solo", "control")
                        )
                    rows.append(row)
                    if not repeat:
                        host.context.close()
                    label = "estadísticas" if args.negocio == "solo" else "registro"
                    title = ("Con " if enabled else "Sin ") + label
                    if args.negocio == "control":
                        title = "Control B" if enabled else "Control A"
                    print(title, row, flush=True)
                    continue
                page = window(360, 740)
                query = "?medir=ampriu" + ("" if enabled else "&observar=0")
                page.goto(base + query + engine, wait_until="commit")
                page.wait_for_function(READY)
                if args.gpu:
                    assert page.evaluate("!!cerler.render.gpu && !cerler.softGL")
                    renderer = page.evaluate("cerler.gpuName")
                page.locator("#medidas .start").tap()
                page.wait_for_function("""cerler.run?.completed && cerler.dialog.opened==='finish' &&
                  !document.querySelector('#medirInfo').hidden""")
                report = page.evaluate("cerlerProbe.report()")
                assert bool(report.get("observation")) == enabled
                result = report["result"]
                expected = expected or result
                assert result["completed"] and result == expected, (expected, result)
                track = next(p for p in report["phases"] if p["key"] == "pista")
                row = {
                    "enabled": enabled,
                    "ready": report["marks"]["ready"],
                    "fps": track["fps"],
                    "p95": track["interval"]["p95"],
                    "cpu": track["cpu"]["p50"],
                    "ticks": result["ticks"],
                }
                assert track["draws"] > 1 and row["fps"] > 0
                rows.append(row)
                if enabled:
                    build = report["observation"]["build"]
                    (out / f"ampriu-{i + 1}.json").write_text(
                        json.dumps(report["observation"])
                    )
                page.close()
                print("Con registro" if enabled else "Sin registro", row, flush=True)
            if repeat:
                host.context.close()
        keys = (
            (
                "ready",
                "fps",
                "p95",
                "p99",
                "sentP95",
                "sentP99",
                "over50",
                "stalls",
                "level",
                "target",
            )
            if case == "juego"
            else ("ready", "fps", "p95", "cpu")
        )
        if cdp:
            cdp.detach()
            keys += ("cpuMs", "cpuPerTurn")
        if case == "juego" and args.cpu_hilo:
            keys += ("threadMs", "threadPerTurn", "scriptMs", "scriptPerTurn")
        if case == "juego" and args.fijo:
            assert len({(r["width"], r["height"]) for r in rows}) == 1, rows
        summary = {
            group: {
                k: median(r[k] for r in rows if r["enabled"] == enabled) for k in keys
            }
            for group, enabled in (("con", True), ("sin", False))
        }
        (out / f"{case}.json").write_text(
            json.dumps(
                {
                    "build": build,
                    "motor": args.motor,
                    "renderer": renderer,
                    **(
                        {
                            "panel": args.panel,
                            "viewport": size,
                            "business": args.negocio,
                            "threadTicks": args.cpu_hilo,
                            "fixed": args.fijo,
                            "warmups": warmups,
                        }
                        if case == "juego"
                        else {}
                    ),
                    "result": expected,
                    "runs": rows,
                    "medians": summary,
                },
                indent=2,
            )
        )
        print("Medianas de Ampriu", renderer, case, summary, flush=True)

    if "panel" in args.casos:
        page = window()
        page.goto(base + opt + "#cpu", wait_until="commit")
        page.wait_for_function(READY)
        initial = read(page)
        assert not page.locator("#observacion, #medidas").count()
        assert page.evaluate("!cerlerObserva.onPulse")
        assert initial["previous"] is None
        assert initial["marks"]["primerDibujo"] <= initial["marks"]["listo"]
        assert initial["context"]["renderer"] == "CPU"
        page.evaluate("cerler.play(true)")
        log_state(page, "bajada")
        page.keyboard.down("ArrowLeft")
        page.wait_for_function("cerlerObserva.controls.n>0")
        page.keyboard.up("ArrowLeft")
        page.keyboard.press("Shift+o")
        assert not page.locator("#observacion").count()
        page.evaluate("cerler.action('pause')")
        log_state(page, "pausa")
        page.keyboard.press("o")
        page.locator("#obsContenido").wait_for()
        assert page.evaluate("typeof cerlerObserva.onPulse === 'function'")
        verify_panel(page)
        page.locator("#obsMarca").click()
        page.locator("#obsPausa").click()
        assert page.evaluate("!cerlerObserva.onPulse")
        page.evaluate("cerlerObserva.event('despues')")
        saved = download(page, "#obsJson", out / "partida.json")
        assert saved["counts"]["marca"] == 2 and "despues" not in saved["counts"]
        marker = next(e for e in saved["events"] if e["code"] == "marca")
        assert marker["phase"] == "bajada" and marker["data"]["meters"] >= 0
        assert saved["inputs"]["sent"]["n"] and saved["frames"]["draws"]
        events = download(page, "#obsTraza", out / "partida-traza.json")["traceEvents"]
        assert any(e["name"] == "marca" for e in events)
        assert any(e["name"] == "paquete" and e["ph"] == "X" for e in events)
        page.locator("#obsPausa").click()
        assert page.evaluate("typeof cerlerObserva.onPulse === 'function'")
        assert "despues" in page.locator("#obsCuerpo").inner_text()
        page.get_by_role("button", name="Red", exact=True).click()
        # Repetir un fallo sin añadir otro suceso también modifica los totales.
        assert page.evaluate("""() => {
          const log=cerlerObserva, body=document.querySelector('#obsCuerpo');
          const fail=()=>log.end(log.begin('ensayo'), {status:503}, true);
          fail();
          log.onPulse();
          const seq=log.events.at(-1).seq;
          fail();
          log.onPulse();
          const ok=log.events.at(-1).seq===seq && body.textContent.includes('2 en total · 2 fallidas');
          log.end(log.begin('ensayo'));
          return ok;
        }""")
        page.get_by_role("button", name="Estado", exact=True).click()
        page.keyboard.press("Escape")
        assert page.evaluate("!cerlerObserva.onPulse")
        assert (
            page.evaluate("cerler.dialog.opened==='pause'")
            and not page.locator("#observacion").is_visible()
        )
        page.evaluate("cerler.dialog.show('about')")
        page.locator('[data-action="observacion"]').click()
        page.locator("#obsContenido").wait_for()
        page.screenshot(path=out / "panel.png")
        page.keyboard.press("o")
        page.evaluate("cerler.home()")

        # La primera respuesta falla y la segunda recupera la misma operación.
        page.route(
            "**/recursos/pista-27161171.bin*",
            lambda r: r.fulfill(status=503, body=SECRET),
            times=1,
        )
        page.evaluate("cerler.selectCourse(27161171)")
        failed = read(page)
        assert any(
            i["code"] == "paquete.fallo" and i["data"]["status"] == 503
            for i in failed["active"]
        )
        page.evaluate("cerler.selectCourse(27161171)")
        report = read(page)
        assert any(
            i["code"] == "paquete.fallo" and "resolved" in i
            for i in report["incidents"]
        )
        assert not any(i["code"] == "paquete.fallo" for i in report["active"])
        assert page.evaluate("cerler.course.def.slug") == "marmotas"

        # El contenido de las excepciones, las promesas y los guardados nunca sale.
        page.evaluate(
            """secret => {
          const js=new ErrorEvent('error',{message:secret,error:new TypeError(secret),filename:location.href,
            lineno:42,colno:10});
          window.dispatchEvent(js);
          const ev=new Event('unhandledrejection');
          ev.reason=new RangeError(secret); window.dispatchEvent(ev);
          const save=Storage.prototype.setItem;
          Storage.prototype.setItem=()=>{throw new DOMException(secret,'QuotaExceededError')};
          cerler.saveOptions();
          Storage.prototype.setItem=save;
          cerler.saveOptions();
        }""",
            SECRET,
        )
        report = read(page)
        assert any(
            i["code"] == "guardado.escritura" and "resolved" in i
            for i in report["incidents"]
        )
        assert any(
            i["data"]["error"] == "TypeError"
            for i in report["active"]
            if i["code"] == "pagina.error"
        )
        assert report["counts"]["promesa.error"] == 1
        assert "despues" in report["counts"]
        page.reload(wait_until="commit")
        page.wait_for_function(READY)
        assert read(page)["previous"] is None
        page.close()
        print(
            "Partida, control, panel, marca, traza, 503 recuperado, errores privados y recarga limpia.",
            flush=True,
        )

    if "fallo" in args.casos:
        page = window()
        page.route(
            "**/recursos/estacion.bin*",
            lambda r: r.fulfill(status=503, body=SECRET),
            times=1,
        )
        page.goto(base + opt, wait_until="commit")
        page.locator("#bootRetry").wait_for()
        page.locator("#obsAbrir").click()
        page.screenshot(path=out / "fallo.png")
        fault = download(page, "#obsJson", out / "fallo.json")
        assert SECRET not in json.dumps(fault)
        assert fault["status"] == "error" and "listo" not in fault["marks"]
        assert any(i["code"] == "arranque.fallo" for i in fault["active"])
        assert any(i["data"].get("status") == 503 for i in fault["active"])
        page.locator("#obsAbrir").click()
        page.locator("#bootRetry").click()
        page.wait_for_function(READY)
        after = read(page)
        assert after["previous"]["failed"] and after["previous"]["phase"] == "fallo"
        assert after["previous"]["step"] == "datos"
        assert after["previous"]["status"] == 503
        assert after["previous"]["resource"] == "estacion.bin"
        assert after["session"] != fault["session"]
        assert not any(i["code"] == "arranque.fallo" for i in after["active"])
        page.close()
        print(
            "Fallo de la estación antes de la portada, descarga previa al reintento y recuperación.",
            flush=True,
        )

    if "privacidad" in args.casos:
        page = window()
        page.add_init_script("""Object.defineProperty(window,'PerformanceObserver',{value:undefined});
          Object.defineProperty(performance,'memory',{get(){throw new DOMException('bloqueado','SecurityError')}});
          for(const k of ['localStorage','sessionStorage']) Object.defineProperty(window,k,{
            get(){throw new DOMException('bloqueado','SecurityError')}
          });""")
        page.goto(base + "?seguro=1", wait_until="commit")
        page.wait_for_function(READY)
        r = read(page)
        assert (
            not r["storage"]["checkpoint"]
            and r["longTasks"] is None
            and r["context"]["heap"] is None
        )
        assert any(e["code"] == "guardado.lectura" for e in r["active"])
        page.goto(base + "?observar=0&seguro=1", wait_until="commit")
        page.wait_for_function(READY)
        assert page.evaluate(
            "!window.cerlerObserva && !document.querySelector('#observacion')"
        )
        page.close()
        print(
            "Almacenamiento bloqueado, observadores ausentes y desactivación explícita.",
            flush=True,
        )

    if "ciclo" in args.casos:
        page = window()
        page.add_init_script("""if (!sessionStorage.getItem('ensayo')) {
          sessionStorage.setItem('ensayo', '1');
          sessionStorage.setItem('cerler.observacion.1', JSON.stringify({
            phase:'bajada', ms:25000, ready:true, failed:false, at:Date.now()-30000, build:'0123456789ab',
            resource:'texto-que-no-debe-aparecer', step:'texto-que-no-debe-aparecer'
          }));
        }""")
        page.goto(base + "?observar=mini#cpu", wait_until="commit")
        page.locator("#obsAbrir").wait_for()
        page.wait_for_function(READY)
        assert not page.locator("#obsContenido").is_visible()
        assert read(page)["previous"]["phase"] == "bajada"
        assert page.evaluate("typeof cerlerObserva.onPulse === 'function'")
        # Tres avisos comparten un hueco libre. Un error posterior se guarda
        # al instante y anula la escritura pendiente de otro aviso.
        writes = page.evaluate("""() => {
          const log=cerlerObserva, set=Storage.prototype.setItem, idle=window.requestIdleCallback;
          const jobs=[], result=[];
          let n=0;
          try {
            Storage.prototype.setItem=function(key, value) {
              if(key==='cerler.observacion.1') n++;
              return set.call(this,key,value);
            };
            window.requestIdleCallback=fn=>jobs.push(fn);
            for(let i=0;i<3;i++) log.problem('ensayo'+i);
            result.push(n,jobs.length);
            jobs.shift()?.();
            result.push(n);
            log.problem('ensayo3');
            log.problem('ensayo4',undefined,'error');
            result.push(n,jobs.length);
            jobs.shift()?.();
            result.push(n);
            return result;
          } finally {
            Storage.prototype.setItem=set;
            if(idle) window.requestIdleCallback=idle;
            else delete window.requestIdleCallback;
            for(let i=0;i<5;i++) log.resolve('ensayo'+i);
          }
        }""")
        assert writes == [0, 1, 1, 2, 1, 2], writes
        page.locator("#obsAbrir").tap()
        page.get_by_role("button", name="Avisos", exact=True).tap()
        assert "anterior" in page.locator("#obsCuerpo").inner_text()
        page.locator("#obsAbrir").tap()
        page.context.set_offline(True)
        page.wait_for_function("cerlerObserva.active.has('red.sinConexion')")
        page.context.set_offline(False)
        page.wait_for_function("!cerlerObserva.active.has('red.sinConexion')")
        page.evaluate("cerler.play(true)")
        log_state(page, "bajada")
        # Reproducir el orden de los avisos de visibilidad y el retorno de caché
        # en un navegador sin ventanas físicas.
        page.evaluate("""() => {
          Object.defineProperty(document,'hidden',{value:true,configurable:true});
          document.dispatchEvent(new Event('visibilitychange'));
        }""")
        assert read(page)["phase"] == "oculta"
        page.evaluate("""() => {
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}));
        }""")
        log_state(page, "pausa")
        r = read(page)
        assert r["counts"]["pagina.regreso"] == 1
        assert any(
            e["code"] == "red.sinConexion" and "resolved" in e for e in r["incidents"]
        )
        assert not any(e["code"] == "imagen.detenida" for e in r["incidents"])
        page.goto(base + "?observar=1#cpu", wait_until="commit")
        page.locator("#obsContenido").wait_for()
        page.wait_for_function(READY)
        assert read(page)["previous"] is None
        page.close()
        print(
            "Modo compacto, conexión, pestaña oculta, retorno, pausa y panel inicial.",
            flush=True,
        )

    if "modos" in args.casos:
        page = window()
        page.goto(base + opt + "#cpu", wait_until="commit")
        page.wait_for_function(READY)

        def action(name, phase=None):
            page.evaluate("name => cerler.action(name)", name)
            if phase:
                log_state(page, phase)

        def mark():
            page.keyboard.press("Shift+o")
            r = read(page)
            event = next(e for e in reversed(r["events"]) if e["code"] == "marca")
            assert event["phase"] == r["phase"]
            return event["data"]

        # La pose vista al rebobinar no es la del resultado de la carrera.
        action("wardrobe", "vestuario")
        action("dismiss")
        page.evaluate("cerler.selectCourse(1290234898)")
        page.evaluate("cerler.play(true)")
        log_state(page, "bajada")
        page.wait_for_function("cerler.run.d>2")
        action("photo", "foto")
        photo = mark()
        action("dismiss", "pausa")
        assert mark()["meters"] == photo["meters"]
        action("resume", "bajada")
        log_state(page, "meta")
        finish = mark()
        action("review", "repeticion")
        page.wait_for_function("cerler.replay.time>0.6")
        action("replayPlay", "pausa")
        replay = mark()
        assert replay["mode"] == "repeticion" and replay["course"] == "ampriu"
        assert replay["meters"] < finish["meters"]
        assert (
            abs(replay["meters"] - page.evaluate("cerler.replay.take.pose.d")) <= 0.051
        )
        assert abs(replay["clock"] - page.evaluate("cerler.replay.time")) <= 0.051
        action("replayBack", "meta")
        assert mark()["meters"] == finish["meters"]
        print(
            "Vestuario, foto y posición de la repetición independientes de la meta.",
            flush=True,
        )

        action("home")
        action("explore", "explorar")
        action("watch")
        page.evaluate("cerler.watch.pause(false)")
        log_state(page, "espectador")
        assert mark()["course"] == page.evaluate("cerler.watch.course.slug")
        action("watchNext")
        assert mark()["course"] == page.evaluate("cerler.watch.course.slug")
        action("watchBack", "explorar")
        action("tour")
        page.evaluate("cerler.watch.pause(false)")
        log_state(page, "espectador")
        assert mark()["lift"] == page.evaluate("cerler.watch.ride.line.data.id")
        action("watchBack", "explorar")
        action("home")
        print("Exploración, esquiador y telesilla del espectador.", flush=True)

        action("day", "jornada")
        page.locator('[data-route="lift-19138503"]').tap()
        action("dayGo", "remonte")
        page.wait_for_function("cerler.day.time>0.2")
        assert mark()["lift"] == 19138503
        action("chairEnd", "jornada")
        page.locator('[data-route="mirador"]').tap()
        action("dayGo", "bajada")
        assert mark()["course"] == "dia-mirador"
        action("pause", "pausa")
        action("home")
        print("Jornada desde El Molino hasta Mirador.", flush=True)

        action("cine", "travesia")
        first = mark()
        assert first["leg"] == 0 and first["course"] == "perdiz"
        page.evaluate("cerler.journey.go(1)")
        log_state(page, "remonte")
        chair = mark()
        assert chair["leg"] == 1 and chair["lift"] == 19138545
        action("home")
        action("mountain", "mapa")
        page.wait_for_function("!!cerler.mountain.course")
        action("mountainGo", "bajada")
        assert mark()["mode"] == "montana"
        action("pause", "pausa")
        r = read(page)
        assert r["counts"]["remonte.inicio"] == r["counts"]["remonte.llegada"] == 1
        for key in ("jornada", "montana", "travesia"):
            assert r["operations"][key]["n"] and not r["operations"][key]["failed"]
        assert not any(e["level"] == "error" for e in r["active"]), r["active"]
        assert not unexpected, unexpected
        (out / "modos.json").write_text(json.dumps(r))
        page.close()
        print("Travesía a pie de pista y en remonte, mapa y Montaña libre.", flush=True)

    if "disco" in args.casos:
        page = window()
        page.goto(
            (ROOT / "Cerler-ligero.html").as_uri() + opt + "#cpu", wait_until="commit"
        )
        page.wait_for_function(READY)
        assert read(page)["edition"] == "ligero"
        page.keyboard.press("o")
        page.locator("#obsContenido").wait_for()
        r = download(page, "#obsJson", out / "local.json")
        assert "data:image" not in json.dumps(r)
        page.close()
        print("Archivo autónomo, sin rutas ni texturas en el informe.", flush=True)

    if "webgl" in args.casos:
        page = window(360, 640)
        page.add_init_script(
            "localStorage.setItem('cerler.v1.options', JSON.stringify({quality:'baja'}))"
        )
        page.goto(base + "?medir=1#webgl", wait_until="commit")
        page.wait_for_function(READY)
        assert read(page)["context"]["renderer"] == "WebGL 2"
        page.evaluate("cerler.play(true)")
        log_state(page, "bajada")
        page.wait_for_function("cerlerObserva.frames.interval.n > 2")
        page.evaluate("cerler.render.gpu.forceContextLoss()")
        page.wait_for_function(
            "cerler.contextLost && cerlerObserva.active.has('grafica.perdida')"
        )
        lost = read(page)
        assert lost["phase"] == "sinImagen" and lost["status"] == "error"
        page.evaluate("cerler.render.gpu.forceContextRestore()")
        page.wait_for_function("""!cerler.contextLost && !cerlerObserva.active.has('grafica.perdida')
          && cerlerObserva.phase !== 'sinImagen'""")
        restored = read(page)
        assert restored["frames"]["draws"] > lost["frames"]["draws"]
        assert any(
            i["code"] == "grafica.perdida" and "resolved" in i
            for i in restored["incidents"]
        )
        assert restored["counts"]["grafica.restaurada"] == 1
        assert restored["counts"]["grafica.imagen"] == 1
        assert (
            page.evaluate("cerlerProbe.report().observation.session")
            == restored["session"]
        )
        (out / "webgl.json").write_text(json.dumps(restored))
        page.close()
        print(
            "WebGL 2, pérdida de contexto, recuperación, primer dibujo y compatibilidad con ?medir.",
            flush=True,
        )
    assert not errors, errors[:4]
    assert not unexpected, unexpected[:4]

    if "visor" in args.casos:
        page = window(1280, 900)
        page.goto((ROOT / "Observatorio-Cerler.html").as_uri())
        page.locator("#files").set_input_files(
            [out / "partida.json", out / "fallo.json"]
        )
        page.locator("#comparison").wait_for()
        assert page.locator("#comparison tbody tr").count() == 2
        moments = page.locator("#moments")
        marker = moments.locator("option", has_text="Marca 1").first
        moments.select_option(marker.get_attribute("value"))
        assert "marca" in page.locator("#near").inner_text()
        assert "bajada" in page.locator("#point").inner_text()
        for key in ("p95", "cpu", "render"):
            page.locator("#metric").select_option(key)
            assert "marca" in page.locator("#near").inner_text()
        moments.select_option("")
        page.locator("#files").set_input_files(out / "partida-traza.json")
        page.locator("#message").wait_for()
        assert "No se pudo leer" in page.locator("#message").inner_text()
        for metric in ("p95", "submission", "control", "kmh", "bytes"):
            page.locator("#metric").select_option(metric)
            assert page.locator("#chart svg").count(), metric
            page.locator("#cursor").press("Home")
            assert page.locator("#point").inner_text()
        page.set_viewport_size({"width": 360, "height": 700})
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 1280, "height": 900})
        for tab in ("marks", "phases", "operations", "minutes", "resources", "events"):
            page.locator('[data-tab="' + tab + '"]').click()
            assert page.locator("#entries tbody tr").count()
        page.locator("#filter").fill("marca")
        assert page.locator("#entries tbody tr").count() == 2
        page.locator("#metric").select_option("fps")
        page.locator("#comparison .pick").nth(1).click()
        assert page.locator("#sessions").input_value() == "1"
        assert "503" in page.locator("#issues").inner_text()
        assert "2 avisos" in page.locator("#issueCount").inner_text()
        if args.motor == "chromium":
            assert page.locator("#metric").input_value() in ("bytes", "tasks")
            assert page.locator("#chart svg").count()
        incident = moments.locator("option", has_text="Paquete no disponible").first
        moments.select_option(incident.get_attribute("value"))
        assert "503" in page.locator("#near").inner_text()
        assert not unexpected
        page.goto(base + "__cerler/")
        with page.expect_popup() as opened:
            page.locator("#live").click()
        game = opened.value
        game.set_default_timeout(150000)
        game.wait_for_function(READY)
        page.locator("#freeze").wait_for()
        assert not page.locator("#requests tbody tr").count()
        page.locator("#server summary").click()
        page.locator("#requests tbody tr").first.wait_for()
        page.locator("#server summary").click()
        game.evaluate("cerler.play(true)")
        page.wait_for_function(
            "document.querySelector('#name').textContent.includes('bajada')"
        )
        game.wait_for_function(
            "cerlerObserva.snapshot().resources.some(r=>r.request>0)"
        )
        page.locator("#freeze").click()
        fixed = download(page, "#save", out / "fijada.json")
        game.evaluate("cerlerObserva.marker()")
        assert download(page, "#save", out / "otra.json") == fixed
        page.locator("#freeze").click()
        page.locator("#entries tbody tr", has_text="marca").first.wait_for()
        page.locator("#freeze").click()
        last = download(page, "#save", out / "ultima.json")
        assert last["counts"]["marca"] == 1
        assert (
            last["session"] == fixed["session"] and last["elapsed"] > fixed["elapsed"]
        )
        page.screenshot(path=out / "directo.png")
        game.close()
        page.wait_for_function(
            "document.querySelector('#message').textContent.includes('cerrada')"
        )
        assert download(page, "#save", out / "cerrada.json") == last
        page.close()
        print(
            "Visor portátil, comparación, filtros y lectura en directo con peticiones correlacionadas.",
            flush=True,
        )
    assert not errors, errors[:4]


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--salida", type=Path, default=ROOT / ".cache/observacion-web")
    p.add_argument(
        "--motor", choices=("chromium", "firefox", "webkit"), default="chromium"
    )
    cases = ["panel", "fallo", "privacidad", "ciclo", "disco", "visor"]
    p.add_argument(
        "--casos",
        nargs="+",
        choices=[*cases, "modos", "webgl", "coste", "perfil", "paneles", "juego"],
        default=cases,
    )
    p.add_argument(
        "--pares",
        type=int,
        default=3,
        choices=range(1, 11),
        help="Parejas para el ensayo de coste.",
    )
    p.add_argument(
        "--gpu",
        choices=("sistema", "nvidia"),
        help="Usar WebGL acelerado en las mediciones de Chromium. Por defecto se usa CPU.",
    )
    p.add_argument(
        "--panel",
        choices=("cerrado", "mini", "abierto", "visor"),
        default="cerrado",
        help="Estado del panel al jugar con registro en el caso juego.",
    )
    p.add_argument(
        "--escritorio",
        action="store_true",
        help="Jugar a 1440 × 900 sin pantalla táctil en el caso juego.",
    )
    p.add_argument(
        "--negocio",
        choices=("completo", "solo", "control"),
        help="Compara ambas capas con todo apagado (completo), cambia sólo el permiso de negocio (solo) o repite dos veces sin permiso (control). Con perfil, completo cronometra las dos capas. Usa una base de pruebas.",
    )
    p.add_argument(
        "--fijo",
        action="store_true",
        help="Fija el objetivo a 60 FPS y la calidad en media para WebGL o baja para CPU.",
    )
    p.add_argument(
        "--cpu-hilo",
        action="store_true",
        help="Cronometra el hilo principal y los scripts con el reloj de CPU de Chromium durante el caso juego.",
    )
    p.add_argument(
        "--misma-pagina",
        action="store_true",
        help="Para solo o control, calienta el juego y conserva la página en cada pareja. Implica --fijo.",
    )
    p.add_argument(
        "--invertir",
        action="store_true",
        help="Inicia la primera pareja por la variante activada.",
    )
    opts = p.parse_args()
    if opts.cpu_hilo and ("juego" not in opts.casos or opts.motor != "chromium"):
        p.error("--cpu-hilo requiere Chromium y el caso juego.")
    if opts.misma_pagina:
        if opts.negocio not in ("solo", "control"):
            p.error("--misma-pagina requiere --negocio solo o --negocio control.")
        opts.fijo = True
    opts.swiftshader = "webgl" in opts.casos
    if opts.swiftshader and opts.motor != "chromium":
        p.error("El caso webgl necesita Chromium con SwiftShader.")
    if "perfil" in opts.casos and opts.negocio not in (None, "completo"):
        p.error("El caso perfil sólo admite --negocio completo.")
    if "juego" not in opts.casos:
        if opts.escritorio or opts.panel != "cerrado":
            p.error("--panel y --escritorio requieren el caso juego.")
        if (opts.negocio or opts.fijo) and not (
            "perfil" in opts.casos and opts.negocio == "completo"
        ):
            p.error("Usa el caso juego o el caso perfil con --negocio completo.")
    if opts.gpu and (
        opts.motor != "chromium" or set(opts.casos) - {"juego", "coste", "perfil"}
    ):
        p.error("--gpu requiere Chromium y los casos juego, coste o perfil.")
    opts.software = not opts.swiftshader and not opts.gpu
    opts.nvidia = opts.gpu == "nvidia"
    with sync_playwright() as pw:
        browser = browser_for(pw, opts)
        try:
            test(browser, opts)
        finally:
            browser.close()
