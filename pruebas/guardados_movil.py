"""Comprueba guardados reales al actualizar, volver atrás y actualizar otra vez.

python pruebas/guardados_movil.py --anterior http://127.0.0.1:48173/ \
    --url http://127.0.0.1:48202/ --salida /tmp/guardados

Cada etapa usa un contexto temporal vacío de Chrome. Sólo se transportan las
claves cerler.v1. de la etapa previa modificando el origen para el nuevo puerto.
El juego genera los valores. El piloto envía mandos a SkiRun.advance y acelera
el reloj de la carrera sin saltar puertas ni escribir resultados directamente.
Con --exigir-ajustes se exige que también sobrevivan las opciones nuevas que
la versión antigua elimina de cerler.v1.options al abrir la portada.
"""

import argparse
import hashlib
import json
import re
import shutil
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PREFIX = "cerler.v1."
OPTIONS = PREFIX + "options"
STAMPS = PREFIX + "remontes"
SERIES = PREFIX + "virajes.ampriu.guia.pista"
# La 1.7.0 abrió la tabla ski5 porque cada par de esquís cambia la física, y
# los saltos con absorción y postura abrieron la ski6. Las marcas ski5 y ski4
# se conservan y se enseñan aparte, como física anterior.
RECORD = re.compile(re.escape(PREFIX) + r"(ski\d)\.ampriu\.guia\.(\w+)$")
READY = "window.cerler?.stage.classList.contains('ready') && cerler.view==='home'"

# El piloto de pruebas/fisica.mjs elige una entrada cada cuatro pasos físicos.
RACE = """free => {
    const a=cerler, s=a.run, c=a.course;
    if (s.freeSki!==free || s.ticks || s.completed) throw Error('Salida inesperada');
    while (a.count>0) a.updateRide(Math.min(.25,a.count));
    if (free) {
        s.advance(3);
        for(let i=0;i<6;i++) {
            s.advance(.5,{steer:i%2 ? 1 : -1,digital:true});
            s.advance(.5);
        }
        s.advance(90);
    } else {
        const wrap=t=>Math.atan2(Math.sin(t),Math.cos(t));
        while(!s.completed && s.clock<90) {
            const v=s.speed, look=s.d+7+v*.87;
            const p=c.at(look,c.racingLine(look));
            const turn=wrap(Math.atan2(p.x-s.x,s.z-p.z)-s.yaw)*3.1-s.turn*.26;
            const brake=v>20.3||Math.abs(wrap(c.at(look+12).yaw-s.yaw))*v>11;
            s.advance(4/120,{steer:turn<-.067 ? -1 : turn>.067 ? 1 : 0,digital:true,
                brake,tuck:!brake,jump:s.d>c.def.jumpAt&&s.d<c.def.jumpAt+10});
        }
    }
    if(!s.completed||a.dialog.opened!=='finish'||s.recovered) throw Error('Meta no válida');
    return {key:free?a.seriesKey:a.recordKey, time:s.time, passed:s.pass, gates:c.gates.length,
        frames:s.history.length, penalty:s.penalty, turns:s.turns?.best};
}"""


def snapshot(page):
    return page.evaluate(
        """prefix => Object.fromEntries(Object.entries(localStorage)
            .filter(([key])=>key.startsWith(prefix)))""",
        PREFIX,
    )


def profile(url, values):
    parsed = urlsplit(url)
    return {
        "cookies": [],
        "origins": [
            {
                "origin": f"{parsed.scheme}://{parsed.netloc}",
                "localStorage": [{"name": k, "value": v} for k, v in values.items()],
            }
        ],
    }


def preserve(before, after, except_keys=()):
    for key, value in before.items():
        if key not in except_keys:
            assert after.get(key) == value, f"Se perdió o modificó {key}"


def tap(page, selector):
    page.locator(selector).first.tap()


def prepare(page):
    page.wait_for_function(READY)
    # Omitir un único cuadro corta la cadena de requestAnimationFrame de
    # las dos versiones. Restaurar tick antes de cualquier interacción.
    page.evaluate("""async () => {
        const a=cerler, tick=a.tick;
        if(a.render.gpu || !a.touch) throw Error('Se requiere Chrome táctil en CPU');
        a.tick=()=>{};
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        delete a.tick;
        if(a.tick!==tick) throw Error('No se pudo restaurar tick');
    }""")


