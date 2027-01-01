"""Comprueba los dos idiomas en el navegador, sobre dist/ y sin abrir puertos.

- Español idéntico: el texto visible de cada pantalla, junto con sus etiquetas
  de accesibilidad, sale igual que en `pruebas/textos_es.json`, guardado
  antes de extraer ningún texto. Los selectores de idioma y de unidades son
  lo único nuevo y no cuentan.
- Fugas: en inglés se recorre lo visible de las mismas pantallas y no puede
  quedar nada en español: tildes, «¿», «¡» ni palabras corrientes. Tampoco
  un hueco sin dato («undefined»). Se perdonan los nombres propios: los de
  PROPIOS y las pistas, remontes y paradas de los datos.
- Elección: el idioma del dispositivo, `?lang=` y lo guardado, también con
  el almacenamiento bloqueado y junto a `?reto=`.
- Unidades: elegir Imperiales en Tu bajada no recarga, se guarda y deja la
  portada, las pistas y la meta sin una sola cifra en km/h, km ni m. El
  idioma sólo se elige en la portada: la pausa conserva sólo las unidades.

  npm run build:negocio
  uv run --no-project --with playwright==1.66.0 python pruebas/idiomas.py
  uv run --no-project --with playwright==1.66.0 python pruebas/idiomas.py --guardar
"""

import argparse
import json
import re
import shutil
import time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path
from urllib.parse import urlparse

from idiomas_modos import HELPERS, SCRIPTS
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / "pruebas" / "textos_es.json"
BASE = "https://cerler.test/"
ARGS = ["--disable-gpu", "--disable-webgl", "--disable-dev-shm-usage"]
PHONE = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
)
IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
)
# Safari 26 guarda Compartir tras «···».
IPHONE_26 = IPHONE.replace("Version/18.5", "Version/26.0")
READY = "window.cerler?.stage.classList.contains('ready')"
SKIP = "label:has([data-lang]),label:has([data-units])"


# Nombres propios y siglas que se escriben igual en los dos idiomas.
PROPIOS = {
    "Cerler", "CERLER", "Debutante Ampriu", "Ampriu", "Cogulla", "Labert", "Tempestades", "Marmotas",
    "Quebrantahuesos", "Pinar", "Robellons", "Molino", "Aramón", "Castanesa", "Gallinero", "Benasque",
    "Batisielles", "Colladeta", "Rincón", "“terreno”", "Cerler-Gallinero-El-Molino.png",
    "Pico Gallinero", "Aire de altura", "Pirineo", "IGN", "Copernicus", "OpenStreetMap", "Meta/WRI", "ESA",
    # El par de esquís, siempre con su uso detrás. La cámara sí se traduce.
    "Órbita · ",
    # Las atribuciones van como las piden sus autores.
    "Obra derivada de MDT50cm-cob3 2022-2025 CC-BY 4.0 scne.es",
    "Obra derivada del servicio WCS MDT del IGN · Elevacion25830_5 · CC BY 4.0 scne.es",
    "Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es",
    "Obra derivada de Ortofoto-PNOA Máxima Actualidad CC-BY 4.0 scne.es",
    "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover "
    "consortium", "Zanaga et al.", "Cerler · IGN/PNOA · Copernicus GLO-30 · © OpenStreetMap · CHMv2 Meta/WRI",
    "Three.js · fflate · Lucide · Inter Tight · Barlow Condensed · IBM Plex Mono",
}
# Palabras corrientes y unidades que coinciden en los dos idiomas.
IGUALES = {
    "km", "km²", "ms", "FPS", "Hz", "CPU", "Ultra", "Normal", "Auto", "Esc", "Enter", "LT", "RT", "LB", "RB",
    "Original", "Retro", "RETRO", "Freeride", "No",
}
# Las marcas y los modelos inventados del vestuario. Sólo se perdonan donde se
# enseña el equipo: fuera de ahí, «ritmo» o «nieve» son español sin traducir.
MODELOS = {
    "Tórvel", "Nérua", "Zérkan", "Arista", "Bruma", "Umbra", "Ritmo", "Duna", "Órbita",
    "Parabrisas", "Limón", "Nieve", "Carbón",
}
CON_EQUIPO = ("temporada", "vestuario")
# Palabras corrientes del español que no existen en inglés.
ESPANOL = set(
    """
    a al con de del el en es la las los lo para por que se sin su un una y o
    aquí ahora antes bajada bajadas cargando cargar copiar copiado elige
    enlace entendido esquiar esquí está gira girar juega juego listo listas
    llegada móvil omitir ordenador pantalla pistas pista preparando puerta
    puertas rápida relieve remontes salida seguir texturas toca vale volver
    intentar inicio instálalo añadir compartir dibujando montaña error
    estación cuanto esté enviármelo preparada mejor experiencia barras
    navegador cerrar
    agáchate alterna avanzar cámara conducido cruce derecha derrape desliza enlaza fallada fallo fin frena
    freno giro giros impulso izquierda ladera lado limpio mandos mantén marca marcas máxima mejorado modo
    nueva nuevo obstáculo otra otro paralelo parcial parciales pausa perdida práctica practicar puntos
    récord repetir resultado reto salto seguidos sobre suelta temporada tiempo tramo tramos tu tus velocidad
    vestuario viraje virajes vuelo vuelta
    abrir ampliar anterior antes bajo cerca cercano claro completar completa cota descargar desde desnivel
    distancia día elegir empezar esquiadas esquiado esquiados fuera guardar guardado hacia hasta itinerario jornada
    llegadas longitud mapa mapas metros ninguna ninguno norte nieve objetivo parada paradas paso pasos pendiente
    pendientes perfil plano posición postal quitar remonte rescate rescates ruta seguimiento serie siguiente subida
    subidas subir telesilla telesillas terreno tiempos trayecto trayectos valle visitada visitadas zona zonas
    chaqueta pantalón casco gafas guantes esquís botas bastones peto azul negra roja verde tela tejido negro blanco
    """.split()
)


