"""Dos jugadores independientes y el servidor de marcas real, sin salir del equipo.

Tras npm run build:web, ejecutar python pruebas/clasificacion_web.py.
--todas verifica físicamente las seis pistas. --roces añade una segunda serie
con giro analógico, saltos y golpes contra las puertas. --motor webkit o firefox
prueba la compatibilidad de las órdenes con el motor de Node que ejecuta la API.
"""
import argparse
import json
import shutil
import subprocess
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
READY = "window.cerler?.stage.classList.contains('ready') && document.getElementById('splash').hidden"
PREF = "cerler.clasificacion.1"
INIT = """() => {
  for (const key of ['ordenador', 'girar', 'inicio']) localStorage.setItem('cerler.v1.'+key,'true');
  if(!localStorage.getItem('cerler.v1.options')) localStorage.setItem('cerler.v1.options',
      JSON.stringify({mode:'guia',surface:'dura',freeSki:true,ghost:false}));
  window.links = [];
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>{
    if(window.copyError) throw Error('sin permiso');
    links.push(url);
  }}});
  Object.defineProperty(navigator,'share',{value:async data=>links.push(data.url)});
  const setItem=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value) {
    if(window.blockKey && key==='cerler.clasificacion.1') throw Error('sin espacio');
    return setItem.call(this,key,value);
  };
  window.rankCalls = [];
  const original = window.fetch;
  window.fetch = function(url, options) {
    if(url==='/api/clasificacion') {
      const { action, rules } = JSON.parse(options.body);
      window.rankRules = rules;
      rankCalls.push(action);
      if (window.failRead && action==='list') return Promise.resolve(new Response('{}',{status:503}));
      if (window.failSend && action==='publish') return Promise.resolve(new Response('{}',{status:503}));
      if (window.lostReply && action==='publish') return original(url,options).then(async response=>{
        // El servidor ya ha escrito. El teléfono pierde la respuesta.
        if(!response.ok) return response;
        window.accepted=(await response.json()).me.id;
        throw new TypeError('conexión interrumpida');
      });
      if (window.slow && action==='ghost') return new Promise(resolve=>window.releaseGhost=()=>resolve(original(url,options)));
      if (window.badTime && action==='publish') {
        const body=JSON.parse(options.body);
        body.cs--;
        options.body=JSON.stringify(body);
      }
    }
    return original(url,options);
  };
}"""

# Piloto de pruebas/fisica.mjs. Se manda la secuencia completa a través de
# SkiRun.advance y la llegada abre la misma hoja que un descenso a mano.
RACE = """(options) => {
  const a=cerler;
  if (!a.run || a.view!=='race' || !a.run.competition) throw Error('Sin competición');
  if (a.run.ticks) a.action('restart');
  const s=a.run,c=a.course,wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
  a.count=-1;
  if (options.recover) {
    s.advance(0.13,{steer:0.13,tuck:0.65,brake:0.02,jump:true,digital:false});
    a.action('pause');
    a.action('resume');
    a.action('recover');
  }
  // El segundo piloto, de validar_carrera.mjs, busca el palo de las puertas.
  // Es donde las diferencias de redondeo entre motores más afectan a la bajada.
  let seed=c.def.id,jump=false;
  const random=()=>{
    seed=(seed+0x6d2b79f5)|0;
    let t=Math.imul(seed^(seed>>>15),1|seed);
    t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return ((t^(t>>>14))>>>0)/2**32;
  };
  while(!s.completed && s.clock<350) {
    const d=s.d,speed=s.speed, look=7+speed*0.87;
    const gate=options.brush && c.gates[s.next];
    if(options.brush) jump=random()<(jump ? .94 : .01);
    const aimAt=gate ? gate.offset-Math.sign(gate.offset)*(gate.r+.3*(random()-.5)) : c.racingLine(d+look);
    const target=c.at(d+look,aimAt);
    const aim=Math.atan2(target.x-s.x,s.z-target.z);
    const err=wrap(aim-s.yaw),arc=wrap(c.at(d+look+12).yaw-s.yaw);
    const turn=err*3.1-s.turn*0.26;
    const brake=speed>20.3||(!options.brush && Math.abs(arc)*speed>11);
    const steer=options.brush ? Math.max(-1,Math.min(1,turn)) : turn<-.067?-1:turn>.067?1:0;
    if(!options.brush) jump=d>c.def.jumpAt && d<c.def.jumpAt+10;
    s.advance(1/30,{steer,digital:!options.brush,brake:+brake,tuck:+!brake,jump});
  }
  if(!s.completed||!s.proof||a.dialog.opened!=='finish') throw Error('Sin prueba de carrera');
  return {time:s.time,penalty:s.penalty,mode:s.mode,surface:s.surface,skis:s.ski.id,
    proof:JSON.stringify(s.proof).length, record:a.best.time, track:c.def.slug, hits:s.hits.length};
}"""

