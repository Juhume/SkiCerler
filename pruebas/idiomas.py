"""Comprueba los dos idiomas en el navegador, sobre dist/ y sin abrir puertos.

- Español idéntico: el texto visible de la carga, la portada, Tu bajada, la
  pausa y la meta, junto con sus etiquetas de accesibilidad, sale igual que
  en `pruebas/textos_es.json`, guardado antes de extraer ningún texto. Los
  selectores de idioma y de unidades son lo único nuevo y no cuentan.
- Fugas: en inglés se recorre lo visible de cada pantalla ya traducida y no
  puede quedar nada en español: tildes, «¿», «¡» ni palabras corrientes.
  Sólo se perdonan los nombres propios de PROPIOS. Cada pantalla que se
  extraiga se añade a TRADUCIDAS.
- Elección: el idioma del dispositivo, `?lang=` y lo guardado, también con
  el almacenamiento bloqueado y junto a `?reto=`.
- Unidades: elegir Imperiales en Tu bajada no recarga, se guarda y deja la
  portada, las pistas y la meta sin una sola cifra en km/h, km ni m. El
  idioma sólo se elige en la portada: la pausa conserva sólo las unidades.

  npm run build:web
  uv run --no-project --with playwright==1.66.0 python pruebas/idiomas.py
  uv run --no-project --with playwright==1.66.0 python pruebas/idiomas.py --guardar
"""

import argparse
import json
import re
import shutil
from pathlib import Path
from urllib.parse import urlparse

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

# Pantallas cuyo texto ya pasa por t(). La fase 2 añade aquí las suyas.
TRADUCIDAS = ["carga", "consejos", "instalar", "error", "hoja de instalar"]

# Nombres propios y siglas que se escriben igual en los dos idiomas.
PROPIOS = {
    "Cerler", "CERLER", "Ampriu", "Cogulla", "Labert", "Molino", "Aramón",
    "Castanesa", "Gallinero", "Marmotas", "Benasque", "Pirineo",
}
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
    """.split()
)


def leaks(texts):
    """Frases que delatan español. Devuelve (frase, motivo)."""
    found = []
    for text in texts:
        if re.fullmatch(r"[a-z]+(\.[A-Za-z0-9]+)+", text):
            found.append((text, "clave sin texto"))
            continue
        clean = text
        for name in PROPIOS:
            clean = clean.replace(name, "")
        if re.search(r"[áéíóúñüÁÉÍÓÚÑÜ¿¡]", clean):
            found.append((text, "tilde o signo"))
            continue
        words = {w.lower() for w in re.findall(r"[A-Za-zÀ-ÿ]+", clean)}
        spanish = sorted(words & ESPANOL - {"a"})
        if spanish:
            found.append((text, ", ".join(spanish)))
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
        f"document.getElementById('bootDesk').dataset.step==='{step}' && !document.getElementById('bootDesk').hidden"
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
    page.wait_for_function("document.getElementById('splash').dataset.phase==='error'")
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


def capture(site, browser, locale):
    return {**loading(site, browser, locale), **screens(site, browser, locale)}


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
                print(f"  {key} · antes {old}\n  {key} · ahora {new}")
    return problems


def texts(capture_part):
    if capture_part is None:
        return []
    if isinstance(capture_part, list):
        return capture_part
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


def main(o):
    site = Site(o.dist)
    with sync_playwright() as pw:
        chrome = shutil.which("google-chrome") or shutil.which("chromium")
        browser = pw.chromium.launch(executable_path=chrome, args=ARGS)
        spanish = capture(site, browser, "es-ES")
        if o.guardar:
            REFERENCE.write_text(json.dumps(spanish, indent=1, ensure_ascii=False) + "\n")
            print("Referencia en español guardada en", REFERENCE.relative_to(ROOT))
            browser.close()
            assert not site.errors, site.errors[:4]
            return
        saved = json.loads(REFERENCE.read_text())
        differ = compare(saved, spanish)
        print(f"Español · {len(saved)} pantallas, {len(differ)} distintas de la referencia.")

        english = capture(site, browser, "en-US")
        found = []
        for key in TRADUCIDAS + ["instalar 26", "salida preparada", "estados"]:
            for text, why in leaks(texts(english.get(key))):
                found.append((key, text, why))
        for key, text, why in found:
            print(f"  fuga en {key}: «{text}» ({why})")
        print(f"Inglés · {len(found)} fugas en {len(TRADUCIDAS) + 3} pantallas traducidas.")
        if o.detalle:
            print(json.dumps({k: english[k] for k in TRADUCIDAS}, indent=1, ensure_ascii=False))

        count, bad = choices(site, browser)
        print(f"Elección del idioma · {count} casos, {len(bad)} fallos.", *bad)

        shown, wrong = imperial(site, browser)
        print(f"Imperiales · {len(shown)} pantallas, {len(wrong)} cifras en métrico.", *wrong[:6])
        if o.detalle:
            print(json.dumps(shown, indent=1, ensure_ascii=False))
        browser.close()
    print(f"{len(site.errors)} errores JS.", *site.errors[:4])
    assert not differ and not found and not bad and not wrong and not site.errors


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("dist", nargs="?", type=Path, default=ROOT / "dist")
    p.add_argument("--guardar", action="store_true", help="Escribir la referencia en español")
    p.add_argument("--detalle", action="store_true", help="Enseñar el texto en inglés")
    main(p.parse_args())
