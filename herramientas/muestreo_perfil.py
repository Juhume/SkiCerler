"""Muestreo del MDT de 50 cm para las fichas de pista, sin editar el raster."""

import numpy as np
from rasterio.windows import Window
from scipy.ndimage import map_coordinates
from depurar_nieve import MARGEN, depurar


def muestrear_perfil(mdt, x, z, remontes):
    """Interpolar con los mismos centros de píxel y filtros que la nieve."""
    u, v = (x + 3999.75) * 2, (z + 3249.75) * 2
    left, top = int(u.min()) - MARGEN, int(v.min()) - MARGEN
    right, bottom = int(u.max()) + MARGEN + 2, int(v.max()) + MARGEN + 2
    if left < 0 or top < 0 or right > mdt.width or bottom > mdt.height:
        raise ValueError("Falta margen para calcular el perfil en el MDT")
    h = mdt.read(1, window=Window(left, top, right - left, bottom - top))
    depurar(h, remontes, left * 0.5 - 3999.75, top * 0.5 - 3249.75)
    return map_coordinates(h, [v - top, u - left], order=1)
