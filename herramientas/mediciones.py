"""Genera un informe autocontenido a partir de dos tandas de pruebas de navegador."""

import argparse
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "datos"
MEASUREMENTS = DATA / "rendimiento.json"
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
    slopes = read(DATA / "pendientes.json")
    assert [s["name"].lower() for s in slopes] == list(COURSES)
    page = Path(__file__).with_suffix(".html").read_text(encoding="utf-8")
    page = page.replace(
        "/*DATA*/",
        json.dumps([data, slopes], separators=(",", ":"), ensure_ascii=False).replace(
            "</", "<\\/"
        ),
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--nativa", type=Path, help="Carpeta de --medir a 2560 × 1600")
    parser.add_argument("--fhd", type=Path, help="Carpeta de --medir a 1920 × 1080")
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
    (ROOT / "Mediciones-Cerler.html").write_text(output(), encoding="utf-8")
    if args.compacto:
        args.compacto.write_text(output(True), encoding="utf-8")


if __name__ == "__main__":
    main()