def places():
    """Pistas, remontes y paradas, con los nombres de los datos."""
    found = set()

    def visit(item):
        for key, value in item.items() if isinstance(item, dict) else enumerate(item):
            if key in ("name", "aliases"):
                found.update([value] if isinstance(value, str) else value or [])
            elif isinstance(value, (dict, list)):
                visit(value)

    for file in ("catalogo", "jornada"):
        data = json.loads((ROOT / "datos" / f"{file}.json").read_text())
        visit(data)
        # Las tres paradas descriptivas («Pie de Rincón») sí se traducen.
        stops = data["stops"].items() if file == "jornada" else ()
        found.update(name for id, name in stops if id not in ("rincon", "gallinero", "alto"))
    # Los ejes. Los remontes con «Telesilla» delante sí se traducen.
    paths = json.loads((ROOT / "datos" / "referencias.json").read_text())["paths"]
    found.update(path["name"] for path in paths if len(path["name"]) > 2 and "Telesilla" not in path["name"])
    return found - {""}


def proper(words):
    """Los largos van antes, porque algunos llevan otro dentro. Los que no son
    de PROPIOS van en palabras enteras. Valen también en versales."""
    return re.compile(
        "|".join(
            [
                rf"\b{re.escape(name)}\b" if name not in PROPIOS else re.escape(name)
                for name in sorted(PROPIOS | words, key=len, reverse=True)
            ]
        ),
        re.I,
    )


NOMBRES = proper(places())
NOMBRES_EQUIPO = proper(places() | MODELOS)


def leaks(texts, names=NOMBRES):
    """Frases que delatan español. Devuelve (frase, motivo)."""
    found = []
    for text in texts:
        if re.fullmatch(r"[a-z]+(\.[A-Za-z0-9]+)+", text):
            found.append((text, "clave sin texto"))
            continue
        if re.search(r"\b(undefined|NaN|null)\b|\[object ", text):
            found.append((text, "hueco sin dato"))
            continue
        clean = names.sub("", text)
        if re.search(r"[áéíóúñüÁÉÍÓÚÑÜ¿¡]", clean):
            found.append((text, "tilde o signo"))
            continue
        # Una letra suelta en mayúscula es una tecla.
        words = {w if len(w) == 1 else w.lower() for w in re.findall(r"[A-Za-zÀ-ÿ]+", clean)}
        spanish = sorted(words & ESPANOL - {"a"})
        if spanish:
            found.append((text, ", ".join(spanish)))
    return found


def untouched(english, spanish, names=NOMBRES):
    """Frases que salen igual en los dos idiomas sin ser un nombre ni una cifra."""
    found = []
    for text in set(english) & set(spanish):
        words = [w for w in re.findall(r"[^\W\d_]{2,}", names.sub("", text)) if w not in IGUALES]
        if words:
            found.append((text, "igual que en español"))
    return found


# El texto que se ve dentro de una zona, línea a línea, y las etiquetas de
# accesibilidad de lo que se ve. Lo de `skip` se aparta mientras se lee.
VISIBLE = """([selector, skip]) => {
  const root = document.querySelector(selector);
  if (!root || !root.checkVisibility()) return null;
  const hidden = skip ? [...root.querySelectorAll(skip)] : [];
  for (const el of hidden) el.dataset.saved = el.style.display, el.style.display = 'none';
  const lines = root.innerText.split('\\n').map(s => s.replace(/\\s+/g, ' ').trim()).filter(Boolean);
  const labels = [];
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    if (el.closest('details:not([open]) > :not(summary)')) continue;
    for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'aria-valuetext'])
      if (el.getAttribute(name)) labels.push(name + ' · ' + el.getAttribute(name).replace(/\\s+/g, ' ').trim());
  }
  for (const el of hidden) el.style.display = el.dataset.saved, delete el.dataset.saved;
  return { lines, labels };
}"""

# Todo lo que la carga llega a escribir mientras avanza, aunque dure un
# instante: estados, consejos y botones.
OBSERVE = """
addEventListener('DOMContentLoaded', () => {
  const seen = window.splashTexts = new Set();
  // Sólo los elementos con texto propio: un contenedor juntaría frases
  // distintas según el momento. La cota ya sale en la carga, y la cuenta
  // de texturas depende del momento.
  const note = (el) => {
    const host = el?.nodeType === 3 ? el.parentElement : el;
    if (!host?.closest?.('#splash') || host.closest('#modelHeight, #bootCount')) return;
    const own = [...host.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const text = host.textContent.replace(/\\s+/g, ' ').trim();
    if (own && text) seen.add(text);
    for (const name of ['aria-label', 'title'])
      if (host.getAttribute?.(name)) seen.add(host.getAttribute(name));
  };
  new MutationObserver((list) => list.forEach((m) => {
    note(m.target);
    m.addedNodes.forEach((n) => (note(n), n.querySelectorAll?.('*').forEach(note)));
  })).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['aria-label', 'title'] });
  document.querySelectorAll('#splash *').forEach(note);
});
"""

# La bajada guiada hasta la meta, como en dialogos_movil.py.
RUN = """(view) => {
  const a = cerler;
  a.play(true);
  if (view === 'pausa') return a.action('pause');
  a.count = -1;
  for (let i = 0; i < 120 * 90 && !a.run.completed; i++)
    a.run.advance(1 / 120, { tuck: true, brake: false, jump: false, steer: 0, digital: true });
  if (a.dialog.opened !== 'finish') throw Error('Sin resultado');
}"""


