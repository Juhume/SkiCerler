"""Rellanos que la pisanieves cubre en las contrarrelojes.

preparar_nieve conserva a propósito las rupturas de pendiente de toda la
estación. Solo en los tramos de RELLANOS se tiende una rampa de nieve sobre
un rellano que despide al esquiador. Se añade nieve y nunca se rebaja el
terreno. Los metros y desfases son los del eje de Course (fuentes/pista.js).

circuitos.py calcula cada relleno y lo guarda en datos/rellanos.json.
jornada.py suma ese mismo parche, así que las dos nieves coinciden.
"""

import base64
import zlib

import numpy as np
from preparar import compress
from scipy.ndimage import gaussian_filter, map_coordinates

RELLANOS = {
    # Pie de la primera pala de Quebrantahuesos. Un corte de camino, que no
    # figura en OSM, deja un rellano casi llano de 4-5 m algo sesgado entre
    # la pala de 35-39° y una caída de 25-30°. Recto en recogido despegaba a
    # 108 km/h y volaba 36 m; con freno, 15 m.
    49343132: {"llano": (278, 298), "tramo": (255, 325), "ancho": 44},
}
PASO = 0.5  # metros entre muestras de cada sección
LLANO = 12  # grados por debajo de los cuales un tramo cuenta como rellano
HOLGURA = 0.02  # la cuerda puede quedar 2 cm bajo el terreno
SUAVE = (2.0, 1.2)  # suavizado de lado a lado y a lo largo, en metros
BORDE = 14  # metros en los que el relleno se apaga hacia los lados
ESCALA = 64  # como la nieve: 1/64 m


def eje(linea):
    """Nodos cada ~2 m del eje redondeado, igual que Course."""
    way = np.asarray(linea, float)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(way, axis=0).T))]
    n = int(np.ceil(s[-1] / 2))
    paso = s[-1] / n

    def punto(v):
        j = np.clip(np.searchsorted(s, v, side="left") - 1, 0, len(s) - 2)
        t = (v - s[j]) / (s[j + 1] - s[j])
        return way[j] + (way[j + 1] - way[j]) * t[:, None]

    d = np.arange(n + 1) * paso
    nodos = sum((11 - abs(k)) / 121 * punto(d + 2 * k) for k in range(-10, 11))
    i = np.arange(n + 1)
    a, b = nodos[np.maximum(0, i - 2)], nodos[np.minimum(n, i + 2)]
    rumbo = np.arctan2(b[:, 0] - a[:, 0], a[:, 1] - b[:, 1])
    return nodos, rumbo, paso


def sobre(e, d, o):
    """Punto a `d` metros del eje y `o` a su derecha, y su rumbo, como Course.at."""
    nodos, rumbo, paso = e
    n = len(nodos) - 1
    f = np.clip(d, 0, n * paso) / paso
    i = np.minimum(n - 1, f.astype(int))
    t = f - i
    giro = rumbo[i + 1] - rumbo[i]
    y = rumbo[i] + np.arctan2(np.sin(giro), np.cos(giro)) * t
    x = nodos[i, 0] + (nodos[i + 1, 0] - nodos[i, 0]) * t + np.cos(y) * o
    z = nodos[i, 1] + (nodos[i + 1, 1] - nodos[i, 1]) * t + np.sin(y) * o
    return x, z, y


def situar(e, x, z, desde, hasta):
    """Metro y desfase de cada punto, como Course.locate dentro del tramo."""
    nodos, _, paso = e
    i0 = max(0, int(desde / paso))
    i1 = min(len(nodos) - 1, int(np.ceil(hasta / paso)))
    a, b = nodos[i0:i1], nodos[i0 + 1 : i1 + 1]
    dx, dz = (b - a).T
    px, pz = x[:, None] - a[:, 0], z[:, None] - a[:, 1]
    t = np.clip((px * dx + pz * dz) / (dx * dx + dz * dz), 0, 1)
    k = ((px - dx * t) ** 2 + (pz - dz * t) ** 2).argmin(1)
    d = (i0 + k + t[np.arange(len(k)), k]) * paso
    cx, cz, y = sobre(e, d, 0)
    return d, (x - cx) * np.cos(y) + (z - cz) * np.sin(y)


def rampa(h, llano):
    """La superficie de una sección: el terreno y, sobre el rellano, una cuerda.

    La cuerda empieza lo más abajo posible en la pala y acaba en cuanto deja
    de quedar bajo el terreno. Devuelve la superficie y los extremos, o None.
    """
    grados = np.degrees(np.arctan2(h[:-1] - h[1:], PASO))
    llanos = np.flatnonzero(llano[1:] & (grados < LLANO)) + 1
    if not len(llanos):
        return None
    inicio, fin = llanos[0], llanos[-1]
    for subida in range(4, 41):
        a = inicio - subida
        for bajada in range(4, 41):
            b = fin + bajada
            if a < 0 or b >= len(h):
                continue
            cuerda = h[a] + (h[b] - h[a]) * np.arange(b - a + 1) / (b - a)
            if np.all(cuerda >= h[a : b + 1] - HOLGURA):
                t = h.copy()
                t[a : b + 1] = np.maximum(h[a : b + 1], cuerda)
                return t, a, b
    return None


