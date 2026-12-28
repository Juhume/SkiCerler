"""Envolventes y maquinaria de las terminales de Cerler, en metros."""

from math import cos, pi, sin, tau

from taller import (
    CHROME,
    DARK,
    ENAMEL,
    ICE,
    IRON,
    METAL,
    RUBBER,
    SHELL,
    SIDES,
    SMOKED,
    STEEL,
    YELLOW,
    ZINC,
    Mesh,
    V,
    Workshop,
    X,
    Y,
    rectangle,
    snow,
    tint,
)

BLUE = (0x195795, SHELL)
COBALT = (0x1C3864, SHELL)
NAVY = (0x182F49, SHELL)
SEA = (0x1F5664, SHELL)
LIME = (0x75A226, ENAMEL)
FROST = snow(ICE, 0.925)
SLATE = (0x566776, SHELL)
# Vidrio ahumado de la sala de máquinas. No se repite el interior
# de las cafeterías en las superficies curvas de estos remontes.
TINT = (0x194263, SMOKED)
SMOKE = (0x132937, SMOKED)
MACHINE = (0x445C69, METAL)
HUB = (0x962733, SHELL)
SIGN = (0x102939, ENAMEL)


def ring(w, front, back, y, radius, steps=4):
    return [
        (x, y, (front + back) * 0.5 - z)
        for x, z in rectangle(w, front - back, radius, steps)
    ]


def sign(m, where, width, side=0):
    dims = (0.089, width * 0.158, width) if side else (width, width * 0.158, 0.089)
    m.box(where, dims, SIGN, 0.023, steps=2)
    for s in SIDES:
        a = (s * 0.473 * width) if not side else 0
        b = (s * 0.473 * width) if side else 0
        m.box(
            (where[0] + a, where[1] + 0.078 * width, where[2] + b),
            (0.053, 0.036, 0.053),
            STEEL,
        )


def drive(m, r, front=3.92, back=-10.64):
    m.box(
        (0, -0.466, (front + back) * 0.5),
        (1.54, 0.376, front - back - 2.37),
        ZINC,
        0.073,
    )
    m.revolve(
        (0, 0, 0),
        Y,
        [(-0.743, 0.741), (-0.692, 0.916), (-0.53, 1.08), (-0.303, 1.24)],
        STEEL,
        28,
    )
    for side in SIDES:
        x = r * side
        m.box(
            (x, -0.416, (back + 1.141) * 0.5), (0.38, 0.334, 1.141 - back), IRON, 0.026
        )
        m.box(
            (x - 0.365 * side, -0.434, (back + 1.02) * 0.5),
            (0.18, 0.19, 1.02 - back),
            ZINC,
        )
        for i in range(13):
            z = -0.751 * i
            m.rod((x - 0.165, -0.539, z), (x + 0.165, -0.539, z), 0.129, RUBBER, 10)
            m.rod((x - 0.198, -0.539, z), (x + 0.198, -0.539, z), 0.073, ZINC, 8)
            m.rod((x - 0.214, -0.539, z), (x + 0.214, -0.539, z), 0.028, CHROME, 6)
            m.box((x - side * 0.321, -0.491, z), (0.105, 0.27, 0.12), STEEL)
        for z in [back + 0.72, -7.07, -3.9, -1.23, 0.86]:
            m.beam((0.5 * side, -0.47, z), (x, -0.28, z), 0.159, 0.117, STEEL)
            m.box((side * (r + 0.622), -0.378, z), (0.392, 0.104, 0.186), IRON, 0.018)
            m.box((side * (r + 0.622), -0.438, z), (0.299, 0.024, 0.122), ICE)
        # Rejilla de ventilación en el testero de salida a línea.
        for i in range(6):
            m.box(
                (side * (r - 0.45), -0.221 + 0.057 * i, back + 0.034),
                (0.643, 0.022, 0.088),
                DARK,
            )
    for k in range(13):
        t = k * pi / 12
        m.box((r * cos(t), -0.538, r * sin(t)), (0.202, 0.156, 0.211), IRON)
    for r0 in (r - 0.164, r + 0.161):
        m.tube(
            [(r0 * cos(i * pi / 25), -0.46, r0 * sin(i * pi / 25)) for i in range(26)],
            0.074,
            STEEL,
            7,
        )