class Site:
    """Sirve dist/ desde la memoria del navegador y puede retener la estación."""

    def __init__(self, dist):
        self.root = dist.resolve()
        self.errors = []
        self.held = []
        self.hold = False
        self.fail = False

    def serve(self, route):
        url = route.request.url
        path = urlparse(url).path.lstrip("/") or "index.html"
        file = (self.root / path).resolve()
        if not url.startswith(BASE) or self.root not in file.parents or not file.is_file():
            self.errors.append("Petición imprevista " + url)
            return route.abort()
        if path.startswith("recursos/estacion.bin"):
            if self.fail:
                return route.abort()
            if self.hold:
                return self.held.append((route, file))
        route.fulfill(path=file)

    def release(self):
        self.hold = False
        for route, file in self.held:
            route.fulfill(path=file)
        self.held = []

    def context(self, browser, locale, phone=None, size=(1280, 720), init=""):
        options = dict(viewport={"width": size[0], "height": size[1]}, reduced_motion="reduce")
        if locale:
            options["locale"] = locale
        if phone:
            options.update(is_mobile=True, has_touch=True, device_scale_factor=1, user_agent=phone)
        ctx = browser.new_context(**options)
        ctx.route("https://**/*", self.serve)
        # Sin menú de compartir, como Chrome de escritorio: siempre «Copiar enlace».
        script = "delete Navigator.prototype.share;" + init
        if phone == IPHONE or phone == IPHONE_26:
            script += "delete Element.prototype.requestFullscreen;delete Element.prototype.webkitRequestFullscreen;"
        ctx.add_init_script(script)
        ctx.add_init_script(OBSERVE)
        return ctx

    def page(self, ctx):
        page = ctx.new_page()
        page.set_default_timeout(150000)
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on(
            "console",
            lambda m: m.type == "error" and "ERR_FAILED" not in m.text and self.errors.append(m.text[:200]),
        )
        return page


def visible(page, selector, skip=SKIP):
    return page.evaluate(VISIBLE, [selector, skip])


def wait_tip(page, step):
    page.wait_for_function(
        f"document.getElementById('bootDesk')?.dataset.step==='{step}' && !document.getElementById('bootDesk').hidden"
    )
    page.evaluate("Promise.all(document.getElementById('bootDesk').getAnimations().map(a=>a.finished))")


def loading(site, browser, locale):
    """La carga en el teléfono: estados, consejos, instalar y el error."""
    out = {}
    site.hold = True
    ctx = site.context(browser, locale, PHONE, (390, 844))
    page = site.page(ctx)
    page.goto(BASE, wait_until="commit")
    wait_tip(page, "ordenador")
    out["carga"] = visible(page, "#splash")
    page.click("#bootDeskStay")
    wait_tip(page, "girar")
    out["consejos"] = visible(page, "#bootDesk")
    page.click("#bootDeskStay")
    page.wait_for_function("document.getElementById('bootDesk').hidden")
    page.click("#bootPlay")
    out["salida preparada"] = visible(page, "#bootPlay")
    site.release()
    page.wait_for_function(READY)
    out["estados"] = sorted(page.evaluate("[...window.splashTexts]"))
    ctx.close()

    # El iPhone ya tumbado y con los otros dos consejos vistos: instalar.
    for agent, key in ((IPHONE, "instalar"), (IPHONE_26, "instalar 26")):
        site.hold = True
        seen = "".join(f"localStorage.setItem('cerler.v1.{k}','true');" for k in ("ordenador", "girar"))
        ctx = site.context(browser, locale, agent, (844, 390), seen)
        page = site.page(ctx)
        page.goto(BASE, wait_until="commit")
        wait_tip(page, "inicio")
        out[key] = visible(page, "#bootDesk")
        page.click("#bootDeskStay")
        site.release()
        page.wait_for_function(READY)
        if agent == IPHONE:
            page.click("#bar .fs")
            page.wait_for_function("!document.getElementById('homePop').hidden")
            out["hoja de instalar"] = visible(page, "#homePop")
        ctx.close()

    # Sin estación: el aviso de error y el reintento.
    site.fail = True
    ctx = site.context(browser, locale, None, (1280, 720))
    page = site.page(ctx)
    page.goto(BASE, wait_until="commit")
    page.wait_for_function("document.getElementById('splash')?.dataset.phase==='error'")
    out["error"] = visible(page, "#splash")
    ctx.close()
    site.fail = False
    site.errors = [e for e in site.errors if "estacion" not in e and "Failed to fetch" not in e]
    return out


def screens(site, browser, locale):
    """Portada, pistas, Tu bajada, pausa y meta en el ordenador, en Ampriu."""
    out = {}
    track = "localStorage.setItem('cerler.v1.options',JSON.stringify({track:1290234898}));"
    ctx = site.context(browser, locale, None, (1280, 720), track)
    page = site.page(ctx)
    page.goto(BASE + "#cpu", wait_until="commit")
    page.wait_for_function(READY)
    page.evaluate("async ()=>{await document.fonts.ready;window.requestAnimationFrame=()=>0}")
    out["portada"] = visible(page, "#stage")
    page.evaluate("cerler.action('courses')")
    out["pistas"] = visible(page, "#dialog")
    page.evaluate("cerler.action('dismiss')")
    page.evaluate("cerler.action('settings')")
    out["tu bajada"] = visible(page, "#dialog")
    page.evaluate("document.querySelector('#dialog details.prefs').open=true")
    out["más opciones"] = visible(page, "#dialog")
    page.evaluate("cerler.action('dismiss')")
    page.evaluate(RUN, "pausa")
    out["pausa"] = visible(page, "#dialog")
    page.evaluate(RUN, "meta")
    out["meta"] = visible(page, "#dialog")
    out["marcador"] = visible(page, "#ride")
    ctx.close()
    return out


# Lo que se dice de pasada: avisos sobre la nieve y mensajes. Se apuntan al
# escribirse, porque duran un instante. Los textos de un lienzo, como los
# créditos de la foto, se leen al dibujarlos.
LISTEN = """() => {
  window.requestAnimationFrame = () => 0;
  const said = window.said = [];
  for (const name of ['feedback', 'message']) {
    const real = cerler[name].bind(cerler);
    cerler[name] = (text, ...rest) => { if (text) said.push(text); return real(text, ...rest); };
  }
  window.drawn = [];
  const paint = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
    window.drawn.push(String(text));
    return paint.call(this, text, ...rest);
  };
  HTMLAnchorElement.prototype.click = () => {};
}"""

