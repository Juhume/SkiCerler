"""Genera un informe autocontenido de las pruebas de navegador de cada versión."""

import argparse
import base64
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "datos"
MEASUREMENTS = DATA / "rendimiento.json"
CURRENT = DATA / "prueba_velocidad.json"
CONTROL = DATA / "control_fluidez.json"
FLUENCY = DATA / "prueba_fluidez.json"
FIRST = DATA / "fluidez_carga.json"
SECOND = DATA / "fluidez_segunda.json"
IMAGES = DATA / "equivalencia.json"
COST = DATA / "coste_alta.json"
BASE12 = DATA / "control_12.json"
FIRST13 = DATA / "descensos_13.json"
REPEAT13 = DATA / "repeticion_13.json"
IMAGES13 = DATA / "equivalencia_13.json"
COST13 = DATA / "coste_alta_13.json"
AUTO13 = DATA / "coste_auto_13.json"
COURSES = ("ampriu", "labert", "cogulla", "marmotas")


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def readings(folder, viewport):
    group = []
    for name in COURSES:
        run = read(folder / f"{name}.json")
        if run["course"] != name or run["viewport"] != viewport or run["recoveries"]:
            raise ValueError(f"Comprueba los datos de {name} en {folder}")
        if run["mode"] != "libre" or run["surface"] != "pista":
            raise ValueError(
                "Se necesita el mismo piloto sin ayudas sobre nieve pisada"
            )
        # La serie segundo a segundo ya está en descent. Evitar duplicarla.
        run["all"].pop("browser", None)
        group.append(run)
    return group


def output(inline=False):
    data = read(MEASUREMENTS)
    hardware = {}
    for key, path in (
        ("actual", CURRENT),
        ("control", CONTROL),
        ("primera", FIRST),
        ("segunda", SECOND),
        ("fluidez", FLUENCY),
        ("base12", BASE12),
        ("primera13", FIRST13),
        ("segunda13", REPEAT13),
    ):
        test = read(path)
        data[key] = test["runs"]
        hardware[key] = {"gpu": test["gpu"], "cpu": test.get("cpu")}
    slopes = read(DATA / "pendientes.json")
    assert [s["name"].lower() for s in slopes] == list(COURSES)
    page = Path(__file__).with_suffix(".html").read_text(encoding="utf-8")
    page = page.replace(
        "/*DATA*/",
        json.dumps(
            [
                data,
                slopes,
                hardware,
                [read(IMAGES), read(COST)],
                [read(IMAGES13), read(COST13), read(AUTO13)],
            ],
            separators=(",", ":"),
            ensure_ascii=False,
        ).replace("</", "<\\/"),
    )
    for name in ("antes", "ahora"):
        path = DATA / ("Marmotas_" + name + ".png")
        src = (
            str(path.resolve())
            if inline
            else "data:image/png;base64,"
            + base64.b64encode(path.read_bytes()).decode("ascii")
        )
        page = page.replace("{{" + name + "}}", src)
    return page.replace("{{vista}}", "compact" if inline else "document")


def save_test(folder, dest, gpu_log=None, cpu_log=None):
    runs = readings(folder, [2560, 1600])
    for r in runs:
        if r["selected"] != "auto":
            raise ValueError(f"{r['course']} no se ha medido con calidad automática")
        trace = r["descent"]["browser"]
        difference = abs(trace["distance"] - trace["integrated"])
        if difference >= 0.5:
            raise ValueError(
                f"{r['course']} tiene un desfase de {difference:.3f} m en la bajada. "
                "Se conserva la tanda anterior del informe. Revisa las pausas de la prueba."
            )
    gpu = None
    if gpu_log:
        with gpu_log.open() as stream:
            # Registrar sólo la frecuencia durante muestras con trabajo
            # gráfico. Los intervalos de carga de la página se excluyen.
            log = [
                r
                for r in csv.reader(stream, skipinitialspace=True)
                if len(r) >= 9
                and r[2].endswith(" MHz")
                and r[5].endswith(" %")
                and int(r[5].split()[0]) >= 40
            ]
        if log:
            clocks = [int(r[2].split()[0]) for r in log]
            gpu = {
                "min": min(clocks),
                "max": max(clocks),
                "n": len(clocks),
                "limited": sum(r[8] == "Active" for r in log),
            }
    report = {"gpu": gpu, "runs": runs}
    if cpu_log:
        with cpu_log.open() as stream:
            rows = list(csv.DictReader(stream))
        if not rows or "mhz_max" not in rows[0]:
            raise ValueError(f"{cpu_log} no contiene muestras de mhz_max")
        frequencies = [int(r["mhz_max"]) for r in rows]
        report["cpu"] = {
            "min": min(frequencies),
            "max": max(frequencies),
            "n": len(frequencies),
        }
        if all(r.get("cpu_pressure10") for r in rows):
            pressure = [float(r["cpu_pressure10"]) for r in rows]
            report["cpu"]["pressure10"] = {
                "mean": round(sum(pressure) / len(pressure), 2),
                "max": max(pressure),
            }
    dest.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--nativa", type=Path, help="Carpeta de --medir a 2560 × 1600")
    parser.add_argument("--fhd", type=Path, help="Carpeta de --medir a 1920 × 1080")
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "--actual",
        type=Path,
        help="Prueba de la versión 1.1 en automático a 2560 × 1600",
    )
    group.add_argument(
        "--fluidez",
        type=Path,
        help="Prueba de la versión 1.2 en automático a 2560 × 1600",
    )
    group.add_argument(
        "--control",
        type=Path,
        help="Repetición de la versión 1.1 con la prueba de fluidez de la 1.2",
    )
    group.add_argument(
        "--base12", type=Path, help="Control de la 1.2 para comparar con la 1.3"
    )
    group.add_argument("--primera13", type=Path, help="Primera tanda de la 1.3")
    group.add_argument("--segunda13", type=Path, help="Segunda tanda de la 1.3")
    parser.add_argument(
        "--cpu",
        type=Path,
        help="CSV con la frecuencia máxima en MHz de los núcleos en cada muestra (mhz_max)",
    )
    parser.add_argument(
        "--gpu",
        type=Path,
        help="Log CSV de frecuencia de la GPU durante la prueba actual",
    )
    parser.add_argument(
        "--compacto",
        type=Path,
        help="Crear otra vista para insertar en un documento local",
    )
    args = parser.parse_args()
    if args.nativa or args.fhd:
        if not (args.nativa and args.fhd):
            parser.error("Para renovar las mediciones se necesitan ambas resoluciones")
        data = {
            "native": readings(args.nativa, [2560, 1600]),
            "fhd": readings(args.fhd, [1920, 1080]),
        }
        MEASUREMENTS.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    if args.cpu and not (
        args.fluidez or args.control or args.base12 or args.primera13 or args.segunda13
    ):
        parser.error("--cpu requiere una tanda de fluidez o su control")
    for folder, dest in (
        (args.actual, CURRENT),
        (args.fluidez, FLUENCY),
        (args.control, CONTROL),
        (args.base12, BASE12),
        (args.primera13, FIRST13),
        (args.segunda13, REPEAT13),
    ):
        if folder:
            save_test(folder, dest, args.gpu, args.cpu)
    (ROOT / "Mediciones-Cerler.html").write_text(output(), encoding="utf-8")
    if args.compacto:
        args.compacto.write_text(output(True), encoding="utf-8")


if __name__ == "__main__":
    main()
