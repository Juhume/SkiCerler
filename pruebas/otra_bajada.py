"""Otra bajada desde el HTML local, con dos perfiles de Chrome sin datos previos."""

import argparse
import os
import re
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

# Tras cada cuenta atrás, avanzamos la física real a 120 Hz.
# Cinco puertas de Ampriu, mismos mandos en el tramo y en la carrera.
DRIVE = """(slow=false)=>{
  const a=window.cerler,s=a.run;
  if (s.ticks || s.completed || a.count<=0) throw Error("No se capturó la salida");
  const start={x:s.x,y:s.y,z:s.z,speed:s.speed,d:s.d};
  a.updateRide(a.count);
  const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
  let hud;
  while(!s.completed && s.clock<60){
    const {course,d,speed,yaw}=s, ahead=d+7+speed*.87;
    const target=course.at(ahead,course.racingLine(ahead));
    const turn=3.1*wrap(Math.atan2(target.x-s.x,s.z-target.z)-yaw)-s.turn*.26;
    const steer=Math.abs(turn)>.067?Math.sign(turn):0;
    const brake=speed>(slow?15:20.3)||Math.abs(wrap(course.at(ahead+12).yaw-yaw))*speed>11;
    s.step({steer,digital:true,brake,tuck:!brake});
    if (s.ticks===120) {
      a.updateRide(0);
      hud={kmh:+document.querySelector('#pace strong').textContent,speed:s.visiblePose().speed,
        name:document.querySelector('#stageName').textContent};
    }
  }
  if (!s.completed) throw Error("No se alcanzó la meta");
  return {start,hud,clock:s.clock,pass:s.pass,skis:s.ski.id,visual:a.sports.player.outfit.boardStyle?.design,
    sector:s.drill?.sector,result:s.drill?a.practiceResult:null,dialog:a.dialog.opened};
}"""

# Se permite el desplazamiento vertical. Cada control ha de quedar entero y
# recibir el toque en su centro, incluso tras girar un teléfono pequeño.
LAYOUT = """panel => {
  const pos = panel.scrollTop, rect = panel.getBoundingClientRect();
  const issues = [];
  if (rect.left < -1 || rect.top < -1 || rect.right > innerWidth+1 ||
      rect.bottom > innerHeight+1 || panel.scrollWidth > panel.clientWidth+1) {
    issues.push(['panel', rect.toJSON(), panel.scrollWidth, panel.clientWidth]);
  }
  for(const el of panel.querySelectorAll('button,select')){
    // Un desplegable cerrado conserva la caja de lo que guarda, pero no se toca.
    if (el.closest('details:not([open])')) continue;
    el.scrollIntoView({block:'center', inline:'nearest',behavior:'instant'});
    const r=el.getBoundingClientRect(), hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    if (r.left < rect.left-1 || r.right > rect.right+1 || r.top < rect.top-1 ||
        r.bottom > rect.bottom+1 || Math.min(r.width,r.height)<30 ||
        el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1 || !el.contains(hit)) {
      issues.push([el.id || el.dataset.action, r.toJSON(), el.scrollWidth,
                   el.clientWidth, hit?.tagName, hit?.className]);
    }
  }
  panel.scrollTop=pos;
  return issues;
}"""


def record(page):
    return page.evaluate("""() => {
      const a=cerler, read=k=>JSON.parse(localStorage.getItem('cerler.v1.'+k));
      const key=a.recordKey, split='parciales.'+key;
      return {last:a.last, previous:a.previous, best:a.best, report:a.splitReport,
        session:[...a.splitBests.session], season:a.season.data(), kit:a.kit,
        stored:read(key), times:read(split), progress:read('temporada'), equipment:read('equipo'),
        keys:Object.keys(localStorage).filter(k=>k.startsWith('cerler.v1.')).sort()};
    }""")


def cents(t):
    return int(t * 100 + 0.5)


def stamp(n):
    return f"{n // 6000:02}:{n // 100 % 60:02}.{n % 100:02}"


def kmh(speed):
    return int(speed * 3.6 + 0.5)


def seconds(n):
    return f"{n / 100:.2f} s".replace(".", ",")