# Todo lo que se dice en una contrarreloj, en Esquí libre y al practicar.
NOTICES = """() => {
  const a = cerler, out = {};
  const hear = (key, act) => { said.length = 0; act(); out[key] = [...said]; };
  const text = (id) => document.querySelector(id).innerText;
  const land = (s, wasJump, info) => {
    s.wasJump = wasJump;
    a.feedbackTime = 0;
    a.event('land', { alignment: 0, loss: 0, distance: 6.4, time: 0.9, ...info });
  };
  const falls = (s, causes) => causes.forEach((cause) => { s.obstacle = cause; a.event('recover'); });
  a.freeSki = false;
  a.play(true);
  const count = document.querySelector('#countdown');
  out['cuenta atrás'] = [2.6, 0.4, -0.2].map((n) => ((a.count = n), a.countDown(count), count.textContent));
  hear('avisos', () => {
    const s = a.run;
    a.event('gate', { ok: true, g: { i: 0 } });
    a.event('gate', { ok: false, g: { i: 1 } });
    falls(s, ['fixed', null]);
    land(s, true, { alignment: 0.6 });
    land(s, true, { loss: 0.2 });
    land(s, true, {});
    land(s, false, { loss: 0.1, distance: 0.6, time: 0.42 });
    a.prior = { splits: [9, 18] };
    a.event('split', { n: 0, time: 8.4 });
    a.event('split', { n: 1, time: 18.7 });
  });
  hear('avisos de esquí libre', () => {
    a.freeSki = true;
    a.play(true);
    falls(a.run, ['person', 'fixed', null]);
    a.mountain.active = true;
    falls(a.run, ['person', 'fixed', 'edge', null]);
    a.mountain.active = false;
  });
  a.freeSki = false;
  hear('mensajes', () => {
    a.action('camera');
    a.action('camera');
    a.setLight(0);
    a.setLight(3);
    a.setLight(1);
    a.home();
    for (let i = 0; i < 2; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL', bubbles: true }));
    a.change('missing');
    a.unsavedNotice = true;
    a.noticeUnsaved();
    for (const touch of [true, false]) {
      a.touch = touch;
      a.dialog.opened = 'finish';
      a.action('dismiss');
    }
  });
  // La indicación del principio, con teclado, con el dedo y con mando.
  const hint = document.querySelector('#firstHint');
  const hints = (out['indicaciones'] = []);
  const pad = Object.getOwnPropertyDescriptor(a.input, 'active');
  for (const freeSki of [false, true])
    for (const [touch, active] of [[false, false], [true, false], [false, true]])
      for (const [turns, stopped] of [[true, false], [false, false], [true, true]]) {
        a.freeSki = freeSki;
        a.touch = touch;
        a.showTurns = turns;
        a.play(true);
        Object.defineProperty(a.input, 'active', { value: active, writable: true, configurable: true });
        a.message('');
        a.feedbackTime = 0;
        a.stoppedAt = stopped ? -9 : null;
        a.rideHint(a.run);
        hints.push(hint.innerText);
      }
  if (pad) Object.defineProperty(a.input, 'active', pad);
  else delete a.input.active;
  a.touch = a.freeSki = false;
  a.showTurns = true;
  // El reto de virajes: antes de enlazar, enlazando y cumplido.
  a.freeSki = true;
  a.play(true);
  const series = document.querySelector('#turnSeries');
  out['reto de virajes'] = [[0, 0, 1], [1, 1, 1], [2, 2, -1], [3, 3, 1], [0, 3, 1]].map(([current, best, next]) => {
    a.feedbackTime = 0;
    a.challenge.update({ turns: { current, best, next }, clock: 1, airborne: false });
    return series.innerText.replace(/\\s+/g, ' ');
  });
  a.freeSki = false;
  return out;
}"""

# Las hojas de la meta en cada resultado: el motivo cambia el título y el
# consejo. Se parte de una bajada de verdad y se cambia lo que haga falta.
FINISHES = """(name) => {
  const a = cerler, run = a.finishedRun, last = a.last;
  const keep = (window.clean ??= { ...last, gains: null });
  const goal = { index: 0, gate: 1, gain: 0, target: 700 };
  const report = { times: [700, 800, 500], best: [700, 800, 500], gains: [0, 0, 0], goal, saved: true };
  run.outcomes.forEach((o) => (o.ok = true));
  a.previous = null;
  Object.assign(last, keep, { penalty: 0, recovered: 0, pass: run.outcomes.length });
  const cases = {
    'meta sin marca': () => { report.gains = null; },
    'meta mejorada': () => {
      a.previous = { ...last, time: last.time + 1.2 };
      report.gains = [45, -10, 0];
      Object.assign(goal, { index: 1, gain: 12, target: 790 });
    },
    'meta con fallo a la derecha': () => {
      a.previous = { ...last, time: last.time - 3 };
      Object.assign(last, { penalty: 2, pass: run.outcomes.length - 1 });
      Object.assign(run.outcomes[1], { ok: false, gap: -9 });
      report.saved = false;
    },
    'meta con fallo a la izquierda': () => { Object.assign(run.outcomes[1], { ok: false, gap: 9 }); },
    'meta con muchos fallos': () => {
      a.mode = 'libre';
      for (const i of [1, 2]) Object.assign(run.outcomes[i], { ok: false, gap: 9 });
    },
    'meta sin tramo': () => { goal.target = null; last.recovered = 1; },
    'meta con ritmo': () => {
      report.gains = [-40, 0, 0];
      Object.assign(goal, { gain: 20, target: 660 });
    },
    'meta con tiempo pendiente': () => { last.time = 24; },
    'meta sin ayudas': () => { last.time = 15; a.mode = 'guia'; },
    'meta otra pista': () => { last.time = 15; a.mode = 'libre'; a.surface = 'dura'; },
  };
  cases[name]();
  a.splitReport = report;
  a.dialog.show('finish');
  for (const d of document.querySelectorAll('#dialog details')) d.open = true;
  Object.assign(last, keep);
  a.mode = 'guia';
  a.surface = 'pista';
}"""
FINISH_CASES = [
    "meta sin marca", "meta mejorada", "meta con fallo a la derecha", "meta con fallo a la izquierda",
    "meta con muchos fallos",
    "meta sin tramo", "meta con ritmo", "meta con tiempo pendiente", "meta sin ayudas", "meta otra pista",
]

