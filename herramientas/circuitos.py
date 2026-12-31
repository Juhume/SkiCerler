"""Superficies de las contrarrelojes. Solo alteran el contacto dentro del juego."""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
import rasterio
from comun import CORE, DATA, E, N, ROOT, dumps
from depurar_nieve import limpiar, preparar_nieve
from preparar import compress
from scipy.ndimage import map_coordinates


def courses():
    """Ejes y títulos en el orden de fuentes/circuitos.js, la única lista de pistas."""
    script = "import { CIRCUITS } from './fuentes/circuitos.js';"
    script += "console.log(JSON.stringify(CIRCUITS.map((c) => [c.id, c.title])));"
    out = subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=ROOT, encoding="utf-8")
    return dict(json.loads(out))


def prepare(terrain, line, name, remontes):
    # La corona de 128 m cubre el límite virtual de 35 m, la cámara, la normal
    # y el fundido visual de 56 m. Los nodos se alinean con los del MDT original.
    x0, z0 = (np.floor((line.min(0) - 128) / 32) * 32).astype(int).tolist()
    x1, z1 = (np.ceil((line.max(0) + 128) / 32) * 32).astype(int).tolist()
    w, l = x1 - x0, z1 - z0
    win = terrain.window(E + x0 - 8, N - z1 - 8.5, E + x1 + 8.5, N - z0 + 8)
    native = terrain.read(1, window=win)
    # El CSV conserva el dato nativo salvo los retornos de cables e
    # instalaciones, igual que perfiles.json. El cable del Gallinero cruza
    # Tempestades y en bruto dibujaba un escalón de 13 m en el metro 165.
    limpiar(native, remontes, x0 - 7.75, z0 - 7.75)
    raw = native[16:-16, 16:-16].copy()
    assert raw.shape == (2 * l + 1, 2 * w + 1)
    snow = preparar_nieve(native)[16:-16:2, 16:-16:2]
    base = int(snow.min() // 128) * 128
    pack = {
        "w": snow.shape[1],
        "l": snow.shape[0],
        "x": x0,
        "z": z0,
        "step": 1,
        "base": base,
        "scale": 64,
        "h": compress(snow, base, 64),
    }
    dist = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    s = np.r_[np.arange(0, dist[-1], 1.0), dist[-1]]
    x, z = (np.interp(s, dist, j) for j in line.T)
    h = map_coordinates(raw, [(z - z0 - 0.25) * 2, (x - x0 - 0.25) * 2], order=1)
    assert h[0] > h[-1]
    d = np.r_[0, np.cumsum(np.hypot(np.diff(h), np.diff(s)))]
    a = np.maximum(0, s - 12.5)
    b = np.minimum(s[-1], s + 12.5)
    alpha = np.degrees(np.arctan((np.interp(a, s, h) - np.interp(b, s, h)) / (b - a)))
    np.savetxt(
        DATA / f"Perfil_{name}.csv",
        np.c_[s, d, x + E, N - z, h, alpha],
        fmt="%.3f",
        delimiter=",",
        comments="",
        header="planta_m,recorrido_3D_m,E_25831_m,N_25831_m,cota_MDT_m,bajada_25m_grados",
    )
    print(name, snow.shape, len(pack["h"]), s[-1], d[-1], h[0], h[-1], flush=True)
    return pack


def main(mdt):
    referencias = json.loads((DATA / "referencias.json").read_text())["paths"]
    remontes = json.loads((DATA / "estacion.json").read_text())["lifts"]
    titles = courses()
    paths = {p["id"]: np.array(p["line"]) for p in referencias if p["id"] in titles}
    with rasterio.open(mdt) as terrain:
        assert terrain.shape == (13000, 16000) and terrain.crs.to_epsg() == 25831
        assert terrain.res == (0.5, 0.5) and terrain.bounds.left == 296500 and terrain.bounds.top == 4718500
        tracks = {k: prepare(terrain, paths[k], name, remontes) for k, name in titles.items()}
    (DATA / "circuitos.json").write_text(dumps(tracks))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mdt", type=Path, default=CORE)
    main(parser.parse_args().mdt)
