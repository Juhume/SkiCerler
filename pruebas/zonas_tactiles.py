"""Comprueba las zonas de toque del HUD y las áreas seguras con Chromium."""

import argparse
import json
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

# El idioma del navegador. Sin fijarlo, se hereda el del sistema.
LOCALES = {"es": "es-ES", "en": "en-US"}
# Un caso largo de cada idioma: tramo, puerta, puerta perdida y puerta buena.
TEXTS = {
    "es": ["Giros amplios · Con guía", "Puerta 12", "Puerta perdida  +2 s", "Puerta 12 · ¡Bien!"],
    "en": ["Final stretch · No assists", "Gate 12", "Missed gate  +2 s", "Gate 12 · Nice!"],
}
SCREENS = [
    (320, 568, 0, 0, 0),
    (360, 628, 0, 0, 0),
    (375, 640, 24, 0, 18),
    # Un iPhone en Safari, con sus barras a la vista.
    (390, 664, 0, 0, 0),
    (390, 742, 47, 0, 34),
    (393, 852, 59, 0, 34),
    (430, 932, 59, 0, 34),
    (568, 270, 0, 0, 0),
    (568, 250, 0, 0, 0),
    (760, 256, 0, 0, 0),
    (740, 284, 0, 28, 21),
    (812, 290, 0, 44, 21),
    (667, 318, 0, 0, 0),
    (740, 326, 0, 44, 21),
    (812, 314, 0, 44, 21),
    (844, 390, 0, 47, 21),
    (932, 370, 0, 59, 21),
    (768, 1024, 24, 0, 20),
    (1024, 1366, 24, 0, 20),
    (1024, 708, 24, 0, 20),
]
AUDIT = """([lefty,penalty,top,side,bottom,[stage,gate,missed,good]])=>{
    const a=window.cerler, $=s=>document.querySelector(s), box=el=>el.getBoundingClientRect();
    a.resize();
    // El apoyo de cada esquí es opcional. Medirlo encendido, el caso más lleno.
    a.technique=true;
    a.stage.classList.toggle('steer-right',lefty);
    a.updateRide(0);
    $('#passed').textContent='12';
    $('#timer').textContent='01:28.14';
    $('#comparison').hidden=false;
    $('#comparison').className='loss';
    $('#comparison b').textContent='+18,21';
    $('#stageName').textContent=stage;
    $('#nextText b').textContent=gate;
    $('#nextText small').textContent='146 m';
    $('#splitTag').hidden=!penalty;
    $('#splitTag').textContent=penalty?'+24 s':'';
    a.feedback(penalty?missed:good,penalty?'bad':'good');
    const targets=[...document.querySelectorAll('#rideKeys button,#raceActions button')];
    const rects=[],issues=[];
    const landscape=a.w>a.h, panel=$('#speedPanel'), pace=$('#pace');
    const digits=$('#pace strong'), unit=$('#pace small'), label=box(unit);
    // Medir la escala de la barra sin la inclinación de la placa horizontal.
    const fill=new DOMMatrixReadOnly(getComputedStyle($('#velocityBar')).transform).a;
    const speed=a.run.visiblePose().speed*3.6;
    if(speed<=0 || Number(digits.textContent)!==Math.round(speed) ||
       Math.abs(fill-Math.min(1,speed/(landscape?140:200)))>0.00001)
        issues.push('la barra y la velocidad no corresponden al movimiento');
    if(!box(digits).width || !label.width || unit.textContent!=='km/h' ||
       box(digits).right>label.left || label.right>a.w-side)issues.push('velocidad ilegible');
    const plate=getComputedStyle(panel,'::before');
    const hasPlate=plate.display!=='none' && plate.content!=='none';
    if(hasPlate!==landscape || !box($('#balance')).width)issues.push('marcador de carrera');
    // Comprobar el espacio de tres cifras después de medir la velocidad real.
    digits.textContent='103';
    if(!landscape){
        const font=getComputedStyle(digits), line=box($('#speedScale')), value=box(pace);
        if(font.color!=='rgb(255, 255, 255)' || font.fontSize!==(a.w<=900?'52px':'72px') ||
           getComputedStyle($('#velocityBar')).backgroundColor!=='rgb(255, 84, 44)' ||
           line.height!==4 || Math.abs(line.bottom-value.bottom-2)>.1 ||
           Math.abs(line.left-value.left)>.1 || Math.abs(line.right-box(unit).right)>.1)
            issues.push('lectura clásica en vertical');
        const margin=Math.max(a.w<=655?18:24,bottom);
        if(a.w<=900 && Math.abs(value.bottom-(a.h-margin-87))>.1)
            issues.push('margen vertical del velocímetro');
    }
    const tag=box($('#splitTag'));
    if((tag.width>0)!==penalty||tag.right>a.w||tag.bottom>a.h)issues.push('penalización');
    for(const el of targets){
        const id=el.dataset.key||el.dataset.action;
        const {x,y,width,height}=box(el);
        const midX=x+width/2, midY=y+height/2;
        const points=[[0,0],[-21,0],[21,0],[0,-21],[0,21]];
        const missed=points.filter(([u,v])=>!el.contains(document.elementFromPoint(midX+u,midY+v)));
        rects.push({id,x,y,width,height,missed});
        if(missed.length||width<43.9||height<43.9)issues.push('toque '+id);
        if(x<side-.1 || x+width>a.w-side+.1 || y<top-.1||y+height>a.h-bottom+.1)issues.push('margen '+id);
    }
    // El tiempo lleva dentro la diferencia y la penalización. En vertical
    // bajan a su propia fila, así que cada placa se mide por separado.
    const speedItems=landscape?[panel]:[pace,$('#balance')];
    const items=[...targets,...['#timer','#comparison','#splitTag','#meter','#raceInfo','#feedback'].map($),...speedItems];
    if(box($('#raceActions')).left-box($('#score')).right<4) issues.push('espacio tras el tiempo');
    for(let i=0;i<items.length;i++){
        const r=box(items[i]);
        for(let j=0;j<i;j++){
            const t=box(items[j]);
            if(!r.width||!t.width) continue;
            const dx=Math.min(r.right,t.right)-Math.max(r.left,t.left);
            const dy=Math.min(r.bottom,t.bottom)-Math.max(r.top,t.top);
            if(dx>0.5&&dy>0.5)issues.push('solape '+(items[j].id||rects[j].id)+' y '+(items[i].id||rects[i].id));
        }
    }
    const direction=rects.find(el=>el.id==='ArrowLeft').x>rects.find(el=>el.id==='ArrowUp').x;
    if(direction!==lefty||targets.length!==8)issues.push('orden');
    return {screen:[a.w,a.h],lefty,penalty,top,side,bottom,rects,score:box($('#score')).toJSON(),
        labels:items.slice(targets.length).map(el=>[el.id,...['x','y','width','height'].map(k=>box(el)[k])]),issues};
}"""