def relleno(nieve, x0, z0, linea, rellano):
    """Nieve que se añade en los nodos de `nieve` (origen en x0 + 0,25)."""
    e = eje(linea)
    desde, hasta = rellano["tramo"]
    ancho = rellano["ancho"]
    ds = np.arange(desde, hasta + PASO / 2, PASO)
    os = np.arange(-ancho, ancho + 1, 1.0)
    D, O = np.meshgrid(ds, os)
    x, z, _ = sobre(e, D, O)
    h = map_coordinates(nieve, [z - z0 - 0.25, x - x0 - 0.25], order=1)
    llano = (ds > rellano["llano"][0]) & (ds < rellano["llano"][1])
    # Se suaviza la superficie final, no el relleno. Suavizar solo el relleno
    # dejaba pasar las aristas del rellano bajo la rampa: 20° entre 27° y 26°.
    superficie, zona = h.copy(), np.zeros_like(h)
    margen = int(np.ceil(3 * SUAVE[1] / PASO))
    for j in range(len(os)):
        r = rampa(h[j], llano)
        if r is not None:
            superficie[j], a, b = r
            zona[j, max(0, a - margen) : b + margen + 1] = 1
    sigma = (SUAVE[0], SUAVE[1] / PASO)
    superficie = gaussian_filter(superficie, sigma, mode="nearest", truncate=3)
    lado = np.clip((ancho - np.abs(os)) / BORDE, 0, 1)
    peso = gaussian_filter(zona, sigma, mode="constant", truncate=3)
    peso *= (lado * lado * (3 - 2 * lado))[:, None]

    # En cada nodo, lo que falta hasta la superficie suavizada.
    i0 = max(0, int(np.floor(x.min() - x0 - 0.25)))
    i1 = min(nieve.shape[1], int(np.ceil(x.max() - x0 - 0.25)) + 1)
    j0 = max(0, int(np.floor(z.min() - z0 - 0.25)))
    j1 = min(nieve.shape[0], int(np.ceil(z.max() - z0 - 0.25)) + 1)
    J, I = np.mgrid[j0:j1, i0:i1]
    nx, nz = (I + x0 + 0.25).ravel(), (J + z0 + 0.25).ravel()
    d, o = situar(e, nx, nz, desde - 20, hasta + 20)
    dentro = (d >= desde) & (d <= hasta) & (np.abs(o) <= ancho)
    u, v = (d - desde) / PASO, o + ancho
    s = map_coordinates(superficie, [v, u], order=1, mode="nearest")
    w = map_coordinates(peso, [v, u], order=1, mode="nearest")
    falta = np.maximum(0, s - nieve[J, I].ravel()) * w * dentro
    falta = np.rint(falta * ESCALA) / ESCALA
    assert falta.min() >= 0
    return x0 + i0, z0 + j0, falta.reshape(J.shape)


def guardar(x, z, falta):
    parche = {
        "x": int(x),
        "z": int(z),
        "w": falta.shape[1],
        "l": falta.shape[0],
        "scale": ESCALA,
        "h": compress(falta, 0, ESCALA),
    }
    # jornada.py debe sumar exactamente lo que ha sumado circuitos.py.
    assert np.array_equal(leer(parche)[2], falta)
    return parche


def leer(parche):
    """Inverso de preparar.compress, con los mismos valores que inflate."""
    w, l = parche["w"], parche["l"]
    raw = np.frombuffer(zlib.decompress(base64.b64decode(parche["h"])), "u1")
    b = raw[: w * l].astype(np.uint16) | (raw[w * l :].astype(np.uint16) << 8)
    b = ((b >> 1) ^ (-(b & 1).astype(np.int32)).astype(np.uint16)).reshape(l, w)
    q = np.cumsum(np.cumsum(b, axis=0, dtype=np.uint16), axis=1, dtype=np.uint16)
    return parche["x"], parche["z"], q / parche["scale"]


def sumar(nieve, x0, z0, parches):
    """Añadir a `nieve` (origen en x0 + 0,25) la parte de cada parche que la toca."""
    for x, z, falta in parches:
        i0, j0 = x - x0, z - z0
        a, b = max(0, -j0), min(falta.shape[0], nieve.shape[0] - j0)
        c, d = max(0, -i0), min(falta.shape[1], nieve.shape[1] - i0)
        if a < b and c < d:
            nieve[j0 + a : j0 + b, i0 + c : i0 + d] += falta[a:b, c:d]
    return nieve