def panels(m, rows):
    """Vinilo propio de formas facetadas, cortado por las juntas de la cubierta."""
    paints = [
        (k, ENAMEL)
        for k in (
            0x051A33,
            0x092D59,
            0x03619B,
            0x008AAF,
            0x00AFC6,
            0x11BBC0,
            0xBEDCA4,
            0xEE3F3A,
            0xFF764C,
            0xBE1641,
            0x014273,
        )
    ]
    # Cada par describe dos triángulos. La circunferencia de los testeros
    # abarca 3+1+3 paños. En los laterales hay lamas de ancho variable.
    end = [(1, 9), (9, 7), (7, 8), (2, 3), (3, 4), (5, 4), (4, 10)]
    side = [
        (10, 6),
        (0, 10),
        (0, 1),
        (3, 1),
        (4, 3),
        (2, 4),
        (2, 1),
        (1, 9),
        (7, 9),
        (8, 7),
        (8, 0),
        (0, 1),
    ]
    for j in range(len(rows[0])):
        a, b = (V(p) for p in (rows[0][j - 1], rows[0][j]))
        c, d = (V(p) for p in (rows[1][j - 1], rows[1][j]))
        colors = side if j % 8 == 0 else [end[(j % 8) - 1]]
        for k, (i0, i1) in enumerate(colors):
            t = k / len(colors)
            u = (k + 1) / len(colors)
            p0, p1, p2, p3 = a.lerp(b, t), a.lerp(b, u), c.lerp(d, u), c.lerp(d, t)
            if (k + j) % 3 == 0:
                m.plate([p0, p1, p3], paints[i0])
                m.plate([p1, p2, p3], paints[i1])
            else:
                m.plate([p0, p1, p2], paints[i0])
                m.plate([p0, p2, p3], paints[i1])


def trapezoid(r, color, molino=False):
    # Familia de finales de los noventa. La sala de máquinas se estrecha
    # hacia el techo y tiene un testero de caras planas.
    m = Mesh()
    front = 4.022
    back = -11.54
    w = 2 * r + 2.73

    def layer(height, pad):
        return ring(w + 2 * pad, front + pad, back - pad, height, 2.77 + pad, 3)

    hull = [
        layer(y, pad)
        for y, pad in [
            (-0.342, -0.284),
            (0.043, -0.021),
            (0.118, 0),
            (0.178, 0),
            (1.151, -0.456),
            (1.987, -0.845),
            (2.386, -1.031),
            (2.453, -1.024),
            (2.543, -1.071),
        ]
    ]
    m.loft(hull[:4], [ICE, STEEL, ICE], bottom=ICE)
    if molino:
        panels(m, hull[3:5])
    else:
        m.loft(hull[3:5], color)
    m.loft(
        hull[4:], [(0x0C121E, SMOKED) if molino else SMOKE, ICE, IRON, FROST], top=FROST
    )
    # Juntas de la chapa, cristales inclinados y montantes de aluminio.
    for sign0 in SIDES:
        for i in range(3):
            x = (i - 1) * 0.84
            z0 = front if sign0 == 1 else back
            m.beam(
                (x, 1.133, z0 - 0.43 * sign0),
                (x, 2.01, z0 - 0.841 * sign0),
                0.044,
                0.047,
                STEEL,
            )
        for i in range(13):
            z = -8.76 + 0.818 * i
            m.beam(
                (sign0 * (w * 0.5 - 0.452), 1.129, z),
                (sign0 * (w * 0.5 - 0.84), 1.999, z),
                0.051,
                0.053,
                STEEL,
            )
            if not molino:
                m.beam(
                    (sign0 * (w * 0.5 + 0.002), 0.151, z),
                    (sign0 * (w * 0.5 - 0.457), 1.151, z),
                    0.015,
                    0.014,
                    tint(color, 0.74),
                )
        for z in (front - 2.77, back + 2.77):
            m.beam(
                (sign0 * (w * 0.5 - 0.005), 0.16, z),
                (sign0 * (w * 0.5 - 1.024), 2.391, z),
                0.068,
                0.068,
                ICE,
            )
        if not molino:
            sign(m, (sign0 * (w * 0.5 - 0.041), 0.623, -3.33), 4.715, sign0)
    for j in [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]:
        a = layer(1.13, -0.439)
        b = layer(2.008, -0.821)
        m.beam(a[j], b[j], 0.042, 0.046, STEEL)
    if not molino:
        sign(m, (0, 0.637, 4.002), 2.683)
    else:
        for bot, top in zip(hull[4], hull[6]):
            m.beam(bot, top, 0.033, 0.031, ICE)
        for i in [3, 4, 5, 6]:
            row = hull[i]
            for j, p in enumerate(row):
                m.beam(row[j - 1], p, 0.02, 0.021, STEEL if i == 3 else ICE)
    for i in (-6.85, -1.57):
        m.box((0, 2.573, i), (1.956, 0.155, 1.24), IRON, 0.034)
        m.box((0, 2.684, i), (2.016, 0.087, 1.31), FROST, 0.036)
    drive(m, r, front, back)
    return m


