"""Comprobaciones del agregador, sin navegador ni datos externos."""

import json
import re
import tempfile
import unittest
from pathlib import Path

from pruebas.informe_movil import (
    aggregate,
    clock_summary,
    html_report,
    matching_views,
    measures,
    medians,
    session,
)


class InformeMovil(unittest.TestCase):
    def test_percentiles_y_tardios_por_pasada(self):
        def run(n, p95, late, gpu=None):
            phase = {
                "key": "pista",
                "interval": {"p95": p95, "n": n},
                "late": late,
                "gpu": gpu,
            }
            return measures({"phases": [phase]})

        result = medians([run(1000, 40, 100), run(10, 5, 0), run(10, 8, 2, {"p95": 7})])
        self.assertEqual(result["pista"]["interval"]["p95"], 8)
        self.assertEqual(result["pista"]["latePct"], 10)
        self.assertEqual(result["pista"]["gpu"]["p95"], 7)
        self.assertIsNone(run(0, None, 0)["pista"]["latePct"])

    def test_ausencias_y_campos_privados(self):
        result = measures(
            {
                "phases": [],
                "inputs": {"received": 1, "step": None, "sent": None},
                "marks": {"input": 1000, "step": 3800, "control": 3900},
                "completedBytesCDP": 4321,
                "bytes": {"total": 1234},
                "resources": [{"name": "PRIVADO"}],
                "test": {"url": "PRIVADO"},
                "changes": [{"width": 200, "height": 400, "quality": "PRIVADO"}],
            }
        )
        self.assertIsNone(result["inputs"]["sent"])
        self.assertIsNone(result["bytesCDP"]["total"])
        self.assertEqual(result["completedBytesCDP"], 4321)
        self.assertEqual(result["marks"]["controlDesdeEntrada"], 2900)
        self.assertIsNone(result["tareas"])
        self.assertNotIn("PRIVADO", json.dumps(result))

    def test_ventanas_y_llegadas(self):
        report = {
            "viewport": [390, 844],
            "elapsed": 1800256,
            "phases": [],
            "minutes": [
                {"key": 0, "fps": 30, "measuredSeconds": 20},
                {"key": 1, "fps": 60, "measuredSeconds": 40},
                {"key": 25, "fps": 25, "measuredSeconds": 60},
                {"key": 30, "fps": 90, "measuredSeconds": 0.1},
            ],
            "samples": [
                {"time": 0, "usedSize": 10},
                {"time": 299, "usedSize": 20},
                {"time": 300, "usedSize": 99},
            ],
            "runs": [
                {"time": 5},
                {"time": 1510, "finishVisible": False},
                {"time": 1700, "finishVisible": True},
            ],
        }
        data = session(report, [], "antes", "GPU")
        a, b = data["primeros5"], data["ultimos5"]
        self.assertEqual(a["fps"], 50)
        self.assertEqual(b["fps"], 25)
        self.assertEqual(a["memoria"]["usedSize"], 15)
        self.assertIsNone(a["visibles"])
        self.assertEqual(b["visibles"], 1)
        self.assertEqual(data["global"]["llegadas"], 3)
        self.assertEqual(data["global"]["verificadas"], 2)

    def test_cpu_y_alimentacion(self):
        def sample(t, mhz, ac):
            return {
                "time": t,
                "mhz_max": mhz,
                "ac": ac,
                "status": None,
                "battery_pct": None,
                "cpu_pressure10": None,
            }

        record = clock_summary(
            [sample(0, 5000, None), sample(1, 2000, 1), sample(2, 400, 0)], 1, 3
        )
        self.assertEqual(record["mhz_max"], 1200)
        self.assertEqual(record["acPct"], 50)
        self.assertIsNone(record["battery_pct"])


class InformeHTML(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.output = self.root / "salida"

    def write(self, stage="antes", quality="auto", scene="arranque", **flags):
        profile = f"{stage}-tactil-{quality}"
        folder = self.root / profile
        folder.mkdir(exist_ok=True)
        run = {
            "gpu": "GPU PRIVADO",
            "viewport": [390, 844],
            "dpr": 2,
            "elapsed": 6800,
            "marks": {"ready": 1000, "control": 6000},
            "phases": [{"key": "pista", "fps": 40}],
            "test": {
                "scene": scene,
                "quality": quality,
                "cache": "fria",
                "mobile": True,
                "mbps": 50,
                "rtt": 40,
                "browser": "PRIVADO",
                "url": "https://PRIVADO",
                "free": False,
                **flags,
            },
        }
        name = f"{scene}-{run['test']['cache']}-1.json"
        (folder / name).write_text(json.dumps(run))

    def paired(self):
        return [
            v["tipo"]
            for v in matching_views(aggregate(self.root)["series"])
            if len(v["ids"]) == 2
        ]

    def test_parejas_simuladas(self):
        self.write()
        self.write("despues", quick=False, valley=False)
        self.write("antes", "media")
        self.write("despues", "media", quick=False, valley=False)
        self.assertCountEqual(
            self.paired(), ["etapas", "etapas", "calidades", "calidades"]
        )

    def test_no_comparar_condiciones_distintas(self):
        self.write()
        for condition in [
            {"mbps": 12},
            {"rtt": 90},
            {"browser": "distinto"},
            {"mobile": False},
            {"free": True},
            {"quick": True},
            {"cache": "caliente"},
        ]:
            with self.subTest(condition=condition):
                self.write("despues", **condition)
                self.assertEqual(self.paired(), [])

    def test_valle_no_confirmado(self):
        self.write(scene="bosque")
        self.write("despues", scene="bosque", valley=True, quick=False)
        self.assertEqual(self.paired(), [])

    def test_html_local(self):
        self.write()
        data = aggregate(self.root)
        page = html_report(data, self.output)
        self.assertNotIn("PRIVADO", page)
        self.assertNotIn(str(self.root), page)
        self.assertNotRegex(page, r"https?://")
        payload = json.loads(re.search('id="datos">(.*?)</script>', page)[1])
        self.assertIsNone(payload["series"][0]["captura"])
        self.assertEqual(payload["vistas"], [{"tipo": "serie", "ids": [0]}])
        shot = self.output / "capturas/antes-tactil-auto/arranque-fria-1.png"
        shot.parent.mkdir(parents=True)
        shot.touch()
        regenerated = html_report(data, self.output)
        self.assertIn(shot.relative_to(self.output).as_posix(), regenerated)
        self.assertNotIn(str(self.output), regenerated)


if __name__ == "__main__":
    unittest.main()
