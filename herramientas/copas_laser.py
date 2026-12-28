"""Fustes candidatos en la nube clasificada del IGN, sin teselar la partida."""

from __future__ import annotations

import argparse
import base64
import json
import zlib
from pathlib import Path

import numpy as np
from comun import DATA, dumps
from scipy import ndimage as ndi
from scipy.spatial import cKDTree


def peaks(height, seed):
    # La humedad, la densidad de muestreo y las caras en sombra dejan
    # huecos dentro de una copa. Cerrar sólo los menores de un metro.
    present = height >= 16
    density = ndi.uniform_filter(present.astype("f"), size=7)
    closed = ndi.grey_closing(height, size=(3, 3))
    filtered = ndi.gaussian_filter(closed.astype("f"), sigma=1.374)
    rng = np.random.default_rng(seed)
    response = filtered + 0.014 * rng.random(filtered.shape, dtype=np.float32)
    peak = (response == ndi.maximum_filter(response, size=9)) | (
        (response == ndi.maximum_filter(response, size=7)) & (response < 71)
    )
    hot = peak & (density > 0.258) & (filtered >= 23)
    j, i = np.nonzero(hot)
    if not len(i):
        return np.empty((0, 4), dtype=np.int32)
    # Volver de la superficie filtrada a la posición del retorno más alto.
    dz, dx = np.mgrid[-2:3, -2:3].reshape(2, 25, 1)
    x = np.clip(i + dx, 0, len(height) - 1)
    z = np.clip(j + dz, 0, len(height) - 1)
    samples = height[z, x]
    ids = (samples - 0.37 * (dx * dx + dz * dz)).argmax(axis=0)
    k = np.arange(len(i))
    i = x[ids, k]
    j = z[ids, k]
    h = samples[ids, k].astype("f")
    ok = (h >= 32) & (h <= 240) & (filtered[j, i] > 0.467 * h)
    i, j, h = i[ok], j[ok], h[ok]
    # Alcance aproximado de la copa en doce direcciones. En un macizo
    # cerrado acotar la anchura según el porte para no fusionar dos árboles.
    angle = np.arange(12)[:, None] * np.pi / 6.0
    extent = np.full((12, len(i)), 12, dtype="f")
    for radius in range(2, 12):
        dx = np.rint(np.cos(angle) * radius).astype(int)
        dz = np.rint(np.sin(angle) * radius).astype(int)
        ring = filtered[np.clip(j + dz, 0, 1999), np.clip(i + dx, 0, 1999)]
        under = ring < h * 0.562
        extent[under] = np.minimum(extent[under], radius - 0.45)
    diameter = np.percentile(extent, 29, axis=0)
    # La malla de referencia tiene una anchura media de 0,40 alturas.
    factor = np.clip(diameter * 8 / (h * 0.4), 0.757, 1.665)
    return np.column_stack([i, j, h, np.rint(factor * 128)]).astype(np.int32)


def crownfile(keys, repo, out):
    all_trees = []
    tiles = []
    for path in keys:
        with np.load(repo / (path + ".npz")) as grid:
            x, z = grid["origin"]
            xy = peaks(grid["cover"], int(path.replace("-", "")))
            xy[:, 0] += 2 * (x + 4000)
            xy[:, 1] += 2 * (z + 3250)
            inside = (
                (xy[:, 0] > 16)
                & (xy[:, 0] < 15982)
                & (xy[:, 1] > 16)
                & (xy[:, 1] < 12982)
            )
            xy = xy[inside]
            print(path, len(xy), "candidatas", flush=True)
            tiles.append([int(x + 4000), int(z + 3250)])
            all_trees.append(xy)
    points = np.concatenate(all_trees)
    # Deshacer las duplicaciones donde dos hojas de vuelo comparten un borde.
    order = np.argsort(-points[:, 2], kind="stable")
    points = points[order]
    neighbours = cKDTree(points[:, :2]).query_pairs(4.125, output_type="ndarray")
    discard = np.zeros(len(points), bool)
    discard[neighbours[:, 1]] = True
    points = points[~discard]
    points = points[np.argsort(points[:, 1] * 16000 + points[:, 0])]
    print(len(points), "máximos únicos", flush=True)
    values = (
        points[:, :2].T.astype("<u2").tobytes() + points[:, 2:].T.astype("u1").tobytes()
    )
    data = {
        "credit": "Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es",
        "count": len(points),
        "zones": tiles,
        "peaks": base64.b64encode(zlib.compress(values, 9)).decode("ascii"),
    }
    out.write_text(dumps(data))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    opt = parser.parse_args()
    survey = json.loads((DATA / "vuelo.json").read_text())
    keys = [file["file"].split("_")[3] for file in survey["tiles"]]
    crownfile(keys, opt.cache, DATA / "alturas_laser.json")


if __name__ == "__main__":
    main()