# Una práctica y su resultado, de una puerta o de un tramo.
DRILL = """([sector, result]) => {
  const a = cerler, run = a.finishedRun;
  a.dialog.hide();
  a.play(true, sector ? run.sectors[0] : run.entries[1]);
  a.updateRide(0);
  if (!result) return;
  a.event('practiceEnd', result);
}"""


def act(page, orders):
    """Da órdenes a la página sin recoger nada: devolver el juego entero la atasca."""
    page.evaluate("()=>{" + orders + "}")


def opened(page, name, gpu=False):
    """La hoja abierta por su nombre, con todos sus desplegables a la vista."""
    page.evaluate(
        """([name,gpu])=>{
          const render=cerler.render, real=render.gpu;
          // Solo la hoja simula que hay tarjeta. Las descargas de terreno
          // pendientes tienen que encontrar el motor real al reanudarse.
          if(gpu) render.gpu={info:{}};
          try { cerler.dialog.show(name); } finally { if(gpu) render.gpu=real; }
          document.querySelectorAll('#dialog details').forEach(d=>{d.removeAttribute('name');d.open=true});
        }""",
        [name, gpu],
    )
    return visible(page, "#dialog")


def ampriu(site, browser, locale, phone=None, size=(1280, 720)):
    """La portada de Ampriu en el modo compatible, con la imagen parada."""
    track = "localStorage.setItem('cerler.v1.options',JSON.stringify({track:1290234898}));"
    ctx = site.context(browser, locale, phone, size, track)
    page = site.page(ctx)
    page.goto(BASE + "#cpu", wait_until="commit")
    page.wait_for_function(READY)
    page.evaluate("document.fonts.ready.then(()=>0)")
    page.evaluate(LISTEN)
    return ctx, page


def corners(site, browser, locale):
    """Lo que la portada y la lista de pistas sólo enseñan a veces."""
    out = {}
    ctx, page = ampriu(site, browser, locale)
    act(page, "cerler.action('homeProfile')")
    out["perfil"] = visible(page, "#homeProfile")
    act(page, "cerler.action('homeProfile')")
    # Otra pista, con la descarga de su nieve por medio y otra que falla.
    page.evaluate("async()=>{said.length=0;await cerler.selectCourse(27160513)}")
    page.evaluate(
        "async()=>{const real=window.fetch;window.fetch=()=>Promise.reject(Error('sin red'));"
        "await cerler.selectCourse(27161171);window.fetch=real}"
    )
    out["cambio de pista"] = page.evaluate("[...said]")
    act(page, "cerler.flight.routes(true)")
    out["trazados"] = page.evaluate(
        "[...document.querySelectorAll('#flightLabels .flightName')].map(e=>e.innerText.replace(/\\s+/g,' '))"
    )
    act(page, "cerler.flight.routes(false)")
    # Quien ya ha bajado, en cada nieve y sin reloj.
    act(page, "cerler.records.x={time:63.21};cerler.records[cerler.recordName(cerler.course.def,'guia','dura')]={time:61.5}")
    act(page, "Object.assign(cerler,{surface:'dura'});cerler.saveOptions()")
    out["portada con marca"] = visible(page, "#landing")
    act(page, "Object.assign(cerler,{surface:'suelta',mode:'libre'});cerler.saveOptions()")
    out["portada con temporada"] = visible(page, "#landing")
    act(page, "Object.assign(cerler,{freeSki:true});cerler.turnBests.set(cerler.seriesKey,5);cerler.saveOptions()")
    out["portada libre"] = visible(page, "#landing")
    act(page, "cerler.action('courses')")
    out["pistas en libre"] = visible(page, "#dialog")
    act(page, "cerler.action('dismiss')")
    act(page, "Object.assign(cerler,{surface:'pista',mode:'guia'});cerler.saveOptions()")
    out["portada libre con guía"] = visible(page, "#landing")
    ctx.close()
    return out


def sheets(site, browser, locale):
    """Tu bajada, los modos, los controles y «Sobre», con cada equipo."""
    out = {}
    ctx, page = ampriu(site, browser, locale)
    act(page, "cerler.freeSki=true")
    out["tu bajada libre"] = opened(page, "settings")
    # Lo que sólo sale con tarjeta gráfica, con el dedo o con un mando.
    act(
        page,
        "Object.assign(cerler,{touch:true,freeSki:false,surface:'suelta',mode:'libre',vibration:true});"
        "navigator.vibrate??=()=>1;0"
    )
    out["tu bajada en el móvil"] = opened(page, "settings", gpu=True)
    act(page, "cerler.surface='dura'")
    out["tu bajada en dura"] = opened(page, "settings", gpu=True)
    act(page, "Object.assign(cerler,{surface:'pista',mode:'guia'})")
    out["controles en el móvil"] = opened(page, "help")
    act(page, "cerler.touch=false")
    out["controles"] = opened(page, "help")
    act(page, "cerler.dem.detailed=cerler.loadingTerrain=false")
    out["sobre"] = opened(page, "about")
    for key, patch in (("mini", "data.mini"), ("detalle", "dem.detailed"), ("cargando", "loadingTerrain")):
        act(page, f"window.before=cerler.{patch};cerler.{patch}=true")
        out["sobre " + key] = opened(page, "about")["lines"][:6]
        act(page, f"cerler.{patch}=window.before")
    act(page, "cerler.dialog.hide()")
    # Los modos desde la pausa y los botones que cambian de nombre.
    page.evaluate(RUN, "pausa")
    act(page, "cerler.action('modes')")
    out["modos"] = visible(page, "#dialog")
    out["cambio de modo"] = page.evaluate(
        "[...document.querySelectorAll('#dialog [data-destination]')].map(b=>{cerler.dialog.chooseMode(b.dataset.destination);"
        "return document.querySelector('#dialog [data-action=switchMode]').textContent})"
    )
    act(page, "cerler.dialog.back()")
    act(
        page,
        "said.length=0;Object.defineProperty(document,'fullscreenElement',{get:()=>document.body,configurable:true});"
        "cerler.syncFull();delete document.fullscreenElement;cerler.audio.set=()=>true;cerler.action('audio')"
    )
    out["botones"] = page.evaluate("[...document.querySelectorAll('#bar button')].map(b=>b.title)")
    act(page, "cerler.audio.set=()=>false;cerler.action('audio')")
    out["sonido"] = page.evaluate("[...said]")
    ctx.close()
    return out


