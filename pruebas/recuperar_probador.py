"""Prueba de pérdida real del contexto WebGL 2 en el HTML local de Cerler.

Después de compilar, ejecutar con Playwright y Chrome. --nvidia selecciona
la GPU dedicada en Linux. El perfil del navegador se descarta al terminar.
"""

import argparse
import re

from playwright.sync_api import sync_playwright
from vestuario import PICTURE, ROOT, chrome


def exercise(page):
    errors = []

    def console(msg):
        if msg.type == "error" or re.search(r"INVALID_(?:OPERATION|ENUM|VALUE)|OUT_OF_MEMORY", msg.text):
            errors.append(msg.text[:240])

    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", console)
    page.set_default_timeout(90000)
    page.goto((ROOT / "index.html").as_uri() + "#webgl", timeout=140000)
    wait, evaluate = page.wait_for_function, page.evaluate
    wait("window.cerler?.stage?.classList.contains('ready') && cerler.full && !cerler.warming", timeout=140000)
    assert evaluate("!!cerler.render.gpu"), "Se necesita WebGL 2"
    assert evaluate("!!cerler.render.gpu.getContext().getExtension('WEBGL_lose_context')")
    preview = page.locator("#kitPreview")

    def ready():
        wait("""() => {
            const w=cerler.dialog.wardrobe, m=w?.model;
            return !cerler.contextLost && m && !w.frame && m.part===w.pose &&
                m.studio.shadow.lastBody===m.body && m.studio.shadow.version===m.body.stream.version;
        }""")
        assert evaluate("cerler.render.gpu.getContext().getError()") == 0
        assert not errors, errors
        return preview.evaluate(PICTURE)

    def lose():
        evaluate("cerler.render.gpu.forceContextLoss()")
        wait("cerler.contextLost")
        assert evaluate("!cerler.dialog.wardrobe.frame && !cerler.dialog.wardrobe.model")

    def restore():
        evaluate("cerler.render.gpu.forceContextRestore()")
        wait("!cerler.contextLost")

    # Cerrar en el turno de apertura no debe llegar a reservar el lote.
    assert evaluate("""() => {
        for(let i=0; i<6; i++){
            cerler.action('wardrobe');
            const w=cerler.dialog.wardrobe;
            if(w.model) return false;
            cerler.action('dismiss');
            if(w.model || w.canvas || w.frame || w.rack.size || !w.closed) return false;
        }
        return true;
    }""")
    evaluate("cerler.action('wardrobe')")
    ready()
    evaluate("cerler.dialog.wardrobe.select('boots')")
    reference = ready()
    evaluate("cerler.dialog.wardrobe.select('all')")
    original = ready()
    assert reference["hash"] != original["hash"]

    # El lienzo 2D conserva la última imagen hasta que el contexto sea válido.
    lose()
    evaluate("cerler.dialog.wardrobe.select('boots')")
    assert evaluate("!cerler.dialog.wardrobe.frame && !cerler.dialog.wardrobe.model")
    assert preview.evaluate(PICTURE) == original
    restore()
    restored = ready()
    assert restored["coverage"] > 0.01 and restored["hash"] != original["hash"]
    assert abs(restored["coverage"] - reference["coverage"]) < 0.002
    # Invalidar expresamente la sombra no debe modificar la foto recuperada.
    evaluate("""() => {
        const w=cerler.dialog.wardrobe;
        w.model.studio.shadow.lastBody=null;
        w.draw();
    }""")
    assert ready() == restored
    evaluate("cerler.action('dismiss')")
    assert evaluate("cerler.render.gpu.getContext().getError()") == 0

    # Cierre y reapertura durante la pérdida. Sólo revive el panel actual.
    evaluate("cerler.action('wardrobe')")
    ready()
    lose()
    evaluate("""() => {
        cerler.action('dismiss');
        cerler.action('wardrobe');
        cerler.dialog.wardrobe.select('helmet');
    }""")
    assert evaluate("!cerler.dialog.wardrobe.frame && !cerler.dialog.wardrobe.model")
    restore()
    assert ready()["coverage"] > 0.01
    evaluate("cerler.action('dismiss')")
    wait("!cerler.dialog.wardrobe && !cerler.warming")
    assert evaluate("cerler.render.gpu.getContext().getError()") == 0
    assert not errors, errors
    print("WebGL · dos restauraciones con cambio de prenda, sombra estable y cierre sin errores")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--nvidia", action="store_true")
    parser.add_argument("--movil", action="store_true")
    parser.set_defaults(cpu=False)
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(**chrome(args))
        try:
            page = browser.new_page(
                viewport={"width": 390, "height": 844} if args.movil else {"width": 1280, "height": 800},
                device_scale_factor=2 if args.movil else 1, has_touch=args.movil, is_mobile=args.movil,
                reduced_motion="reduce",
            )
            exercise(page)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
