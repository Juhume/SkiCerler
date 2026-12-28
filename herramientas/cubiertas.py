"""Faldones y muros entre cubiertas de las tres bases de Cerler.

Derivado de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es y de huellas
© colaboradores de OpenStreetMap, ODbL 1.0. Coordenadas en metros desde
el comienzo del lado más largo, con la segunda coordenada hacia el interior.
Las semillas proceden de grupos de retornos coplanarios del vuelo. Los
límites entre naves se interpretan a partir de sus cambios de altura.
"""

from collections import defaultdict
from itertools import pairwise

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize


def molino(x, z, h):
    # Dos alas de diferente altura a ambos lados de la cafetería.
    if x < 8.12:
        return min(h["E"], h["B"])
    if x < 14.19:
        return max(h["N"], min(h["L"], h["B"]))
    if x < 19.16 and 5.46 <= z < 17.37:
        return min(h["H"], h["I"])
    if x < 18.46:
        return max(h["K"], h["J"], h["N"]) if z < 5.46 else max(h["B"], h["F"])
    if x < 30.23:
        if 5.46 <= z < 17.37:
            return h["A"]
        return min(h["A"], h["F"])
    if x < 35.82 or z >= 19.36:
        if z < 5.46:
            return max(h["M"], h["D"], h["N"])
        if z >= 11.39:
            return max(h["A"], h["G"], h["P"])
        return h["D"]
    return max(h["P"], min(h["C"], h["G"]))


def ampriu(x, z, h):
    if x < 11.93:
        return h["B"]
    if x >= 30.69:
        if 2.12 <= z < 13.82:
            return h["A"]
        return min(h["A"], h["E"])
    middle = min(h["D"], max(h["C"], h["F"]))
    return max(middle, h["E"]) if x >= 25.63 else middle


def cafeteria(x, z, h):
    if x < 16.41 and z < 4.64:
        return h["F"] if x < 11.62 else h["G"]
    if x > 16.41:
        return min(h["B"], h["C"])
    return max(h["A"], min(h["D"], h["E"]))


def cota(x, z, h):
    if z >= 20.48 and x < 15.58 + 0.29 * z:
        return h["F"]
    if x < 19.65:
        return max(h["D"], h["C"])
    return min(h["A"], max(h["B"], h["E"]))


# Cada semilla es (pendiente longitudinal, pendiente transversal, ordenada).
# Los pares de letras definen cumbreras o limahoyas. El resto de cortes son
# paredes entre dos naves o cambios de dirección del alero.
PLANOS = {
    98602084: (
        molino,
        {
            "A": (-0.501, 0.002, 20.797),
            "B": (0.009, -0.477, 11.563),
            "C": (0.005, 0.495, -0.643),
            "D": (0.033, 0.491, 0.355),
            "E": (0, 0.49, 3.114),
            "F": (0.487, -0.008, -3.53),
            "G": (-0.013, -0.488, 12.73),
            "H": (-0.002, 0.498, 5.011),
            "I": (-0.01, -0.511, 16.51),
            "J": (0.018, 0.471, 1.147),
            "K": (0.488, -0.007, -5.131),
            "L": (0.008, 0.492, 0.605),
            "M": (-0.477, 0.015, 18.447),
        },
        [
            "EB",
            "LB",
            "HI",
            "KJ",
            "FA",
            "MD",
            "AG",
            "CG",
            "LN",
            "KN",
            "JN",
            "MN",
            "DN",
            "BF",
            "PA",
            "PG",
            "PC",
        ],
        [8.12, 14.19, 18.46, 19.16, 30.23, 35.82],
        [5.46, 11.39, 17.37, 19.36],
        [],
    ),
    98601333: (
        ampriu,
        {
            "A": (-0.403, -0.001, 22.662),
            "B": (0.418, -0.002, 2.207),
            "C": (-0.002, -0.384, 8.96),
            "D": (0.005, 0.409, 2.476),
            "E": (0.423, 0, -7.722),
            "F": (-0.002, -0.287, 7.598),
        },
        ["AE", "DC", "CF", "DF", "DE", "CE", "FE"],
        [11.93, 25.63, 30.69],
        [2.12, 13.82],
        [],
    ),
    98601334: (
        cafeteria,
        {
            "A": (-0.28, -0.273, 10.823),
            "B": (0.422, -0.001, -5.186),
            "C": (-0.423, 0.007, 15.195),
            "D": (0.262, -0.268, 7.223),
            "E": (-0.26, 0.276, 3.364),
            "F": (-0.001, 0.014, -2.21),
            "G": (0.179, -0.005, -2.839),
        },
        ["BC", "AD", "AE", "DE"],
        [11.62, 16.41],
        [4.64],
        [],
    ),
    574819600: (
        cota,
        {
            "A": (-0.25, 0.072, 14.681),
            "B": (0.308, -0.095, -1.371),
            "C": (-0.009, -0.134, 6.479),
            "D": (-0.282, 0.002, 8.132),
            "E": (0.16, -0.172, 3.267),
            "F": (0.293, -0.086, -2.615),
        },
        ["DC", "AB", "AE", "BE"],
        [19.65],
        [20.48],
        [(1, -0.29, -15.58)],
    ),
}


def local_frame(loop):
    edges = np.roll(loop, -1, axis=0) - loop
    i = int(np.argmax(np.sum(edges * edges, axis=1)))
    start = loop[i]
    u = edges[i] / np.linalg.norm(edges[i])
    axes = np.array([u, [-u[1], u[0]]])
    if (loop.mean(axis=0) - start) @ axes[1] < 0:
        axes[1] *= -1
    return start, axes


