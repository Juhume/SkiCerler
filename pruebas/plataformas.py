"""Comprobar el peralte en las secciones donde el eje llegaba al talud."""

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import rasterio
from scipy.ndimage import gaussian_filter1d, map_coordinates

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "herramientas"))
from comun import CORE, DATA, E, N, proyectar
from plataformas import TRAMOS, ajustar


def extremos(line):
    """Centro y dos apoyos a dos metros, en la normal suavizada sobre el eje."""
    p = np.asarray(line)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    x, z = (np.interp(np.arange(0, d[-1]), d, coord) for coord in p.T)
    dx, dz = gaussian_filter1d([x, z], 3, order=1)
    pasos = np.array([[-2], [2]]) / np.hypot(dx, dz)
    return np.stack([E + x - dz * pasos, N - z - dx * pasos], axis=-1)


def laser(archivos, puntos):
    from control_laderas import detectar, plano

    grupos = defaultdict(list)
    for f in archivos:
        detectar(f, puntos, grupos)
    return np.asarray([plano(grupos.pop(i, ()))[0] for i in range(len(puntos))], float)


def comprobar(nombre, fuente, cortes):
    antes, despues = [np.degrees(np.arctan(np.abs(y - x) / 4)) for x, y in cortes]
    ref, nuevo = [np.nanpercentile(s, 95) for s in (antes, despues)]
    print(f"{nombre} · {fuente} · percentil 95 de la inclinación transversal "
          f"{ref:.2f}° → {nuevo:.2f}° ({np.isfinite(despues).sum()}/{len(despues)} cortes)")
    assert np.isfinite(despues).mean() > 0.8, (nombre, fuente)
    assert nuevo < 0.6 * ref and nuevo < 23, (nombre, fuente)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mdt", type=Path, default=CORE)
    parser.add_argument("--laz", type=Path, nargs="+")
    args = parser.parse_args()
    originales = proyectar((DATA / "Trazados_OSM.geojson").read_bytes())
    rutas = json.loads((DATA / "referencias.json").read_text())["paths"]
    assert ajustar(originales) == rutas
    nuevo = {p["id"]: p["line"] for p in rutas}
    nodos = Counter(tuple(q) for p in originales for q in p["line"])
    nodos.update(tuple(q) for p in json.loads((DATA / "enlaces.json").read_text()) for q in p["line"])
    actualizados = {}
    for p in originales:
        a, b = p["line"], nuevo[p["id"]]
        assert len(a) == len(b) and a[0] == b[0] and a[-1] == b[-1]
        for x, y in zip(a, b):
            if x != y:
                assert not p["lift"]
                if nodos[tuple(x)] > 1:
                    assert p["id"] in (27160688, 1580010778) and nodos[tuple(x)] == 2
                    assert nuevo[27160688][37] == nuevo[1580010778][2] == y
                assert actualizados.setdefault(tuple(x), y) == y
                assert np.linalg.norm(np.subtract(x, y)) <= 4.51
    assert len(actualizados) == sum(len(v) for _, _, v in TRAMOS)

    origen = {p["id"]: p for p in originales}
    lotes = []
    for eje, i, offsets in TRAMOS:
        tramo = slice(i - 1, i + len(offsets) + 1)
        lotes.append((origen[eje]["name"], [
            extremos(line[tramo]) for line in (origen[eje]["line"], nuevo[eje])
        ]))
    puntos = np.concatenate([p.reshape(-1, 2) for _, lot in lotes for p in lot])
    with rasterio.open(args.mdt) as raster:
        assert raster.crs.to_epsg() == 25831 and raster.res == (0.5, 0.5)
        col, row = ~raster.transform * (puntos[:, 0], puntos[:, 1])
        lecturas = {"MDT": map_coordinates(raster.read(1), [row - 0.5, col - 0.5], order=1)}
    if args.laz:
        archivos = sorted({f.name: f for folder in args.laz
                           for f in folder.glob("PNOA_2023_ARA_*-*_H31_NPC02.laz")}.values())
        lecturas["LiDAR"] = laser(archivos, puntos)
    for fuente, h in lecturas.items():
        k = 0
        for nombre, lote in lotes:
            secciones = []
            for p in lote:
                n = p.shape[1] * 2
                secciones.append(h[k:k+n].reshape(2, -1))
                k += n
            comprobar(nombre, fuente, secciones)
        assert k == len(h)


if __name__ == "__main__":
    main()