def race(site, browser, locale):
    """La carrera, la práctica, la repetición y la foto, en el ordenador."""
    out = {}
    ctx, page = ampriu(site, browser, locale)
    out.update(page.evaluate(NOTICES))
    act(
        page,
        "Object.assign(cerler,{freeSki:false,technique:true,showMeter:true});cerler.play(true);cerler.meter.toggle(true);"
        "cerler.count=-1;for(let i=0;i<360;i++)cerler.run.advance(1/120,{tuck:true,brake:false,jump:false,steer:0,digital:true});"
        "Object.assign(cerler.run,{penalty:2});cerler.updateRide(0);cerler.meter.update(1e6,cerler.run,false)"
    )
    out["marcador completo"] = visible(page, "#ride")
    # La foto de la pausa y sus créditos.
    act(page, "cerler.action('photo')")
    out["foto"] = visible(page, "#photo")
    page.evaluate("(async()=>{drawn.length=0;await cerler.photo.save()})()")
    out["créditos de la foto"] = page.evaluate("[...drawn]")
    act(page, "cerler.action('closePhoto')")
    act(page, "cerler.freeSki=true;cerler.play(true);cerler.action('pause')")
    out["pausa en libre"] = visible(page, "#dialog")
    act(page, "cerler.dialog.hide();cerler.freeSki=false")
    page.evaluate(RUN, "meta")
    for name in FINISH_CASES:
        page.evaluate(FINISHES, name)
        out[name] = visible(page, "#dialog")
    act(page, "cerler.finishedRun.outcomes.forEach(o=>o.ok=true)")
    # Practicar una puerta y un tramo, con cada resultado.
    page.evaluate(DRILL, [False, None])
    out["práctica de puerta"] = visible(page, "#ride")
    act(page, "cerler.action('pause')")
    out["pausa de puerta"] = visible(page, "#dialog")
    for key, result in (
        ("puerta superada", dict(success=True, gap=-2.4, speed=14)),
        ("puerta fallada a la izquierda", dict(success=False, gap=-9.3, speed=14)),
        ("puerta fallada a la derecha", dict(success=False, gap=9.3, speed=14)),
        ("puerta sin llegar", dict(success=False, gap=None, speed=0)),
    ):
        page.evaluate("ok=>{cerler.finishedRun.outcomes[1].ok=ok}", key != "puerta superada")
        page.evaluate(DRILL, [False, result])
        out[key] = visible(page, "#dialog")
    page.evaluate(DRILL, [True, None])
    out["práctica de tramo"] = visible(page, "#ride")
    act(page, "cerler.run.next=cerler.run.drill.index+cerler.run.drill.count;cerler.updateRide(0)")
    out["final del tramo"] = visible(page, "#raceInfo")
    act(page, "cerler.action('pause')")
    out["pausa de tramo"] = visible(page, "#dialog")
    for key, result in (
        ("tramo mejorado", dict(success=True, clock=1, speed=14, missed=None)),
        ("tramo completado", dict(success=True, clock=40, speed=14, missed=None)),
        ("tramo con puerta perdida", dict(success=False, clock=4, speed=14, missed=1)),
        ("tramo fuera", dict(success=False, clock=4, speed=14, missed=None)),
    ):
        page.evaluate(DRILL, [True, result])
        out[key] = visible(page, "#dialog")
    # Sin puertas: el resultado con serie y sin ella.
    act(
        page,
        "cerler.dialog.hide();cerler.freeSki=true;cerler.play(true);cerler.count=-1;"
        "for(let i=0;i<120*90&&!cerler.run.completed;i++)"
        "cerler.run.advance(1/120,{tuck:true,brake:false,jump:false,steer:0,digital:true})"
    )
    for best, previous in ((0, 0), (4, 3), (2, 5)):
        page.evaluate(
            "([best,previous])=>{const a=cerler;a.run.turns.best=best;a.challenge.previous=previous;a.last.maxJump=best*2;"
            "a.run.season={changes:best?['Labert']:[]};a.dialog.show('finish')}",
            [best, previous],
        )
        out[f"meta libre con {best} virajes"] = visible(page, "#dialog")
    # La repetición: cada cámara, cada momento y «Ver puerta».
    act(page, "cerler.freeSki=false")
    page.evaluate(RUN, "meta")
    act(page, "cerler.action('review')")
    out["repetición"] = visible(page, "#replay")
    out["cámaras"] = page.evaluate(
        "[0,1,2,3,4].map(n=>(cerler.replay.view=n-1,cerler.replay.camera(n),document.getElementById('replayView').textContent))"
    )
    out["momentos"] = page.evaluate(
        """() => {
          const r = cerler.replay, q = (id) => document.getElementById(id), seen = [];
          for (const _ of r.moments) {
            r.action('replayMoment');
            seen.push(q('replayLabel').textContent, q('replayName').textContent, q('replayMoment').title,
              q('replayMoment').getAttribute('aria-label'), q('replayMoment').innerText);
          }
          return seen;
        }"""
    )
    out["ver puerta"] = page.evaluate(
        """() => [[true, 2], [false, -9.3], [false, 9.3]].flatMap(([ok, gap]) => {
          Object.assign(cerler.run.outcomes[1], { ok, gap });
          cerler.replay.study(1);
          return ['replayLabel', 'replayName'].map((id) => document.getElementById(id).textContent);
        })"""
    )
    act(page, "cerler.replay.pause(true)")
    out["repetición en pausa"] = visible(page, "#replay")
    ctx.close()
    return out