def boundary(a, b, c):
    direction = np.array([a, b])
    norm = np.linalg.norm(direction)
    if norm < 1e-5:
        return None
    center = -c * direction / (norm * norm)
    along = 150 * np.array([b, -a]) / norm
    return LineString([center - along, center + along])


def fit_planes(points, height, seeds):
    design = np.column_stack([points, np.ones(len(points))])
    slopes = {}
    for name, seed in seeds.items():
        guess = np.array(seed)
        for width in (0.115, 0.085, 0.065):
            selected = np.abs(design @ guess - height) < width
            if selected.sum() < 16:
                raise ValueError(f"Faltan retornos de cubierta en {name}")
            guess = np.linalg.lstsq(design[selected], height[selected], rcond=None)[0]
        if np.linalg.norm(guess[:2] - seed[:2]) > 0.12:
            raise ValueError(f"Cambio de pendiente en {name}")
        slopes[name] = guess
    return slopes


def roof(identity, loop, samples, height, eave):
    choose, seeds, pairs, xs, zs, extra = PLANOS[identity]
    start, axes = local_frame(loop)
    local_loop = (loop - start) @ axes.T
    if identity == 98601334:
        # La huella envolvente incluye parte de la explanada. Bajo la
        # esquina acristalada se midió terreno de clase 2 hasta los 6,3 m,
        # y un pequeño retranqueo delante del muro de la terraza baja.
        front = local_loop[6] * (4.64 / local_loop[6, 1])
        local_loop = np.vstack(
            [
                local_loop[:7],
                front,
                [6.32, 4.64],
                [6.32, 2.98],
                [10.23, 2.98],
                [10.23, 0.0],
            ]
        )
    footprint = Polygon(local_loop)
    local = (samples - start) @ axes.T
    fitted = fit_planes(local, height, seeds)
    if identity == 98602084:
        # Aleros con pocos ecos en el frente y en el talud posterior.
        # Una cota mínima evita prolongar un faldón bajo la ladera.
        fitted.update(N=np.array([0, 0, 2.52]), P=np.array([0, 0.192, 0.041]))
    # Partir la planta por todas las intersecciones analíticas para que
    # ambos faldones compartan cada vértice de cumbrera.
    cuts = [fitted[a] - fitted[b] for a, b in pairs]
    cuts.extend((1, 0, -v) for v in xs)
    cuts.extend((0, 1, -v) for v in zs)
    cuts.extend(extra)
    network = [footprint.exterior]
    for cut in cuts:
        edge = boundary(*cut)
        if edge is not None and edge.intersects(footprint):
            network.append(edge)
    regions = defaultdict(list)
    for poly in polygonize(shapely.union_all(network)):
        witness = poly.representative_point()
        if not footprint.covers(witness) or poly.area < 1e-8:
            continue
        x, z = witness.coords[0]
        values = {k: (plane @ [x, z, 1], k) for k, plane in fitted.items()}
        _, key = choose(x, z, values)
        regions[key].append(poly)

    facets = []
    surfaces = {}
    for key, areas in regions.items():
        # Retirar las divisiones auxiliares que atraviesan un solo plano.
        polygon = shapely.union_all(areas).simplify(0.0001)
        surfaces[key] = polygon
        for tri in shapely.constrained_delaunay_triangles(polygon).geoms:
            if tri.area < 1e-7:
                continue
            uv = np.asarray(tri.exterior.coords[:3])
            coords = uv @ axes + start
            alt = uv @ fitted[key][:2] + fitted[key][2]
            facets.append(np.column_stack([coords[:, 0], (alt - eave), coords[:, 1]]))
    if abs(sum(s.area for s in surfaces.values()) - footprint.area) > 0.001:
        raise ValueError(f"Hay huecos en la cubierta de {identity}")

    # Conservar los saltos de altura entre las alas. Las superficies se
    # cierran con mampostería vertical, incluso cuando el salto termina
    # en punta al encontrarse con el siguiente faldón.
    walls = []
    for i, (a, p) in enumerate(surfaces.items()):
        for b, q in list(surfaces.items())[:i]:
            border = shapely.shared_paths(p.boundary, q.boundary)
            for chain in shapely.get_parts(border):
                for seg in shapely.get_parts(chain):
                    line = np.asarray(seg.coords)
                    for left, right in pairwise(line):
                        uv = np.array([left, right])
                        alt = (
                            np.column_stack([uv, np.ones(2)])
                            @ np.array([fitted[a], fitted[b]]).T
                        )
                        diff = alt[:, 0] - alt[:, 1]
                        if np.max(np.abs(diff)) < 0.009:
                            continue
                        # Si los dos faldones intercambian posiciones, sus
                        # muros son dos triángulos unidos por el vértice.
                        if diff[0] * diff[1] < -1e-10:
                            t = diff[0] / (diff[0] - diff[1])
                            if 0.001 < t < 0.999:
                                uv = np.insert(
                                    uv, 1, uv[0] + t * (uv[1] - uv[0]), axis=0
                                )
                                alt = np.insert(
                                    alt, 1, alt[0] + t * (alt[1] - alt[0]), axis=0
                                )
                        rows = np.column_stack(
                            [uv @ axes + start, np.sort(alt - eave, axis=1)]
                        )
                        walls.extend(pairwise(rows))
    return (
        np.asarray(facets).round(3).tolist(),
        np.asarray(walls).round(3).tolist(),
        (local_loop @ axes + start).round(3).tolist(),
    )