def exercise(page, mobile, captures):
    dialog = page.locator("#dialog")
    prefix = "movil" if mobile else "escritorio"

    def press(q):
        control = page.locator(q)
        if mobile:
            control.tap()
        else:
            control.click()

    def settle():
        # La hoja entra deslizándose. Tocarla o medirla cuando ya se ha parado.
        page.wait_for_function(
            "document.getElementById('dialog').getAnimations().every(a => a.playState === 'finished')"
        )

    def inspect(name):
        settle()
        issues = dialog.evaluate(LAYOUT)
        size = page.viewport_size
        if captures:
            page.screenshot(path=captures / f"{prefix}-{name}-{size['width']}.png")
        assert not issues, (name, size, issues)

    def resize(width, height):
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate(
            "()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"
        )

    def ride(button, skis="arista", slow=False):
        press(button)
        run = page.evaluate(DRIVE, slow)
        assert run["skis"] == run["visual"] == skis, run
        hud = run["hud"]
        assert hud["kmh"] == kmh(hud["speed"]) > 0, hud
        return run

    def summary(run, slow=False):
        assert run["dialog"] == "finish" and run["pass"] == 5, run
        data = record(page)
        report, last = data["report"], data["last"]
        assert last["penalty"] == last["recovered"] == 0
        assert last["time"] == run["clock"] == last["splits"][-1]
        assert last["skis"] == data["kit"]["skis"] == "arista"
        assert data["stored"] == data["best"] and data["times"] == report["best"]
        assert data["progress"] == data["season"]
        assert "debutante-ampriu" in data["season"]["done"]
        assert (
            page.locator("#finishTime .bigTime")
            .text_content()
            .startswith(stamp(cents(run["clock"])))
        )
        # Una sola propuesta, con un solo botón. Lo demás queda en «Parciales».
        assert page.locator("#splitGoal button").count() <= 1
        assert page.locator("#dialog [data-action=reviewGate], #dialog [data-action=modes]").count() == 0
        settle()
        press("#dialog .splitDetail summary")
        assert page.locator("#practiceGate").input_value() == "3"
        assert report["goal"]["index"] == 2 and report["goal"]["gate"] == 3
        names = ["Salida", "Giros amplios", "Llegada"]
        times = [
            cents(t - prev) for t, prev in zip(last["splits"], [0] + last["splits"])
        ]
        assert report["times"] == times
        goal = page.locator("#splitGoal").inner_text()
        if slow:
            gap = cents(last["time"] - data["previous"]["time"])
            delta = page.locator("#finishTime small").text_content()
            assert gap > 0 and delta.startswith("+" + seconds(gap)), delta
            loss = times[2] - data["times"][2]
            assert loss > 50 and report["gains"][2] == -loss, report
            assert f"A {seconds(loss)} de tu mejor tramo." in goal, goal
            assert f"Recorta 0,50 s para hacer {stamp(times[2] - 50)}." in goal, goal
            assert page.locator("#splitGoal b").text_content() == "Llegada"
            assert page.locator("#splitGoal button").get_attribute("data-section") == "2"
            rows = page.locator(".splitTimes tbody tr")
        else:
            assert data["best"] == last and data["times"] == times
            # Los tres tramos son el mejor: queda la meta de tiempo o el paso siguiente.
            target = cents(page.evaluate("cerler.course.def.target"))
            if cents(last["time"]) >= target:
                short = cents(last["time"]) - target + 1
                assert f"Bajar de {stamp(target)}\nTe faltan {seconds(short)}." in goal, goal
                assert page.locator("#splitGoal button").count() == 0
            elif page.evaluate("cerler.mode") == "guia":
                assert "¿Pruebas Sin ayudas?" in goal, goal
            else:
                assert goal.startswith("¿Pruebas "), goal
            assert page.locator("#splitGoal [data-action=repeatSection]").count() == 0
            rows = page.locator(".splitRow")
        assert rows.count() == 3
        for i, name in enumerate(names):
            cells = rows.nth(i).locator(":scope > *").all_text_contents()
            if slow:
                best = data["times"][i]
                third = "Igualado" if best == times[i] else stamp(best)
            else:
                third = f"{kmh(last['speeds'][i])} km/h"
            assert cells == [name, stamp(times[i]), third, "Repetir"], cells
            again = rows.nth(i).locator("[data-action=repeatSection]")
            assert again.get_attribute("data-section") == str(i)
            assert again.get_attribute("aria-label") == "Repetir " + name
        inspect("lenta" if slow else "primera")
        return data

    def unchanged(data):
        current = record(page)
        changed = [key for key, value in data.items() if current[key] != value]
        assert not changed, f"La práctica modificó {changed}"

    def trial(data, button, skis="arista", slow=False):
        entry = page.evaluate("""() => {
            const {x,y,z,speed,d}=cerler.finishedRun.sectors[2].motion;
            return {x,y,z,speed,d};
        }""")
        run = ride(button, skis, slow)
        assert run["dialog"] == "practiceEnd" and run["result"]["success"], run
        assert run["start"] == entry and run["sector"] == 2 and run["pass"] == 2, run
        assert run["hud"]["name"] == "Práctica · Llegada"
        assert page.locator("#trialPair").input_value() == skis
        assert "Arista" in dialog.locator("button[data-action=play]").inner_text()
        clock, speed = cents(run["clock"]), run["result"]["speed"]
        assert dialog.locator(".bigTime").inner_text() == stamp(clock)
        info = dialog.inner_text()
        speeds = f"{skis.title()} · Entrada a {kmh(entry['speed'])} km/h · Salida a {kmh(speed)} km/h"
        assert speeds in info, info
        if skis == "arista":
            assert clock == data["report"]["times"][2]
            assert speed == data["last"]["speeds"][2]
        reference = data["times"][2]
        gap = clock - reference
        if slow:
            assert gap > 0, run
        elif skis == "umbra":
            assert gap < 0, run
        else:
            assert gap == 0, run
        delta = ("+" if gap > 0 else "−") + seconds(abs(gap)) if gap else "Mismo tiempo"
        base = "tu mejor bajada" if slow else "la bajada original"
        assert f"{delta} frente a {base} con Arista ({stamp(reference)})." in info, info
        unchanged(data)
        inspect("comparacion" if slow else skis)
        return delta

    press("#coursesBtn")
    press('[data-circuit="1290234898"]')
    first = summary(ride("#playBtn"))
    original = dialog.text_content()
    # La primera bajada repite el tramo desde su fila y la segunda, desde la tarjeta.
    retry = '#dialog .rowRetry[data-section="2"]'
    restart = "#dialog button.primary[data-action=restart]"
    if mobile:
        resize(320, 568)
        inspect("primera")
    trial(first, retry)
    if mobile:
        resize(844, 390)
        inspect("arista")
    page.locator("#trialPair").select_option(value="umbra")
    faster = trial(first, restart, "umbra")

    press("#dialog button:not(.close)[data-action=summary]")
    assert page.evaluate("""() => {
        const a=cerler;
        return a.run===a.finishedRun && a.run.completed && !a.run.drill &&
          !a.sectionReference && a.run.ski.id==='arista' &&
          a.sports.player.outfit.boardStyle.design==='arista';
    }""")
    assert dialog.text_content() == original
    unchanged(first)
    inspect("vuelta")

    # Una segunda bajada permite distinguir la referencia personal del intento
    # recién terminado y comprobar que el ensayo más rápido no ha dejado marca.
    if mobile:
        resize(390, 844)
    second = summary(ride(restart, slow=True), slow=True)
    assert second["best"] == second["previous"] == first["best"]
    assert second["times"] == first["times"]
    slower = trial(second, "#splitGoal button[data-action=repeatSection]", slow=True)
    print(
        f"Ampriu en {prefix} {stamp(cents(first['last']['time']))}, "
        f"tramo Arista {stamp(first['times'][2])}, Umbra {faster}, segundo tramo Arista {slower}.",
        flush=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directorio", type=Path, default=ROOT)
    parser.add_argument("--ligero", action="store_true")
    parser.add_argument("--capturas", type=Path)
    opt = parser.parse_args()
    file = opt.directorio / ("Cerler-ligero.html" if opt.ligero else "index.html")
    if opt.capturas:
        opt.capturas.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CERLER_BROWSER")
            or which("google-chrome")
            or which("chromium"),
            args=[
                "--disable-gpu",
                "--disable-webgl",
                "--disable-background-networking",
                "--no-sandbox",
                "--disable-dev-shm-usage",
            ],
        )
        for mobile in (False, True):
            page = browser.new_page(
                viewport={"width": 390, "height": 844}
                if mobile
                else {"width": 1280, "height": 768},
                is_mobile=mobile,
                has_touch=mobile,
            )
            errors = []
            page.on("pageerror", errors.append)
            page.route(re.compile("^https?://"), lambda route: route.abort())
            try:
                page.goto(file.resolve(strict=True).as_uri(), timeout=120000)
                page.wait_for_function(
                    "window.cerler?.stage.classList.contains('ready') && (cerler.full || cerler.data.mini)",
                    timeout=120000,
                )
                exercise(page, mobile, opt.capturas)
                assert not errors, errors
            finally:
                page.context.close()
        browser.close()


if __name__ == "__main__":
    main()
