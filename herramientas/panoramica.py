"""Vista del dominio de Cerler mirando desde el valle al sur.

El plano es una anamorfosis del relieve del juego. La rejilla permite volver
de la ilustración a cada punto UTM incluso detrás de una cresta. Se calcula
fuera del navegador con los mismos datos que el resto de la estación.
"""
import base64
import json
import zlib

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

from comun import DATA, dumps
from preparar import compress

ANCHO, ALTO = 800, 650
PASO = 50  # Metros por celda de la proyección
ESCALA = 16  # Subdivisiones del píxel lógico de la ilustración y del juego.


def leer(capa):
    """Inversa de preparar.compress para las mallas métricas distribuidas."""
    n = 2 * capa["extent"] // capa["step"] + 1
    raw = zlib.decompress(base64.b64decode(capa["h"]))
    a, b = np.frombuffer(raw, np.uint8).reshape((2, n, n)).astype(np.int32)
    q = a + 256 * b
    d = (q >> 1) ^ -(q & 1)
    h = d.cumsum(0, dtype=np.int32).cumsum(1, dtype=np.int32).astype(np.uint16)
    return capa["base"] + h.astype("f") / capa["scale"]


def muestrear(h, paso, x, z):
    c = (len(h) - 1) / 2
    return ndi.map_coordinates(h, (c + z / paso, c + x / paso), order=1, mode="nearest")


def suave(v):
    a = np.clip(v, 0, 1)
    return a * a * (3 - 2 * a)


def invertir(filas, puntos):
    return np.array([np.interp(puntos, fila, np.arange(len(fila))) for fila in filas], "f")


def rejilla(h):
    x = np.arange(4000, -4001, -PASO, dtype="f")[None, :]
    z = np.arange(3250, -3251, -PASO, dtype="f")[:, None]
    # Abrir el circo de Gallinero, dar espacio a Rincón y conservar los
    # límites de la malla. La coordenada horizontal es monótona en cada fila.
    margen = suave((4000 - abs(x)) / 930)
    u = 400 - x / 10 + margen * (
        21 * np.exp(-((x - 2600) / 1250) ** 2)
        + 19 * np.exp(-((x + 2930) / 750) ** 2)
        - 49 * np.exp(-((x + 1150) / 1150) ** 2) * suave((z - 100) / 1880)
        - 21 * np.exp(-((x + 2200) / 1400) ** 2) * suave((-z - 450) / 1750)
    )
    u = np.rint(u * ESCALA) / ESCALA
    # Segundo paso en columnas de pantalla, no en columnas UTM. Así se
    # puede invertir cada eje por separado, sin buscar triángulos ni elegir
    # por aproximación entre dos caras de una misma ladera.
    este = 4000 - PASO * invertir(u, np.linspace(0, ANCHO, u.shape[1]))
    sur = np.broadcast_to(z, este.shape)
    alt = muestrear(ndi.gaussian_filter(h, 55 / 4), 4, este, sur)
    valle = 36 * suave((este + 1800) / 2000) + 99 * suave((este - 1400) / 1800)
    v = 321 - 0.048 * z - 0.19 * (alt - 2000) + valle * suave((3200 - z) / 1350)
    # Conservar una franja visible incluso en las contrapendientes. La
    # envolvente simétrica reparte las correcciones entre ambas vertientes.
    fondo = (3250 - z) * 0.041
    q = np.clip(v - fondo, 52, ALTO - fondo[-1])
    # En la vaguada del Truc conservar el fondo del valle. En la cresta de
    # Cogulla favorecer la cumbre. El peso es constante por columna.
    borde = np.linspace(0, ANCHO, q.shape[1])
    peso = 0.5 + 0.4 * suave((240 - borde) / 120) - 0.4 * suave((borde - 544) / 95)
    q = peso * np.maximum.accumulate(q, axis=0) + (1 - peso) * np.minimum.accumulate(q[::-1], axis=0)[::-1]
    q = ndi.gaussian_filter(q, (1.3, 1.6), mode="nearest")
    entrada = 1220 + 1110 * suave((borde - 440) / 130)
    q += (ALTO - fondo[-1] - q) * suave((-z - entrada) / (3250 - entrada))
    # Limitar también el estiramiento en taludes y en el primer plano.
    # Desde el extremo inferior se deja espacio para llegar al borde.
    ymax = (3250 - z) * 0.19
    t = np.maximum(q + fondo - ymax, ALTO - ymax[-1])
    q = np.maximum.accumulate(t[::-1], axis=0)[::-1] + ymax - fondo
    q = ndi.gaussian_filter(q, (1.1, 1.1), mode="nearest")
    q[-1] = ALTO - fondo[-1]
    v = np.rint((q + fondo) * ESCALA).astype("f") / ESCALA
    assert np.min(np.diff(u, axis=1)) > 1 and np.min(np.diff(v, axis=0)) > 1
    assert np.all(u[:, 0] == 0) and np.all(u[:, -1] == ANCHO) and np.all(v[-1] == ALTO)
    return u, v