def settings(page, stage):
    tap(page, "#tune")
    if stage == "original":
        tap(page, '#dialog [data-camera="chase"]')
    else:
        snow = "dura" if stage == "actual" else "suelta"
        tap(page, f'#dialog [data-snow="{snow}"]')
    if stage != "reversion":
        tap(page, "#dialog .prefs summary")
        if stage == "original":
            page.locator('#dialog [data-toggle="stable"]').check()
        else:
            page.locator("#dialog select[data-response]").select_option("suave")
            page.locator('#dialog [data-toggle="steerRight"]').check()
            haptic = page.locator('#dialog [data-toggle="haptic"]')
            if haptic.count():
                haptic.check()
                assert page.evaluate("cerler.haptic")
    tap(page, "#dialog .close")


def finish(page, free=False):
    tap(page, "#playBtn")
    page.wait_for_function("cerler.view==='race' && !!cerler.run")
    result = page.evaluate(RACE, free)
    data = snapshot(page)
    key = result["key"]
    if free:
        assert result["turns"] == 6 and int(data[SERIES]) == 6
    else:
        stored = json.loads(data[PREFIX + key])
        assert result["passed"] == result["gates"] == 5 and not result["penalty"]
        assert stored["time"] == result["time"] and stored["pass"] == 5
        assert len(stored["frames"]) == result["frames"] > 100
        assert len(json.loads(data[PREFIX + "parciales." + key])) == 3
    tap(page, '#dialog [data-action="home"]')
    print("Guardado", result, flush=True)
    return result


def stamp(page, index):
    tap(page, "#mountainBtn")
    page.wait_for_function(
        "cerler.dialog.opened==='mountain' && !!cerler.mountain.course"
    )
    page.locator("#openStop").select_option("ampriu")
    tap(page, "#openGo")
    page.wait_for_function("cerler.mountain.active && !cerler.dialog.opened")
    page.evaluate("cerler.tick(cerler.lastFrame, false)")
    page.locator("#liftOptions button").nth(index).tap()
    page.wait_for_function("cerler.view==='day' && !!cerler.day.ride")
    lift = page.evaluate("cerler.day.selected.id")
    tap(page, "#chairEnd")
    page.wait_for_function("cerler.view==='race' && !cerler.day.ride")
    tap(page, "#openAtlas")
    assert page.locator(".atlasStamps .visited").count() == index + 1
    tap(page, '#dialog [data-action="home"]')
    assert lift in json.loads(snapshot(page)[STAMPS])
    return lift


def check_loaded(page, data):
    loaded = snapshot(page)
    preserve(data, loaded, [OPTIONS])
    options = json.loads(data[OPTIONS])
    # home() vuelve a escribir options incluso al arrancar. La versión
    # antigua sólo conoce las preferencias que tenía al ser publicada.
    current = json.loads(loaded[OPTIONS])
    assert all(current[k] == options[k] for k in current.keys() & options.keys())
    assert options["track"] == 1290234898 and options["stable"] and options["chase"]
    assert page.evaluate("""() => {
        const a=cerler, o=a.options;
        return a.course.def.id===o.track&&a.stable&&a.chase&&a.mode===o.mode&&
            a.surface===o.surface&&!a.freeSki&&a.ghostEnabled;
    }""")
    current_key = PREFIX + page.evaluate("cerler.recordKey")
    best = page.evaluate("cerler.best ? JSON.stringify(cerler.best) : null")
    assert best == data.get(current_key), current_key
    assert sorted(page.evaluate("[...cerler.mountain.stamps]")) == sorted(
        json.loads(data[STAMPS])
    )
    tap(page, '#bar [data-action="records"]')
    table = RECORD.match(current_key)[1]
    for key, value in data.items():
        match = RECORD.match(key)
        # Una versión anterior no conoce las tablas posteriores a la suya.
        if not match or match[1] > table:
            continue
        snow = match[2]
        tap(page, f'#dialog [data-snow="{snow}"]')
        if match[1] < table:
            earlier = page.evaluate("cerler.dialog.category.prior")
            assert earlier == json.loads(value)["time"], key
            continue
        # Incluye todas las posiciones, las puertas y los parciales del fantasma.
        assert (
            page.evaluate("JSON.stringify(cerler.dialog.category.record)") == value
        ), key
        if snow == "pista":
            assert page.evaluate("cerler.dialog.category.turns") == 6
    tap(page, "#dialog .close")
    assert snapshot(page) == loaded
    return loaded


