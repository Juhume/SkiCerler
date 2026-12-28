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
base12 = json.loads((ROOT / "datos" / "control_12.json").read_text())
first13 = json.loads((ROOT / "datos" / "descensos_13.json").read_text())
repeat13 = json.loads((ROOT / "datos" / "repeticion_13.json").read_text())
images13 = json.loads((ROOT / "datos" / "equivalencia_13.json").read_text())
images_small = json.loads((ROOT / "datos" / "equivalencia_1280_13.json").read_text())
cost13 = json.loads((ROOT / "datos" / "coste_alta_13.json").read_text())
auto13 = json.loads((ROOT / "datos" / "coste_auto_13.json").read_text())


def check_cost(cost, auto=False):
    assert cost["level"] == (0 if auto else 2) and cost["contact"] != auto
    assert cost["antialias"]
    assert cost["size"] == ([903, 564] if auto else [2560, 1600])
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


def check_images(version, cost, evidence):
    check_cost(cost)
    assert cost["gpu"] == evidence["gpu"]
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
        assert after["blits"] <= 1
        assert after["tris"] - after.get("depthTris", 0) <= before["tris"]
        if version == 13:
            assert after["treeInstances"] <= before["treeInstances"] <= before["trees"]
            assert after["closeTrees"] == before["closeTrees"]
            assert after["canopies"] == before["canopies"]
            extra = after["depthTris"]
            assert 0 <= extra < after["tris"] / 2
            assert (extra > 0) == (image["pixels"] >= 1200000)
            assert (after["depthCalls"] > 0) == (extra > 0)
        for field in (
            "pose",
            "label",
            "level",
            "samples",
            "trees",
            "blocks",
            "contact",
        ):
            assert before[field] == after[field]


check_images(12, cost, evidence)
check_images(13, cost13, images13)
check_images(13, cost13, images_small)
assert images13["viewport"] == {"width": 2560, "height": 1600}
assert images_small["viewport"] == {"width": 1280, "height": 800}
assert images_small["browser"] == images13["browser"]
for small, big in zip(images_small["scenes"], images13["scenes"], strict=True):
    assert small["after"]["depthCalls"] == small["after"]["depthTris"] == 0
    assert small["after"]["label"] == big["after"]["label"]
    assert small["after"]["pose"] == big["after"]["pose"]
check_cost(auto13, True)
assert cost13["quality"] == "alta" and auto13["quality"] == "auto"
assert auto13["gpu"] == cost13["gpu"]
for test in (current, control, first, second, latest, base12, first13, repeat13):
    assert sum(r["gates"] for r in test["runs"]) == 49
    if test is base12 or test is first13 or test is repeat13:
        # El piloto reacciona a cada imagen. La trayectoria entre puertas
        # puede sumar despegues espontáneos además del salto de prueba.
        assert all(r["jumps"] > 0 for r in test["runs"])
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
    assert page.locator("#screen").input_value() == "segunda13"
    for version, recent, groups, sample_cost in (
        ("segunda13", True, (base12, repeat13, first13), cost13),
        ("primera13", True, (base12, first13, repeat13), cost13),
        ("fluidez", False, (control, latest, first, second), cost),
    ):
        page.select_option("#screen", version)
        page.locator("#paired summary").click()
        assert page.locator("#versions tr").count() == len(profiles)
        for group in groups:
            samples = [run["descent"] for run in group["runs"]]
            rate = (
                1000
                * sum(d["frames"] - 1 for d in samples)
                / sum(d["elapsed"] for d in samples)
            )
            assert (
                f"{rate:.2f}".replace(".", ",") in page.locator("#overall").inner_text()
            )
        for idx, profile in enumerate(profiles):
            row = page.locator("#versions tr").nth(idx)
            assert row.locator("th").inner_text() == profile["name"]
            for j, field in enumerate(("fps", "p95", "max", "p95")):
                values = row.locator("td").nth(j).inner_text().split(" → ")
                precision = 2 if field == "fps" else 1
                for label, group in zip(values, groups[:2], strict=True):
                    run = group["runs"][idx]
                    assert run["course"] == profile["name"].lower()
                    assert abs(
                        float(label.replace(",", "."))
                        - run["countdown" if j == 3 else "descent"][field]
                    ) <= (0.50001 * 10**-precision)
        assert page.locator("#comparison").is_visible()
        page.locator("#comparison summary").click()
        assert "16 escenas" in page.locator("#visual").inner_text()
        assert "color plano" in page.locator("#empty").inner_text()
        assert (
            f"{2 * sample_cost['count']} imágenes por versión"
            in page.locator("#cost").inner_text()
        )
        assert page.locator("#rendering tr").count() == (6 if recent else 3)
        assert page.locator("#depthNote").is_visible() == recent
        assert page.locator("#costAuto").is_visible() == recent
        if recent:
            assert "903 × 564" in page.locator("#costAuto").inner_text()
        page.locator("#comparison summary").click()
        page.locator("#paired summary").click()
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
                        "base12",
                        "primera13",
                        "segunda13",
                    ):
                        page.select_option("#screen", group)
                        assert page.locator("#paired").is_visible() == (
                            group
                            in (
                                "control",
                                "fluidez",
                                "base12",
                                "primera13",
                                "segunda13",
                            )
                        )
                        assert page.locator("#comparison").is_visible() == (
                            group in ("fluidez", "primera13", "segunda13")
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
    "Mediciones verificadas en cuatro versiones, dos resoluciones, cuatro pistas y tres anchos de lectura."
)
