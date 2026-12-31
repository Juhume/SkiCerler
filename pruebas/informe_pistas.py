"""Comprobar el informe local a partir de las dos tablas de control."""
import argparse
import csv
import json
import shutil
from collections import Counter
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("informe", nargs="?", type=Path, default=ROOT / "Pendientes-Cerler.html")
parser.add_argument("--control-lidar", action="store_true")
parser.add_argument("--juego", action="store_true", help="Abrir el tramo en el juego local ya compilado")
args = parser.parse_args()


def filas(archivo):
    with (ROOT / "datos" / archivo).open(encoding="utf-8-sig") as src:
        return {r["clave"]: r for r in csv.DictReader(src)}


def grados(s):
    if s == "< 0,01°":
        return 0.0
    return float(s.rstrip("°").replace("−", "-").replace(",", "."))


def comprobar_mapa_tactil(browser, url, fallos):
    """Probar con el dedo y los márgenes de pantalla del resto de controles."""
    from zonas_tactiles import SCREENS

    p = browser.new_page(viewport={"width": 390, "height": 740}, has_touch=True, is_mobile=True,
                         reduced_motion="reduce", offline=True)
    p.set_default_timeout(120000)
    p.on("pageerror", lambda e: fallos.append(str(e)))
    client = p.context.new_cdp_session(p)
    p.goto(url, wait_until="commit")
    p.wait_for_function("window.cerler?.dialog?.opened==='mountain' && !!cerler.mountain.course")
    p.wait_for_function("cerler.mountain.panorama?.naturalWidth > 0")
    p.evaluate("() => document.fonts.ready")
    assert p.locator("#openStop").input_value() == "pista-tempestades"
    toggle = p.locator("#slopeToggle")
    for w, h, top, side, bottom in SCREENS:
        p.set_viewport_size({"width": w, "height": h})
        client.send(
            "Emulation.setSafeAreaInsetsOverride",
            {"insets": {"top": top, "bottom": bottom, "left": side, "right": side}},
        )
        p.locator("#openStop").select_option("pista-quebrantahuesos")
        for selector in ["#atlasNorth", "#atlasPanorama"]:
            orientacion = p.locator(selector)
            assert orientacion.evaluate("""e => {
                const r = e.getBoundingClientRect();
                return r.width >= 44 && r.height >= 44 &&
                  e.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
            }"""), (selector, w, h)
            orientacion.tap()
            assert orientacion.get_attribute("aria-pressed") == "true"
            assert p.locator("#openStop").input_value() == "pista-quebrantahuesos"
        perfil = p.locator("#atlasProfile")
        assert perfil.is_visible() and perfil.bounding_box()["height"] >= 43, (w, h)
        assert p.locator("#openGo").evaluate("""e => {
            const r = e.getBoundingClientRect(), d = e.closest('#dialog').getBoundingClientRect();
            return r.top >= d.top && r.bottom <= d.bottom + 1;
        }"""), (w, h)
        perfil.tap()
        assert p.locator("#sectionBounds").inner_text() == "234–284 m"
        assert "35,72°" in p.locator("#sectionMeasure").inner_text()
        assert p.locator("#dialog").evaluate("e => e.scrollWidth <= e.clientWidth+1"), (w, h)
        p.locator("#sectionProfile button[value='10']").tap()
        assert p.locator("#sectionBounds").inner_text() == "234–244 m"
        p.get_by_role("button", name="Avanzar un metro").tap()
        assert p.locator("#sectionBounds").inner_text() == "235–245 m"
        p.get_by_role("button", name="Retroceder un metro").tap()
        assert p.locator("#sectionBounds").inner_text() == "234–244 m"
        p.locator("#dialog .close").tap()
        assert p.evaluate("cerler.dialog.opened==='mountain' && !cerler.mountain.point.from")
        for expected in [209, 0]:
            toggle.tap()
            assert p.evaluate("cerler.mountain.point.from") == expected, (w, h, expected)
            assert not p.evaluate("!!cerler.mountain.active")
            for selector in ["#atlasHint", "#slopeToggle", "#openGo", "#dialog"]:
                assert p.locator(selector).evaluate("e => e.scrollWidth <= e.clientWidth+1"), (w, h, selector)
        p.locator("#openStop").select_option("pista-infantil")
        assert toggle.is_hidden()
        p.locator("#openStop").select_option("ampriu")
        assert perfil.is_hidden()
        zoom = p.locator("#atlasZoom")
        for label in ["Ampliar zona", "Ver estación"]:
            assert zoom.get_attribute("aria-label") == label
            # La pulsación anterior puede seguir en :active, con la escala
            # visual de los botones al presionarlos. Medir su caja de diseño.
            assert zoom.evaluate("e => e.offsetWidth >= 44 && e.offsetHeight >= 44"), (w, h)
            zoom.tap()
            assert p.evaluate("cerler.mountain.point.stop==='ampriu'")
        assert p.evaluate("cerler.mountain.overview")
        # Infantil ocupa muy pocos píxeles junto al embarque. Localizar su
        # rótulo en el lienzo y pulsar realmente la pantalla en ese punto.
        xy = p.evaluate("""() => {
            const canvas = document.getElementById('atlas'), c = canvas.getContext('2d');
            const draw = c.fillText;
            let center;
            c.fillText = function(text, x, y, ...args) {
                if (text === 'Infantil') {
                    const r = canvas.getBoundingClientRect();
                    const p = new DOMPoint(x + c.measureText(text).width / 2, y).matrixTransform(c.getTransform());
                    center = [r.left + p.x / canvas.width * r.width, r.top + p.y / canvas.height * r.height];
                }
                return draw.call(this, text, x, y, ...args);
            };
            try { document.getElementById('atlasZoom').click(); }
            finally { c.fillText = draw; }
            return center;
        }""")
        assert xy, (w, h)
        p.touchscreen.tap(*xy)
        assert p.locator("#openStop").input_value() == "pista-infantil", (w, h)
    p.close()
    print(len(SCREENS), "pantallas táctiles con las dos orientaciones, zoom de zona y selección de tramo")


