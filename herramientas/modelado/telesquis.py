"""Telesquís de percha. Proporciones tomadas de fotografías de Ampriu.

Origen de las pilonas y las estaciones: eje del mástil, a la altura del nodo
o del cable. Origen de la percha: el cable. La ladera sube hacia -Z y la
rama de subida queda a la izquierda. `fuentes/telesquis.js` repite las
medidas de TOW: cambiarlas a la vez.
"""

from math import cos, pi, sin, tau

from taller import (
    DARK,
    ENAMEL,
    METAL,
    RUBBER,
    SIDES,
    STEEL,
    VINYL,
    YELLOW,
    ZINC,
    Mesh,
    V,
    Workshop,
    X,
    Y,
    Z,
    snow,
    tint,
)

# Rama de subida, rama de bajada, volante y polea. Metros desde el nodo.
UP = V((-1.62, -0.5, 0))
DOWN = V((1.5, 1.25, 0))
WHEEL = 0.62
AHEAD = 0.76
SHEAVE = 0.42
TOP = 1.42

PAINT = (0x20282A, ENAMEL)
WORN = tint(PAINT, 1.42)
GRATE = (0x4C5558, METAL)
TUBE = (0x3B4448, METAL)
ROD = (0xB9C1C5, METAL)
PLATE = (0x1D2224, VINYL)
FOAM = (0xD9481F, VINYL)
FOLD = (0xA93517, VINYL)
STRAP = (0x2A2626, VINYL)
CONCRETE = (0x9A968D, 2)


def hanger():
    """Percha recogida. Sale por fuera de la polea y vuelve bajo el cable."""
    m = Mesh()
    # La mordaza abraza el cable por arriba y por fuera. La polea lo sostiene
    # por debajo y por dentro, y así pasa sin tocarla.
    m.box((-0.0195, 0.024, 0), (0.051, 0.02, 0.078), STEEL, 0.004)
    m.box((-0.029, 0.006, 0), (0.032, 0.02, 0.062), TUBE)
    m.rod((-0.03, 0.018, 0), (-0.082, 0.018, 0), 0.015, STEEL, 6)
    m.tube(
        [(-0.07, 0.018, 0), (-0.147, 0.012, 0), (-0.198, -0.115, 0), (-0.151, -0.47, 0)],
        0.0145,
        TUBE,
        6,
        0.06,
        2,
    )
    m.rod((-0.151, -0.46, -0.026), (-0.151, -0.46, 0.026), 0.023, STEEL, 7)
    # Funda del muelle y varilla. El plato queda casi en la vertical del cable.
    m.revolve(
        (-0.151, -0.45, 0),
        (-0.049, -1.0, 0),
        [(0, 0.012), (0.03, 0.0185), (0.98, 0.0185), (1.01, 0.0215), (1.05, 0.0135)],
        TUBE,
        7,
    )
    m.tube(
        [(-0.199, -1.47, 0), (-0.158, -2.6, 0), (-0.03, -2.9, 0)], 0.0115, ROD, 6, 0.12, 3
    )
    axis = V((0.128, -0.3, 0)).normalized()
    m.revolve(
        V((-0.03, -2.9, 0)) - axis * 0.052,
        axis,
        [(0, 0.015), (0.03, 0.028), (0.044, 0.112), (0.055, 0.128), (0.069, 0.124), (0.077, 0.09)],
        PLATE,
        14,
    )
    return m


def wheel(radius, width, hub, spokes, axis, n, lip=0.0):
    """Llanta con radios. El forro de goma queda bajo el cable."""
    m = Mesh()
    frame = (Y, Z, X) if axis == X else (Z, X, Y)
    u, v, w = frame
    h = width * 0.5
    inner = radius - 0.062
    # Contorno cerrado de la llanta, de dentro afuera. `lip` levanta la
    # pestaña del lado del mástil, donde no pasa la mordaza.
    ring = [
        (-h, inner),
        (-h, radius - 0.004 + lip),
        (-h * 0.52, radius - 0.004 + lip * 0.8),
        (-h * 0.4, radius - 0.01),
        (h * 0.4, radius - 0.01),
        (h * 0.52, radius - 0.004),
        (h, radius - 0.004),
        (h, inner),
        (-h, inner),
    ]
    rim = [WORN, WORN, WORN, RUBBER, WORN, WORN, PAINT, PAINT]
    m.revolve((0, 0, 0), w, [(a, b, c) for (a, b), c in zip(ring, [PAINT, *rim])], PAINT, n, False)
    for i in range(spokes):
        t = tau * i / spokes
        d = u * cos(t) + v * sin(t)
        e = v * cos(t) - u * sin(t)
        m.box(d * (0.5 * (hub + inner) + 0.004), (inner - hub + 0.03, 0.042, 0.016), PAINT, 0, (d, e, w))
        m.box(d * (0.5 * (hub + inner)), (inner - hub + 0.02, 0.012, width * 0.74), PAINT, 0, (d, e, w))
    m.revolve(
        (0, 0, 0),
        w,
        [(-h - 0.012, hub * 0.55), (-h - 0.012, hub), (h + 0.006, hub), (h + 0.014, hub * 0.5)],
        WORN,
        10,
    )
    return m


