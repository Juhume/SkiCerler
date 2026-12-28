"""Alturas observadas cerca de las huellas OSM y del eje de los telesillas.

Mantiene por separado las observaciones y el modelo final. Se pueden
regenerar las estructuras sin la nube original, a partir de este resumen.
"""

from __future__ import annotations

import argparse
import itertools
import json
import math
from pathlib import Path

import numpy as np
import rasterio as rio
import shapely
from comun import CORE, DATA
from cubiertas import PLANOS
from cubiertas import roof as complex_roof
from estacion import Sampler
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from shapely.geometry import Polygon


def points(folder):
    all_pts = []
    for f in sorted(folder.glob("*.npz")):
        with np.load(f) as q:
            v = q["near"].astype(float)
            v[:, :3] *= 0.001
            v[:, :2] += q["origin"]
            all_pts.append(v)
    return np.concatenate(all_pts)


def frame(p, l):
    nodes = np.asarray(l["nodes"])
    a, b = nodes[0, :2], nodes[-1, :2]
    base = np.linalg.norm(b - a)
    v = (b - a) / base
    q = np.array([-v[1], v[0]])
    t = (p[:, :2] - a) @ v
    s = (p[:, :2] - a) @ q
    inside = (t >= -10) & (t <= base + 10) & (abs(s) < 10)
    return (
        nodes,
        (nodes[:, :2] - a) @ v,
        t[inside],
        s[inside],
        p[inside, 2],
        p[inside, 3],
    )


