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


def test(browser, args):
    out, base = args.salida, args.url.rstrip("/") + "/"
    out.mkdir(parents=True, exist_ok=True)
    opt = "?credencial=" + SECRET
    errors, unexpected = [], []

    def window(w=390, h=744):
        p = browser.new_page(
            viewport={"width": w, "height": h},
            has_touch=True,
            is_mobile=args.motor != "firefox",
            reduced_motion="reduce",
        )
        p.set_default_timeout(150000)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on(
            "request",
            lambda r: (
                unexpected.append(r.url)
                if r.method not in ("GET", "HEAD")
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

    if "perfil" in args.casos:
        # Sólo esta pasada envuelve los métodos. Agrupar las llamadas internas
        # con su llamante para no sumar dos veces el mismo tiempo.
        page = window(360, 740)
        page.goto(base + "?medir=ampriu#cpu", wait_until="commit")
        page.wait_for_function(READY)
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
            "draws": draws,
            "elapsedMs": track["ms"],
            "recordedMs": recorded,
            "perDrawUs": 1000 * recorded / draws,
            "sharePct": 100 * recorded / track["ms"],
            "methods": totals,
        }
        (out / "perfil.json").write_text(json.dumps(profile, indent=2))
        page.close()
        print(
            f"Métodos del registro durante Ampriu · {draws} dibujos · "
            f"{recorded:.2f} de {track['ms']:.1f} ms · {profile['sharePct']:.3f} %",
            flush=True,
        )

    if "coste" in args.casos:
        # Cada salida tiene un contexto limpio. Alternar el orden de cada
        # pareja para que calentamiento y carga no favorezcan siempre al mismo.
        rows = []
        expected = None
        for i in range(args.pares):
            for enabled in [False, True] if i % 2 == 0 else [True, False]:
                page = window(360, 740)
                query = "?medir=ampriu" + ("" if enabled else "&observar=0")
                page.goto(base + query + "#cpu", wait_until="commit")
                page.wait_for_function(READY)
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
        summary = {
            group: {
                k: median(r[k] for r in rows if r["enabled"] == enabled)
                for k in ("ready", "fps", "p95", "cpu")
            }
            for group, enabled in (("con", True), ("sin", False))
        }
        (out / "coste.json").write_text(
            json.dumps(
                {
                    "build": build,
                    "motor": args.motor,
                    "result": expected,
                    "runs": rows,
                    "medians": summary,
                },
                indent=2,
            )
        )
        print("Medianas de Ampriu en CPU", summary, flush=True)

    if "panel" in args.casos:
        page = window()
        page.goto(base + opt + "#cpu", wait_until="commit")
        page.wait_for_function(READY)
        initial = read(page)
        assert not page.locator("#observacion, #medidas").count()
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
        verify_panel(page)
        page.locator("#obsMarca").click()
        page.locator("#obsPausa").click()
        page.evaluate("cerlerObserva.event('despues')")
        saved = download(page, "#obsJson", out / "partida.json")
        assert saved["counts"]["marca"] == 2 and "despues" not in saved["counts"]
        marker = next(e for e in saved["events"] if e["code"] == "marca")
        assert marker["phase"] == "bajada" and marker["data"]["meters"] >= 0
        assert saved["inputs"]["sent"]["n"] and saved["frames"]["draws"]
        events = download(page, "#obsTraza", out / "partida-traza.json")["traceEvents"]
        assert any(e["name"] == "marca" for e in events)
        assert any(e["name"] == "paquete" and e["ph"] == "X" for e in events)
        page.keyboard.press("Escape")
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
        game.evaluate("cerler.play(true)")
        page.wait_for_function(
            "document.querySelector('#name').textContent.includes('bajada')"
        )
        game.wait_for_function(
            "cerlerObserva.snapshot().resources.some(r=>r.request>0)"
        )
        page.locator("#freeze").click()
        page.screenshot(path=out / "directo.png")
        game.close()
        page.wait_for_function(
            "document.querySelector('#message').textContent.includes('cerrada')"
        )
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
        choices=[*cases, "modos", "webgl", "coste", "perfil"],
        default=cases,
    )
    p.add_argument(
        "--pares",
        type=int,
        default=3,
        choices=range(1, 11),
        help="Parejas para el ensayo de coste.",
    )
    opts = p.parse_args()
    opts.swiftshader = "webgl" in opts.casos
    if opts.swiftshader and opts.motor != "chromium":
        p.error("El caso webgl necesita Chromium con SwiftShader.")
    opts.software, opts.nvidia = not opts.swiftshader, False
    with sync_playwright() as pw:
        browser = browser_for(pw, opts)
        try:
            test(browser, opts)
        finally:
            browser.close()
