"""Verifica los datos y las interacciones del informe sin conexiones externas."""

import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
report = ROOT / "Mediciones-Cerler.html"
profiles = json.loads((ROOT / "datos" / "pendientes.json").read_text())
measures = json.loads((ROOT / "datos" / "rendimiento.json").read_text())
current = json.loads((ROOT / "datos" / "prueba_velocidad.json").read_text())
assert sum(r["gates"] for r in current["runs"]) == 49
for run in current["runs"]:
    assert run["recoveries"] == 0 and run["selected"] == "auto"
    sample = run["descent"]
    timing = sample["browser"]
    assert sample["speedErrorMax"] <= 0.501 and sample["motionErrorP95"] < 0.08
    assert timing["seconds"] >= 10 and timing["seconds"] == len(timing["periods"])
    assert timing["secondP95"] < 0.12 and timing["hudSecondP95"] < 0.52
    assert abs(timing["distance"] - timing["integrated"]) < 0.5
    assert sample["frames"] == sum(sample["settings"].values())
    assert (
        abs(1000 * (sample["frames"] - 1) / sample["elapsed"] - sample["fps"]) < 0.001
    )
for group in measures.values():
    assert sum(r["gates"] for r in group) == 49
    for run in group:
        d = run["descent"]
        assert d["speedErrorMax"] <= 0.5 and d["browser"]["secondP95"] < 0.12
        assert sum(d["settings"].values()) == d["frames"]
        assert abs(1000 * (d["frames"] - 1) / d["elapsed"] - d["fps"]) < 0.001
        assert d["frames"] > 600
        assert d["browser"]["seconds"] == len(d["browser"]["periods"])
        assert abs(d["browser"]["integrated"] - d["browser"]["distance"]) < 0.5

with sync_playwright() as pw:
    executable = next(
        (
            str(p)
            for p in (Path("/usr/bin/google-chrome"), Path("/usr/bin/chromium"))
            if p.exists()
        ),
        None,
    )
    browser = pw.chromium.launch(
        executable_path=executable, headless=True, args=["--disable-gpu"]
    )
    page = browser.new_page()
    failures = []
    page.on("pageerror", lambda e: failures.append(str(e)))
    page.on(
        "request",
        lambda r: failures.append(r.url) if r.url.startswith("http") else None,
    )
    page.goto(report.as_uri())
    assert page.evaluate(
        "[...document.images].every(i=>i.naturalWidth===1120 && i.naturalHeight===700)"
    )
    for width in (360, 728, 1200):
        page.set_viewport_size({"width": width, "height": 920})
        for panel in ("speed", "slope", "fps"):
            page.locator(f'[data-panel="{panel}"]').click()
            for n, p in enumerate(profiles):
                page.select_option("#course", str(n))
                assert p["name"] in page.locator("#heading").inner_text()
                assert not page.evaluate(
                    "document.documentElement.scrollWidth>innerWidth"
                )
                assert not any(
                    w in page.locator("main").inner_text() for w in ("NaN", "undefined")
                )
                if panel == "slope":
                    for span in (10, 25, 50):
                        page.select_option("#span", str(span))
                        peak = next(w for w in p["windows"] if w["span"] == span)
                        assert (
                            int(page.locator("#point").input_value()) == peak["start"]
                        )
                if panel == "fps":
                    for group in ("fhd", "native", "actual"):
                        page.select_option("#screen", group)
                        assert page.locator("#power").is_visible()
                        assert (
                            page.locator("#results tr[data-match] th").inner_text()
                            == p["name"]
                        )
                page.locator("#point").press("Home")
                assert page.locator("#point").input_value() == "0"
                page.locator("#reset").click()
            assert page.evaluate("document.querySelector('#chart').width>270")
        page.locator('[data-cut="50"]').click()
        assert page.locator("#cut").input_value() == "50"
        page.locator('[data-cut="0"]').click()
        assert page.locator("#divider").is_hidden()
    assert not failures, failures
    browser.close()
print(
    "Mediciones verificadas en dos versiones, dos resoluciones, cuatro pistas y tres anchos de lectura."
)
