"""Secciones transversales de las áreas de pista de OpenStreetMap.

La anchura de la nieve acondicionada es una estimación. Se usa el polígono
que contiene el eje y el borde de las plataformas identificadas en el MDT.
El extracto proyectado permite reproducir las medidas sin pedir datos en red.
"""
import argparse
import base64
import json
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import Window
from scipy.ndimage import gaussian_filter1d, map_coordinates, median_filter
from scipy.spatial import cKDTree
from shapely import LineString, Point, Polygon, STRtree, get_parts

from comun import CORE, DATA, E, N, OSM, dumps
from plataformas import TRAMOS

PASO = 12
FONDO = 16
MINIMO = 10.5
FUENTE = DATA / "areas_pistas.json"


def extraer(archivo):
    root = ET.parse(archivo).getroot()
    nodes = {p.get("id"): (float(p.get("lon")), float(p.get("lat"))) for p in root.iter("node")}
    utm = Transformer.from_crs(4326, 25831, always_xy=True).transform
    areas = {}
    for way in root.iter("way"):
        tags = {t.get("k"): t.get("v") for t in way.iter("tag")}
        if tags.get("piste:type") != "downhill" or tags.get("area") != "yes":
            continue
        coords = [nodes[n.get("ref")] for n in way.iter("nd")]
        assert coords[0] == coords[-1]
        x, y = utm(*np.asarray(coords[:-1]).T)
        areas[way.get("id")] = np.column_stack((x - E, N - y)).round(2).tolist()
    assert len(areas) > 0
    FUENTE.write_text(dumps({"credit": OSM, "areas": areas}))


def bosque():
    data = json.loads((DATA / "copas.json").read_text())
    x, z, h, w = np.frombuffer(zlib.decompress(base64.b64decode(data["trees"])), "u1").reshape(4, -1)
    ids, counts = np.asarray(data["cells"]).T
    cell = np.repeat(ids, counts)
    offset = np.where(w == 0, 0.25, 0) - 4095.75
    centers = np.column_stack(((cell % 64) * 128 + x * 0.5 + offset,
                               (cell // 64) * 128 + z * 0.5 + offset))
    radius = np.minimum(3.43, h / 8 * 0.193 * np.maximum(w / 128, 0.8))
    return cKDTree(centers), radius


def corte(p, normal, areas):
    # Evitar prolongar el corredor hasta el extremo de otra pista que cruza.
    # En un solape tomar el par de márgenes más equilibrado sobre este eje.
    point = Point(p)
    section = LineString([p - 50 * normal, p + 50 * normal])
    opciones = []
    for i in areas.query(point, predicate="within"):
        for seg in get_parts(areas.geometries[i].intersection(section)):
            if seg.length == 0 or seg.distance(point) > 0.01:
                continue
            d = (np.array(seg.coords) - p) @ normal
            lados = np.array([-d.min(), d.max()])
            if lados.min() < 3 or lados.sum() < 11:
                continue
            opciones.append(lados)
    if not opciones:
        return None
    return min(opciones, key=lambda a: a.max() + abs(a[1] - a[0]))


def taludes(mdt, line, eje):
    """Localizar la pared y el borde de los caminos excavados en la ladera."""
    tramos = [(i, len(v)) for key, i, v in TRAMOS if key == eje]
    if not tramos:
        return
    distancias = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line.coords, axis=0), axis=1))]
    ventanas = [(distancias[i-1], distancias[i+n]) for i, n in tramos]
    a, b, c, d = line.bounds
    col, row = ~mdt.transform * (E+a-24, N-b+24)
    ancho, alto = np.ceil([(c-a+48)*2, (d-b+48)*2]).astype(int)
    h = mdt.read(1, window=Window(int(col), int(row), ancho, alto))
    rayos = np.array([[-1], [1]]) * np.arange(0, 21, 0.5)

    def medir(s, p, normal):
        if not any(inicio <= s <= fin for inicio, fin in ventanas):
            return 22
        x, z = (p[:, None, None] + normal[:, None, None] * rayos)
        i, j = ~mdt.transform * (E+x, N-z)
        y = map_coordinates(h, [j-int(row)-0.5, i-int(col)-0.5], order=1)
        # Descontar la inclinación transversal del camino. Exigir una
        # ruptura sostenida durante 2 m y reservar espacio para los virajes.
        peralte = (y[1, 4]-y[0, 4]) / 4
        cambio = y - peralte * rayos
        borde = np.abs(cambio[:, 4:] - cambio[:, :-4]) > 0.76
        limites = np.where(borde.any(axis=1), 1.75 + 0.5 * borde.argmax(axis=1), 22)
        return np.maximum(limites, 7.75)

    return medir


