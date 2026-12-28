"""Residuos de ajuste sobre los mismos ecos que sirven para modelar las cubiertas.

Mide el ajuste a las muestras de clase 6 recogidas por el vuelo de 2023.
No mide la precisión absoluta de la cartografía ni de la fachada.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "herramientas"))
from comun import DATA
from restituir import points


def elevations(xz, building):
    # Interpolar la geometría final disponible en el navegador, en metros.
    heights = np.full(len(xz), np.nan)
    matrix = np.column_stack([xz, np.ones(len(xz))])
    for tri in np.asarray(building["roof"]):
        corners = np.column_stack([tri[:, [0, 2]], np.ones(3)])
        weights = matrix @ np.linalg.inv(corners)
        inside = np.min(weights, axis=1) >= -1e-5
        heights[inside] = (
            weights[inside] @ tri[:, 1] + building["ground"] + building["eave"]
        )
    return heights


def check(cache):
    buildings = json.loads((DATA / "estacion.json").read_text())["houses"]
    cloud = points(cache)
    cloud = cloud[cloud[:, 3] == 6]
    hits = 0
    for b in buildings:
        if not b.get("steps"):
            continue
        coords = cloud[:, :2] - b["center"]
        inside = shapely.contains_xy(Polygon(b["base"]).buffer(-0.215), *coords.T)
        actual = cloud[inside, 2]
        model = elevations(coords[inside], b)
        assert np.isfinite(model).all() and len(actual) > 1800, b["id"]
        residual = np.abs(model - actual)
        q = np.percentile(residual, [50, 90, 95])
        print(
            b["name"] or "El Molino",
            len(model),
            "ecos · p50, p90, p95 en m",
            np.round(q, 3),
            "· media",
            round(float(np.mean(residual)), 3),
        )
        assert q[0] < 0.05 and q[1] < 0.2, b["id"]
        hits += len(model)
    assert hits > 15000
    print(hits, "retornos en el interior de las cuatro plantas")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    check(parser.parse_args().cache)