def phone(site, browser, locale):
    """Lo que sólo se ve en el teléfono, de pie."""
    out = {}
    ctx, page = ampriu(site, browser, locale, PHONE, (390, 844))
    out["portada en el móvil"] = visible(page, "#stage")
    out["ajustes en el móvil"] = opened(page, "settings")
    act(page, "cerler.dialog.hide()")
    act(page, "cerler.freeSki=false;cerler.play(true);cerler.count=-1;cerler.updateRide(0)")
    out["marcador en el móvil"] = visible(page, "#ride")
    act(page, "cerler.action('pause')")
    out["pausa en el móvil"] = visible(page, "#dialog")
    # Marcar la otra ayuda ofrece salir con ella. Continuar lo deja como estaba.
    for mode, other in (("guia", "libre"), ("libre", "guia")):
        act(page, f"cerler.mode='{mode}';cerler.dialog.show('pause');cerler.dialog.choose('difficulty','{other}')")
        out[f"pausa de {mode} a {other}"] = visible(page, ".assistAgain")
        act(page, "cerler.action('resume')")
        out[f"aviso al seguir con {mode}"] = visible(page, "#notice")
        act(page, "cerler.action('pause')")
    act(page, "cerler.mode='guia'")
    ctx.close()
    return out


def modes(script):
    """Las pantallas de otro modo, con su guion de idiomas_modos.py."""

    def group(site, browser, locale):
        ctx, page = ampriu(site, browser, locale)
        page.evaluate(HELPERS)
        page.evaluate("([visible,skip])=>{const read=eval(visible);window.look=(sel,more)=>read([sel,more?skip+','+more:skip])}",
                      [VISIBLE, SKIP])
        out = page.evaluate(script)
        ctx.close()
        return out

    return group


# Una cifra seguida de una unidad métrica: «239 m», «1,34 km», «72 km/h».
METRIC = re.compile(r"(?<![\w.,])\d[\d.,]*\s?(?:km/h|km²|km|m)(?![\w/²])")


def imperial(site, browser):
    """Imperiales desde «Más opciones», sin recargar, y lo que queda en métrico."""
    track = "localStorage.setItem('cerler.v1.options',JSON.stringify({track:1290234898}));"
    ctx = site.context(browser, "es-ES", None, (1280, 720), track)
    page = site.page(ctx)
    page.goto(BASE + "#cpu", wait_until="commit")
    page.wait_for_function(READY)
    page.evaluate("()=>{window.requestAnimationFrame=()=>0;window.sinRecargar=true}")
    page.evaluate("cerler.action('settings')")
    page.evaluate("document.querySelector('#dialog details.prefs').open=true")
    page.select_option("#dialog [data-units]", "imperial")
    problems = []
    if not page.evaluate("!!document.querySelector('#dialog [data-lang]')"):
        problems.append("Tu bajada sin selector de idioma")
    if not page.evaluate("window.sinRecargar===true"):
        problems.append("la página se recargó")
    stored = page.evaluate("localStorage.getItem('cerler.v1.unidades')")
    if stored != '"imperial"':
        problems.append(f"guardado {stored}")
    page.evaluate("cerler.action('dismiss')")
    out = {"portada": visible(page, "#stage")}
    page.evaluate("cerler.action('courses')")
    out["pistas"] = visible(page, "#dialog")
    page.evaluate("cerler.action('dismiss')")
    page.evaluate(RUN, "pausa")
    chosen = page.evaluate("['lang','units'].map(k=>!!document.querySelector('#dialog [data-'+k+']'))")
    if chosen != [False, True]:
        problems.append(f"pausa con idioma y unidades {chosen}, se esperaba [False, True]")
    page.evaluate(RUN, "meta")
    out["meta"] = visible(page, "#dialog")
    out["marcador"] = visible(page, "#ride")
    ctx.close()
    for key, part in out.items():
        for line in texts(part):
            if METRIC.search(line):
                problems.append(f"{key}: «{line}»")
    if not any(re.search(r"\d (ft|mi)\b", line) for line in texts(out["portada"])):
        problems.append("portada sin ft ni mi")
    return out, problems


# Cada grupo de pantallas carga su propia página, así que pueden ir a la vez.
GROUPS = {
    "carga": loading,
    "pantallas": screens,
    "rincones": corners,
    "hojas": sheets,
    "carrera": race,
    "movil": phone,
    **{name: modes(script) for name, script in SCRIPTS.items()},
}


def compare(saved, now):
    problems = []
    for key, value in saved.items():
        if now.get(key) != value:
            problems.append(key)
            old, new = value or {}, now.get(key) or {}
            if isinstance(old, dict):
                for part in ("lines", "labels"):
                    a, b = old.get(part, []), new.get(part, [])
                    for line in [x for x in a if x not in b][:6]:
                        print(f"  {key} · falta: {line}")
                    for line in [x for x in b if x not in a][:6]:
                        print(f"  {key} · sobra: {line}")
            else:
                for line in [x for x in old if x not in new][:6]:
                    print(f"  {key} · falta: {line}")
                for line in [x for x in new if x not in old][:6]:
                    print(f"  {key} · sobra: {line}")
    return problems


def texts(capture_part):
    if capture_part is None:
        return []
    if isinstance(capture_part, str):
        return [capture_part]
    if isinstance(capture_part, list):
        return [text for part in capture_part for text in texts(part)]
    return capture_part["lines"] + [x.split(" · ", 1)[1] for x in capture_part["labels"]]