def arched(r, castanesa):
    # Castanesa tiene una cubierta de vidrio continua con arcos blancos,
    # Rincón del Cielo tiene una franja verde y las esquinas de menor radio.
    m = Mesh()
    front = 4.15
    back = -13.92 if castanesa else -11.24
    width = r + 1.17
    band = COBALT if castanesa else SEA
    strip = ICE if castanesa else LIME
    m.loft(
        [
            ring(2 * width + 2 * d, front + d, back - d, y, 1.008 + d)
            for d, y in [
                (-0.334, -0.32),
                (-0.049, -0.015),
                (0, 0.047),
                (0, 0.38),
                (-0.037, 0.51),
            ]
        ],
        [STEEL, ICE, band, strip],
        DARK,
        ICE,
    )

    def roof(i):
        # Perfil longitudinal del arco elíptico.
        a = pi * i / 16
        return (width - 0.058) * cos(a), 0.503 + (2.594 if castanesa else 2.28) * sin(a)

    for i in range(16):
        x, y = roof(i)
        u, v = roof(i + 1)
        if castanesa:
            paint = TINT if i < 6 or i >= 10 else SLATE
        else:
            paint = SMOKE if i < 5 or i >= 11 else SLATE
        m.plate(
            [
                (x, y, front - 0.164),
                (u, v, front - 0.164),
                (u, v, back + 0.164),
                (x, y, back + 0.164),
            ],
            snow(paint, 0.904) if 5 < i < 10 else paint,
        )
    length = front - back - 0.33
    count = 20 if castanesa else 17
    for j in range(count + 1):
        z = front - 0.165 - length * j / count
        m.tube([(*roof(i), z) for i in range(17)], 0.04 if j % 5 else 0.068, ICE, 6)
        for s in SIDES:
            m.box((s * (width - 0.054), 0.469, z), (0.161, 0.092, 0.134), STEEL)
    for side, z in [(1, front), (-1, back)]:
        m.box(
            (0, 1.702, z - side * 0.18),
            (width * 2 + 0.123, 2.989, 0.41),
            band,
            0.147,
            steps=3,
        )
        m.box(
            (0, 1.715, z + side * 0.041), (width * 2 - 0.683, 2.313, 0.05), TINT, 0.017
        )
        for j in range(-4, 5):
            m.box(
                ((width - 0.337) * j / 4, 1.72, z + side * 0.084),
                (0.065, 2.326, 0.092),
                STEEL,
                0.013,
            )
        for s in SIDES:
            m.box(
                (0, 1.715 + 1.164 * s, z + side * 0.073),
                (width * 2 - 0.587, 0.071, 0.104),
                steel_edge(s),
                0.013,
            )
    sign(m, (0, 1.744, front + 0.176), 3.527)
    for s in SIDES:
        sign(m, (s * (width + 0.053), 0.142, -3.612), 4.75, s)
    drive(m, r, front, back)
    return m


def steel_edge(s):
    return ZINC if s < 0 else snow(STEEL, 0.381)


def catwalk(m, p, q, y, depth, axis=X, snowy=True):
    """Tramex con rodapié y barandilla tubular, orientada según el borde."""
    p = V(p)
    q = V(q)
    m.beam(p + axis * depth * 0.5, q + axis * depth * 0.5, depth, 0.08, ZINC)
    m.beam(p + Y * 0.05, q + Y * 0.05, 0.032, 0.17, STEEL)
    if snowy:
        m.beam(
            p + axis * depth * 0.5 + Y * 0.05,
            q + axis * depth * 0.5 + Y * 0.05,
            abs(depth) * 0.93,
            0.041,
            FROST,
        )
    for h in (0.48, y):
        m.rod(p + Y * h, q + Y * h, 0.023, STEEL, 6)
    count = int((q - p).length / 1.49) + 1
    for j in range(count + 1):
        a = p.lerp(q, j / count)
        m.rod(a, a + Y * y, 0.029, STEEL, 6)