def alignment(details):
    """Correlación entre los dos haces de retornos longitudinales.

    El eje de referencia es la cuerda entre extremos. Se permite una pequeña
    diferencia angular entre las coordenadas del mapa y el corredor aéreo.
    """
    pts, posts, t, s, y, cls = details
    gap = np.searchsorted(posts, t)
    far = np.minimum(
        abs(posts[np.maximum(0, gap - 1)] - t),
        abs(posts[np.minimum(gap, len(posts) - 1)] - t),
    )
    ref = np.interp(t, posts, pts[:, 2])
    eligible = (
        (far > 6)
        & (cls != 6)
        & (abs(s) < 8)
        & (abs(y - ref) < 8)
        & (t > 18)
        & (t < posts[-1] - 18)
    )
    # Representar sólo una vez cada celda de 1 m longitudinal por 10 cm
    # lateral, para que las sillas y el arbolado no dominen el ajuste.
    hit = np.unique(
        np.round(np.array([t[eligible], s[eligible] * 10])).astype(int), axis=1
    )
    if hit.shape[1] < 85:
        return None
    ht, hs = hit[0] / posts[-1] - 0.5, hit[1] * 0.1
    best = 0
    shift = None
    for drift in np.arange(-5, 5.01, 0.1):
        ids = np.clip(np.rint(110 + 10 * (hs - drift * ht)).astype(int), 0, 219)
        shape = ndi.gaussian_filter1d(
            np.bincount(ids, minlength=220).astype(float), 1.25
        )
        for k in range(43, 68):
            a, b = shape[:-k], shape[k:]
            score = np.minimum(a, b) * 0.77 + 0.23 * (a + b) * 0.5
            i = np.argmax(score)
            if score[i] > best:
                best = score[i]
                shift = np.array([(i + k / 2 - 110) * 0.1, drift, k * 0.05])
    c, d, r = shift
    # Un segundo cálculo usa los retornos a menos de 14 cm de cada traza.
    for step in [0.25, 0.14, 0.12]:
        f = t / posts[-1] - 0.5
        residual = s - c - d * f
        select = eligible & (abs(abs(residual) - r) < step)
        rows = np.column_stack(
            [np.ones(select.sum()), f[select], np.sign(residual[select])]
        )
        if len(rows) < 40:
            return None
        fit = np.linalg.lstsq(rows, s[select], rcond=None)[0]
        if abs(fit[0] - c) < 0.2 and abs(fit[1] - d) < 0.3:
            c, d, r = fit
    coverage = len(np.unique((t[select] // 10).astype(int))) * 10 / posts[-1]
    if coverage < 0.19 or abs(c) > 0.53 + 4 or not 2.08 <= r <= 3.49:
        return None
    return c, d, r, coverage


# Distancias longitudinales en metros desde el eje inferior OSM, hacia
# arriba. Son ventanas de inspección de la nube en las que hay un travesaño
# completo sin nodo de pilona. Una silla suelta no cuenta como apoyo.
# Las elecciones se comprueban de nuevo cada vez que se procesa el vuelo.
POSSIBLE = {
    "Cogulla": [794.4],
    "El Molino": [21, 479, 1789, 2190],
    "Basibé": [24, 42],
    "Gallinero": [29.6, 366.6],
    "Castanesa": [968, 1144.7],
    "Batisielles": [25.0],
}


def traced_supports(line, data, lat, r):
    nodes, posts, t, _s, y, cls = data
    a, b = nodes[0, :2], nodes[-1, :2]
    axis = (b - a) / posts[-1]
    station = (posts == 0) | (posts == posts[-1])
    retain = station | (nodes[:, 3] > 0)
    # El vuelo no cubre bien el cable en los dos vanos altos de Gallinero.
    if line["name"] == "Gallinero":
        retain |= (posts > 595) & (posts < 935)
    # La cabeza doble de Castanesa se resuelve en dos fustes. Los dos
    # primeros puntos OSM de la cabeza están a menos de tres metros y
    # corresponden al mismo fuste. Se conserva el registro de los dos.
    tied = []
    if line["name"] == "Castanesa":
        for k in np.flatnonzero(np.diff(posts) < 3) + 1:
            tied.append(nodes[k, :2].tolist())
            retain[k] = False
    layout = list(nodes[retain])
    extras = []
    for ref in POSSIBLE.get(line["name"], []):
        middle = np.interp(ref, posts, nodes[:, 2])
        local = (
            (abs(t - ref) < 2.53)
            & (abs(lat) < r + 1)
            & (abs(y - middle) < 26)
            & (cls != 6)
        )
        top = np.percentile(y[local], 96)
        high = local & (y > top - 3.18)
        center = high & (abs(lat) < 0.89)
        width = len(set(np.rint(lat[high] * 2).astype(int)))
        wings = [int((high & (lat * sign > 1.17)).sum()) for sign in (-1, 1)]
        if width < 7 or min(wings) < 2 or center.sum() < 2:
            raise ValueError(
                f"{line['name']} {ref} m. Sin travesaño claro (ancho {width}, brazos {wings}, centro {center.sum()})"
            )
        d = np.median(t[center])
        if min(np.abs(posts[nodes[:, 3] == 1] - d)) < 3.12:
            continue
        axis_xy = a + axis * d
        extras.append(
            {
                "at": round(float(d), 2),
                "count": int(high.sum()),
                "sides": wings,
                "sections": width,
            }
        )
        layout.append(np.array([*np.round(axis_xy, 2), top - 1.42, 0]))
    layout = np.array(sorted(layout, key=lambda v: (v[:2] - a) @ axis))
    stationing = (layout[:, :2] - a) @ axis
    return layout, stationing, extras, tied


def cable_spans(t, s, y, cls, r, posts, nodes, lead):
    """Flecha del cable a partir de retornos a ±15,5 cm de ambos ramales.
    Se descartan zonas de pinzas, vehículos y puntos de clase edificio. La
    confianza exige observaciones en al menos seis décimos del vano.
    """
    m = np.interp(t, posts, nodes[:, 2])
    eligible = (cls != 6) & (abs(abs(s) - r) < 0.155) & (abs(y - m) < 24)
    x, v = t[eligible], y[eligible]
    rng = np.random.default_rng(42)
    rows = []
    for k, (a, b) in enumerate(itertools.pairwise(posts)):
        if k == 0:
            a += min(lead, 0.67 * (b - a))
        if k == len(posts) - 2:
            b -= min(lead, 0.67 * (b - a))
        span = b - a
        ok = (x > a + 4.4) & (x < b - 4.4)
        if ok.sum() < 12 or span < 33:
            continue
        X, Y = x[ok], v[ok]
        u = (X - a) / span
        A = np.array([1 - u, u, -4 * (1 - u) * u]).T
        # RANSAC y refino robusto de una parábola común a los dos cables.
        R = rng.integers(len(Y), size=(204, 3))
        R = R[np.abs(np.linalg.det(A[R])) > 0.026]
        if len(R) < 10:
            continue
        models = np.linalg.solve(A[R], Y[R][:, :, None])[:, :, 0]
        models = models[(models[:, 2] > 0) & (models[:, 2] < span**2 * 0.0004 + 0.05)]
        if len(models) < 1:
            continue
        cost = abs(A @ models.T - Y[:, None])
        best = models[np.argmax((cost < 0.176).sum(0))]
        for level in (0.38, 0.27, 0.198):
            hit = abs(A @ best - Y) < level
            if hit.sum() > 8:
                best = np.linalg.lstsq(A[hit], Y[hit], rcond=None)[0]
        hit = abs(A @ best - Y) < 0.198
        if hit.sum() < 13 or hit.mean() < 0.58:
            continue
        coverage = len(np.unique((u[hit] * 10).astype(int)))
        rate = best[2] / span**2
        if coverage < 6 or not 0.000028 <= rate < 0.000235:
            continue
        # Registrar las observaciones centrales a intervalos. Se podrá
        # comparar el ajuste restringido por el relieve con el vuelo original.
        marks = []
        for start in range(10):
            inside = hit & (u >= start / 10) & (u < (start + 1) / 10)
            if np.any(inside):
                marks.append(
                    [
                        round(float(np.median(u[inside])), 5),
                        round(float(np.median(Y[inside])), 2),
                    ]
                )
        rows.append(
            {
                "span": k,
                "factor": round(float(rate), 9),
                "touch": np.round(best[:2], 3).tolist(),
                "sag": round(float(best[2]), 3),
                "count": int(hit.sum()),
                "coverage": coverage,
                "reference": marks,
            }
        )
    return rows


def tower_data(p, line, verbose=False):
    data = frame(p, line)
    fit = alignment(data)
    if fit is None:
        return
    c, d, r, coverage = fit
    nodes, posts, t, s, y, cls = data
    mids = c + d * (t / posts[-1] - 0.5)
    lat = s - mids
    nodes, posts, extras, tied = traced_supports(line, data, lat, r)
    spans = cable_spans(t, lat, y, cls, r, posts, nodes, line["lead"])
    result = []
    print(
        line["name"],
        "ramales",
        round(2 * r, 2),
        "m, traza longitudinal",
        round(coverage, 2),
        flush=True,
    )
    for i, (_, _, target, mapped) in enumerate(nodes):
        if not i or i == len(posts) - 1:
            continue
        pos = posts[i]
        # El punto de tiro sólo se acepta cuando hay señal a ambos lados.
        left = max(-6.48, (posts[i - 1] - pos) * 0.496)
        right = min(6.48, (posts[i + 1] - pos) * 0.496)
        a = t - pos
        ok = (
            (a > left)
            & (a < right)
            & (abs(lat) < r + 1.246)
            & (y > target - 20)
            & (y < target + 11)
            & (cls != 6)
        )
        center = ok & (abs(lat) < 1.02)
        if ok.sum() < 26 or center.sum() < 3:
            continue
        # Buscar una columna vertical y una viga transversal en un intervalo
        # longitudinal de metro y medio. Apenas se muestrean los postes finos.
        samples = np.arange(left, right, 0.214)
        kernel = abs(a[ok, None] - samples[None, :]) < 0.763
        ax = lat[ok]
        centre_count = kernel[abs(ax) < 1.03].sum(axis=0)
        beam = np.minimum(kernel[ax < -1.14].sum(axis=0), kernel[ax > 1.14].sum(axis=0))
        centre = np.argmax(
            np.minimum(centre_count, 14)
            + np.minimum(beam, 14) * 0.92
            - 0.29 * abs(samples)
        )
        x = samples[centre]
        if centre_count[centre] < 3 or beam[centre] < 2:
            continue
        crest = ok & (abs(a - x) < 2.33)
        legs = ok & (abs(a - x) < 1.03) & (abs(lat) < 0.89)
        u = y[legs]
        if len(u) < 3:
            continue
        h = np.percentile(y[crest], 96)
        if h - np.min(u) < 2.89:
            continue
        shoulder = crest & (abs(abs(lat) - r) < 0.457) & (y < h + 0.541) & (y > h - 3.1)
        sides = [y[shoulder & (lat * sign > 0)] for sign in (-1, 1)]
        if min(map(len, sides)) < 2:
            continue
        wheels = np.array([np.percentile(k, 56) for k in sides])
        if abs(wheels[0] - wheels[1]) > 1.23:
            continue
        # Restituir la cota del contacto. El percentil alto en la zona del
        # yugo suele incluir la barandilla de mantenimiento.
        contact = 0.61 * np.mean(wheels) + 0.39 * (h - 1.11)
        slope = 0.5 * (
            (nodes[i + 1, 2] - target) / (posts[i + 1] - pos)
            + (target - nodes[i - 1, 2]) / (pos - posts[i - 1])
        )
        local = contact - np.clip(x * slope, -1.47, 1.47)
        if abs(local - target) > 7.51:
            continue
        item = {
            "i": i,
            "count": int(crest.sum()),
            "top": round(float(h), 2),
            "at": round(float(x), 2),
            "height": round(float(local), 2),
        }
        if verbose:
            print(
                i,
                item["count"],
                round(float(h - target), 1),
                round(float(h - np.mean(wheels)), 1),
                item["at"],
                round(float(local - target), 1),
            )
        result.append(item)
    layout = nodes[:, [0, 1, 3]].tolist()
    return {
        "name": line["name"],
        "layout": layout,
        "extra": extras,
        "tied": tied,
        "spans": spans,
        "tracks": round(float(r * 2), 3),
        "coverage": round(float(coverage), 3),
        "center": round(float(c), 3),
        "drift": round(float(d), 3),
        "observations": result,
    }


def roof_planes(xz, z, identity):
    """Plano o doble vertiente cuando los dos planos tienen respaldo suficiente."""
    gen = np.random.default_rng(identity)
    keep = np.ones(len(z), bool)
    basis = np.column_stack([xz, np.ones(len(xz))])
    planes = []
    for _ in range(2):
        sel = basis[keep]
        y = z[keep]
        if len(y) < max(12, 0.071 * len(z)):
            break
        best = 0
        plane = None
        for indices in gen.integers(len(y), size=(192, 3)):
            matrix = sel[indices]
            if abs(np.linalg.det(matrix)) < 0.32:
                continue
            coefs = np.linalg.solve(matrix, y[indices])
            if np.linalg.norm(coefs[:2]) > 1.3:
                continue
            good = np.abs(sel @ coefs - y) < 0.135
            score = good.sum()
            if score > best:
                best = score
                plane = coefs
        if plane is None or best < 0.124 * len(z):
            break
        for error in (0.256, 0.183, 0.141):
            subset = abs(sel @ plane - y) < error
            if subset.sum() < 6:
                break
            plane = np.linalg.lstsq(sel[subset], y[subset], rcond=None)[0]
        planes.append(plane)
        keep &= abs(basis @ plane - z) > 0.214
    if not planes:
        return None
    if np.mean(abs(basis @ planes[0] - z) < 0.27) > 0.84:
        return np.array(planes[:1])
    if len(planes) > 1:
        est = np.minimum(basis @ planes[0], basis @ planes[1])
        if np.mean(abs(est - z) < 0.31) > 0.769:
            return np.array(planes)
    return None


def patches(poly, planes):
    if len(planes) == 1:
        return [poly]
    diff = planes[0] - planes[1]
    normal = diff[:2]
    length = np.linalg.norm(normal)
    if length < 0.022:
        return [poly]
    normal /= length
    center = -diff[2] * normal / length
    tangent = np.array([-normal[1], normal[0]])
    result = []
    for sign in (-1, 1):
        half = Polygon(
            [
                center + tangent * u + normal * sign * v
                for (u, v) in ((-200, 0), (200, 0), (200, 200), (-200, 200))
            ]
        )
        result.append(poly.intersection(half))
    return result


def roof_data(p, house, sample):
    """Ajustar el tejado sólo si las devoluciones de clase 6 cubren la planta."""
    center = np.array(house["center"])
    loop = np.array(house["base"])
    poly = Polygon(loop)
    inset = poly.buffer(-0.215)
    r = np.max(np.abs(loop), axis=0) + 0.41
    subset = p[
        (abs(p[:, 0] - center[0]) < r[0])
        & (abs(p[:, 1] - center[1]) < r[1])
        & (p[:, 3] == 6)
    ]
    q = subset[:, :2] - center
    good = shapely.contains_xy(inset, q[:, 0], q[:, 1])
    q = q[good]
    if len(q) < max(24, inset.area * 1.16):
        return
    level = round(float(sample(center[None, :])[0]), 2)
    height = subset[good, 2] - level
    lo, hi = np.percentile(height, [4, 96])
    if not (2.281 < hi < 24 and lo > -0.25):
        return
    identity = house["id"]
    if identity in PLANOS:
        # Línea de cornisa de la fachada principal. Las alas escalonadas
        # también pueden tener cotas inferiores a esta altura de referencia.
        eave = {98602084: 2.70, 98601333: 2.59, 98601334: 2.40, 574819600: 3.34}[
            identity
        ]
        profile, steps, footprint = complex_roof(identity, loop, q, height, eave)
        return {
            "count": len(q),
            "method": "alas",
            "ground": level,
            "eave": eave,
            "roof": profile,
            "steps": steps,
            **({"outline": footprint} if identity == 98601334 else {}),
        }
    planes = roof_planes(q, height, house["id"])
    if planes is not None:
        # Se conserva la arista de intersección exacta de las dos aguas.
        areas = patches(poly, planes)
        polys = [
            np.array(tri.exterior.coords)[:3]
            for area in areas
            for tri in shapely.constrained_delaunay_triangles(area).geoms
        ]
        if not polys:
            return
        coords = np.array(polys)
        vals = np.min(coords @ planes[:, :2].T + planes[:, 2], axis=-1)
        if vals.min() < lo - 2.36 or vals.max() > hi + 2.39:
            planes = None
    if planes is None:
        # En cubiertas compuestas adaptar una retícula recortada a los aleros.
        # La altura se obtiene de las muestras próximas y se ignoran antenas.
        from scipy.spatial import Delaunay

        spacing = min(2.84, max(1.05, math.sqrt(poly.area / 252)))
        edge = np.asarray(poly.segmentize(spacing).exterior.coords)[:-1]
        x, z = np.mgrid[
            -r[0] + spacing / 2 : r[0] : spacing, -r[1] + spacing / 2 : r[1] : spacing
        ]
        grid = np.column_stack([x.ravel(), z.ravel()])
        grid = grid[shapely.contains_xy(poly.buffer(-spacing * 0.209), *grid.T)]
        sites = np.concatenate([edge, grid])
        candidates = sites[Delaunay(sites).simplices]
        polys = []
        for tri in candidates:
            shape = Polygon(tri)
            if poly.covers(shape):
                polys.append(tri)
            else:
                clipped = shape.intersection(poly)
                if clipped.area > 0.001:
                    polys.extend(
                        [
                            np.asarray(h.exterior.coords)[:3]
                            for h in shapely.constrained_delaunay_triangles(
                                clipped
                            ).geoms
                        ]
                    )
        if not polys:
            return
        coords = np.asarray(polys)
        # Los retornos de fachada (también clase 6) producían dientes
        # artificiales en los aleros. Al dividirse la muestra en dos cotas,
        # elegir la superficie superior sin llegar al máximo de la chimenea.
        ds, idx = cKDTree(q).query(coords, k=16)
        if np.mean(ds[:, :, 0] > 1.82) > 0.137:
            return
        samples = np.sort(height[idx], axis=2)
        upper = np.mean(samples[..., 10:13], axis=2)
        middle = np.mean(samples[..., 6:10], axis=2)
        spread = np.clip((upper - samples[..., 3] - 0.48) / 1.07, 0.0, 1.0)
        vals = np.clip(middle + spread * (upper - middle), lo - 0.327, hi + 0.522)
    # Las inclinaciones y la posición de las ventanas son estimaciones, cada
    # plano conserva la altura sobre el MDT en metros respecto al centro.
    eaves = max(
        2.399, min(float(vals.min()), float(lo)), float(np.percentile(vals, 12)) - 0.72
    )
    if not 2.31 < eaves < 16:
        return
    heights = np.maximum(0.0, vals - eaves)
    mesh = np.stack([coords[:, :, 0], heights, coords[:, :, 1]], axis=2)
    profile = mesh.round(3).tolist()
    return {
        "count": len(q),
        "method": "malla" if planes is None else "planos",
        "ground": level,
        "eave": round(eaves, 2),
        "roof": profile,
    }


def fit(folder, base, output):
    cloud = points(folder)
    roofs = {}
    lines = {}
    for l in base["lifts"]:
        # El vuelo es anterior al nuevo Sarrau. También se excluyen las cintas.
        if l["seats"] and l["name"] != "Sarrau":
            props = tower_data(cloud, l)
            if props:
                lines[str(l["id"])] = props
    with rio.open(CORE) as src:
        sample = Sampler(src)
        for house in base["houses"]:
            signal = roof_data(cloud, house, sample)
            if signal:
                roofs[str(house["id"])] = signal
    print(
        len(roofs),
        "cubiertas",
        sum(len(l["observations"]) for l in lines.values()),
        "cotas de apoyo estimadas",
    )
    data = {
        "credit": "Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es",
        "footprints": "© colaboradores de OpenStreetMap · ODbL 1.0",
        "lines": lines,
        "roofs": roofs,
    }
    output.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    opt = parser.parse_args()
    from estacion import simulate

    fit(opt.cache, simulate({}), DATA / "estructuras.json")


if __name__ == "__main__":
    main()
