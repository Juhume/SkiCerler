"""Genera geometría métrica a partir de las huellas OSM y del MDT del recorte."""

import argparse
import itertools
import json
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
import rasterio as rio
import shapely
from comun import CORE, DATA, OSM, E, N, dumps
from pyproj import Transformer
from scipy import ndimage as ndi
from scipy.optimize import LinearConstraint, minimize
from shapely.geometry import LineString, Point, Polygon

SOURCE = DATA / "Entorno_OSM.geojson"
TRACKS = json.loads((DATA / "referencias.json").read_text())["paths"]
LIFTS = {p["id"]: p for p in TRACKS if p["lift"]}
# Tipo de pinza, velocidad nominal (m/s) y capacidad teórica (personas/h).
# Fichas por instalación en https://www.skiresort.info/ski-resort/cerler/ski-lifts/
# Se usan para la animación, no son partes de explotación.
CHAIRS = {
    991503599: ("detachable", 5, 2400),  # Castanesa
    27153584: ("detachable", 5, 2800),  # Rincón del Cielo
    19138545: ("detachable", 5, 3000),  # Basibé
    19138503: ("detachable", 5, 2400),  # El Molino
    24307927: ("detachable", 5, 2400),  # Batisielles
    19200708: ("detachable", 4.2, 1900),  # Gallinero
    19138537: ("fixed", 2.3, 1613),  # Sarrau
    19138365: ("fixed", 2.3, 2070),  # Robellons
    19138392: ("fixed", 2.3, 2250),  # Cogulla
}
convert = Transformer.from_crs(4326, 25831, always_xy=True).transform


def to_scene(points):
    x, y = convert(*np.array(points).T)
    return np.column_stack([x - E, N - y]).round(2)


def extract(file):
    """Sólo geometría y etiquetas útiles de la consulta de Cerler, sin metadatos personales."""
    data = ElementTree.parse(file).getroot()
    nodes = {p.get("id"): p for p in data.iterfind("node")}

    def tags(t):
        return {i.get("k"): i.get("v") for i in t.iterfind("tag")}

    out = []
    for way in data.iterfind("way"):
        t = tags(way)
        osm_id = int(way.get("id"))
        lift = osm_id in LIFTS
        if not (lift or t.get("building")):
            continue
        nds = [nodes[v.get("ref")] for v in way.iterfind("nd")]
        coords = [[float(v.get("lon")), float(v.get("lat"))] for v in nds]
        props = {"osm_way": osm_id, "name": t.get("name", "")}
        if lift:
            props.update(
                aerialway=t["aerialway"],
                occupancy=int(t.get("aerialway:occupancy", 0)),
                pylons=[
                    i for i, v in enumerate(nds) if tags(v).get("aerialway") == "pylon"
                ],
            )
            geom = {"type": "LineString", "coordinates": coords}
        else:
            if t.get("aerialway") == "station" or osm_id == 1424637184:
                continue
            if len(coords) < 4 or coords[0] != coords[-1]:
                continue
            poly = Polygon(to_scene(coords))
            x, z = poly.centroid.coords[0]
            if abs(x) > 3950 or abs(z) > 3150 or poly.area < 12:
                continue
            props.update(building=t.get("building"), levels=t.get("building:levels"))
            geom = {"type": "Polygon", "coordinates": [coords]}
        out.append({"type": "Feature", "properties": props, "geometry": geom})
    source = {
        "type": "FeatureCollection",
        "attribution": OSM,
        "source": "https://api.openstreetmap.org/api/0.6/map?bbox=0.516,42.535,0.620,42.590",
        "date": "2026-12-27",
        "features": out,
    }
    SOURCE.write_text(dumps(source))


