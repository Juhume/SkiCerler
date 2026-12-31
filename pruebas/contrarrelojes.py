"""Las contrarrelojes del juego, en el orden de fuentes/circuitos.js."""

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def contrarrelojes():
    """Pares (slug, título). Las pruebas no deben suponer cuántas pistas hay."""
    script = "import { CIRCUITS } from './fuentes/circuitos.js';"
    script += "console.log(JSON.stringify(CIRCUITS.map((c) => [c.slug, c.title])));"
    out = subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=ROOT, text=True)
    return [tuple(pair) for pair in json.loads(out)]