def interpolar(a, i, j):
    return ndi.map_coordinates(a, (i, j), order=1, mode="nearest")


def posicion(malla, x, z):
    u, v = malla
    i = (3250 - z) / PASO
    px = interpolar(u, i, (4000 - x) / PASO)
    return px, interpolar(v, i, px * (10 / PASO))


def inversa(malla, escala):
    u, v = malla
    n, m = ANCHO * escala, ALTO * escala
    px, py = (np.arange(n, dtype="f") + 0.5) / escala, (np.arange(m, dtype="f") + 0.5) / escala
    i, j = np.meshgrid(np.arange(len(u)), px * (10 / PASO))
    filas = interpolar(v, i, j)
    iz = invertir(filas, py).T
    # Invertir cada fila interpolada entre las dos más cercanas. Se usa el
    # mismo orden y la misma cuantización en fuentes/proyeccion.js.
    izq, der = np.zeros_like(iz), np.full_like(iz, u.shape[1] - 1)
    for _ in range(8):
        medio = np.floor((izq + der) * 0.5)
        derecha = interpolar(u, iz, medio) <= px
        izq = np.where(derecha, medio, izq)
        der = np.where(derecha, der, medio)
    a, b = interpolar(u, iz, izq), interpolar(u, iz, der)
    ix = izq + (px - a) / (b - a)
    return 4000 - PASO * ix, 3250 - PASO * iz, filas[:, 0]


def guardar(malla):
    u, v = malla
    datos = dict(cols=u.shape[1], rows=u.shape[0], scale=ESCALA,
                 u=compress(u, scale=ESCALA), v=compress(v, scale=ESCALA))
    (DATA / "proyeccion.json").write_text(dumps(datos) + "\n")


def nieve(h):
    # Luz rasante desde el este. Sumar varias escalas de relieve conserva
    # los cortes rocosos en el zoom y las lomas al reducir a un teléfono.
    dx = ndi.sobel(h, axis=1, mode="nearest") / 32
    dz = ndi.sobel(h, axis=0, mode="nearest") / 32
    sol = np.clip((0.52 - dx + 0.3 * dz) / np.sqrt(1.36 * (1 + dx * dx + dz * dz)), 0, 1)
    cresta = np.zeros_like(h)
    for ancho in [7, 27, 105, 431]:
        media = ndi.uniform_filter(h, ancho, mode="nearest")
        cresta += np.clip((h - media) / (ancho * 2), -0.22, 0.22)
    sombra = np.zeros_like(h)
    for i in np.unique(np.rint(np.geomspace(2, 650, 54)).astype(int)):
        j = round(i * 0.3)
        dest = sombra[j:, :-i]
        np.maximum(dest, (h[:-j, i:] - h[j:, :-i]) / (4 * i), out=dest)
    visible = suave((0.61 - sombra) / 0.23)
    roca = suave((dx * dx + dz * dz - 0.46) / 0.75)
    return np.clip(0.36 + (0.18 + 0.5 * sol) * visible + 0.43 * cresta - 0.23 * roca, 0, 1)


def mezclar(a, b, t):
    return a + (b - a) * t[..., None]


