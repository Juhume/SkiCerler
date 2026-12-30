"""Retirar elevaciones puntuales de instalaciones antes de preparar la nieve.

El raster original se mantiene intacto. Las coordenadas usan los centros de
las celdas del recorte de 50 cm, X al este y Z al sur. Se buscan picos en
corredores estrechos, nunca en toda la ladera por razón de su inclinación.
"""

import numpy as np
from scipy.ndimage import binary_dilation, gaussian_filter

# Cinco celdas para el anillo, dos para la vecindad del pico.
MARGEN = 7
ANILLO = [(5, 0), (5, 1), (4, 3), (3, 4), (1, 5), (0, 5),
          (-1, 5), (-3, 4), (-4, 3), (-5, 1)]

# Dos anomalías en instalaciones visibles en la ortofoto del PNOA. En el
# borde de Canal Amplla se ven postes y en Nou Fons el acceso a la terminal.
# Centro local, radio de búsqueda y exceso mínimo del núcleo en metros.
ZONAS = [(-717.25, 2025.75, 2.5, 2.5), (2990.5, 1373.25, 3.2, 1.45)]


def transicion(valor):
    t = np.clip(valor, 0, 1)
    return t * t * (3 - 2 * t)


def preparar_nieve(h):
    """Conservar las rupturas de pendiente sin realzar el ruido del vuelo.

    Dos escalas de lectura del MDT (1,20 y 2 m) coinciden sobre un plano
    con cualquier inclinación. Donde divergen 2–13 cm aumenta gradualmente
    el peso de la nieve más detallada (0,75 m). La mezcla es convexa y el
    radio máximo del filtro cabe en el solape de 16 celdas de cada tesela.
    """
    pista = gaussian_filter(h, 2.4)
    cambio = np.abs(gaussian_filter(h, 4, truncate=4) - pista)
    peso = transicion((cambio - 0.02) / 0.11)
    exceso = pista - gaussian_filter(h, 1.5)
    nieve = pista - exceso * peso

    # En la base de un talud (por ejemplo, Abedules), el filtro puede
    # arrastrar la cota de la pared sobre un camino llano. Exigir tanto
    # una cara muy inclinada como terreno suave al otro lado a ~1,5 m.
    # Sólo recuperar parte de la diferencia respecto al suelo medido.
    candidatos = (peso > 0) & (exceso > 0.025) & (nieve > h)
    y, x = np.nonzero(candidatos[3:-3, 3:-3])
    if not len(y):
        return nieve
    y, x = y + 3, x + 3
    fino = gaussian_filter(h, 0.9)
    centro = fino[y, x]
    pared = np.zeros_like(centro)
    for dx, dy in ((3, 0), (0, 3), (2, 2), (-2, 2)):
        paso = np.hypot(dx, dy) * 0.5
        a = (fino[y + dy, x + dx] - centro) / paso
        b = (fino[y - dy, x - dx] - centro) / paso
        for cara, opuesta in ((a, b), (b, a)):
            apoyo = transicion((0.66 - np.abs(opuesta)) / 0.44)
            pared = np.maximum(pared, cara * apoyo)
    limite = np.minimum(np.minimum(exceso[y, x], 0.225), nieve[y, x] - h[y, x])
    factor = peso[y, x] * transicion((exceso[y, x] - 0.025) / 0.10)
    nieve[y, x] -= limite * factor * transicion((pared - 0.90) / 0.45)
    return nieve


def franjas(remontes):
    """Un rectángulo por vano. Acotar a los dos ramales y excluir las laderas."""
    for r in remontes:
        if r["kind"] != "chair_lift":
            continue
        radio = r["radius"]
        for a, b in zip(r["nodes"], r["nodes"][1:]):
            x, z = a[:2]
            dx, dz = b[0] - x, b[1] - z
            largo = np.hypot(dx, dz)
            if not largo:
                continue
            ux, uz = dx / largo, dz / largo
            pad = radio + 1.5
            limites = (min(x, b[0]) - pad, min(z, b[1]) - pad,
                       max(x, b[0]) + pad, max(z, b[1]) + pad)

            def dentro(X, Z, paso=1.25):
                s = (X - x) * ux + (Z - z) * uz
                t = (X - x) * uz - (Z - z) * ux
                return (s >= 0) & (s <= largo) & (np.abs(np.abs(t) - radio) <= paso)

            yield limites, dentro, 2.0, True
    for x, z, radio, minimo in ZONAS:
        yield (x - radio, z - radio, x + radio, z + radio), (
            lambda X, Z: (X - x)**2 + (Z - z)**2 <= radio**2
        ), minimo, False


def aislados(h, y, x, base):
    """Conservar mesetas y crestas continuas, incluso bajo una línea de sillas."""
    # Dentro de la ventana se busca continuidad a la altura de la anomalía,
    # no en la nieve de alrededor. Un cable deja retornos altos irregulares.
    d = np.arange(-3, 4)
    vecino = h[y[:, None, None] + d[:, None], x[:, None, None] + d]
    cerca = np.abs(vecino - h[y, x, None, None]) < 0.75
    elevados = cerca & (vecino > base[:, None, None] + 1)
    meseta = np.count_nonzero(elevados, axis=(1, 2)) >= 15
    cresta = np.zeros(len(x), bool)
    for v, u in ((0, 1), (1, 0), (1, 1), (1, -1)):
        cresta |= np.all(elevados[:, 3 + v * d, 3 + u * d], axis=1)
    return ~(meseta | cresta)


def limpiar(h, remontes, x0=-3999.75, z0=-3249.75):
    """Sobre una copia de trabajo, sin propagar cambios de un vano al siguiente."""
    cambios = []
    for (a, b, c, d), dentro, minimo, cable in franjas(remontes):
        j0 = max(5, int(np.floor(2 * (a - x0))))
        i0 = max(5, int(np.floor(2 * (b - z0))))
        j1 = min(h.shape[1] - 5, int(np.ceil(2 * (c - x0))) + 1)
        i1 = min(h.shape[0] - 5, int(np.ceil(2 * (d - z0))) + 1)
        if j1 <= j0 or i1 <= i0:
            continue
        i, j = np.ogrid[i0:i1, j0:j1]
        zona = dentro(x0 + j * 0.5, z0 + i * 0.5)
        r, s = np.nonzero(zona)
        y, x = i0 + r, j0 + s
        # La mediana de parejas diametralmente opuestas reproduce un plano
        # inclinado. Una arista o un cable que atraviesa una pareja no domina
        # la estimación. Se excluye de la medida el propio objeto.
        base = np.median([(h[y + v, x + u] + h[y - v, x - u]) * 0.5
                          for u, v in ANILLO], axis=0)
        exceso = h[y, x] - base
        picos = exceso > minimo
        if not np.any(picos):
            continue
        if cable:
            # Sólo un núcleo justo bajo el ramal permite corregir su halo.
            picos &= dentro(x0 + x * 0.5, z0 + y * 0.5, 0.75)
            picos[picos] = aislados(h, y[picos], x[picos], base[picos])
        mascara = np.zeros_like(zona)
        mascara[r[picos], s[picos]] = True
        halo = binary_dilation(mascara, structure=np.ones((5, 5), bool))
        quitar = halo[r, s] & (exceso > 0.42)
        cambios.append((y[quitar], x[quitar], base[quitar]))
    for y, x, base in cambios:
        h[y, x] = base
    return sum(len(x) for _, x, _ in cambios)
