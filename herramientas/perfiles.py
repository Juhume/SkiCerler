"""Perfiles longitudinales por tramo de OSM y por bajada continua del juego."""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
import rasterio
from comun import CORE, DATA, dumps, guardar_referencias
from depurar_nieve import depurar
from muestreo_perfil import muestrear_perfil
from scipy.ndimage import map_coordinates


def calcular(h, paths, *, remontes=None):
    profiles = {}
    export = []
    for p in paths:
        points = np.array(p["line"])
        distances = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        length = distances[-1]
        s = np.r_[np.arange(0, length, 1.0), length]
        x, z = (np.interp(s, distances, j) for j in points.T)
        if remontes is None:
            y = map_coordinates(h, [(z + 3250 - 0.25) * 2, (x + 4000 - 0.25) * 2], order=1)
        else:
            y = muestrear_perfil(h, x, z, remontes)
        assert np.min(y) > 1100
        # Orientar el perfil de descenso de mayor a menor cota.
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
    return profiles, export


def catalogo(mdt):
    # Usar el mismo orden y los mismos índices inclusivos que en catalogo.js.
    # No se enlazan mediante rectas dos vértices sin un nodo común.
    def leer(nombre):
        return json.loads((DATA / (nombre + ".json")).read_text())

    fichas = leer("catalogo")
    enlaces = leer("enlaces")
    remontes = leer("estacion")["lifts"]
    ejes = {t["id"]: t["line"] for t in leer("referencias")["paths"] + enlaces}
    perfiles, _ = calcular(mdt, enlaces, remontes=remontes)
    (DATA / "perfiles_enlaces.json").write_text(dumps(perfiles))
    rutas = []
    for f in fichas:
        if not f["sections"]:
            continue
        line = []
        for eje, a, b in f["sections"]:
            paso = 1 if b >= a else -1
            tramo = [ejes[eje][i] for i in range(a, b + paso, paso)]
            if line:
                assert line[-1] == tramo[0], f["key"]
                tramo = tramo[1:]
            line.extend(tramo)
        rutas.append(dict(f, id="pista-" + f["key"], lift=False, line=line))
    perfiles, filas = calcular(mdt, rutas, remontes=remontes)
    assert not any(p["reverse"] for p in perfiles.values())
    (DATA / "perfiles_catalogo.json").write_text(dumps(perfiles))
    with (DATA / "Pistas_3D.csv").open("w", encoding="utf-8-sig", newline="") as out:
        tabla = csv.writer(out, lineterminator="\n")
        tabla.writerow(["clave", "nombre", "sector", "nivel", "estado", "longitud_planta_m",
                        "longitud_sobre_MDT_m", "inicio_m", "final_m", "desnivel_neto_m",
                        "inclinacion_max_50m_grados", "inicio_ventana_desde_salida_m",
                        "ejes_principales", "observaciones"])
        for f, row in zip(rutas, filas):
            tabla.writerow([f["key"], f["name"], f["sector"], f["level"], f["status"],
                            *row[4:], " ".join(str(s[0]) for s in f["sections"]), f["note"]])
    print(len(perfiles), "bajadas continuas y", len(enlaces), "ejes complementarios")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mdt", type=Path, default=CORE)
    parser.add_argument("--catalogo", action="store_true", help="Solo los enlaces y pistas completas")
    args = parser.parse_args()
    with rasterio.open(args.mdt) as d:
        assert d.shape == (13000, 16000) and d.crs.to_epsg() == 25831
        assert d.res == (0.5, 0.5) and d.bounds.left == 296500 and d.bounds.top == 4718500
        if args.catalogo:
            return catalogo(d)
        h = d.read(1)
    # Explorar abre también tramos individuales. Usar en ellos el mismo
    # suelo que en la ficha completa, incluso bajo las líneas de sillas.
    depurar(h, json.loads((DATA / "estacion.json").read_text())["lifts"])
    profiles, export = calcular(h, guardar_referencias())
    (DATA / "perfiles.json").write_text(dumps(profiles))
    with (DATA / "Tramos_3D.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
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
