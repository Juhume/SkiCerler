"""Verifica los datos y las interacciones del informe sin conexiones externas."""

import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
report = ROOT / "Mediciones-Cerler.html"
profiles = json.loads((ROOT / "datos" / "pendientes.json").read_text())
measures = json.loads((ROOT / "datos" / "rendimiento.json").read_text())
current = json.loads((ROOT / "datos" / "prueba_velocidad.json").read_text())
control = json.loads((ROOT / "datos" / "control_fluidez.json").read_text())
latest = json.loads((ROOT / "datos" / "prueba_fluidez.json").read_text())
first = json.loads((ROOT / "datos" / "fluidez_carga.json").read_text())
second = json.loads((ROOT / "datos" / "fluidez_segunda.json").read_text())
evidence = json.loads((ROOT / "datos" / "equivalencia.json").read_text())
cost = json.loads((ROOT / "datos" / "coste_alta.json").read_text())
assert cost["level"] == 2 and cost["contact"] and cost["antialias"]
assert cost["size"] == [2560, 1600]
assert cost["scene"] == "labert-bosque"
assert [entry["draw"] for entry in cost["empty"]] == [False, True, True, False]
assert all(entry["elapsed"] > 0 for entry in cost["empty"])
assert [entry["version"] for entry in cost["passes"]] == [
    "before",
    "after",
    "after",
    "before",
]
for entry in cost["passes"]:
    assert len(entry["gpuMs"]) == len(entry["tickMs"]) == cost["count"]
    assert min(entry["gpuMs"]) > 0
assert len(evidence["scenes"]) == 16 and evidence["antialias"]
automatic = [
    frame["after"]
    for frame in evidence["scenes"]
    if frame["after"]["label"].endswith("-auto")
]
assert len(automatic) == 4
assert all(a["size"] == [903, 564] and a["level"] == 0 for a in automatic)
for image in evidence["scenes"]:
    before, after = image["before"], image["after"]
    assert before["size"] == after["size"]
    assert image["pixels"] == after["size"][0] * after["size"][1]
    assert image["changed"] == image["peak"] == 0
    assert after["tris"] <= before["tris"] and after["blits"] <= 1
    for field in ("pose", "label", "level", "samples", "trees", "blocks", "contact"):
        assert before[field] == after[field]
for test in (current, control, first, second, latest):
    assert sum(r["gates"] for r in test["runs"]) == 49
    for run in test["runs"]:
        assert run["recoveries"] == 0 and run["selected"] == "auto"
        sample = run["descent"]
        timing = sample["browser"]
        assert sample["speedErrorMax"] <= 0.501 and sample["motionErrorP95"] < 0.08
        assert timing["seconds"] >= 10 and timing["seconds"] == len(timing["periods"])
        assert timing["secondP95"] < 0.12 and timing["hudSecondP95"] < 0.52
        if test is not current:
            assert 0 <= timing["endpointSecondP95"] <= timing["endpointSecondMax"]
        assert abs(timing["distance"] - timing["integrated"]) < 0.5
        assert sample["frames"] == sum(sample["settings"].values())
        assert (
            abs(1000 * (sample["frames"] - 1) / sample["elapsed"] - sample["fps"])
            < 0.001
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
    assert page.locator("#screen").input_value() == "fluidez"
    page.locator("#paired summary").click()
    assert page.locator("#versions tr").count() == len(profiles)
    for group in (control, latest, first, second):
        samples = [run["descent"] for run in group["runs"]]
        rate = (
            1000
            * sum(d["frames"] - 1 for d in samples)
            / sum(d["elapsed"] for d in samples)
        )
        assert f"{rate:.2f}".replace(".", ",") in page.locator("#overall").inner_text()
    for idx, profile in enumerate(profiles):
        row = page.locator("#versions tr").nth(idx)
        assert row.locator("th").inner_text() == profile["name"]
        for j, field in enumerate(("fps", "p95", "max")):
            values = row.locator("td").nth(j).inner_text().split(" → ")
            precision = 2 if field == "fps" else 1
            for label, group in zip(values, (control, latest), strict=True):
                run = group["runs"][idx]
                assert run["course"] == profile["name"].lower()
                assert abs(float(label.replace(",", ".")) - run["descent"][field]) <= (
                    0.50001 * 10**-precision
                )
    assert page.locator("#comparison").is_visible()
    page.locator("#comparison summary").click()
    assert "16 escenas" in page.locator("#visual").inner_text()
    assert "color plano" in page.locator("#empty").inner_text()
    assert (
        f"{2 * cost['count']} imágenes por versión"
        in page.locator("#cost").inner_text()
    )
    assert page.locator("#rendering tr").count() == 3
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
                    for group in (
                        "fhd",
                        "native",
                        "actual",
                        "control",
                        "primera",
                        "segunda",
                        "fluidez",
                    ):
                        page.select_option("#screen", group)
                        assert page.locator("#paired").is_visible() == (
                            group in ("control", "fluidez")
                        )
                        assert page.locator("#comparison").is_visible() == (
                            group == "fluidez"
                        )
                        if group == "fluidez" and latest.get("cpu"):
                            assert "núcleo" in page.locator("#power").inner_text()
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
    "Mediciones verificadas en tres versiones, dos resoluciones, cuatro pistas y tres anchos de lectura."
)