AUDIT = r"""() => {
  const dialog=document.querySelector('#dialog');
  const issues=[];
  if(dialog.scrollWidth > dialog.clientWidth + 1) issues.push('ancho de la hoja '+dialog.scrollWidth+' / '+dialog.clientWidth);
  for(const el of dialog.querySelectorAll('button, input, select, summary')) {
    if (el.closest('details:not([open])') && el.tagName!=='SUMMARY') continue;
    const r=el.getBoundingClientRect();
    if(!r.width) continue;
    if(r.left<-.5 || r.right>innerWidth+.5 || r.width<34 || r.height<32)
      issues.push((el.id||el.dataset.rank||el.innerText.slice(0,20))+' '+JSON.stringify([r.x,r.width,r.height]));
  }
  if(/undefined|NaN|\{\w+\}|tabla\.\w+/.test(dialog.innerText)) issues.push('texto sin sustituir');
  return issues;
}"""


DUEL = """() => {
  const a=cerler, render=a.sports.render;
  let visible=false;
  a.sports.render=function(pose,ghost,...rest) {
    visible=!!ghost;
    return render.call(this,pose,ghost,...rest);
  };
  try {
    // Pintar una imagen real en la cuenta atrás sin mover el reloj.
    a.dirty=true;
    a.tick(a.lastFrame,false);
    const hint=document.getElementById('firstHint');
    const number=document.getElementById('countdown').getBoundingClientRect();
    const label=hint.getBoundingClientRect();
    const separate=label.bottom<=number.top || label.top>=number.bottom;
    return {visible,separate,hint:hint.innerText};
  } finally { a.sports.render=render; }
}"""


def shot(page, out, name):
    # Redimensionar borra el lienzo. Repintar el fondo sin hacer avanzar
    # la simulación, también tras cambiar de orientación en la meta.
    page.evaluate("()=>{cerler.dirty=true;cerler.tick(cerler.lastFrame,false)}")
    page.screenshot(path=out / (name + ".png"), animations="disabled")


def audit(page, out, name):
    previous = page.viewport_size
    for w, h in [(320, 568), (390, 844), (568, 280), (690, 360), (844, 390), (1024, 768), (1440, 900)]:
        page.set_viewport_size({"width": w, "height": h})
        page.evaluate("cerler.resize()")
        issues = page.evaluate(AUDIT)
        if issues or w in (390, 844, 1440):
            shot(page, out, f"{name}-{w}")
        assert not issues, (name, w, h, issues)
    page.set_viewport_size(previous)


def check_insets(page, out):
    """Probar la cámara frontal y la zona de gestos, en ambas orientaciones."""
    cdp = page.context.new_cdp_session(page)
    previous = page.viewport_size
    try:
        for w, h, top, side, bottom in [(390, 844, 47, 0, 34), (844, 390, 0, 47, 21)]:
            page.set_viewport_size({"width": w, "height": h})
            cdp.send("Emulation.setSafeAreaInsetsOverride",
                     {"insets": {"top": top, "left": side, "right": side, "bottom": bottom}})
            page.evaluate("cerler.resize();document.getElementById('dialog').scrollTop=0")
            shot(page, out, f"margen-{w}")
            sheet = page.locator("#dialog").bounding_box()
            play = page.locator('[data-rank="leader"]').bounding_box()
            assert sheet["x"] >= side and sheet["x"] + sheet["width"] <= w - side, sheet
            assert sheet["y"] >= top and sheet["y"] + sheet["height"] <= h - bottom, sheet
            assert play["y"] + play["height"] <= sheet["y"] + sheet["height"], (sheet, play)
            assert not page.evaluate(AUDIT)
    finally:
        cdp.send("Emulation.setSafeAreaInsetsOverride", {"insets": {}})
        page.set_viewport_size(previous)
        cdp.detach()


