"""Centros de canchales estimados a partir de la exposición mineral local.

La capa de entrada se calcula con el MDT y las ortofotos en coberturas.py.
Los fragmentos individuales son recreaciones visuales, no mediciones LiDAR.
"""

import base64
import json
import zlib
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree


DATA = Path(__file__).resolve().parents[1] / "datos"


def read(name):
    return json.loads((DATA / (name + ".json")).read_text())


def segments(line):
    points = np.asarray(line, dtype=float)[:, :2]
    dt = np.linalg.norm(np.diff(points, axis=0), axis=1)
    metres = np.r_[0, np.cumsum(dt)]
    track = np.linspace(0, metres[-1], int(np.ceil(metres[-1] / 2)) + 1)
    return np.stack([np.interp(track, metres, coord) for coord in points.T], axis=1)


def generate():
    terrain = np.load(DATA / "coberturas.npz")["exposure"]
    assert terrain.shape == (2048, 2048)
    # Muestreo por máximos locales con semilla fija. Las placas grandes
    # siguen grupos de celdas, los afloramientos pequeños dejan entrever nieve.
    rng = np.random.default_rng(1842)
    fraction = terrain.astype("f") / 255
    score = fraction**2 * rng.random(fraction.shape, dtype=np.float32)
    rows, cols = np.nonzero((score == ndi.maximum_filter(score, 3)) & (score > 0.214))
    xx, zz = cols * 4 - 4094, rows * 4 - 4094
    xz = np.column_stack((xx, zz))
    paths = read("referencias")["paths"]
    scene = read("estacion")
    # Ninguna pieza forma parte del modelo de colisión ni del recorrido.
    # Reservar el ancho de las pistas, los andenes, las casas y los remontes.
    trails = [segments(path["line"]) for path in paths if not path["lift"]]
    lifts = [segments(lift["nodes"]) for lift in scene["lifts"]]
    ok = cKDTree(np.concatenate(trails)).query(xz)[0] >= 22
    ok &= cKDTree(np.concatenate(lifts)).query(xz)[0] >= 12
    for house in scene["houses"]:
        radius = np.max(np.linalg.norm(house["base"], axis=1))
        ok &= np.linalg.norm(xz - house["center"], axis=1) > radius + 9
    rows, cols = rows[ok], cols[ok]
    tile = (rows // 32) * 64 + cols // 32
    keys, counts = np.unique(tile, return_counts=True)
    order = np.argsort(tile, kind="stable")
    # 5 bits por coordenada a paso de 4 m y 6 para la rugosidad.
    weight = (terrain[rows, cols] // 4).astype(np.int32)
    word = (cols % 32) | ((rows % 32) << 5) | (weight << 10)
    raw = word[order].astype("<u2").tobytes()
    data = {
        "tiles": np.column_stack([keys, counts]).tolist(),
        "sites": base64.b64encode(zlib.compress(raw, 9)).decode(),
    }
    text = json.dumps(data, separators=(",", ":"))
    (DATA / "canchales.json").write_text(text)
    print(f"{len(keys)} sectores, {len(word)} centros, {len(text)} bytes")


if __name__ == "__main__":
    generate()