def medir(line, areas, arboles, radios, talud=None):
    # Repartir el resto en todo el eje. Evita un último corte diminuto y
    # garantiza que el motor interpole exactamente hasta la desembocadura.
    d = np.linspace(0, line.length, 1 + max(1, int(np.ceil(line.length / PASO))))
    bordes = np.full((len(d), 2), FONDO, dtype=float)
    topes = np.full_like(bordes, 22)
    validas = np.zeros(len(d), dtype=bool)
    for k, s in enumerate(d):
        p = np.asarray(line.interpolate(s).coords[0])
        delta = np.asarray(line.interpolate(s+7).coords[0]) - line.interpolate(max(0, s-7)).coords[0]
        if np.linalg.norm(delta) < 1:
            continue
        tangent = delta / np.linalg.norm(delta)
        normal = np.array([-tangent[1], tangent[0]])
        ancho = corte(p, normal, areas)
        # Dejar espacio al tráfico y las puertas de carrera. Una forma
        # muy ancha también puede incluir las explanadas de los remontes.
        if ancho is not None:
            bordes[k] = np.clip(ancho, MINIMO, 22)
            validas[k] = True
        # Las copas también aportan un límite en los tramos sin área
        # cartografiada, como Abedules y el Camino del Sarrau.
        idx = arboles.query_ball_point(p, 28)
        if idx:
            v = arboles.data[idx] - p
            cerca = np.abs(v @ tangent) <= PASO * 0.75
            across = v @ normal
            for j, sign in enumerate([-1, 1]):
                r = np.min((sign * across - radios[idx] - 0.7)[cerca & (sign * across > 0)], initial=22)
                topes[k, j] = max(MINIMO, r)
        if talud:
            topes[k] = np.minimum(topes[k], talud(s, p, normal))
    # Un cruce transversal aislado no es evidencia del ancho de una pista.
    valido = np.convolve(validas.astype(int), [1, 1, 1], "full")[1:-1] >= 2
    if not valido.any() and np.all(topes >= FONDO):
        return None
    bordes[~valido] = FONDO
    muestra = median_filter(np.minimum(bordes, topes), size=(3, 1), mode="nearest")
    suave = gaussian_filter1d(muestra, sigma=1.2, axis=0, mode="nearest")
    # En un claro sin área ni arbolado no alargar la estrechez del paso
    # anterior al centro de una bifurcación o un desembarco.
    suave[~validas] = np.maximum(suave[~validas], 0.75 * FONDO + 0.25 * suave[~validas])
    values = np.rint(4 * np.minimum(suave, topes)).astype(int).ravel().tolist()
    return {"step": round(d[1], 6), "values": values}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mdt", type=Path, default=CORE)
    parser.add_argument("--osm", type=Path, help="Actualizar el extracto de áreas a partir de XML OSM")
    args = parser.parse_args()
    if args.osm:
        extraer(args.osm)
    formas = json.loads(FUENTE.read_text())["areas"]
    areas = STRtree([Polygon(coords).buffer(0) for coords in formas.values()])
    arboles, radios = bosque()
    paths = json.loads((DATA / "referencias.json").read_text())["paths"]
    paths += json.loads((DATA / "enlaces.json").read_text())
    perfiles = {}
    with rasterio.open(args.mdt) as mdt:
        assert mdt.crs.to_epsg() == 25831 and mdt.res == (0.5, 0.5)
        for path in paths:
            if path["lift"] or path.get("type") == "itinerary":
                continue
            line = LineString(path["line"])
            profile = medir(line, areas, arboles, radios, taludes(mdt, line, path["id"]))
            if profile and any(v != 4 * FONDO for v in profile["values"]):
                perfiles[path["id"]] = profile
    (DATA / "margenes.json").write_text(dumps({"step": PASO, "widths": perfiles}))
    print(len(formas), "polígonos de origen ·", len(perfiles), "ejes con márgenes variables")


if __name__ == "__main__":
    main()