def run(browser, url, options):
    errors = []
    out = options.salida / options.motor
    out.mkdir(exist_ok=True, parents=True)

    def visit(path="", lang="es-ES", mobile=False):
        ctx = browser.new_context(
            viewport={"width": 844, "height": 390} if mobile else {"width": 1440, "height": 900},
            has_touch=mobile, is_mobile=mobile and options.motor != "firefox",
            reduced_motion="reduce", locale=lang,
        )
        page = ctx.new_page()
        page.set_default_timeout(90000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("(" + INIT + ")()")

        def allow(route):
            r = route.request
            if r.url.startswith(("http:", "https:")) and not r.url.startswith(url):
                errors.append("Petición a otro origen")
                route.abort()
                return
            if r.method == "POST" and r.url != url + "api/clasificacion":
                errors.append("Envío inesperado")
                route.abort()
                return
            route.continue_()

        page.context.route("**/*", allow)
        page.goto(url + path, wait_until="commit")
        page.wait_for_function(READY)
        # El piloto ejecuta la física. No cobrarle tiempo de carrera al
        # navegador por esperar un clic o por escribir una captura a disco.
        page.evaluate("cerler.nextFrame=()=>{}")
        return page

    def board(page, action):
        page.locator(action).click()
        page.wait_for_function("!!cerler.ranking?.sheet?.board && !cerler.ranking.sheet.busy")

    def start(page):
        page.locator('[data-rank="play"]').click()
        page.wait_for_function("!cerler.dialog.opened && !!cerler.run?.competition")
        assert page.evaluate("cerler.kit.skis==='arista' && cerler.run.ski.id===''")

    def post(page, name, country):
        page.locator("#rankAlias").fill(name)
        page.select_option("#rankCountry", country)
        page.locator("#rankForm [type=submit]").click()
        page.wait_for_function(
            """!!cerler.run.published || (!cerler.ranking.sheet.busy &&
            document.querySelector('#rankNotice.negative')?.textContent.length>0)"""
        )
        assert page.evaluate("!!cerler.run.published"), page.locator("#rankNotice").inner_text()
        assert page.evaluate("cerler.ranking.sheet.board.me.cs===Math.round(cerler.run.time*100+1e-6)")

    a = visit("?seguro=1&interno=prueba")
    assert a.evaluate("!rankCalls.length && !localStorage.getItem('" + PREF + "')")
    shot(a, out, "portada")
    # Salir desde la portada sin abrir la tabla. Sólo la combinación oficial
    # admite una prueba, incluso si se llega al mismo reglamento a mano.
    assert a.evaluate("""()=>{
        const a=cerler, saved={mode:a.mode,surface:a.surface,freeSki:a.freeSki};
        const simple=(mode,surface,skis,freeSki=false)=>{
            Object.assign(a,{mode,surface,freeSki});
            a.play(false,null,skis);
            const recording=!!a.run.recording && !!a.run.recorder;
            a.home();
            return recording;
        };
        const outcomes=[simple('guia','pista',''), simple('libre','pista','arista'),
          simple('libre','dura',''),simple('libre','pista','',true),simple('libre','pista','')];
        Object.assign(a,saved);
        a.home();
        return !rankCalls.length && outcomes.join()==='false,false,false,false,true';
    }""")
    a.evaluate("window.failRead=true")
    a.locator("#worldRank").click()
    a.wait_for_selector('#rankList [data-rank="refresh"]')
    a.evaluate("window.failRead=false")
    board(a, '#rankList [data-rank="refresh"]')
    assert a.evaluate("!cerler.ranking.sheet.board.total")
    assert a.locator('[data-rank="leader"]').is_hidden()
    assert not a.evaluate("localStorage.getItem('" + PREF + "')")
    board(a, '[data-rank="weekly"]')
    assert a.evaluate("cerler.ranking.sheet.board.weekly && document.getElementById('rankCourse').disabled")
    shot(a, out, "semana")
    board(a, '[data-rank="global"]')
    a.select_option("#rankCourse", "ampriu")
    a.wait_for_function("cerler.ranking.sheet.board?.course==='ampriu'")
    start(a)
    report = a.evaluate(RACE, {})
    assert report["mode"] == "libre" and report["surface"] == "pista" and not report["skis"]
    assert report["record"] == report["time"]
    assert not a.evaluate("rankCalls.includes('publish')")
    audit(a, out, "meta")
    board(a, '#dialog [data-action="ranking"]')
    if options.motor == "chromium":
        assert a.evaluate("document.activeElement.matches('.rankTabs [aria-pressed=true]')")
        # Un segundo Intro al abrir la hoja no debe empezar otra carrera
        # ni descartar la prueba que se acaba de conseguir.
        a.keyboard.press("Enter")
        a.wait_for_function("!!cerler.ranking?.sheet?.board && !!cerler.run.proof")
    audit(a, out, "publicar")
    a.locator("#rankAlias").fill("<x>")
    a.locator("#rankForm [type=submit]").click()
    assert not a.evaluate("rankCalls.includes('publish')")
    a.locator("#rankAlias").fill("")
    a.locator("#rankAlias").press_sequentially("Nieve")
    board(a, '.rankTop [data-rank="refresh"]')
    assert a.locator("#rankAlias").input_value() == "Nieve"
    a.evaluate("window.blockKey=true")
    a.locator("#rankForm [type=submit]").click()
    assert not a.evaluate("rankCalls.includes('publish')")
    assert a.evaluate("!localStorage.getItem('" + PREF + "')")
    a.evaluate("window.blockKey=false")
    a.select_option("#rankCountry", "ES")
    for failure in ("failSend", "badTime", "lostReply"):
        a.evaluate("window." + failure + "=true")
        a.locator("#rankForm [type=submit]").click()
        a.wait_for_function("!cerler.ranking.sheet.busy && !!document.querySelector('#rankNotice.negative')")
        assert a.evaluate("!cerler.run.published && !!cerler.run.proof")
        a.evaluate("window." + failure + "=false")
    post(a, "Nieve", "ES")
    assert a.evaluate("cerler.ranking.sheet.board.me.rank===1")
    assert a.evaluate("""cerler.ranking.sheet.board.total===1 && cerler.ranking.sheet.board.me.id===accepted &&
                         !cerler.ranking.sheet.board.saved.global && !cerler.ranking.sheet.board.saved.weekly""")
    assert a.locator('[data-rank="leader"]').is_hidden()
    assert a.evaluate("!cerler.run.competition.rival && cerler.best.time===cerler.run.time")
    a.locator('[data-rank="copy"]').click()
    a.wait_for_function("links.length===1")
    link = a.evaluate("links[0]")
    assert urlsplit(link).netloc == urlsplit(url).netloc
    args = parse_qs(urlsplit(link).query)
    assert set(args) == {"reto", "rival"} and args["reto"] == ["ampriu"]
    assert len(args["rival"][0]) == 24
    key = json.loads(a.evaluate("localStorage.getItem('" + PREF + "')"))["key"]
    assert key not in link and key not in a.locator("#dialog").inner_html()
    a.evaluate("window.copyError=true")
    a.locator('[data-rank="copy"]').click()
    a.wait_for_selector("#rankManual:visible")
    assert a.locator("#rankManual").input_value() == link
    a.locator('[data-rank="share"]').click()
    a.wait_for_function("links.length===2")
    assert a.evaluate("links[1]") == link
    weekly = a.evaluate("cerler.ranking.sheet.board.week.course==='ampriu'")
    if weekly:
        board(a, '[data-rank="weekly"]')
        a.evaluate("window.copyError=false")
        a.locator('[data-rank="copy"]').click()
        a.wait_for_function("links.length===3")
        invitation = a.evaluate("links[2]")
        assert invitation != link and key not in invitation
        board(a, '[data-rank="global"]')
    else:
        invitation = link
    print("Primera publicación, validación, reintento y enlace", report, flush=True)

    b = visit(invitation[len(url):] + "&seguro=1", "en-US", True)
    b.wait_for_function("!!cerler.run?.competition?.rival")
    assert b.evaluate("cerler.run.competition.weekly") == weekly
    assert b.evaluate("""cerler.run.competition.rival.alias==='Nieve' && cerler.run.competition.visible &&
                         !cerler.ghostEnabled && !cerler.best && !!cerler.refTimes""")
    b.evaluate("cerler.action('pause')")
    b.locator('[data-toggle="rival"]').uncheck()
    assert b.evaluate("!cerler.run.competition.visible && !cerler.ghostEnabled")
    assert not b.evaluate(DUEL)["visible"]
    b.locator('[data-toggle="rival"]').check()
    b.locator('#dialog [data-difficulty="guia"]').click()
    assert "Unranked" in b.locator(".assistAgain button").inner_text()
    b.evaluate("cerler.action('resume')")
    assert b.evaluate("cerler.mode==='libre' && cerler.run.mode==='libre' && !!cerler.run.recorder")
    assert b.evaluate("cerler.run.competition.rival.alias==='Nieve'")
    slower = b.evaluate(RACE, {"recover": True})
    assert slower["penalty"] >= 3 and slower["time"] > report["time"]
    assert b.evaluate("!cerler.previous && cerler.best.time===cerler.run.time")
    assert "Nieve" in b.locator("#finishTime").inner_text()
    # Una práctica no debe sustituir a la bajada pendiente de publicación
    # ni cambiar el rival por una marca personal al volver al resumen.
    assert b.evaluate("""()=>{
        const a=cerler, final=a.run, label=()=>document.querySelector('#comparison small').textContent;
        const name=label();
        a.action('practice',{dataset:{gate:'0'}});
        if(!a.run.drill || a.run.recorder || a.run.proof || a.run.ski.id!=='') return false;
        a.run.recover();
        if(document.querySelector('#dialog [data-action=play]').textContent.trim()!=='Race again') return false;
        a.action('summary');
        return a.run===final && !!a.run.proof && a.dialog.opened==='finish'
            && label()===name && !!a.refTimes && !a.prior;
    }""")
    board(b, '#dialog [data-action="ranking"]')
    post(b, "Powder", "GB")
    assert b.evaluate("cerler.ranking.sheet.board.me.rank===2")
    assert b.locator('[data-rank="leader"]').is_visible()
    assert b.locator("#dialogTitle").inner_text().lower() == "leaderboard"
    audit(b, out, "dos")
    if options.motor == "chromium":
        check_insets(b, out)
    if options.todas and options.motor == "chromium":
        # Diez rivales de prueba empatan con la primera marca. La segunda
        # persona pasa a la página dos, a 1,50 s del décimo tiempo.
        race = a.evaluate("""()=>({rules:window.rankRules,action:'publish',course:'ampriu',weekly:false,
                             cs:cerler.ranking.sheet.board.me.cs,proof:cerler.run.proof,country:''})""")
        endpoint = url + "api/clasificacion"
        origin = {"Origin": url.rstrip("/")}
        keys = [format(i, "064x") for i in range(1, 11)]
        for i, identifier in enumerate(keys):
            res = a.request.post(endpoint, headers=origin, data={**race, "key": identifier, "alias": f"Test {i}"})
            assert res.ok and res.json()["me"]["rank"] == 1
        board(b, '.rankTop [data-rank="refresh"]')
        assert b.evaluate("cerler.ranking.sheet.board.me.rank===12 && cerler.ranking.sheet.board.total===12")
        assert "1.50" in b.locator(".rankPersonal p").inner_text()
        board(b, '[data-rank="mine"]')
        assert b.evaluate("cerler.ranking.sheet.board.page===1 && document.activeElement.matches('.rankLine.isMe')")
        assert b.locator(".rankLine").count() == 2
        assert b.locator('[data-rank="leader"]').is_visible()
        board(b, '[data-rank="prev"]')
        assert b.locator(".rankLine").count() == 10
        for identifier in keys:
            res = a.request.post(endpoint, headers=origin,
                                 data={"action": "remove", "key": identifier, "rules": race["rules"]})
            assert res.ok
        board(b, '.rankTop [data-rank="refresh"]')
        assert b.evaluate("cerler.ranking.sheet.board.total===2")
        print("Empate entre páginas, diferencia con el décimo y salto a la marca propia", flush=True)
    b.evaluate("window.slow=true")
    b.locator('[data-rank="duel"]').first.click()
    b.wait_for_function("!!window.releaseGhost")
    b.keyboard.press("Escape")
    b.evaluate("window.releaseGhost()")
    assert b.evaluate("cerler.dialog.opened==='finish' && cerler.run.completed")
    b.evaluate("window.slow=false")
    # Cambiar de esquís sólo para repetir el parcial. Volver a competir
    # recupera la salida con Original y el fantasma de la tabla de origen.
    b.evaluate("cerler.action('repeatSection',{dataset:{section:'0'}})")
    assert b.evaluate("cerler.run.drill.sector===0 && cerler.run.ski.id==='' && !cerler.run.recorder")
    b.evaluate("cerler.run.recover()")
    b.select_option("#trialPair", "arista")
    b.locator('#dialog [data-action="restart"]').click()
    assert b.evaluate("cerler.run.ski.id==='arista' && !!cerler.run.drill && !cerler.run.recorder")
    b.evaluate("cerler.run.recover()")
    b.locator('#dialog [data-action="play"]').click()
    assert b.evaluate("""cerler.run.competition.rival.alias==='Nieve' && cerler.run.ski.id==='' &&
                         !!cerler.run.recorder && !cerler.run.drill && !cerler.run.completed""")
    assert b.evaluate("cerler.run.competition.weekly") == weekly
    b.evaluate("cerler.home()")
    # En horizontal la fila de accesos bajo Esquiar no cabe. La entrada
    # permanente a la clasificación es el trofeo de la cabecera.
    b.locator('#bar [data-action="records"]').click()
    board(b, '#dialog [data-action="ranking"]')
    b.locator('[data-rank="leader"]').click()
    b.wait_for_function("!cerler.dialog.opened && cerler.run.competition?.rival?.alias==='Nieve'")
    assert b.evaluate("cerler.prior?.time===cerler.best.time && cerler.prior.time!==cerler.run.competition.rival.time")
    duel = b.evaluate(DUEL)
    assert duel["visible"] and duel["separate"] and "Nieve" in duel["hint"], duel
    shot(b, out, "duelo")
    # Al reiniciar sin cambiar la ayuda se conserva el duelo. Con guía
    # arranca una contrarreloj nueva sin fantasma público ni grabación.
    b.evaluate("cerler.action('pause')")
    b.locator('.pauseActions [data-action="restart"]').click()
    assert b.evaluate("cerler.run.competition.rival.alias==='Nieve' && cerler.run.ski.id===''")
    b.evaluate("cerler.action('pause')")
    b.locator('#dialog [data-difficulty="guia"]').click()
    b.locator('.assistAgain button').click()
    assert b.evaluate("""cerler.run.mode==='guia' && !cerler.run.freeSki && !cerler.run.competition &&
                         !cerler.run.recorder && cerler.run.ski.id===cerler.kit.skis""")
    b.evaluate("cerler.home()")
    assert b.evaluate("cerler.mode==='guia' && cerler.surface==='dura' && cerler.freeSki")
    print("Segundo jugador, penalización, puesto, fantasma y cambio de ayuda", slower, flush=True)
    b.context.close()

    a.bring_to_front()
    board(a, '.rankTop [data-rank="refresh"]')
    assert a.evaluate("cerler.ranking.sheet.board.total===2")
    audit(a, out, "clasificacion")
    a.locator('#rankPrivacy > details > summary').click()
    a.locator('#rankPrivacy .rankDelete > summary').click()
    a.locator('[data-rank="remove"]').click()
    a.wait_for_function("cerler.ranking.sheet.board?.total===1 && !cerler.ranking.sheet.busy")
    assert a.evaluate("!localStorage.getItem('" + PREF + "') && !!cerler.best")
    a.keyboard.press("Escape")
    assert a.evaluate("cerler.dialog.opened==='finish'")
    a.locator('#dialog [data-action="home"]').click()
    assert a.evaluate("cerler.mode==='guia' && cerler.surface==='dura' && cerler.freeSki && cerler.kit.skis==='arista'")
    a.locator('#bar [data-action="records"]').click()
    board(a, '#dialog [data-action="ranking"]')
    a.keyboard.press("Escape")
    assert a.evaluate("cerler.dialog.opened==='records'")
    a.keyboard.press("Escape")
    a.goto(link + "&seguro=1", wait_until="commit")
    a.wait_for_function(READY + " && !!cerler.run?.competition")
    a.evaluate("cerler.nextFrame=()=>{}")
    assert a.evaluate("!cerler.run.competition.rival && cerler.run.competition.missing")
    a.evaluate("cerler.home()")
    assert a.evaluate("cerler.mode==='guia' && cerler.surface==='dura' && cerler.freeSki")
    print("Retirada, ajustes personales, cierre y enlace caducado", flush=True)

    if options.todas:
        for slug in ["labert", "cogulla", "tempestades", "marmotas", "quebrantahuesos"]:
            a.evaluate("cerler.home()")
            if slug == "labert":
                # La pista guardada por Jornada es Ampriu. No debe restaurarse
                # encima de la que se elige al salir a competir desde el trofeo.
                a.evaluate("cerler.action('day')")
                a.locator('#bar [data-action="records"]').click()
                board(a, '#dialog [data-action="ranking"]')
            else:
                board(a, '#worldRank')
            a.select_option("#rankCourse", slug)
            a.wait_for_function("(slug)=>cerler.ranking.sheet.board?.course===slug", arg=slug)
            start(a)
            assert a.evaluate("!cerler.day.active && !cerler.mountain.active")
            data = a.evaluate(RACE, {})
            assert data["track"] == slug
            board(a, '#dialog [data-action="ranking"]')
            post(a, "Nieve", "ES")
            assert a.evaluate("cerler.ranking.sheet.board.me.rank===1")
            print("Marca verificada", data, flush=True)
    a.context.close()
    if options.roces:
        # Otro perfil, para que estas marcas puedan compararse con las limpias.
        c = visit("?seguro=1")
        strikes = 0
        for slug in c.evaluate("cerler.ranking.circuits.map(d=>d.slug)"):
            c.evaluate("cerler.home()")
            board(c, '#worldRank')
            c.select_option("#rankCourse", slug)
            c.wait_for_function("(slug)=>cerler.ranking.sheet.board?.course===slug", arg=slug)
            start(c)
            data = c.evaluate(RACE, {"brush": True})
            assert data["track"] == slug
            strikes += data["hits"]
            board(c, '#dialog [data-action="ranking"]')
            post(c, "Cantos", "FR")
            print("Giro analógico y roces verificados", data, flush=True)
        assert strikes > 15, strikes
        c.context.close()
    assert not errors, errors
    print(options.motor, browser.version, "· sin errores JS ni envíos a terceros", flush=True)


def main(options):
    cmd = ["node", "herramientas/servir.mjs", "--dir", str(options.dist.resolve()),
           "--port", "0", "--archivo-clasificacion", ":memory:", "--archivo-negocio", ":memory:"]
    server = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, text=True)
    try:
        base = server.stdout.readline().strip()
        assert base.startswith("http://127.0.0.1:"), base
        with sync_playwright() as pw:
            if options.motor == "chromium":
                browser = pw.chromium.launch(executable_path=shutil.which("google-chrome") or shutil.which("chromium"),
                                             args=["--disable-gpu", "--disable-webgl", "--disable-dev-shm-usage"])
            else:
                browser = getattr(pw, options.motor).launch()
            try:
                run(browser, base, options)
            finally:
                browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=ROOT / "dist", help="Carpeta web que se va a probar.")
    parser.add_argument("--motor", choices=("chromium", "firefox", "webkit"), default="chromium")
    parser.add_argument("--salida", type=Path, default=ROOT / ".cache/clasificacion")
    parser.add_argument("--todas", action="store_true")
    parser.add_argument("--roces", action="store_true")
    main(parser.parse_args())