def grating(m, a, b, y, depth, posts=()):
    """Rejilla de servicio entre dos cotas de X, con su marco."""
    w = b - a
    c = 0.5 * (a + b)
    for s in SIDES:
        m.box((c, y, s * (depth * 0.5 - 0.012)), (w, 0.045, 0.024), PAINT)
    n = max(3, round(w / 0.115))
    for i in range(n + 1):
        m.box((a + w * i / n, y + 0.004, 0), (0.016, 0.034, depth - 0.03), GRATE)
    for p, q in posts:
        m.rod(p, q, 0.015, PAINT, 5)


def head():
    """Cabeza de la pilona: brazo de subida abajo y brazo de bajada arriba."""
    m = Mesh()
    # Cierre del mástil y orejetas de izado.
    m.revolve((0, TOP - 0.03, 0), Y, [(0, 0.172), (0.03, 0.172), (0.043, 0.15)], snow(PAINT, 0.35), 18)
    for s in SIDES:
        for k in (0, 1):
            p = V((s * 0.075, TOP + 0.085, 0.03 - 0.06 * k))
            m.box(p, (0.085, 0.13, 0.016), YELLOW, 0.02, steps=2)
        m.rod((s * 0.083, TOP + 0.112, -0.045), (s * 0.083, TOP + 0.112, 0.045), 0.016, YELLOW, 7)

    # Bajada: celosía corta con la plataforma colgada debajo.
    x = DOWN.x
    y = DOWN.y - SHEAVE
    m.revolve((0, y - 0.36, 0), Y, [(0, 0.182), (0.56, 0.182)], WORN, 18)
    for s in SIDES:
        z = 0.075 * s
        m.beam((0.15, y + 0.13, z), (x - 0.14, y + 0.045, z), 0.045, 0.06, PAINT)
        m.beam((0.15, y - 0.29, z), (x - 0.17, y - 0.04, z), 0.045, 0.05, PAINT)
        knots = [(0.32, 1), (0.6, 0), (0.88, 1), (1.13, 0)]
        chord = {
            1: lambda u: y + 0.13 - 0.085 * (u - 0.15) / (x - 0.29),
            0: lambda u: y - 0.29 + 0.25 * (u - 0.15) / (x - 0.32),
        }
        for (a, i), (b, j) in zip(knots, knots[1:]):
            m.beam((a, chord[i](a), z), (b, chord[j](b), z), 0.026, 0.026, PAINT)
    grating(
        m,
        0.42,
        1.2,
        y - 0.63,
        0.4,
        [((u, y - 0.61, s * 0.17), (u, chord[0](u) + 0.01, s * 0.085)) for u in (0.5, 1.12) for s in SIDES],
    )
    bracket(m, V((x, y, 0)), -1)

    # Subida: viga con tornapunta, rejilla y barandilla en horquilla.
    x = UP.x
    y = UP.y - SHEAVE
    m.revolve((0, y - 0.55, 0), Y, [(0, 0.182), (0.13, 0.182)], WORN, 18)
    m.revolve((0, y - 0.1, 0), Y, [(0, 0.182), (0.2, 0.182)], WORN, 18)
    m.beam((-0.15, y, 0), (x + 0.13, y, 0), 0.1, 0.085, PAINT, 0.008)
    m.beam((-0.15, y - 0.49, 0), (-1.12, y - 0.04, 0), 0.06, 0.055, PAINT)
    grating(
        m,
        -1.24,
        -0.26,
        y - 0.41,
        0.42,
        [((u, y - 0.39, s * 0.18), (u, y - 0.03, s * 0.03)) for u in (-1.13, -0.42) for s in SIDES],
    )
    for z in (-0.19, 0.19):
        m.tube(
            [(-1.0, y - 0.4, z), (-1.0, y + 0.4, z), (-0.32, y + 0.4, z), (-0.32, y - 0.4, z)],
            0.0165,
            PAINT,
            6,
            0.09,
            2,
        )
    bracket(m, V((x, y, 0)), 1)
    return m