def buildings(features):
    houses = []
    for b in features:
        if b["geometry"]["type"] != "Polygon":
            continue
        t = b["properties"]
        ring = to_scene(b["geometry"]["coordinates"][0])
        poly = Polygon(ring).simplify(0.35)
        if not poly.is_valid or poly.area < 12:
            continue
        bounds = np.array(poly.minimum_rotated_rectangle.exterior.coords)
        uv = np.diff(bounds, axis=0)
        long = uv[np.argmax(np.linalg.norm(uv, axis=1))]
        long /= np.linalg.norm(long)
        across = np.array([-long[1], long[0]])
        center = bounds[:4].mean(axis=0)
        # Limitar el ancho del faldón de las grandes cubiertas.
        local = np.array(poly.exterior.coords)[:-1] - center
        d = local @ across
        roof_axis = np.ptp(d) / 2
        ridge = min(3.35, roof_axis * 0.44)
        triangles = []
        # Dos faldones de cubierta recortados por el contorno original.
        for side in (-1, 1):
            box = Polygon(
                [
                    center + long * u + side * across * v
                    for u, v in [(-200, 0), (200, 0), (200, 200), (-200, 200)]
                ]
            )
            clip = poly.intersection(box)
            for tri in shapely.constrained_delaunay_triangles(clip).geoms:
                pts = np.array(tri.exterior.coords)[:3] - center
                heights = ridge * (1 - np.abs(pts @ across) / roof_axis)
                triangles.append(
                    np.column_stack([pts[:, 0], heights, pts[:, 1]]).round(2).tolist()
                )
        n = t.get("levels")
        floors = (
            int(n)
            if n and n.isdigit()
            else 3
            if t["building"] == "apartments"
            else 2
            if poly.area > 350
            else 1
        )
        houses.append(
            {
                "id": t["osm_way"],
                "name": t["name"],
                "center": center.round(2).tolist(),
                "base": local.round(2).tolist(),
                "floors": min(5, max(1, floors)),
                "hut": t["building"] in ("roof", "service", "cowshed"),
                "porch": t["building"] == "roof",
                "roof": triangles,
            }
        )
    return houses


class Sampler:
    """Lectura puntual en el MDT original con caché de GDAL."""

    def __init__(self, src):
        self.src = src

    def __call__(self, p):
        p = np.asarray(p)
        w, h = self.src.width, self.src.height
        col = 2 * (p[:, 0] + 4000) - 0.5
        row = 2 * (p[:, 1] + 3250) - 0.5
        left, top = int(col.min()), int(row.min())
        right, bottom = int(col.max()) + 2, int(row.max()) + 2
        assert left >= 0 and top >= 0 and right <= w and bottom <= h
        dem = self.src.read(1, window=((top, bottom), (left, right)))
        return ndi.map_coordinates(dem, [row - top, col - left], order=1).astype(float)


def overview(sample, p, step=16):
    """Cota en los mismos triángulos de las mallas de 4 y 16 m."""
    uv = (p - 0.25) / step
    origin = np.floor(uv)
    u, v = (uv - origin).T
    pt = origin * step + 0.25
    scale = 32 if step == 4 else 4
    a, b, c, d = (
        np.round(sample(pt + off) * scale) / scale
        for off in ((0, 0), (step, 0), (0, step), (step, step))
    )
    return np.where(
        u + v <= 1,
        a * (1 - u - v) + b * u + c * v,
        d * (u + v - 1) + c * (1 - u) + b * (1 - v),
    )


def fit_towers(initial, lengths, checks, base, lead, laser, sag_rates):
    """Minimiza las correcciones y el quiebro entre vanos sujeto a gálibo.
    Cotas de ambos andenes fijas. Favorecer el entorno de la cota láser
    donde se identifica la pilona, dejando margen para el paso de la silla.
    """
    n = len(initial)
    free = np.arange(1, n - 1)
    run = lengths.copy()
    run[[0, -1]] -= np.minimum(lead, 0.67 * lengths[[0, -1]])
    rise = np.diff(np.eye(n), axis=0) / run[:, None]
    kink = np.diff(rise, axis=0)
    # Derivada de la flecha parabólica en los extremos del vano.
    slack = run * sag_rates
    curvature = 4 * (slack[1:] + slack[:-1])
    offset = kink @ base - curvature
    K = kink[:, free]
    limit = np.vstack([q[0] for q in checks])
    lower = np.concatenate([q[1] for q in checks]) - limit @ base
    keep = np.linalg.norm(limit[:, free], axis=1) > 1.0e-6
    constraints = [LinearConstraint(limit[keep][:, free], lower[keep], np.inf)]
    # Se permite un tramo levemente descendente a la entrada o salida.
    I = np.eye(n)[free]
    D = rise[:, free]
    d0 = rise @ base
    weight = np.ones(n)
    for obs in laser.get("observations", []):
        k = obs["i"]
        initial[k] = obs["height"]
        weight[k] = min(27.0, obs["count"] * 0.238)
    for endpoint in laser.get("spans", []):
        k = endpoint["span"]
        factor = min(32.0, endpoint["count"] * 0.47)
        for i, y in enumerate(endpoint["touch"], k):
            initial[i] = (initial[i] * weight[i] + y * factor) / (weight[i] + factor)
            weight[i] += factor
    weight = weight[free]
    ref = (initial - base)[free]

    def target(x):
        bend = K @ x + offset
        falling = np.minimum(0, D @ x + d0)
        value = (
            (weight * (x - ref)) @ (x - ref)
            + 185 * (bend @ bend)
            + 160 * (falling @ falling)
        )
        jac = weight * (x - ref) + 185 * K.T @ bend + 160 * D.T @ falling
        return value * 0.005, jac * 0.01

    res = minimize(
        target,
        np.zeros(len(free)),
        method="SLSQP",
        jac=True,
        constraints=constraints,
        options={"ftol": 1.0e-9, "maxiter": 240},
    )
    if not res.success:
        raise RuntimeError(res.message)
    solution = base + res.x @ I
    if np.max(np.concatenate([q[1] for q in checks]) - limit @ solution) > 0.01:
        raise ValueError("No se pudo garantizar el paso sobre el MDT")
    return solution


