"""Genera un cuaderno autónomo con capturas directas de las dos ediciones del juego."""

import argparse
import base64
import html
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "Cuaderno-Cerler.html"
TEMPLATE = Path(__file__).with_suffix(".html")


def read(path):
    return path.read_text(encoding="utf-8")


def encode(data):
    return base64.b64encode(data).decode("ascii")


def register():
    groups = []
    rows = []
    for line in read(ROOT / "DECISIONES.md").splitlines():
        if line.startswith("## "):
            groups.append(line[3:])
        if not line.startswith("| ") or line.startswith(("| Decisión |", "| ---")):
            continue
        label, decision, alternatives = [s.strip() for s in line[1:-1].split("|")]
        assert decision and label and alternatives
        rows.append([len(groups) - 1, label, decision, alternatives])
    return {"groups": groups, "rows": rows}


def js(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(
        "<", r"\u003c"
    )


def collection(folders):
    if not folders:
        # El propio documento contiene los PNG originales sin recomprimir.
        return json.loads(
            read(OUT)
            .split('<script type="application/json" id="frames">', 1)[1]
            .split("</script>", 1)[0]
        )
    out = []
    for key, title, caption, ref in SCENES:
        shots = []
        for folder in folders:
            raw = (folder / (key + ".png")).read_bytes()
            assert raw.startswith(b"\x89PNG") and struct.unpack(">2I", raw[16:24]) == (
                1120,
                686,
            )
            shots.append("data:image/png;base64," + encode(raw))
        out.append([title, caption, ref, *shots])
    return out


SCENES = [
    (
        "punto11",
        "El Molino",
        "El tejado de la cafetería sigue los planos ajustados al vuelo de 2023. Fíjate en el frente de vidrio del remonte y en la nieve que sostiene la rampa.",
        "El Molino",
    ),
    (
        "angulo",
        "Castanesa",
        "El arco de suspensión sostiene una fila de seis asientos. Sigue la barra, los reposapiés y la pinza hasta el cable.",
        "Modelado",
    ),
    (
        "ruedas",
        "En la pilona",
        "En este apoyo de El Molino el cable cambia de pendiente. Los tres pares de poleas quedan encima del cable y cada par sigue un ángulo distinto.",
        "Contacto entre cable y poleas",
    ),
    (
        "punto9",
        "Bosque de Labert",
        "Observa las copas del borde de pista y las manchas de sombra en la ladera. La forma de cada árbol es una interpretación de la altura y la posición estimadas.",
        "Localización del bosque",
    ),
    (
        "punto13",
        "Cota 2000",
        "La terraza tiene detrás varios volúmenes con alturas de cubierta distintas. El vidrio refleja el cielo y los muros combinan madera y piedra.",
        "Geometría de los cuatro tejados principales",
    ),
    (
        "cara",
        "El esquiador",
        "La ropa, el casco y la máscara recogen la luz del cielo y de la nieve. La cámara se sitúa delante del esquiador durante el mismo giro en Labert.",
        "Esquiador",
    ),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--capturas", nargs=2, type=Path, metavar=("ANTERIOR", "ACTUAL")
    )
    args = parser.parse_args()
    book = register()
    frames = collection(args.capturas)
    assert all(f[2] in {r[1] for r in book["rows"]} for f in frames)
    markup = read(TEMPLATE)
    logo = (
        read(ROOT / "fuentes/index.html")
        .split('<button id="brand"', 1)[1]
        .split(">", 1)[1]
        .split("</button>", 1)[0]
        .strip()
    )
    for key, path in {
        "INTER": "@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2",
        "BARLOW": "@fontsource/barlow-condensed/files/barlow-condensed-latin-800-italic.woff2",
        "MONO": "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2",
    }.items():
        markup = markup.replace(
            "%%" + key + "%%", encode((ROOT / "node_modules" / path).read_bytes())
        )
    licences = read(ROOT / "LICENCIAS.txt")
    markup = markup.replace("%%LOGO%%", logo).replace(
        "%%COUNT%%", str(len(book["rows"]))
    )
    markup = markup.replace(
        "%%FONTLICENSE%%",
        html.escape(licences[licences.index("@fontsource-variable/inter-tight") :]),
    )
    markup = markup.replace("%%BOOK%%", js(book)).replace("%%FRAMES%%", js(frames))
    assert "%%" not in markup
    OUT.write_text(markup, encoding="utf-8")
    print(
        f"{OUT.name} · {len(book['rows'])} decisiones · {len(frames)} comparaciones · {OUT.stat().st_size / 1048576:.2f} MiB"
    )


if __name__ == "__main__":
    main()