def rival(page, data):
    """Elige con los mandos una nieve que ya tenga marca en esta versión."""
    table = page.evaluate("cerler.recordKey").split(".")[0]
    snows = [m[2] for m in map(RECORD.match, sorted(data)) if m and m[1] == table]
    if snows and page.evaluate("!cerler.best"):
        tap(page, "#tune")
        tap(page, f'#dialog [data-snow="{snows[0]}"]')
        tap(page, "#dialog .close")
    return bool(snows)


def ghost(page, data, path):
    tap(page, "#playBtn")
    page.wait_for_function("cerler.view==='race' && !!cerler.run")
    result = page.evaluate("""() => {
        const a=cerler, s=a.run;
        if (!a.prior || a.prior!==a.best || !a.refTimes) throw Error('Falta el rival');
        while(a.count>0) a.updateRide(Math.min(a.count,.25));
        // Dejar correr los esquís sin impulso. La cámara y el indicador
        // evolucionan con el reloj de la partida hasta ver al fantasma.
        let target;
        do {
            a.lastFrame+=100;
            a.updateRide(.1);
            const [x,y,z]=a.prior.frames[Math.round(s.clock*10)];
            target=a.rig.project(x,y+1,z);
        } while(s.clock<14 && !(a.sports.ghost.mesh.visible && s.d>=24 && target &&
            target.x>20 && target.x<a.w-20 && target.y>120 && target.y<a.h-100));
        a.tick(a.lastFrame, false);
        return {key:a.recordKey,time:a.prior.time,frames:a.prior.frames.length,
            target, delta:document.querySelector('#comparison').textContent,
            visible:a.sports.ghost.mesh.visible, dot:!document.querySelector('#rivalDot').hidden,
            comparison:!document.querySelector('#comparison').hidden};
    }""")
    assert result["visible"] and result["dot"] and result["comparison"], result
    assert result["target"] and page.locator("#countdown").is_hidden(), result
    assert json.loads(data[PREFIX + result["key"]])["time"] == result["time"]
    page.screenshot(path=path, animations="disabled")
    tap(page, "#pauseBtn")
    tap(page, '#dialog [data-action="home"]')
    assert snapshot(page) == data, "Una bajada cancelada cambió el historial"
    return result