def main(o):
    o.salida.mkdir(parents=True, exist_ok=True)
    records = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("google-chrome"),
            args=["--disable-gpu", "--disable-webgl"],
        )
        page = browser.new_page(
            viewport={"width": 390, "height": 740},
            is_mobile=True,
            device_scale_factor=1,
            has_touch=True,
            reduced_motion="reduce",
            locale=LOCALES[o.idioma],
        )
        page.set_default_timeout(120000)
        client = page.context.new_cdp_session(page)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(o.url + "#cpu", wait_until="commit")
        page.wait_for_function("window.cerler?.stage.classList.contains('ready')")
        assert page.evaluate("document.documentElement.lang") == o.idioma
        page.evaluate("""async ()=>{
            await document.fonts.ready;
            window.requestAnimationFrame=()=>0;
            cerler.play(true);
            cerler.count=-1;
            cerler.run.advance(10);
            cerler.tick(cerler.lastFrame,false);
        }""")
        if o.css:
            page.add_style_tag(path=o.css)
        for width, height, top, side, bottom in SCREENS:
            page.set_viewport_size({"width": width, "height": height})
            client.send(
                "Emulation.setSafeAreaInsetsOverride",
                {"insets": {"top": top, "bottom": bottom, "left": side, "right": side}},
            )
            for lefty in (False, True):
                for penalty in (False, True):
                    row = page.evaluate(AUDIT, [lefty, penalty, top, side, bottom, TEXTS[o.idioma]])
                    assert row["screen"] == [width, height], row["screen"]
                    records.append(row)
                    if row["issues"] and not lefty:
                        print(width, height, penalty, row["issues"], flush=True)
        browser.close()
    (o.salida / "zonas.json").write_text(
        json.dumps({"errors": errors, "cases": records}, indent=2) + "\n"
    )
    bad = [x for x in records if x["issues"]]
    print(
        f"{len(records)} situaciones, {len(bad)} con problemas. {len(errors)} errores JS."
    )
    assert not errors and not bad, (errors[:4], len(bad))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:4173/")
    p.add_argument("--salida", required=True, type=Path)
    p.add_argument("--css", type=Path)
    p.add_argument("--idioma", choices=sorted(LOCALES), default="es")
    main(p.parse_args())