def to_lift(feat, sample, laser):
    t = feat["properties"]
    osm_id = t["osm_way"]
    p = to_scene(feat["geometry"]["coordinates"])
    assert np.array_equal(p, np.array(LIFTS[osm_id]["line"]))
    aerial = t["aerialway"]
    chair = aerial == "chair_lift"
    drive, speed, capacity = CHAIRS[osm_id] if chair else ("drag", 2.55, 0)
    fixed = drive == "fixed"
    belt = aerial == "magic_carpet"
    line = LineString(p)
    n = len(p) - 1
    stations = [0, *t["pylons"], n]
    levels = sample(p)
    # Posiciones originales de terminales y de pilonas etiquetadas. Se interpolan
    # apoyos en los arrastres sin nodos y en los vanos excepcionalmente largos.
    nodes = []
    for i, j in itertools.pairwise(stations):
        length = np.linalg.norm(p[j] - p[i])
        max_span = 171 if chair else 9 if belt else 61
        for k in range(int(np.ceil(length / max_span))):
            start = line.project(Point(p[i]))
            end = line.project(Point(p[j]))
            f = start + (end - start) * k / np.ceil(length / max_span)
            nodes.append(
                [
                    np.array(line.interpolate(f).coords[0]),
                    int(k == 0 and i in t["pylons"]),
                ]
            )
    nodes.append([p[-1], 0])
    if levels[-1] < levels[0]:
        nodes.reverse()
    if laser:
        nodes = [(np.array([x, z]), int(flag)) for x, z, flag in laser["layout"]]
    if osm_id == 19138537:
        # Sarrau se sustituyó en 2025. Se conservan las seis referencias
        # intermedias del mapa y se interpolan cuatro. La instalación tiene
        # 10 pilonas según el proyecto. Son hipótesis de emplazamiento.
        first, last = nodes[0][0], nodes[-1][0]
        along = (last - first) / np.linalg.norm(last - first)
        nodes = [nodes[0], *(v for v in nodes[1:-1] if v[1]), nodes[-1]]
        for x in (106.0, 349.0, 494.0, 583.0):
            nodes.append((first + along * x, 0))
        nodes.sort(key=lambda v: (v[0] - first) @ along)
    xy = np.array([v[0] for v in nodes])
    h = sample(xy)
    xy = xy.round(2)
    original = xy.copy()
    if osm_id == 19138537:
        # Prolongar el eje hasta el llano de la cota 2000 para aproximar
        # los 824 m de longitud inclinada y 327 m de desnivel de Doppelmayr.
        xy[0] = np.round(original[0] - 29.5 * along, 2)
        h = sample(xy)
    if laser:
        # Distancias longitudinales de OSM sobre el eje común ajustado
        # a los dos haces de retornos del vuelo. Guardar ambos trazados.
        start, end = original[0], original[-1]
        axis = end - start
        span = np.linalg.norm(axis)
        along = axis / span
        side = np.array([-along[1], along[0]])
        s = (original - start) @ along
        offset = laser["center"] + laser["drift"] * (s / span - 0.5)
        xy = np.round(start + s[:, None] * along + offset[:, None] * side, 2)
        h = sample(xy)
    if belt:
        return {
            "id": osm_id,
            "name": t["name"] or "Cinta",
            "kind": aerial,
            "seats": 0,
            "nodes": [[float(x), float(z), 0, 0] for x, z in xy],
        }
    widths = (2.76 if t["occupancy"] == 6 else 2.44) if chair else 1.08
    if laser:
        widths = laser["tracks"] * 0.5
    if osm_id == 19138537:
        widths = 2.40
    segment = np.diff(xy, axis=0)
    lengths = np.linalg.norm(segment, axis=1)
    # La altura final es un ajuste. Muestrear los dos ramales y su ancho
    # cada 33 cm para los telesillas y cada metro para los arrastres.
    absolute = h + np.full(len(h), 11.7 if chair else 5.18)
    absolute[[0, -1]] = h[[0, -1]] + (4.36 if fixed else 5.65 if chair else 4.65)
    if chair:
        # Comprobar el ancho de los asientos, no sólo el centro del cable.
        # Es importante en Sarrau, cuyas obras son posteriores al MDT.
        outer = widths + 0.2675 * t["occupancy"] + 0.16
        lateral, along = np.meshgrid(
            np.linspace(-outer, outer, 21), np.arange(-2, 4.6, 0.5)
        )
        for k, j in [(0, 1), (-1, -2)]:
            axis = (xy[j] - xy[k]) / np.linalg.norm(xy[j] - xy[k])
            across = np.array([-axis[1], axis[0]])
            ends = xy[k] + lateral.reshape(-1, 1) * across + along.reshape(-1, 1) * axis
            absolute[k] = max(
                absolute[k], sample(ends).max() + (3.48 if fixed else 4.43)
            )
    # Ramal horizontal hasta el borde de la máquina.
    exit_distance = (
        (
            3.98
            if fixed
            else 13.82
            if osm_id == 991503599
            else 12.35
            if osm_id == 19200708
            else 11.43
        )
        if chair
        else 0
    )
    if osm_id == 19138537:
        absolute[0] += 1.54
        absolute[-1] = absolute[0] + 327.0
    spans = laser.get("spans", [])
    default_rate = (
        np.median([s["factor"] for s in spans])
        if spans
        else 0.000145
        if chair
        else 0.00019
    )
    rates = np.full(len(lengths), default_rate)
    for s in spans:
        rates[s["span"]] = s["factor"]
    sag_values = []
    initial = absolute.copy()
    checks = []
    chain = np.r_[0, np.cumsum(lengths)]
    for i, (l, v) in enumerate(zip(lengths, segment)):
        t0 = np.linspace(0, 1, int(l * (3 if chair else 1)) + 2)
        pts = xy[i] + t0[:, None] * v
        perp = np.array([-v[1], v[0]]) * widths / l
        floor = np.maximum(sample(pts - perp), sample(pts + perp))
        if chair:
            edge = perp * (outer / widths)
            shoulder = np.maximum(sample(pts - edge), sample(pts + edge))
            floor = np.maximum(floor, shoulder - 0.19)
        lead = min(exit_distance, 0.67 * l)
        start = lead if i == 0 else 0
        stop = lead if i == len(segment) - 1 else 0
        span = l - start - stop
        r = np.clip((t0 * l - start) / span, 0, 1)
        sag_values.append(round(float(span**2 * rates[i]), 4))
        sag = 4 * r * (1 - r) * sag_values[-1]
        # Cerca de un vano con retornos suficientes, las cotas se
        # ajustan al vuelo y se mantiene un margen para el asiento.
        measured = any(abs(i - j["span"]) <= 1 for j in spans)
        gap = 5.94 if measured else 7.65 if chair else 4.51
        clear = np.full_like(t0, gap)
        station_clearance = 3.56 if fixed else 4.6 if chair else 3.86
        chainage = chain[i] + t0 * l
        slope = 0.075 if osm_id == 19138537 else 0.12
        clear = np.minimum(
            clear, station_clearance + slope * np.maximum(chainage - exit_distance, 0)
        )
        clear = np.minimum(
            clear,
            station_clearance
            + 0.12 * np.maximum(chain[-1] - chainage - exit_distance, 0),
        )
        if chair:
            A = np.zeros((len(r), len(h)))
            A[:, i] = 1 - r
            A[:, i + 1] = r
            # Una muestra muy alta puede quedar desplazada al interpolar
            # la malla de 4 m. Comprobar ambos lados y los extremos del asiento.
            band = np.array(
                [
                    j * (perp + q * (edge - perp))
                    for j in (-1, 1)
                    for q in (-1, -0.5, 0, 0.5, 1)
                ]
            )
            corridor = (pts[:, None, :] + band[None, :, :]).reshape(-1, 2)
            coarse = (
                np.maximum.reduce(
                    [
                        sample(corridor),
                        overview(sample, corridor, 4),
                        overview(sample, corridor, 16),
                    ]
                )
                .reshape(len(pts), -1)
                .max(axis=1)
            )
            coarse_gap = np.minimum(clear, 4.52 if fixed else 4.93)
            required = np.maximum(floor + clear - 0.006, coarse + coarse_gap)
            # La altura del andén ya incluye la plataforma de embarque.
            fixed_end = r == 0 if i == 0 else r == 1 if i == len(segment) - 1 else False
            required = np.where(fixed_end, floor + clear - 0.006, required)
            checks.append((A, required + sag))
        for _ in range(4):
            need = floor + clear + sag - np.interp(r, (0, 1), absolute[i : i + 2])
            k = np.argmax(need)
            if need[k] <= 0.005:
                break
            weights = np.array((1 - r[k], r[k]))
            ratio = weights.copy()
            if i == 0:
                ratio[0] *= 0.12
            if i == len(segment) - 1:
                ratio[1] *= 0.12
            absolute[i : i + 2] += ratio * (need[k] + 0.04) / (ratio @ weights)
    if chair:
        absolute = fit_towers(
            initial, lengths, checks, absolute, exit_distance, laser, rates
        )
        if not np.all(np.isfinite(absolute)) or np.max(absolute - h) > 38:
            raise ValueError(f"Alturas de apoyo fuera de rango en {t['name']}")
    nodes = [
        [float(x), float(z), round(cable, 2), q[1]]
        for (x, z), cable, q in zip(xy, absolute, nodes)
    ]
    print(t["name"], len(nodes), "alturas sobre MDT", np.round(absolute - h, 1))
    return {
        "id": osm_id,
        "name": LIFTS[osm_id]["name"].replace("Telesilla ", ""),
        "kind": aerial,
        "seats": t["occupancy"],
        "lead": exit_distance,
        "radius": widths,
        **(
            {
                "osm": original.tolist(),
                "matched": [p["i"] for p in laser.get("observations", [])],
                "tied": laser.get("tied", []),
                "sag": sag_values,
            }
            if chair
            else {}
        ),
        "drive": drive,
        "speed": speed,
        "capacity": capacity,
        "nodes": nodes,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--osm",
        type=Path,
        help="Extraer datos de la respuesta OSM XML del recorte de Cerler",
    )
    args = parser.parse_args()
    if args.osm:
        extract(args.osm)
    survey = json.loads((DATA / "estructuras.json").read_text())
    (DATA / "estacion.json").write_text(dumps(simulate(survey)))


