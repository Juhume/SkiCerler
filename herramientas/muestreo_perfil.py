"""Muestreo del MDT de 50 cm para las fichas de pista, sin editar el raster."""

from math import hypot

import numpy as np
from rasterio.windows import Window
from scipy.ndimage import label, map_coordinates


def bajo_cable(x, z, remontes):
    """Distancia en planta a los dos ramales, con margen de una diagonal de celda."""
    for lift in remontes:
        if lift["kind"] != "chair_lift":
            continue
        nodes = lift["nodes"]
        for a, b in zip(nodes, nodes[1:]):
            dx, dz = b[0] - a[0], b[1] - a[1]
            u, v = x - a[0], z - a[1]
            dot = u * dx + v * dz
            norm = dx * dx + dz * dz
            if norm and 0 <= dot <= norm:
                offset = abs(u * dz - v * dx) / hypot(dx, dz)
                if abs(offset - lift["radius"]) <= 0.75:
                    return True
    return False


def aislado(patch, base):
    # La mancha superior a la mediana + 1 m debe quedar dentro del cuadro
    # de 2 × 2 m y ocupar como máximo nueve celdas. Se conservan crestas
    # continuas, incluidas las diagonales que sólo se tocan por una esquina.
    groups, _ = label(patch > base + 1, structure=np.ones((3, 3)))
    blob = groups == groups[4, 4]
    return np.count_nonzero(blob) <= 9 and np.max(np.abs(np.array(np.nonzero(blob)) - 4)) <= 2


def muestrear_perfil(mdt, x, z, remontes):
    """Interpolar un recorrido preservando el registro de los centros de píxel."""
    u, v = (x + 3999.75) * 2, (z + 3249.75) * 2
    # Una ventana por polilínea y cuatro celdas de margen para la mediana.
    left, top = int(u.min()) - 4, int(v.min()) - 4
    right, bottom = int(u.max()) + 6, int(v.max()) + 6
    if left < 0 or top < 0 or right > mdt.width or bottom > mdt.height:
        raise ValueError("Falta margen para calcular el perfil en el MDT")
    h = mdt.read(1, window=Window(left, top, right - left, bottom - top))
    u, v = u - left, v - top

    # Sólo comprobar los cuatro nodos que intervienen en cada interpolación.
    # Tomar todas las vecindades antes de modificar la copia local.
    i, j = u.astype(int), v.astype(int)
    cols, rows = np.unique(
        [np.r_[i, i + 1, i, i + 1], np.r_[j, j, j + 1, j + 1]], axis=1
    )
    span = np.arange(-4, 5)
    patches = h[rows[:, None, None] + span[:, None], cols[:, None, None] + span]
    medians = np.median(patches, axis=(1, 2))
    for k in np.flatnonzero(h[rows, cols] - medians > 2):
        east = (left + cols[k]) / 2 - 3999.75
        south = (top + rows[k]) / 2 - 3249.75
        if bajo_cable(east, south, remontes) and aislado(patches[k], medians[k]):
            h[rows[k], cols[k]] = medians[k]
    return map_coordinates(h, [v, u], order=1)