def low_poma(r):
    # Gallinero. Faldón blanco bajo con nervaduras y acceso exterior a la pasarela.
    m = Mesh()
    front = 3.991
    back = -12.54
    w = 2 * r + 2.357

    def layer(y, offset):
        return ring(w + 2 * offset, front + offset, back - offset, y, 1.53 + offset, 2)

    heights = [
        (-0.429, -0.592),
        (-0.295, -0.214),
        (-0.269, -0.173),
        (-0.227, -0.157),
        (-0.151, -0.123),
        (0.067, -0.032),
        (0.164, -0.023),
        (0.183, 0),
        (0.226, 0),
        (0.256, -0.026),
        (0.647, -0.03),
        (0.68, -0.009),
        (0.723, -0.009),
        (0.754, -0.058),
        (0.996, -0.18),
        (1.074, -0.227),
        (1.125, -0.247),
    ]
    m.loft(
        [layer(y, d) for y, d in heights],
        [
            IRON,
            STEEL,
            DARK,
            ZINC,
            ICE,
            ICE,
            STEEL,
            ICE,
            ICE,
            ICE,
            STEEL,
            ICE,
            ICE,
            ICE,
            NAVY,
            FROST,
        ],
        FROST,
        IRON,
    )
    for s in SIDES:
        for i in range(13):
            z = back + 1.549 + i * 1.092
            m.beam(
                (s * (w * 0.5 - 0.133), -0.226, z),
                (s * (w * 0.5 - 0.015), 0.734, z),
                0.015,
                0.026,
                ZINC,
            )
            m.beam(
                (s * (w * 0.5 - 0.017), 0.73, z),
                (s * (w * 0.5 - 0.171), 1.017, z),
                0.024,
                0.037,
                STEEL,
            )
        for z in [back + 0.082, front - 0.082]:
            sign0 = 1 if z > 0 else -1
            m.beam(
                (s * 1.96, -0.257, z - 0.044 * sign0),
                (s * 1.68, 1.043, z - 0.114 * sign0),
                0.122,
                0.185,
                IRON,
            )
        sign(m, (s * (w * 0.5 + 0.039), 0.426, -3.63), 4.61, s)
        x = s * 2.114
        catwalk(m, (x, 1.146, front - 0.611), (x, 1.146, 0.52), 1.096, -1.45 * s)
    m.box((0, 1.451, 1.54), (2.581, 0.975, 2.14), NAVY, 0.182, steps=3)
    m.box((0, 1.952, 1.54), (2.519, 0.107, 1.897), FROST, 0.04)
    m.box((0, 0.477, front - 0.041), (3.799, 1.279, 0.194), NAVY, 0.061)
    for x in (-1.68, 1.68):
        for j in range(8):
            m.box((x, 0.185 + j * 0.088, front + 0.075), (0.302, 0.046, 0.048), IRON)
    sign(m, (0, 0.538, front + 0.132), 2.72)
    for x in (-0.417, 0.417):
        m.tube(
            [
                (x, 0.833, front + 0.122),
                (x, 2.135, front + 0.122),
                (x, 2.135, front - 0.686),
                (x, 1.271, front - 1.153),
            ],
            0.032,
            STEEL,
            7,
            0.13,
        )
    for i in range(3):
        m.box(
            (0, 0.803 + 0.154 * i, front + 0.074 - 0.219 * i),
            (0.88, 0.057, 0.237),
            ZINC,
        )
    drive(m, r, front, back)
    return m