pistas = filas("Pendientes_pistas.csv")
lidar = filas("Control_lidar_pistas.csv") if args.control_lidar else {}
balizas = Counter()
for _, clave, puntos in json.loads((ROOT / "datos/balizas.json").read_text(encoding="utf-8"))["poles"]:
    assert len(puntos) % 6 == 0
    balizas[clave] += len(puntos) // 6
for clave, fila in pistas.items():
    assert balizas[clave] == int(fila["balizas_asignadas"]), (clave, "Regenerar Pendientes_pistas.csv")
jugadas = 0

with sync_playwright() as pw:
    chrome = shutil.which("google-chrome") or shutil.which("chromium")
    browser = pw.chromium.launch(executable_path=chrome)
    page = browser.new_page(offline=True)
    fallos = []
    page.on("pageerror", lambda e: fallos.append(str(e)))
    page.goto(args.informe.resolve().as_uri())
    assert set(page.locator("option").evaluate_all("a=>a.map(e=>e.value)")) == pistas.keys()
    for width in [728, 320]:
        page.set_viewport_size({"width": width, "height": 840})
        # Recorrer las 75 pistas sin la espera de la navegación web. Cada cambio
        # lanza el mismo evento que el selector de pista y las teclas de posición.
        page.wait_for_function("() => Math.abs(cotas.viewBox.baseVal.width - cotas.clientWidth) <= 1")
        entradas = page.evaluate("""
          () => {
            const get=id=>document.getElementById(id);
            const selector=get('pista'), range=get('mover'), svg=get('cotas');
            const change=(e,t)=>e.dispatchEvent(new Event(t,{bubbles:true}));
            const checks=[];
            for(const opt of selector.options){
              selector.value=opt.value;
              change(selector,'change');
              for(const m of [50,10]){
                document.querySelector('.segment [value="'+m+'"]').click();
                get('fuerte').click();
                const peak=range.value;
                const view=['mdt','actual','dif','pie'].map(id=>get(id).textContent);
                const labels=[...svg.querySelectorAll('text')].map(e=>e.getBoundingClientRect());
                const overlaps=labels.some((r,i)=>labels.slice(i+1).some(q=>
                  r.top<q.bottom && q.top<r.bottom && r.left<q.right && q.left<r.right));
                const overflow=document.documentElement.scrollWidth>innerWidth;
                for(const v of [0,+range.max]){
                  range.value=v;
                  change(range,'input');
                  const link=new URL(get('esquiar').href);
                  if(!link.pathname.endsWith('/index.html') || link.hash!=='#montana' ||
                     link.searchParams.get('pista')!==opt.value || +link.searchParams.get('tramo')!==m ||
                     Math.abs(+link.searchParams.get('desde')-v)>1)
                    throw Error('Enlace incorrecto en '+opt.label);
                  if(!get('tramo').textContent || /NaN|undefined|Infinity/.test(svg.innerHTML+get('sonda').innerText))
                    throw Error('Lectura inválida en '+opt.label);
                }
                get('fuerte').click();
                checks.push([opt.value,m,peak,+range.max,...view,overlaps,overflow,range.value===peak]);
              }
            }
            return checks;
          }
        """)
        for key, metros, pico, fin, terreno, juego, sesgo, pie, solapa, sale, vuelve in entradas:
            pista = pistas[key]
            assert not solapa and not sale and vuelve, (width, key, metros, solapa, sale, vuelve)
            assert fin + 1 == int(pista[f"ventanas_{metros}m"]), key
            if metros == 50:
                assert abs(min(float(pico), float(pista["planta_m"]) - 50) - float(pista["pala_inicio_m"])) < .002
                for valor, campo in ((terreno, "mdt_50m_grados"), (juego, "contacto_50m_grados"),
                                     (sesgo, "dif_pala_grados")):
                    assert abs(grados(valor) - float(pista[campo])) <= .008, (key, valor, campo)
                if lidar and lidar[key]["lidar_grados"]:
                    assert abs(grados(pie.split()[1]) - float(lidar[key]["lidar_grados"])) <= .006
            jugadas += 1
        page.locator("#pista").select_option("quebrantahuesos")
        page.locator("button[value='50']").click()
        page.locator("#mover").press("End")
        assert page.evaluate("mover.value===mover.max")
        page.locator("#mover").press("Home")
        assert page.evaluate("mover.value==='0'")
        page.locator("#cotas").click()
        assert page.evaluate("+mover.value>0 && +mover.value<+mover.max")
        page.locator("#fuerte").click()
        assert page.evaluate("mover.value==='234'")
        if args.control_lidar and (ROOT / "datos/perfiles_lidar.npz").is_file():
            page.locator("#pista").select_option("el-tubo")
            page.locator("button[value='10']").click()
            page.locator("#mover").fill("706")
            assert "LiDAR 24,57°" in page.locator("#pie").inner_text()
            page.locator("#pista").select_option("abedules")
            page.locator("#mover").fill("1303")
            assert "sin suficientes" in page.locator("#pie").inner_text()
            page.locator("#pista").select_option("tempestades")
            page.locator("#mover").fill("155")
            assert page.locator("#dif").inner_text() == "< 0,01°"
            assert "desde=155&tramo=10#montana" in page.locator("#esquiar").get_attribute("href")
            if page.locator("#cambio").is_visible():
                assert "Esquís antes 15,76°" in page.locator("#pie").inner_text()
                page.locator("#cambio").click()
                assert abs(float(page.locator("#mover").input_value())-160) <= 6
    if args.juego:
        page.set_viewport_size({"width": 1280, "height": 800})
        page.locator("#pista").select_option("tempestades")
        page.locator("button[value='10']").click()
        page.locator("#mover").fill("155")
        with page.expect_popup(timeout=60000) as opened:
            page.locator("#esquiar").click()
        game = opened.value
        game.on("pageerror", lambda e: fallos.append(str(e)))
        game.set_default_timeout(120000)
        game.wait_for_function("window.cerler?.dialog?.opened==='mountain' && !!cerler.mountain.course")
        # El plano se abre sin el vuelo de presentación. La portada debe
        # quedar lista detrás y los esquís quietos hasta confirmar.
        assert game.evaluate("""() => {
            const splash = document.getElementById('splash');
            return splash.hidden && !splash.classList.contains('melting') &&
              cerler.view === 'home' && !!cerler.flight.air && !cerler.flight.active &&
              !cerler.mountain.active;
        }""")
        assert game.locator("#openStop").input_value() == "pista-tempestades"
        assert "155–165 m" in game.locator("#atlasHint").inner_text()
        assert game.evaluate("cerler.mountain.point.from===130")
        game.locator("#atlasProfile").click()
        assert game.locator("#sectionBounds").inner_text() == "155–165 m"
        assert "23,16°" in game.locator("#sectionMeasure").inner_text()
        assert "4,3 m" in game.locator("#sectionMeasure").inner_text()
        slider = game.locator("#sectionDistance")
        slider.press("ArrowRight")
        assert game.locator("#sectionBounds").inner_text() == "156–166 m"
        slider.press("Escape")
        assert game.evaluate("cerler.mountain.point.from===130")
        game.locator("#atlasProfile").click()
        game.locator("#sectionGraph").click()
        assert slider.input_value() != "155"
        slider.press("End")
        assert game.get_by_role("button", name="Avanzar un metro").is_disabled()
        slider.press("Home")
        assert game.get_by_role("button", name="Retroceder un metro").is_disabled()
        slider.fill("154")
        game.get_by_role("button", name="Avanzar un metro").click()
        game.locator("#sectionChoose").click()
        assert game.evaluate("cerler.mountain.point.from===130 && !cerler.run")
        assert game.evaluate("document.activeElement.id === 'openGo'")
        game.locator("#openGo").click()
        game.wait_for_function("cerler.view==='race' && cerler.mountain.active && !cerler.dialog.opened")
        assert game.evaluate("cerler.mountain.startTrail.key==='tempestades'")
        game.close()
        print("Del informe al mapa y a la nieve de Tempestades, metros 155 a 165")
        comprobar_mapa_tactil(browser, page.locator("#esquiar").evaluate("a => a.href"), fallos)
    assert not fallos, fallos
    browser.close()
print(jugadas, "combinaciones de pista, longitud y pantalla verificadas sin conexión")
