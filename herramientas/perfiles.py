"""Perfiles longitudinales provisionales. Mantener separado cada tramo de OSM."""

import csv

import numpy as np
import rasterio
from comun import CORE, DATA, dumps, read_lines
from scipy.ndimage import map_coordinates


def main():
    with rasterio.open(CORE) as d:
        h = d.read(1)
    profiles = {}
    export = []
    for p in read_lines():
        points = np.array(p["line"])
        distances = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        length = distances[-1]
        s = np.r_[np.arange(0, length, 1.0), length]
        x, z = (np.interp(s, distances, j) for j in points.T)
        y = map_coordinates(h, [(z + 3250 - 0.25) * 2, (x + 4000 - 0.25) * 2], order=1)
        assert np.min(y) > 1100
        # Orientar perfiles de descenso de mayor a menor cota sin alterar la geometría OSM.
        reverse = bool(y[0] < y[-1]) if not p["lift"] else bool(y[0] > y[-1])
        if reverse:
            s, y = length - s[::-1], y[::-1]
        d = np.hypot(np.diff(y), np.diff(s)).sum()
        # Mayor caída sostenida en una ventana horizontal de 50 m. Los tramos
        # más cortos no se extrapolan. El valor queda nulo para esos tramos.
        k = None
        where = None
        if length >= 50:
            starts = np.r_[np.arange(0, length - 50, 1.0), length - 50]
            grade = (np.interp(starts, s, y) - np.interp(starts + 50, s, y)) / 50
            if p["lift"]:
                grade *= -1
            g = np.rad2deg(np.arctan(grade))
            k = round(float(g.max()), 1)
            where = round(float(starts[g.argmax()]), 1)
        n = min(101, 1 + int(np.ceil(length / 5)))
        sample = np.rint(np.interp(np.linspace(0, length, n), s, y) * 10).astype(int).tolist()
        profiles[str(p["id"])] = {
            "points": sample,
            "reverse": reverse,
            "run": round(length, 1),
            "distance": round(float(d), 1),
            "peak": k,
            "where": where,
        }
        export.append(
            [
                p["id"],
                p["name"],
                "remonte" if p["lift"] else "pista",
                p["level"],
                round(length, 2),
                round(float(d), 2),
                round(float(y[0]), 2),
                round(float(y[-1]), 2),
                round(abs(float(y[-1] - y[0])), 2),
                k,
                where,
            ]
        )
    (DATA / "perfiles.json").write_text(dumps(profiles))
    with (DATA / "Tramos_3D.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "osm_way",
                "nombre",
                "clase",
                "dificultad_osm",
                "longitud_planta_m",
                "longitud_sobre_MDT_m",
                "inicio_m",
                "final_m",
                "desnivel_neto_m",
                "inclinacion_max_50m_grados",
                "inicio_ventana_desde_salida_m",
            ]
        )
        writer.writerows(export)
    print(len(export), "perfiles. Cogulla", next(p for p in export if p[0] == 27160513))


if __name__ == "__main__":
    main()