def bullwheel(red=False, modern=False):
    m = Mesh()
    r = 2.44
    paint = (HUB if red else ICE) if modern else IRON
    rim = [
        (-0.11, r - 0.305),
        (-0.132, r - 0.286),
        (-0.107, r - 0.052),
        (-0.078, r + 0.012),
        (-0.059, r + 0.012),
        (-0.044, r - 0.033, RUBBER),
        (0.044, r - 0.033, RUBBER),
        (0.059, r + 0.012),
        (0.078, r + 0.012),
        (0.115, r - 0.057),
        (0.129, r - 0.282),
        (0.105, r - 0.305),
        (-0.11, r - 0.305),
    ]
    m.revolve((0, 0, 0), Y, rim, paint, 96, False)
    m.revolve(
        (0, 0, 0),
        Y,
        [
            (-0.255, 0.268),
            (-0.224, 0.416),
            (-0.174, 0.59),
            (-0.089, 0.604),
            (-0.061, 0.506),
            (0.117, 0.558),
            (0.161, 0.616),
            (0.208, 0.395),
            (0.251, 0.277),
        ],
        paint,
        48,
    )
    count = 6 if modern else 10
    for i in range(count):
        d = V((cos(tau * i / count), 0, sin(tau * i / count)))
        side = d.cross(Y)
        if modern:
            outline = [
                (0.34, 0.392),
                (0.78, 0.174),
                (1.745, 0.165),
                (2.047, 0.339),
                (2.225, 0.609),
            ]
            a = [d * r + side * w for r, w in outline]
            a += [d * r - side * w for r, w in reversed(outline)]
            m.loft(
                [[p + h * Y for p in a] for h in (-0.109, 0.109)], paint, paint, paint
            )
            m.beam(0.54 * d - 0.113 * Y, 2.22 * d - 0.113 * Y, 0.079, 0.031, paint)
        else:
            for h in (-0.11, 0.11):
                m.beam(0.42 * d + h * Y, 2.21 * d + h * Y, 0.164, 0.035, paint)
            m.beam(0.416 * d, 2.213 * d, 0.065, 0.201, paint)
        for s in SIDES:
            p = d * 0.475 + side * 0.093 * s
            m.rod(p - Y * 0.22, p + Y * 0.21, 0.034, ZINC, 6)
        for t in (1.931, 2.048):
            m.rod(d * t - Y * 0.131, d * t + Y * 0.13, 0.015, STEEL, 6)
    return m


