"""Trayectoria solar en la misma cuadrícula ETRS89 que los nodos del juego.

Aproximación NOAA GML, https://gml.noaa.gov/grad/solcalc/solareqns.PDF
Día invernal de referencia, análogo a CET. No hay un reloj meteorológico.
"""

from datetime import datetime
from math import asin, atan2, cos, degrees, pi, radians, sin

from comun import E, N
from pyproj import Proj

projection = Proj("epsg:25831")
lon, lat = projection(E, N, inverse=True)
convergence = projection.get_factors(lon, lat).meridian_convergence


def position(hour):
    instant = datetime.strptime("2026-03-10 " + hour, "%Y-%m-%d %H:%M")
    day = instant.timetuple().tm_yday
    time = instant.hour + instant.minute / 60
    gamma = 2 * pi / 365 * (day - 1 + (time - 12) / 24)
    eq = 229.18 * (
        0.000075
        + 0.001868 * cos(gamma)
        - 0.032077 * sin(gamma)
        - 0.014615 * cos(2 * gamma)
        - 0.040849 * sin(2 * gamma)
    )
    dec = (
        0.006918
        - 0.399912 * cos(gamma)
        + 0.070257 * sin(gamma)
        - 0.006758 * cos(2 * gamma)
        + 0.000907 * sin(2 * gamma)
        - 0.002697 * cos(3 * gamma)
        + 0.00148 * sin(3 * gamma)
    )
    phi = radians(lat)
    ha = radians((time * 60 + eq + lon * 4 - 60) / 4 - 180)
    east = -cos(dec) * sin(ha)
    north = cos(phi) * sin(dec) - sin(phi) * cos(dec) * cos(ha)
    up = sin(phi) * sin(dec) + cos(phi) * cos(dec) * cos(ha)
    azimuth = atan2(east, north) % (2 * pi)
    az = azimuth - radians(convergence)
    elevation = asin(up)
    sun = (cos(elevation) * sin(az), up, -cos(elevation) * cos(az))
    return {
        "hour": hour,
        "azimuth": round(degrees(azimuth), 2),
        "elevation": round(degrees(elevation), 2),
        "sun": [round(v, 8) for v in sun],
    }


def lights():
    return [position(h) for h in ("09:40", "14:00", "17:25")]


if __name__ == "__main__":
    print(lon, lat, convergence)
    print(*lights(), sep="\n")
