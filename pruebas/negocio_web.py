"""Compartir, consentimiento y conversión con el juego compilado y una base efímera.

Después de npm run build:negocio, ejecutar python pruebas/negocio_web.py.
Para comprobar la compilación normal, usar npm run build:web y --sin-negocio.
Los destinos de comunicación se interceptan antes de cualquier envío.
"""

import argparse
import json
import subprocess
from collections import Counter
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from observacion_web import READY, SECRET, TRAFFIC, profile_business
from playwright.sync_api import sync_playwright
from tactil_web import browser_for

ROOT = Path(__file__).resolve().parents[1]
PREF = "cerler.estadisticas.1"
STUB = """(() => {
  window.testClip = [];
  window.testShared = [];
  window.testLinks = [];
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>{
    if(window.copyError) throw Error('Permiso denegado');
    testClip.push(url);
  }}});
  Object.defineProperty(navigator,'share',{value:async options=>{
    if(window.shareError) throw new DOMException('Interrumpido',window.shareError);
    testShared.push(options);
  }});
  addEventListener('click',e=>{
    const a=e.target.closest('a[data-via]');
    if(a){e.preventDefault();testLinks.push(a.href);}
  },true);
  localStorage.setItem('cerler.v1.options',JSON.stringify({track:1290234898}));
  // Los consejos del móvil van antes que la pregunta: aquí ya se han visto.
  for(const tip of ['ordenador','girar','inicio']) localStorage.setItem('cerler.v1.'+tip,'true');
})();"""
AUDIT = """() => {
  const issues=[], box=s=>document.querySelector(s).getBoundingClientRect();
  const overlap=(a,b)=>a.right>b.left+.5 && b.right>a.left+.5 &&
    a.bottom>b.top+.5 && b.bottom>a.top+.5 && a.width && b.width;
  for(const n of document.querySelectorAll('#bar button,#bar .illumination')){
    const r=n.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    if(r.width&&(r.right>innerWidth+.1||r.left<-.1||!n.contains(t)))
      issues.push(n.id||n.dataset.action||n.outerHTML.slice(0,30));
  }
  if(overlap(box('#cineStart'),box('#wardrobeBtn'))) issues.push('travesía y vestuario');
  const ask=document.querySelector('#statAsk');
  if(ask?.offsetHeight){
    const r=ask.getBoundingClientRect();
    if(r.left<0||r.right>innerWidth||r.bottom>innerHeight) issues.push('aviso fuera');
    if(r.height>130) issues.push('aviso demasiado alto: '+r.height);
    // Los botones ocultos en ese tamaño no cuentan: su caja mide cero.
    for(const s of ['#summitName','#playBtn','#tune','#routesBtn','#profileBtn','#courseTitle','#shareGame','#credits']){
      if(document.querySelector(s)&&overlap(box(s),r)) issues.push('aviso junto a '+s);
    }
    for(const s of ['.pisteRail','#courseTitle']){
      if(document.querySelector(s)&&overlap(box(s),box('#summitName'))) issues.push(s+' sobre el rótulo');
    }
    // La salida y la meta se marcan fuera de la ficha y del aviso, o no se marcan.
    for(const pin of document.querySelectorAll('#endpoints .routepin:not([hidden])')){
      const p=pin.getBoundingClientRect(),x=p.left+p.width/2,y=p.top+p.height/2;
      for(const s of ['.pisteInfo','#statAsk']){
        const b=box(s);
        if(x>b.left&&x<b.right&&y>b.top&&y<b.bottom) issues.push('extremo bajo '+s);
      }
    }
  }
  return issues;
}"""


def entries(page):
    return [row for post in page.evaluate("testBusiness") for row in post["rows"]]


def expect(page, event, count=1, status=204):
    page.wait_for_function(
        """([name,n])=>testBusiness.every(x=>x.status!==null) &&
        testBusiness.flatMap(x=>x.rows).filter(row=>row[1]===name).length>=n""",
        arg=[event, count],
        timeout=12000,
    )
    posts = page.evaluate("testBusiness")
    assert all(
        p["status"] == status and not p["early"] and not p["during"] for p in posts
    ), posts
    assert sum(row[1] == event for row in entries(page)) == count, posts