def journey(browser, opts, report):
    values = {}
    for stage, url in [
        ("original", opts.anterior),
        ("actual", opts.url),
        ("reversion", opts.anterior),
        ("recuperado", opts.url),
    ]:
        print(stage, url, flush=True)
        entry = report[stage] = {"url": url}
        context = browser.new_context(
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=True,
            storage_state=profile(url, values),
        )
        page = context.new_page()
        page.add_init_script("window.beforeCerler = {...localStorage}")
        page.set_default_timeout(120_000)
        page.on("pageerror", lambda e: report["errores"].append(str(e)))
        try:
            response = page.goto(url, wait_until="commit")
            entry["html"] = hashlib.sha256(response.body()).hexdigest()
            prepare(page)
            assert page.evaluate("window.beforeCerler") == values
            entry["alAbrir"] = json.loads(snapshot(page)[OPTIONS])
            if not values:
                assert set(snapshot(page)) == {OPTIONS}
                tap(page, "#coursesBtn")
                tap(page, '[data-circuit="1290234898"]')
                page.wait_for_function(
                    "cerler.course.def.slug==='ampriu' && !cerler.selection"
                )
            else:
                loaded = check_loaded(page, values)
                if rival(page, loaded):
                    loaded = snapshot(page)
                    path = opts.salida / f"{stage}.png"
                    entry["fantasma"] = ghost(page, loaded, path)
            if stage != "recuperado":
                settings(page, stage)
                entry["carrera"] = finish(page)
            if stage == "original":
                tap(page, "#tune")
                tap(page, '#dialog [data-session="free"]')
                tap(page, "#dialog .close")
                entry["libre"] = finish(page, True)
                tap(page, "#tune")
                tap(page, '#dialog [data-session="race"]')
                tap(page, "#dialog .close")
            if stage in ("original", "actual"):
                entry["remonte"] = stamp(page, int(stage == "actual"))
            after = snapshot(page)
            preserve(values, after, [OPTIONS, STAMPS])
            if values:
                assert set(json.loads(values[STAMPS])) <= set(json.loads(after[STAMPS]))
            entry["ajustes"] = json.loads(after[OPTIONS])
            if PREFIX + "device" in after:
                entry["dispositivo"] = json.loads(after[PREFIX + "device"])
            entry["claves"] = {
                k: hashlib.sha256(v.encode()).hexdigest()
                for k, v in sorted(after.items())
            }
            entry["sellos"] = json.loads(after[STAMPS])
            if stage == "actual":
                page.reload(wait_until="commit")
                prepare(page)
                check_loaded(page, after)
                assert page.evaluate("cerler.steerRight && cerler.response==='suave'")
                assert page.evaluate("cerler.haptic") == entry["ajustes"]["haptic"]
            elif stage == "reversion":
                entry["ajustesOmitidos"] = sorted(
                    set(json.loads(values[OPTIONS])) - set(entry["alAbrir"])
                )
            elif stage == "recuperado":
                entry["tactil"] = page.evaluate(
                    "[cerler.response,cerler.steerRight,cerler.haptic]"
                )
                lost = {
                    k: [v, entry["alAbrir"].get(k)]
                    for k, v in report["actual"]["ajustes"].items()
                    if k != "surface" and entry["alAbrir"].get(k) != v
                }
                entry["preferenciasPerdidas"] = lost
                if lost:
                    print(
                        "AVISO. Preferencias perdidas tras revertir", lost, flush=True
                    )
                if opts.exigir_ajustes:
                    assert not lost and entry["tactil"] == [
                        "suave",
                        True,
                        report["actual"]["ajustes"]["haptic"],
                    ], lost
                assert len(entry["sellos"]) == 2
                assert "fantasma" in entry and "fantasma" in report["reversion"]
                assert len([k for k in after if RECORD.match(k)]) == 3
                if opts.exigir_ajustes:
                    # El enlace de comparación sólo rige en esta página.
                    # Perder WebGL tampoco debe borrar el perfil de la GPU.
                    page.evaluate("""() => {
                      const key='cerler.v1.options', o=JSON.parse(localStorage.getItem(key));
                      o.fps='nativa'; o.quality='ultra'; o.wind=true;
                      localStorage.setItem(key,JSON.stringify(o));
                    }""")
                    trial = urlsplit(url)._replace(
                        query="fps=30&viento=0", fragment="cpu"
                    )
                    page.goto(trial.geturl(), wait_until="commit")
                    prepare(page)
                    assert page.evaluate(
                        "!cerler.render.gpu && cerler.pacer.mode==='30'"
                    )
                    stored = json.loads(snapshot(page)[OPTIONS])
                    assert stored["fps"] == "nativa" and stored["quality"] == "ultra"
                    assert stored["wind"] is True
                    entry["enlaceTemporal"] = True
            print("Comprobado", stage, sorted(after), flush=True)
            values = after
        except Exception:
            page.screenshot(path=opts.salida / f"{stage}-error.png", timeout=12_000)
            raise
        finally:
            context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--anterior", default="http://127.0.0.1:48173/")
    parser.add_argument("--url", default="http://127.0.0.1:48202/")
    parser.add_argument("--salida", type=Path, required=True)
    parser.add_argument(
        "--exigir-ajustes",
        action="store_true",
        help="Fallar si la reversión restablece preferencias exclusivas de la versión nueva",
    )
    opts = parser.parse_args()
    opts.salida.mkdir(parents=True, exist_ok=True)
    report = {"errores": [], "ok": False}
    with sync_playwright() as pw:
        chrome = shutil.which("google-chrome")
        if not chrome:
            raise FileNotFoundError("Se requiere google-chrome")
        browser = pw.chromium.launch(
            executable_path=chrome,
            headless=True,
            args=["--disable-gpu", "--disable-webgl", "--disable-dev-shm-usage"],
        )
        try:
            report["chrome"] = browser.version
            journey(browser, opts, report)
            assert not report["errores"], report["errores"]
            report["ok"] = True
        except Exception as error:
            report["errores"].append(repr(error))
            raise
        finally:
            (opts.salida / "resultado.json").write_text(
                json.dumps(report, indent=2, ensure_ascii=False) + "\n"
            )
            browser.close()


if __name__ == "__main__":
    main()