def color(r, g, b):
    return np.array([r, g, b], dtype="f")


def pirineo(cap, escala, borde, azar):
    """Estratos lejanos del mismo valle, fuera del rectángulo esquiable."""
    n = len(borde)
    x = (400 - (np.arange(n, dtype="f") + 0.5) / escala)[None, :]
    y = (np.arange(int(borde.max() * escala) + 1, dtype="f")[:, None] + 0.5) / escala
    azul = mezclar(color(22, 89, 155), color(212, 239, 255), suave((y + 20) / 128))
    # Cirros suaves y aire más luminoso por donde entra el sol.
    nubes = np.zeros((len(y), n), dtype="f")
    for alto in [3, 10, 26, 68]:
        campo = azar.normal(0, 1, (alto, alto * 2)).astype("f")
        nubes += ndi.zoom(campo, (len(y) / alto, n / (alto * 2)), order=1) * (3 / alto) ** 0.6
    aire = suave((nubes - 0.15) / 1.8) * 0.24 + 0.15 * suave(x / 300)
    cielo = mezclar(azul, color(255, 255, 255), aire)
    # Siluetas de las sierras a distintas distancias. El punto de fuga está
    # en el sur. La altura de cada perfil se compone por columna de pantalla.
    for nivel, inicio, fin, ancho, base, factor, bruma in [
        (2, 14000, 25500, 53, 72, 0.043, 0.57),
        (2, 8400, 13200, 33, 94, 0.073, 0.39),
        (1, 4250, 8000, 14, 124, 0.092, 0.22),
    ]:
        paso = 8 if nivel == 1 else 32
        z = np.arange(inicio, fin, paso, dtype="f")[:, None]
        h = muestrear(cap[nivel], paso, *np.broadcast_arrays(x * ancho, z))
        dz, dx = np.gradient(h, paso, ancho / escala)
        perfil = h + (z - inicio) * 0.075
        relieve = base + (perfil.max(axis=0).mean() - perfil) * factor
        # Conservar sólo las caras visibles, desde la divisoria más próxima.
        silueta = np.minimum.accumulate(relieve, axis=0)
        cresta = silueta[-1]
        plano = invertir(-silueta.T, -y.ravel()).T
        luz = np.clip((0.4 + dx + 0.24 * dz) / np.sqrt(1 + dx * dx + dz * dz), 0, 1)
        tono = interpolar(luz, plano, np.broadcast_to(np.arange(n), plano.shape))
        resalte = suave(0.14 + 1.22 * tono - 0.001 * (y - cresta) + 0.04 * nubes)
        resalte += (0.54 - resalte) * suave((y - cresta) / 86)
        sierra = mezclar(color(96, 142, 187), color(255, 255, 255), resalte)
        sierra = mezclar(sierra, color(191, 220, 239), bruma + 0.26 * suave((y - cresta) / 70))
        cielo = mezclar(cielo, sierra, suave((y - cresta) * escala))
    return cielo


def vegetacion(malla, relieve, escala, azar, luces):
    # Posiciones inventariadas a partir de las copas del juego. A esta
    # escala una mancha de bosque necesita contraste y borde de nieve,
    # pero sin competir con el color de las pistas.
    from margenes import bosque

    arboles, radios = bosque()
    x, z = arboles.data.T
    dentro = (abs(x) < 4000) & (abs(z) < 3250)
    px, py = posicion(malla, x[dentro], z[dentro])
    ancho, alto = relieve.size
    ix = np.clip((px * escala).astype(int), 0, ancho - 1)
    iy = np.clip((py * escala).astype(int), 0, alto - 1)
    densidad = np.zeros((alto, ancho), "f")
    np.add.at(densidad, (iy, ix), radios[dentro])
    fronda = suave(ndi.gaussian_filter(densidad, 2.8 * escala) * (escala ** 2 / 8))
    sombra = Image.fromarray((fronda * (141 - 69 * luces)).astype("uint8"))
    relieve.paste((35, 83, 106), (0, 0, ancho, alto), sombra)
    pincel = ImageDraw.Draw(relieve, "RGBA")
    altura = (radios[dentro] * 1.15 + azar.uniform(0.18, 0.8, len(ix))) * escala
    muestras = azar.random(len(ix)) < 0.43
    for i in np.argsort(iy):
        x, y, h = int(ix[i]), int(iy[i]), float(altura[i])
        if h < 1.95 * escala or not muestras[i]:
            continue
        r = 0.23 * h
        luz = luces[y, x]
        pincel.polygon([(x - r, y), (x, y - h), (x + r, y)], (22, 61, 85, 173))
        pincel.line([(x - r, y - 0.3 * h), (x, y - h)], (225, 245, 255, int(45 + luz * 106)))