def audit(page, out):
    for w, h in [
        (320, 568),
        (360, 628),
        (390, 844),
        (430, 932),
        (480, 280),
        (568, 250),
        (568, 320),
        (640, 360),
        (667, 375),
        (740, 360),
        (812, 375),
        (844, 340),
        (844, 390),
        (768, 1024),
        (810, 600),
        (1024, 768),
        (1040, 780),
        (1180, 820),
        (1280, 800),
        (1440, 900),
    ]:
        page.set_viewport_size({"width": w, "height": h})
        page.evaluate("cerler.resize()")
        issues = page.evaluate(AUDIT)
        if issues or w in (320, 568, 390, 1440):
            page.screenshot(path=out / f"inicio-{w}-{h}.png")
        assert not issues, (w, h, issues)
    page.set_viewport_size({"width": 390, "height": 844})


def test(browser, base, opts):
    errors = []
    out = opts.salida
    out.mkdir(exist_ok=True, parents=True)
    stats = base + "__cerler/negocio/"
    endpoint = base + "api/negocio"

    def profile(script="", ua="Android 13 Mobile"):
        context = browser.new_context(
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=opts.motor != "firefox",
            reduced_motion="reduce",
            user_agent=ua,
        )
        p = context.new_page()
        p.set_default_timeout(120000)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.add_init_script(TRAFFIC)
        p.add_init_script(STUB + script)

        def restrict(route):
            r = route.request
            if r.url.startswith(("http:", "https:")) and not r.url.startswith(base):
                errors.append("Petición a otro origen")
                route.abort()
                return
            if r.method == "POST":
                headers = r.headers
                if (
                    r.url != endpoint
                    or SECRET in (r.post_data or "")
                    or headers.get("cookie")
                    or headers.get("referer", base) != base
                ):
                    errors.append("Datos inesperados en la escritura")
            route.continue_()

        p.context.route("**/*", restrict)
        return p

    def load(page, url=None, course="ampriu"):
        page.goto((url or base + "?privado=" + SECRET) + "#cpu", wait_until="commit")
        page.wait_for_function(READY)
        assert page.evaluate("cerler.course.def.slug") == course
        assert SECRET not in json.dumps(
            page.evaluate("window.cerlerObserva?.snapshot()")
        )

    def copy(page, expected):
        n = page.evaluate("testClip.length")
        page.locator('[data-via="copiar"]').click()
        page.wait_for_function("n=>testClip.length>n", arg=n)
        assert page.evaluate("testClip.at(-1)") == expected

    def slow_receiver():
        # La petición empieza en la portada. El jugador puede arrancar
        # mientras espera y seguir bajando si el servidor termina fallando.
        page = profile(f"localStorage.setItem('{PREF}','si');")
        requests = []

        def hold(route):
            requests.append(route)
            if len(requests) > 1:
                route.fulfill(status=204)

        page.route(endpoint, hold)
        load(page)
        page.wait_for_function("testBusiness.length === 1", timeout=20000)
        page.evaluate("""() => {
          const a=cerler;
          window.testTurns=0;
          function frame(t) {
            if(a.lastFrame===t && a.run?.clock>0) testTurns++;
            if(!a.dialog.opened) requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
          a.play(false);
          a.stage.dispatchEvent(new KeyboardEvent('keydown',
            {code:'ArrowUp', key:'ArrowUp', bubbles:true}));
        }""")

        def progress(seconds):
            page.wait_for_function(
                "t=>cerler.view==='race' && !cerler.dialog.opened && cerler.run.clock>=t",
                arg=seconds,
                timeout=30000,
            )
            assert len(requests) == 1
            return page.evaluate("testTurns")

        before = progress(4)
        assert before > 5 and page.evaluate("testBusiness[0].status===null")
        requests[0].fulfill(status=503)
        page.wait_for_function("testBusiness[0].status===503")
        after = progress(8)
        assert after > before + 5
        page.evaluate("cerler.action('pause')")
        page.wait_for_function(
            "testBusiness.length===2 && testBusiness[1].status===204"
        )
        posts = page.evaluate("testBusiness")
        assert len(requests) == 2 and not any(p["early"] or p["during"] for p in posts)
        assert [row[1] for row in entries(page)] == ["visita", "inicio"]
        page.context.close()
        print(
            f"Receptor lento · {before} turnos antes del 503 y {after - before} después. "
            "Sin reintentos ni envíos en carrera. Inicio anotado al pausar."
        )

    def slow_start():
        # El juego tarda más que la espera de la visita y el usuario pide salir
        # directamente a pista. El permiso estaba guardado antes de navegar.
        slow = profile(
            f"localStorage.setItem('{PREF}','si');"
            + """Object.defineProperty(window, 'cerlerDifusion', {
              configurable:true, set(api) {
                Object.defineProperty(window, 'cerlerDifusion', {value:api, configurable:true});
                const attach=api.attach;
                api.attach=function(...args) {
                  const model=document.querySelector('#splash').model ??= {dispose(){}};
                  const arrive=model.arrive;
                  model.arrive=async function(...params) {
                    await arrive?.apply(this,params);
                    const start=performance.now();
                    await new Promise(resolve=>setTimeout(resolve,8200));
                    window.testArrival=performance.now()-start;
                    return 'quickSki';
                  };
                  return attach.apply(this,args);
                };
              }
            });"""
        )
        slow.route(endpoint, lambda route: route.fulfill(status=204))
        load(slow)
        assert slow.evaluate("testArrival") >= 8000
        slow.wait_for_function("cerler.view==='race' && !cerler.dialog.opened")
        assert not entries(slow), slow.evaluate("testBusiness")
        slow.evaluate("cerler.action('pause')")
        expect(slow, "inicio")
        assert [row[1] for row in entries(slow)] == ["visita", "inicio"]
        assert slow.evaluate("testBusiness.length") == 1
        slow.context.close()
        print("Arranque lento y salida directa sin peticiones hasta la pausa.")

    if opts.solo_red:
        slow_receiver()
        assert not errors, errors[:5]
        return

    if opts.solo_arranque:
        slow_start()
        assert not errors, errors[:5]
        return

    sender = profile()
    load(sender)
    assert sender.locator("#statAsk").is_visible() == (not opts.sin_negocio)
    if opts.motor == "chromium":
        audit(sender, out)
    assert not entries(sender)
    sender.locator("#shareGame").click()
    destinations = sender.locator("#difusionPanel [data-via]")
    assert destinations.evaluate_all("all=>all.map(x=>x.dataset.via)") == [
        "whatsapp",
        "x",
        "copiar",
        "sistema",
    ]
    copy(sender, base)
    assert "done" in sender.locator("[data-via=copiar]").get_attribute("class")
    assert not entries(sender)
    if opts.sin_negocio:
        sender.locator("#dialog .close").click()
        sender.evaluate("cerler.action('about')")
        assert not sender.locator("#statToggle").count()
        assert sender.request.get(stats).status == 404
        assert sender.request.post(endpoint, data=[]).status == 405
        sender.context.close()
        assert not errors, errors
        print(
            "Compartir sin estadísticas. Sin receptor, informe, parámetros ni tráfico de negocio."
        )
        return

    sender.locator("#dialog .close").click()
    # El detalle se despliega y se recoge sin contestar.
    more = sender.locator("#statAsk .statMore")
    more.click()
    assert sender.locator("#statDetail").is_visible()
    sender.screenshot(path=out / "saber.png")
    more.click()
    assert sender.locator("#statDetail").is_hidden()
    # Sin contestar no hay ni permiso ni negativa. Los dos botones pesan igual.
    assert sender.evaluate(f"localStorage.getItem('{PREF}')") is None
    sizes = sender.locator("#statAsk [data-consent]").evaluate_all(
        "all=>all.map(x=>[x.offsetWidth,x.offsetHeight,getComputedStyle(x).backgroundColor].join())"
    )
    assert len(sizes) == 2 and len(set(sizes)) == 1, sizes
    sender.locator("#statAsk [data-consent=no]").click()
    assert not sender.locator("#statAsk").count()
    assert sender.evaluate(f"localStorage.getItem('{PREF}')") == "no"
    sender.locator("#shareGame").click()
    copy(sender, base)
    assert not entries(sender)
    sender.locator("#dialog .close").click()
    sender.evaluate("cerler.action('about')")
    toggle = sender.locator("#statToggle")
    assert not toggle.is_checked()
    toggle.check()
    expect(sender, "visita")
    sender.screenshot(path=out / "sobre.png")
    sender.locator("#dialog .close").click()
    sender.locator("#shareGame").click()
    invite = base + "?via=copiar&desde=portada"
    copy(sender, invite)
    sender.screenshot(path=out / "compartir.png")
    expect(sender, "copiado")
    sender.locator("[data-via=sistema]").click()
    expect(sender, "nativo")
    assert sender.evaluate("testShared[0].url") == invite.replace("copiar", "sistema")
    sender.evaluate("window.shareError='AbortError'")
    sender.locator("[data-via=sistema]").click()
    expect(sender, "cancelacion")
    sender.evaluate("window.copyError=true")
    sender.locator("[data-via=copiar]").click()
    expect(sender, "error")
    assert sender.locator("#difusionPanel input").input_value() == invite
    sender.evaluate("window.copyError=false")
    for key, site, param in [
        ("whatsapp", "wa.me", "text"),
        ("x", "x.com", "url"),
    ]:
        control = sender.locator("[data-via=" + key + "]")
        assert "noreferrer" in control.get_attribute("rel")
        control.click()
        route = urlsplit(sender.evaluate("testLinks.at(-1)"))
        assert route.netloc == site and route.scheme == "https"
        assert parse_qs(route.query)[param][0].endswith(
            base + "?via=" + key + "&desde=portada"
        )
    expect(sender, "salida", 2)
    assert Counter(row[1] for row in entries(sender)) == Counter(
        visita=1,
        panel=1,
        intento=6,
        copiado=1,
        recomienda=1,
        nativo=1,
        cancelacion=1,
        error=1,
        salida=2,
    )
    assert not sender.evaluate("testBusiness.some(x=>x.during)")
    # El cambio de preferencia en otra pestaña limpia los enlaces ya abiertos.
    other = sender.context.new_page()
    other.goto(stats)
    other.evaluate(f"localStorage.setItem('{PREF}','no')")
    other.close()
    sender.bring_to_front()
    sender.wait_for_function(
        "!document.querySelector('[data-via=whatsapp]').href.includes('via')"
    )
    copy(sender, base)
    sender.locator("#dialog .close").click()
    sender.evaluate("cerler.action('about')")
    assert not sender.locator("#statToggle").is_checked()
    assert all(SECRET not in str(x) for x in entries(sender))
    sender.context.close()
    print(
        "Copia, portapapeles bloqueado, menú nativo, cancelación, dos salidas y retirada del permiso."
    )

    actor = profile(ua="Android 13; Tablet")
    load(actor, invite)
    assert not entries(actor)
    actor.locator("#statAsk [data-consent=si]").click()
    ride = profile_business(actor)
    assert ride["red"]["posts"] == 1, ride
    assert all(row[2:] == ["copiar", "sin", "portada"] for row in entries(actor))
    (out / "bajada.json").write_text(json.dumps(ride, indent=2))
    actor.screenshot(path=out / "meta.png")
    actor.locator("#dialog .shareGame").click()
    copy(actor, base + "?via=copiar&desde=meta")
    actor.locator("#dialog .close").click()
    assert actor.evaluate("cerler.dialog.opened") == "finish"
    actor.evaluate(
        "async()=>{await cerler.action('restart');await cerler.action('pause')}"
    )
    expect(actor, "repite")
    actor.locator("#dialog .shareGame").click()
    copy(actor, base + "?via=copiar&desde=pausa")
    expect(actor, "copiado", 2)
    actor.locator("#dialog .close").click()
    assert actor.evaluate("cerler.dialog.opened") == "pause"
    actor.context.close()
    print(
        "Invitación, bajada real, meta, repetición y pausa.",
        ride["red"],
        ride["llamadas"],
    )

    for index, (script, query) in enumerate(
        [
            ("Object.defineProperty(navigator,'doNotTrack',{value:'1'})", ""),
            (
                "Object.defineProperty(navigator,'globalPrivacyControl',{value:true})",
                "",
            ),
            ("", "?observar=0"),
            ("", "?negocio=0"),
            ("", "?medir=1"),
        ]
    ):
        p = profile(f"localStorage.setItem('{PREF}','si');" + script)
        load(p, base + query)
        assert not p.locator("#statAsk").count(), index
        p.locator("#shareGame").click()
        copy(p, base)
        p.locator("#dialog .close").click()
        p.evaluate("cerler.action('about')")
        assert not p.locator("#statToggle").count(), index
        p.evaluate("dispatchEvent(new Event('pagehide'))")
        assert not entries(p), index
        p.context.close()
    print("Exclusiones por preferencias del navegador y por diagnóstico comprobadas.")

    offline = profile("""Object.defineProperty(window,'localStorage',{get(){throw Error('Bloqueado')}});
      const schedule=window.requestIdleCallback;
      window.deferStats=true;
      window.requestIdleCallback=fn=>{
        if(!deferStats)return schedule?schedule.call(window,fn):setTimeout(fn,0);
      };""")
    offline.route(endpoint, lambda route: route.fulfill(status=503))
    # Sin acceso a las preferencias se usa la pista inicial del juego.
    load(offline, course="cogulla")
    offline.locator("#statAsk [data-consent=si]").click()
    assert not entries(offline)
    offline.evaluate("dispatchEvent(new Event('pagehide'))")
    expect(offline, "visita", status=503)
    offline.evaluate("window.deferStats=false")
    offline.locator("#shareGame").click()
    copy(offline, base + "?via=copiar&desde=portada")
    expect(offline, "copiado", status=503)
    offline.locator("#dialog .close").click()
    offline.evaluate("cerler.play(false)")
    offline.wait_for_function("cerler.view==='race' && !cerler.dialog.opened")
    # Esperar al fallo simulado con la página aún abierta. En WebKit una
    # petición keepalive al cerrar el contexto puede sobrevivir a su ruta.
    assert not any(row[1] == "inicio" for row in entries(offline))
    offline.evaluate("cerler.action('pause')")
    expect(offline, "inicio", status=503)
    offline.context.close()
    print(
        "Un receptor caído y el almacenamiento restringido permiten compartir y seguir jugando."
    )

    slow_start()

    panel = profile()
    panel.goto(stats)
    panel.locator("#kpis article").first.wait_for()
    data = panel.request.get(stats + "datos").json()
    (out / "cifras.json").write_text(json.dumps(data, indent=2))
    counts = Counter()
    for day in data["days"]:
        counts.update(day["counts"])
    for key, value in {
        "total:todas:visita": 2,
        "total:todas:inicio": 1,
        "total:todas:repite": 1,
        "total:todas:meta": 1,
        "total:todas:recomienda": 2,
        "total:todas:copiado": 3,
        "equipo:movil:visita": 1,
        "equipo:tableta:visita": 1,
        "equipoCanal:copiar.tableta:inicio": 1,
        "lugar:pausa:copiado": 1,
        "lugar:meta:copiado": 1,
        "lugar:portada:copiado": 1,
        "canal:copiar:visita": 1,
        "canal:copiar:meta": 1,
        "canal:copiar:repite": 1,
        "canal:copiar:recomienda": 1,
        "canal:whatsapp:salida": 1,
        "canal:x:salida": 1,
        "canal:sistema:cancelacion": 1,
    }.items():
        assert counts[key] == value, (key, counts)
    assert SECRET not in json.dumps(data)
    assert panel.request.get(endpoint).status == 405
    assert panel.request.get(stats, headers={"Host": "otro.example"}).status == 404
    assert panel.locator("#kpis strong").all_text_contents() == [
        "2",
        "1",
        "1",
        "1",
        "1",
    ]
    for period, num in ((1, 24), (7, 7), (30, 30)):
        panel.locator(f'[data-range="{period}"]').click()
        assert panel.locator("#daily button").count() == num
    panel.locator("#rangeDay").select_option(data["days"][-1]["day"])
    assert panel.locator("#daily button").count() == 24
    assert panel.locator("#empty").is_visible()
    assert panel.locator("#kpis strong").all_text_contents() == ["0"] * 5
    assert "Hoy" not in panel.locator("#period").inner_text()
    with panel.expect_download() as job:
        panel.locator("#export").click()
    assert job.value.suggested_filename.endswith(data["days"][-1]["day"] + "-1d.csv")
    panel.locator('[data-range="30"]').click()
    assert not panel.locator("#rangeDay").input_value()
    assert panel.locator("#channels tbody th").all_text_contents() == [
        "Copiar enlace",
        "Menú del dispositivo",
        "WhatsApp",
        "X",
    ]
    # El filtro por canal cuenta las salidas de WhatsApp y las visitas copiadas.
    panel.locator("#channel").select_option("whatsapp")
    assert panel.locator("#hourMetric option[value=visita]").is_disabled()
    assert "· 1" in panel.locator("#hourDetail").inner_text()
    panel.locator("#hourMetric").select_option("enlaces")
    assert "· 0" in panel.locator("#hourDetail").inner_text()
    panel.locator("#channel").select_option("copiar")
    assert "· 1" in panel.locator("#hourDetail").inner_text()
    panel.locator("#deviceChannel").select_option("copiar")
    assert panel.locator(".device b").first.inner_text() == "Tableta"
    panel.locator("#deviceChannel").select_option("acciones")
    assert panel.locator(".device").first.locator("b").all_text_contents() == [
        "Móvil",
        "4",
    ]
    assert "1 cancelación" in panel.locator(".deviceDetail").first.inner_text()
    panel.locator("#channelMode").select_option("conversion")
    rows = panel.locator("#channels tbody tr")
    assert rows.first.locator("td").all_text_contents() == ["1"] + ["100 %"] * 4
    assert rows.nth(1).locator("td").all_text_contents() == ["0"] + ["—"] * 4
    assert panel.locator("#rateNote").is_visible()
    panel.locator("#refresh").click()
    panel.wait_for_function("!document.getElementById('refresh').disabled")
    assert rows.first.locator("td").all_text_contents() == ["1"] + ["100 %"] * 4
    with panel.expect_download() as job:
        panel.locator("#export").click()
    csv = out / "exportacion.csv"
    job.value.save_as(csv)
    assert ";equipo;tableta;visita;1" in csv.read_text()
    for w, h in [(320, 640), (390, 844), (531, 760), (941, 768), (1440, 1000)]:
        panel.set_viewport_size({"width": w, "height": h})
        assert panel.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
        assert panel.locator(".scroll").evaluate_all(
            "tables=>tables.every(el=>el.scrollWidth<=el.clientWidth)"
        ), w
        panel.screenshot(path=out / f"panel-{w}.png", full_page=True)
    panel.locator("#channelMode").select_option("actividad")
    assert panel.locator("#activityNote").is_visible()
    assert rows.first.locator("td").all_text_contents() == [
        "4",
        "3",
        "0",
        "1",
        "1",
        "1",
        "1",
        "1",
        "1",
    ]
    panel.context.close()
    assert not errors, errors[:5]
    print(
        "Informe privado, canales, desglose por equipo, calendario y CSV verificados."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--motor", choices=["chromium", "firefox", "webkit"], default="chromium"
    )
    parser.add_argument("--salida", type=Path, default=ROOT / ".cache/negocio/pruebas")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--sin-negocio", action="store_true")
    mode.add_argument(
        "--solo-arranque",
        action="store_true",
        help="Comprobar sólo la espera de la primera escena y la salida directa.",
    )
    mode.add_argument(
        "--solo-red",
        action="store_true",
        help="Retener la primera visita y simular un fallo del receptor durante la bajada.",
    )
    args = parser.parse_args()
    args.software = True
    with subprocess.Popen(
        [
            "node",
            "herramientas/servir.mjs",
            "--port",
            "0",
            "--observar",
            "--archivo-negocio",
            ":memory:",
        ],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        text=True,
    ) as server:
        try:
            url = server.stdout.readline().strip()
            assert url.startswith("http://127.0.0.1:")
            with sync_playwright() as pw:
                engine = browser_for(pw, args)
                try:
                    test(engine, url, args)
                finally:
                    engine.close()
        finally:
            server.terminate()