def bracket(m, c, inward):
    """Placa del eje y cuernos que devuelven el cable a su garganta."""
    p = c + X * (0.115 * inward)
    m.box(p, (0.022, 0.3, 0.21), PAINT, 0.012)
    m.rod(c + X * (0.17 * inward), c + X * (0.03 * inward), 0.03, WORN, 8)
    for s in SIDES:
        m.tube(
            [
                p + V((0, 0.06, 0.07 * s)),
                p + V((0, 0.24, 0.26 * s)),
                p + V((0.004 * inward, SHEAVE + 0.02, 0.34 * s)),
                p + V((0.02 * inward, SHEAVE + 0.17, 0.42 * s)),
            ],
            0.017,
            PAINT,
            5,
            0.08,
            2,
        )


def pad():
    """Funda acolchada a pie de mástil, atada por la ladera de abajo."""
    m = Mesh()
    n = 30
    levels = [
        (-0.42, 0.3),
        (-0.05, 0.316),
        (0.14, 0.345),
        (0.42, 0.332),
        (0.61, 0.345),
        (0.9, 0.336),
        (1.17, 0.344),
        (1.38, 0.333),
        (1.66, 0.343),
        (1.87, 0.334),
        (1.99, 0.318),
        (2.04, 0.28),
        (2.02, 0.2),
        (1.98, 0.163),
    ]

    def row(y, r):
        out = []
        for i in range(n):
            t = tau * i / n
            # Arrugas flojas que caen en diagonal y junta hundida en +Z.
            k = 0.009 * sin(3 * t + 5.1 * y) + 0.006 * sin(7 * t - 8.3 * y)
            gap = 0.052 * max(0.0, 1 - abs(((t + pi) % tau) - pi) / 0.21)
            q = r + (k if r > 0.3 else 0) - (gap if r > 0.25 else 0)
            out.append((q * sin(t), y + 0.012 * sin(2 * t + 1.3), q * cos(t)))
        return out

    paint = [STRAP, FOAM, FOAM, FOAM, FOAM, FOAM, FOAM, FOAM, FOAM, FOAM, FOLD, snow(FOAM, 0.6), FOLD]
    m.loft([row(*q) for q in levels], paint, smooth=True)
    for y in (0.31, 0.79, 1.27, 1.75):
        m.beam((-0.115, y, 0.312), (0.115, y + 0.01, 0.312), 0.052, 0.009, STRAP)
        m.box((0.035, y + 0.008, 0.32), (0.06, 0.066, 0.014), WORN, 0.004)
    return m