def simulate(survey):
    features = json.loads(SOURCE.read_text())["features"]
    with rio.open(CORE) as src:
        sample = Sampler(src)
        lifts = [
            to_lift(
                f,
                sample,
                survey.get("lines", {}).get(str(f["properties"]["osm_way"]), {}),
            )
            for f in features
            if f["geometry"]["type"] == "LineString"
        ]
    houses = buildings(features)
    for house in houses:
        roof = survey.get("roofs", {}).get(str(house["id"]))
        if roof:
            house.update(roof=roof["roof"], ground=roof["ground"], eave=roof["eave"])
            if "outline" in roof:
                house["base"] = roof["outline"]
            if "steps" in roof:
                house["steps"] = roof["steps"]
            if not house["porch"]:
                house["floors"] = max(1, min(5, round(roof["eave"] / 3.05)))
    assert len(lifts) == 19 and sum(a["kind"] == "chair_lift" for a in lifts) == 9
    print(
        len(houses),
        "edificios",
        len(lifts),
        "remontes",
        sum(n[3] for l in lifts for n in l["nodes"])
        + sum(len(l.get("tied", [])) for l in lifts),
        "nodos OSM de apoyo",
    )
    return {"lifts": lifts, "houses": houses}


if __name__ == "__main__":
    main()