def edificios(malla, relieve, escala):
    # Pequeños signos en los centros inventariados. La planta conserva el
    # giro del edificio, con aleros algo más anchos para leerse al ampliar.
    casas = json.loads((DATA / "estacion.json").read_text())["houses"]
    x, z = np.array([c["center"] for c in casas]).T
    u, v = posicion(malla, x, z)
    pincel = ImageDraw.Draw(relieve, "RGBA")
    for i in np.argsort(v):
        casa = casas[i]
        if abs(x[i]) > 4000 or abs(z[i]) > 3250:
            continue
        suelo = np.array([u[i], v[i]]) * escala
        planta = np.asarray(casa["base"]) * [-0.145, -0.105] * escala + suelo
        alto = (casa.get("eave") or (3 * casa["floors"])) * 0.29 * escala
        alero = planta - [0, alto]
        sombra = planta + [1.4 * alto, 0.23 * alto]
        pincel.polygon(list(map(tuple, sombra)), (45, 70, 104, 100))
        for j in range(len(planta)):
            muro = (planta[j - 1], planta[j], alero[j], alero[j - 1])
            pincel.polygon(list(map(tuple, muro)), (117, 89, 72))
        pincel.polygon(list(map(tuple, alero)), (238, 241, 238), outline=(62, 76, 86))
        for tri in casa["roof"]:
            puntos = np.asarray(tri)
            normal = np.cross(puntos[1] - puntos[0], puntos[2] - puntos[0])
            iluminado = normal[0] * normal[1] > 0
            techo = puntos[:, [0, 2]] * [-0.145, -0.105] * escala + suelo
            techo[:, 1] -= alto + puntos[:, 1] * 0.2 * escala
            pincel.polygon(list(map(tuple, techo)), (232, 241, 248) if iluminado else (123, 146, 170))


def dibujar(capas, malla, escala):
    azar = np.random.default_rng(1284)
    x, z, borde = inversa(malla, escala)
    luces = muestrear(nieve(capas[0]), 4, x, z)
    tintas = mezclar(color(48, 83, 132), color(178, 204, 230), np.minimum(luces / 0.55, 1))
    imagen = mezclar(tintas, color(255, 254, 249), np.clip((luces - 0.55) / 0.43, 0, 1))
    imagen = mezclar(imagen, color(209, 232, 247), suave((z - 1250) / 2000) * 0.21)
    cielo = pirineo(capas, escala, borde, azar)
    y = (np.arange(len(cielo))[:, None] + 0.5) / escala
    imagen[:len(cielo)] = mezclar(cielo, imagen[:len(cielo)], suave((y - borde) * escala))
    plano = Image.fromarray(np.uint8(np.clip(imagen, 0, 255)))
    vegetacion(malla, plano, escala, azar, luces)
    edificios(malla, plano, escala)
    return plano


if __name__ == "__main__":
    capas = [leer(c) for c in json.loads((DATA / "niveles.json").read_text())]
    malla = rejilla(capas[0])
    guardar(malla)
    dibujo = dibujar(capas, malla, 3)
    dibujo = dibujo.resize((2 * ANCHO, 2 * ALTO), Image.Resampling.LANCZOS)
    dibujo.save(DATA / "panoramica.webp", method=6, quality=75)
    for nombre in ["panoramica.webp", "proyeccion.json"]:
        print(nombre, (DATA / nombre).stat().st_size, "bytes")