def base():
    """Estación motriz: mástil, motor, guías, rejilla y escala."""
    m = Mesh()
    m.revolve(
        (0, 0, 0),
        Y,
        [(-5.3, 0.18), (-0.92, 0.18), (-0.72, 0.116), (1.3, 0.116), (1.31, 0.135), (1.35, 0.135), (1.37, 0.1)],
        PAINT,
        20,
    )
    for i in range(9):
        y = -3.75 + 0.36 * i
        m.rod((0.17, y, 0.02), (0.335, y, 0.02), 0.012, WORN, 5)
        m.rod((0.04, y + 0.18, 0.17), (0.04, y + 0.18, 0.335), 0.012, WORN, 5)
    # Bancada, reductor y campana del motor.
    for s in SIDES:
        m.beam((s * 0.135, 0.2, -0.16), (s * 0.135, 0.2, 1.05), 0.06, 0.11, PAINT, 0.006)
        m.beam((s * 0.1, 0.92, -0.02), (s * 0.135, 0.26, 0.66), 0.045, 0.05, PAINT)
    m.box((0, 0.2, -0.14), (0.33, 0.12, 0.05), PAINT)
    m.box((0, 0.265, 0.77), (0.6, 0.022, 0.6), WORN, 0.02)
    c = V((0, 0, AHEAD))
    m.revolve(c, Y, [(0.045, 0.1), (0.1, 0.165), (0.255, 0.165)], PAINT, 14)
    m.revolve(
        c,
        Y,
        [(0.276, 0.3), (0.32, 0.3), (0.325, 0.262), (0.74, 0.262), (0.81, 0.225), (0.83, 0.15)],
        WORN,
        20,
    )
    for i in range(6):
        t = tau * i / 6 + 0.3
        d = V((cos(t), 0, sin(t)))
        m.box(c + d * 0.266 + Y * 0.53, (0.014, 0.34, 0.03), PAINT, 0, (d, Y, d.cross(Y)))
    # Polea del contrapeso, en el plano de la línea.
    p = V((0.3, 0.72, -0.36))
    m.revolve(p, X, [(-0.018, 0.225), (-0.018, 0.255), (0.018, 0.255), (0.018, 0.225), (-0.018, 0.225)], WORN, 20, False)
    for i in range(6):
        t = tau * i / 6
        d = V((0, cos(t), sin(t)))
        m.box(p + d * 0.125, (0.016, 0.22, 0.02), PAINT, 0, (X, d, X.cross(d)))
    m.rod(p - X * 0.05, p + X * 0.04, 0.032, WORN, 8)
    m.beam((0.08, 0.72, -0.05), p - X * 0.045, 0.04, 0.05, PAINT)

    # Aros por fuera del giro de las perchas y sus tres apoyos.
    def hoop(y, end):
        m.tube(
            [
                (1.3, y, 0.03),
                (1.27, y, 1.02),
                (0.86, y, 1.72),
                (0, y - 0.02, 1.97),
                (-0.86, y, 1.74),
                (-1.16, y, 1.08),
                end,
            ],
            0.0215,
            PAINT,
            6,
            0.4,
            4,
        )

    hoop(-1.12, (-1.15, -1.12, -0.38))
    hoop(-2.14, (-1.1, -2.2, 0.32))
    m.tube([(0.08, 0.5, 0), (1.3, 0.5, 0.03), (1.3, -2.42, 0.03)], 0.026, PAINT, 7, 0.13, 3)
    m.beam((0.09, 0.93, 0), (0.92, 0.51, 0.02), 0.03, 0.03, PAINT)
    m.tube(
        [(0, 0.79, 0.82), (0, 1.13, 1.2), (0, 0.9, 1.8), (0, -0.2, 1.985), (0, -2.2, 1.985)],
        0.024,
        PAINT,
        7,
        0.34,
        4,
    )
    # Pórtico de la izquierda, por encima del cable, con la rejilla.
    m.tube([(-0.08, 0.56, -0.02), (-1.15, 0.56, -0.4), (-1.15, -2.3, -0.4)], 0.028, PAINT, 7, 0.13, 3)
    m.beam((-0.08, 0.95, -0.02), (-0.8, 0.57, -0.27), 0.03, 0.03, PAINT)
    for z in (-1.13, -0.4):
        m.beam((-1.13, -1.27, z), (-1.77, -1.27, z), 0.04, 0.05, PAINT)
        m.beam((-1.15, -1.72, -0.4), (-1.68, -1.29, z), 0.03, 0.03, PAINT)
    m.beam((-1.15, -1.27, -1.14), (-1.15, -1.27, -0.38), 0.04, 0.05, PAINT)
    m.box((-1.745, -1.235, -0.765), (0.03, 0.05, 0.8), PAINT)
    for i in range(8):
        m.box((-1.47, -1.23, -1.14 + 0.107 * i), (0.55, 0.036, 0.018), GRATE)
    for i in range(3):
        m.box((-1.26 - 0.21 * i, -1.236, -0.765), (0.014, 0.03, 0.76), GRATE)
    rail = [(-1.75, -1.25, -0.39), (-1.75, -0.24, -0.39), (-1.75, -0.24, -1.14), (-1.75, -1.25, -1.14)]
    m.tube(rail, 0.0175, PAINT, 6, 0.1, 2)
    m.tube([(-1.75, -0.72, -0.39), (-1.75, -0.72, -1.14)], 0.0145, PAINT, 5)
    m.tube([(-1.75, -0.26, -1.14), (-1.16, -0.26, -1.14), (-1.16, -1.25, -1.14)], 0.0175, PAINT, 6, 0.1, 2)
    foot = V((0, -4.7, 1.12))
    top = V((0, -1.22, -0.37))
    for u in (-1.69, -1.31):
        m.beam(foot + X * u, top + X * u, 0.026, 0.055, PAINT)
    for i in range(12):
        q = foot.lerp(top, (i + 0.4) / 12)
        m.rod(q + X * -1.69, q + X * -1.31, 0.0135, WORN, 5)
    # Armario de mando y su tubo.
    m.box((0, -2.55, 0.265), (0.3, 0.42, 0.17), ZINC, 0.012)
    m.box((0, -2.55, 0.354), (0.25, 0.36, 0.012), tint(ZINC, 1.12), 0.004)
    m.rod((0.09, -2.42, 0.36), (0.09, -2.42, 0.378), 0.02, (0xB2241C, ENAMEL), 8)
    for s in SIDES:
        m.box((0.1 * s, -2.55, 0.18), (0.03, 0.3, 0.04), DARK)
    m.tube([(-0.09, -2.34, 0.25), (-0.09, -1.0, 0.21), (-0.09, 0.1, 0.15)], 0.014, DARK, 5, 0.3, 2)
    return m