def fixed(modern=False, top=False):
    # Rueda independiente para que su avance siga el cable en cada instante.
    m = Mesh()
    r = 2.44
    paint = STEEL if modern else (0x234A44, SHELL)
    m.revolve(
        (0, 0, -0.076),
        Y,
        [(-0.346, 0.319), (0.232, 0.309), (0.291, 0.521), (0.712, 0.58)],
        ZINC,
        24,
    )
    m.box((0, 0.484, -1.96), (0.968, 0.449, 5.75), paint, 0.042)
    m.box((0, 0.663, -1.884), (1.032, 0.094, 5.79), FROST, 0.021)
    for side in SIDES:
        x = side * 2.812
        for z in (-0.353, -3.911):
            m.box((x * 0.483, 0.511, z), (2.987, 0.289, 0.304), paint, 0.024)
            m.box((x * 0.483, 0.663, z), (3.019, 0.044, 0.317), FROST)
            m.beam(
                (0, 0.523, z - 0.401), (x * 0.791, 0.527, z + 0.287), 0.099, 0.203, IRON
            )
        m.box((x, 0.651, -2.047), (0.203, 0.441, 4.717), paint, 0.016)
        m.box((x, 0.865, -2.047), (0.23, 0.054, 4.739), FROST)
        catwalk(
            m,
            (x * 1.122, 0.866, 0.361),
            (x * 1.122, 0.866, -4.372),
            0.963,
            -0.551 * side,
        )
        for z in (-3.82, -2.39, -0.902):
            m.rod((x, 0.509, z), (side * 2.317, 0.336, z), 0.066, ZINC, 8)
            m.box((side * r, 0.357, z), (0.537, 0.181, 1.219), STEEL, 0.03)
            for s in SIDES:
                p = (r * side, 0.211, z + s * 0.257)
                m.revolve(
                    p,
                    X,
                    [
                        (-0.123, 0.062),
                        (-0.08, 0.156),
                        (-0.052, 0.205),
                        (-0.044, 0.205),
                        (-0.035, 0.188, RUBBER),
                        (0.035, 0.188, RUBBER),
                        (0.044, 0.204),
                        (0.052, 0.205),
                        (0.08, 0.156),
                        (0.123, 0.062),
                    ],
                    ZINC,
                    14,
                )
                m.rod(V(p) - X * 0.176, V(p) + X * 0.176, 0.046, IRON, 8)
        m.box((x, 0.831, -4.341), (0.195, 0.126, 0.112), YELLOW, 0.02)
        # Riel circular de protección, alrededor del volante.
    m.tube(
        [(2.56 * cos(i * pi / 40), -0.048, 2.56 * sin(i * pi / 40)) for i in range(41)],
        0.038,
        STEEL,
        8,
    )
    for s in SIDES:
        m.tube(
            [
                (2.559 * s, -0.048, 0),
                (2.71 * s, -0.047, -0.481),
                (2.71 * s, 0.496, -0.483),
            ],
            0.038,
            STEEL,
            8,
            0.112,
        )
    if top and modern:
        m.box((0, 0.883, -0.114), (1.13, 0.53, 1.52), STEEL, 0.087, steps=2)
        m.box((0, 1.172, -0.114), (1.11, 0.099, 1.469), FROST, 0.039)
        for x in (-1.03, 1.03):
            m.rod((x, 0.683, -3.786), (x, 1.562, -3.786), 0.029, STEEL, 8)
        m.box((0, 0.88, -3.846), (2.436, 0.24, 0.093), YELLOW, 0.015)
        sign(m, (0, 1.399, -3.713), 2.424)
        return m
    if modern:
        # Sarrau, motor en la estación inferior. Arco poligonal y alero azul.
        width, front, back = 2.686, 2.735, -4.15
        cross = [
            (-width, 0.354),
            (-width - 0.08, 0.841),
            (-2.056, 2.123),
            (-1.349, 2.91),
            (-0.867, 3.073),
            (0.867, 3.073),
            (1.349, 2.91),
            (2.056, 2.123),
            (width + 0.08, 0.841),
            (width, 0.354),
        ]

        def profile(z, d):
            return [(x * (1.0 + d), y + (y - 0.7) * d, z) for x, y in cross]

        m.loft([profile(back, 0), profile(front, 0)], ICE, ICE, ICE)
        for i in range(8):
            z = front + (back - front) * i / 7
            m.tube(profile(z, 0.013), 0.067 if i in (0, 7) else 0.036, BLUE, 7)
        for i in range(3, 6):
            a = profile(back, 0.014)
            b = profile(front, 0.014)
            m.plate([a[i], a[i + 1], b[i + 1], b[i]], FROST)
        for s in SIDES:
            m.box(
                (s * (width + 0.063), 0.69, -0.941), (0.159, 0.565, 6.374), BLUE, 0.049
            )
            m.box((s * 1.124, 1.661, front + 0.052), (0.037, 2.072, 0.081), ZINC)
            m.box((s * 1.819, 0.65, front + 0.038), (0.97, 0.591, 0.11), BLUE, 0.053)
        m.box((0.63, 2.334, front + 0.056), (0.738, 0.764, 0.106), ZINC, 0.032)
        for i in range(12):
            m.box((0.63, 2.057 + 0.049 * i, front + 0.127), (0.682, 0.022, 0.069), IRON)
        sign(m, (0, 1.441, front + 0.113), 3.091)
        for side in SIDES:
            sign(m, (3.21 * side, 1.37, -2.064), 3.79, side)
    else:

        def layer(height, pad):
            return ring(
                4.128 + pad,
                1.623 + pad * 0.5,
                -4.033 - pad * 0.5,
                height,
                0.593 + 0.284 * pad,
                1,
            )

        m.loft(
            [
                layer(h, p)
                for h, p in [
                    (0.415, -0.481),
                    (0.679, 0),
                    (0.816, 0),
                    (1.42, 0),
                    (1.64, -0.14),
                    (1.819, -0.267),
                    (1.9, -0.266),
                    (1.987, -0.339),
                ]
            ],
            [paint, ZINC, paint, paint, paint, IRON, FROST],
            FROST,
            IRON,
        )
        for side in SIDES:
            sign(m, (3.208 * side, 1.394, -2.034), 3.749, side)
            for z in (-2.995, -1.459, -0.011):
                for i in range(6):
                    m.box(
                        (2.08 * side, 0.912 + 0.076 * i, z), (0.053, 0.038, 1.01), DARK
                    )
        sign(m, (0, 1.177, 1.68), 2.946)
    return m


def run():
    w = Workshop("Cerler · Terminales")
    models = [
        ("molino", "El Molino", trapezoid(2.44, COBALT, True)),
        ("batisielles", "Batisielles", trapezoid(2.44, SEA)),
        ("basibe", "Basibé", trapezoid(2.76, BLUE)),
        ("rincon", "Rincón del Cielo", arched(2.76, False)),
        ("castanesa", "Castanesa", arched(2.76, True)),
        ("gallinero", "Gallinero", low_poma(2.44)),
        ("sarrau", "Sarrau · Valle", fixed(True)),
        ("retorno", "Sarrau · Monte", fixed(True, True)),
        ("cogulla", "Cogulla y Robellons", fixed()),
    ]
    for j, (key, label, body) in enumerate(models):
        pos = ((j % 3 - 1) * 11.3, 4.45, 22 * (j // 3 - 1))
        w.add("terminal-" + key, body, label, pos, 6, 1.42)
        if j >= 6:
            w.add("volante-" + key, bullwheel(j == 6, j < 8), label, pos, 6)
    w.save("Cerler-terminales.blend", "terminales.json")


if __name__ == "__main__":
    run()
