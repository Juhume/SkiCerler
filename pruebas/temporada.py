"""Recorrido de Mi temporada en Chrome con un perfil limpio y el HTML local."""

from playwright.sync_api import sync_playwright
from vestuario import ROOT, chrome, options, READY


def check(page):
    page.set_default_timeout(120_000)
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function('window.cerler?.full && cerler.stage.classList.contains("ready")')
    click = page.locator
    if click("#homeBest").is_visible():
        click("#homeBest").click()
    else:
        click('#bar [data-action="records"]').click()
        click('.sLinks [data-action="season"]').click()
    assert click("[data-area]").count() == 3 and click("[data-skill]").count() == 6
    click("[data-area=labert]").click()
    assert click("[data-show-trail]").count() == 84
    assert click("#seasonPick button").get_attribute("data-visit") == "labert"
    field = click("#seasonFind")
    field.fill("cibolles")
    assert click("[data-show-trail]").count() == 1
    field.press("Enter")
    assert "estimado" in click("#seasonPick").inner_text()
    field.fill("quebranta")
    click("[data-show-trail=quebrantahuesos]").click()
    for w, h in [(320, 568), (280, 480), (568, 320), (844, 390), (390, 844), (1280, 768)]:
        page.set_viewport_size(dict(width=w, height=h))
        assert page.evaluate("""() => {
            const panel=document.querySelector('#dialog'), map=document.querySelector('#seasonMap');
            return map.clientWidth>180 && map.clientHeight>180 && panel.scrollWidth<=panel.clientWidth+1;
        }"""), (w, h)
    click("#seasonPick button").click()
    page.wait_for_function("cerler.mountain.course && !cerler.mountain.pending")
    assert click("#openStop").input_value() == "pista-quebrantahuesos"
    click("#dialog .close").click()
    assert field.input_value() == "quebranta"
    field.fill("remonte")
    assert click("[data-show-trail]").count() == 9
    click("[data-show-trail]").first.click()
    assert "Ver base" in click("#seasonPick").inner_text()
    click("[data-sview=goals]").click()
    click("[data-skill=umbra]").click()
    page.wait_for_function(READY)
    assert page.evaluate("cerler.dialog.wardrobe.choice.skis === 'umbra' && cerler.kit.skis === 'arista'")
    click("[data-ward=save]").click()
    assert "En uso" in click("[data-skill=umbra]").text_content()
    assert page.evaluate("cerler.kit.skis === 'umbra'")
    click("[data-skill=bruma]").click()
    page.wait_for_function(READY)
    click("#dialog .close").click()
    assert page.evaluate("cerler.kit.skis === 'umbra' && cerler.dialog.opened==='season'")
    print("Temporada · 9 objetivos, 75 descensos y 9 remontes. Búsqueda, salida, equipo y regreso correctos.")


if __name__ == "__main__":
    args = options()
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(**chrome(args))
        page = browser.new_page(viewport={"width": 1280, "height": 768},
                                has_touch=args.movil, is_mobile=args.movil)
        page.on("pageerror", lambda e: errors.append(str(e)))
        check(page)
        browser.close()
    assert not errors, errors