def rack():
    """Raíl del almacén. Sigue la pendiente del cable, 10 cm por debajo."""
    m = Mesh()
    x = -WHEEL
    m.tube(
        [(x, -0.03, 0.56), (x, -0.1, 0.3), (x, -0.1, -1.5), (x, -0.03, -1.78)],
        0.0115,
        STEEL,
        6,
        0.2,
        2,
    )
    m.beam((x + 0.2, -0.13, 0.34), (x + 0.2, -0.13, -1.56), 0.05, 0.11, PAINT, 0.006)
    for i in range(6):
        z = 0.26 - 0.34 * i
        m.beam((x + 0.19, -0.125, z), (x + 0.006, -0.116, z), 0.03, 0.014, PAINT)
    m.beam((-0.05, -0.15, 0), (x + 0.21, -0.13, 0), 0.09, 0.09, PAINT)
    m.beam((-0.06, -0.62, -0.03), (x + 0.2, -0.17, -1.05), 0.05, 0.05, PAINT)
    # Barandas que sujetan las varillas a media pierna.
    for u, end in ((-1.1, -1.22), (-0.44, -0.3)):
        m.tube(
            [(u, -2.2, 0.34), (u, -2.2, -1.5), (end, -2.2, -1.82)], 0.0165, PAINT, 6, 0.12, 2
        )
    for z in (0, -0.95):
        m.tube([(-0.1, -2.42, -0.1), (-0.32, -2.36, z), (-0.44, -2.2, z)], 0.0165, PAINT, 5, 0.08, 2)
    m.beam((-1.15, -2.2, -0.4), (-1.1, -2.2, -0.4), 0.03, 0.03, PAINT)
    return m


def crown():
    """Aro del retorno. Las perchas giran entre el mástil y el tubo."""
    m = Mesh()
    m.revolve((0, 0, 0), Y, [(0.03, 0.075), (0.26, 0.075), (0.3, 0.06), (0.31, 0.03)], snow(PAINT, 0.4), 12)
    m.beam((-1.06, 0.22, 0), (1.06, 0.22, 0), 0.05, 0.07, PAINT, 0.006)
    for s in SIDES:
        m.tube([(s * 1.05, 0.22, 0), (s * 1.05, -1.36, 0)], 0.024, PAINT, 7)
        m.beam((0, 0.29, 0), (s * 0.6, 0.23, 0), 0.03, 0.03, PAINT)
    points = [(1.05 * cos(pi * i / 8), -1.33, -1.05 * sin(pi * i / 8)) for i in range(9)]
    m.tube([(1.05, -1.33, 0.32), *points, (-1.05, -1.33, 0.32)], 0.0215, PAINT, 6, 0.3, 1)
    return m


def footing():
    """Dado de hormigón del retorno, medio hundido en la nieve."""
    m = Mesh()
    m.loft(
        [
            [(a * w, y, b * w) for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
            for y, w in ((-0.9, 0.46), (0.36, 0.41), (0.4, 0.37))
        ],
        CONCRETE,
        snow(CONCRETE, 0.86),
    )
    m.box((0, 0.411, 0), (0.46, 0.022, 0.46), WORN, 0.004)
    for a in SIDES:
        for b in SIDES:
            m.rod((a * 0.19, 0.41, b * 0.19), (a * 0.19, 0.455, b * 0.19), 0.017, STEEL, 6)
    return m


def main():
    w = Workshop("Telesquís de percha de Ampriu")
    w.add("percha", hanger(), "Percha", (3.6, 3, 0), samples=0)
    w.add("polea-telesqui", wheel(SHEAVE - 0.012, 0.056, 0.07, 6, X, 26, 0.014), "Línea", (2.4, 2, 0), samples=0)
    w.add("cabeza-telesqui", head(), "Línea", (0, 5, 0), samples=0)
    w.add("funda-telesqui", pad(), "Línea", (0, 0, 0), samples=0)
    w.add("volante-telesqui", wheel(WHEEL - 0.01, 0.07, 0.11, 8, Y, 36), "Estaciones", (-3, 0, 0), samples=0)
    w.add("motriz-telesqui", base(), "Estaciones", (-6, 4.8, 0), samples=4, span=0.35)
    w.add("almacen-telesqui", rack(), "Estaciones", (-10, 4.8, 0), samples=0)
    w.add("retorno-telesqui", crown(), "Estaciones", (6.5, 4, 0), samples=0)
    w.add("dado-telesqui", footing(), "Estaciones", (6.5, 0, 0), samples=0)
    w.save("Cerler-telesquis.blend", "telesquis.json")


if __name__ == "__main__":
    main()