def choices(site, browser):
    """El idioma que se elige antes de pintar, en la cabecera."""
    cases = [
        ("es-ES", "", "", "es"),
        ("es-MX", "", "", "es"),
        ("ca-ES", "", "", "es"),
        ("eu-ES", "", "", "es"),
        ("gl-ES", "", "", "es"),
        ("en-US", "", "", "en"),
        ("en-GB", "", "", "en"),
        ("fr-FR", "", "", "en"),
        ("de-DE", "", "", "en"),
        ("pt-BR", "", "", "en"),
        ("ja-JP", "", "", "en"),
        ("es-ES", "?lang=en", "", "en"),
        ("en-US", "?lang=es", "", "es"),
        ("es-ES", "", '"en"', "en"),
        ("en-US", "", '"es"', "es"),
        ("en-US", "?lang=es", '"en"', "es"),
        ("es-ES", "?lang=fr", "", "es"),
        ("en-US", "?reto=ampriu&lang=es", "", "es"),
    ]
    bad = []
    site.hold = True
    for locale, query, stored, expected in cases:
        init = f"localStorage.setItem('cerler.v1.idioma',{json.dumps(stored)});" if stored else ""
        ctx = site.context(browser, locale, None, (1280, 720), init)
        page = site.page(ctx)
        page.goto(BASE + query, wait_until="commit")
        page.wait_for_function("document.getElementById('boot')")
        got = page.evaluate("document.documentElement.lang")
        if got != expected:
            bad.append((locale, query, stored, got))
        ctx.close()
    # Con el almacenamiento bloqueado, ?lang= sigue mandando.
    blocked = (
        "Object.defineProperty(window,'localStorage',{get(){throw new DOMException('no','SecurityError')}});"
    )
    for locale, query, expected in (("es-ES", "?lang=en", "en"), ("en-US", "?lang=es", "es"), ("en-US", "", "en")):
        ctx = site.context(browser, locale, None, (1280, 720), blocked)
        page = site.page(ctx)
        page.goto(BASE + query, wait_until="commit")
        page.wait_for_function("document.getElementById('boot')")
        got = page.evaluate("document.documentElement.lang")
        if got != expected:
            bad.append((locale, query, "bloqueado", got))
        ctx.close()
    site.release()
    # El reto sigue saliendo directo con ?lang= delante o detrás.
    for query in ("?lang=en&reto=ampriu", "?reto=ampriu&lang=en"):
        ctx = site.context(browser, "es-ES", None, (1280, 720))
        page = site.page(ctx)
        page.goto(BASE + query, wait_until="commit")
        page.wait_for_function(READY)
        ok = page.evaluate(
            "cerler.view==='race' && cerler.course.def.slug==='ampriu' && document.documentElement.lang==='en'"
        )
        if not ok:
            bad.append(("reto", query))
        ctx.close()
    return len(cases) + 5, bad


def work(dist, name, locale):
    """Una parte de la prueba con su navegador. Devuelve su resultado y los errores JS."""
    site, start = Site(dist), time.time()
    with sync_playwright() as pw:
        chrome = shutil.which("google-chrome") or shutil.which("chromium")
        browser = pw.chromium.launch(executable_path=chrome, args=ARGS)
        job = {"elección": choices, "imperiales": imperial}.get(name)
        result = job(site, browser) if job else GROUPS[name](site, browser, locale)
        browser.close()
    print(f"  {name} {locale} · {time.time() - start:.0f} s", flush=True)
    return result, site.errors


def main(o):
    locales = ["es-ES"] if o.guardar else ["es-ES", "en-US"]
    jobs = [(name, locale) for name in GROUPS for locale in locales]
    if not o.guardar:
        jobs += [("elección", ""), ("imperiales", "")]
    if o.solo:
        jobs = [job for job in jobs if job[0] in o.solo]
    # Dos navegadores a la vez y no más: es lo que aguanta un portátil.
    with ProcessPoolExecutor(o.a_la_vez, mp_context=get_context("spawn")) as pool:
        waiting = {job: pool.submit(work, o.dist, *job) for job in jobs}
        done = {job: future.result() for job, future in waiting.items()}
    errors = [f"{' '.join(job).strip()}: {error}" for job, (_, found) in done.items() for error in found]
    spanish, english = (
        {k: v for (_, lang), (part, _) in done.items() if lang == locale for k, v in part.items()}
        for locale in ("es-ES", "en-US")
    )
    if o.guardar:
        saved = json.loads(REFERENCE.read_text()) if o.solo else {}
        REFERENCE.write_text(json.dumps({**saved, **spanish}, indent=1, ensure_ascii=False) + "\n")
        print(f"Referencia en español guardada en {REFERENCE.relative_to(ROOT)}: {len(spanish)} pantallas.")
        assert not errors, errors[:4]
        return
    differ = found = bad = wrong = []
    saved_all = json.loads(REFERENCE.read_text())
    if spanish:
        saved = saved_all
        if o.solo:
            saved = {k: v for k, v in saved.items() if k in spanish}
        differ = compare(saved, spanish)
        missing = sorted(spanish.keys() - saved.keys())
        print(f"Español · {len(saved)} pantallas, {len(differ)} distintas de la referencia.", *missing)
        assert not missing, "Pantallas sin referencia: guardarla antes de tocar sus textos"
    if english:
        geared = {key for (name, _), (part, _) in done.items() if name in CON_EQUIPO for key in part}
        found = []
        for key in english:
            said, names = texts(english[key]), NOMBRES_EQUIPO if key in geared else NOMBRES
            for text, why in leaks(said, names) + untouched(said, texts(saved_all.get(key)), names):
                found.append((key, text, why))
        for key, text, why in found:
            print(f"  fuga en {key}: «{text}» ({why})")
        print(f"Inglés · {len(found)} fugas en {len(english)} pantallas.")
        if o.detalle:
            print(json.dumps(english, indent=1, ensure_ascii=False))
    if ("elección", "") in done:
        count, bad = done["elección", ""][0]
        print(f"Elección del idioma · {count} casos, {len(bad)} fallos.", *bad)
    if ("imperiales", "") in done:
        shown, wrong = done["imperiales", ""][0]
        print(f"Imperiales · {len(shown)} pantallas, {len(wrong)} cifras en métrico.", *wrong[:6])
    print(f"{len(errors)} errores JS.", *errors[:4])
    assert not differ and not found and not bad and not wrong and not errors


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("dist", nargs="?", type=Path, default=ROOT / "dist")
    p.add_argument("--guardar", action="store_true", help="Escribir la referencia en español")
    p.add_argument("--detalle", action="store_true", help="Enseñar el texto en inglés")
    p.add_argument("--solo", nargs="+", choices=[*GROUPS, "elección", "imperiales"], help="Sólo estas partes")
    p.add_argument("--a-la-vez", type=int, default=2, help="Navegadores abiertos a la vez")
    main(p.parse_args())
