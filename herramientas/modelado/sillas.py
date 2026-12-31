"""Vehículos, mordazas y balancines. Ejecutar en Python con bpy 4.5."""

from math import cos, sin, tau

from taller import (
    CHROME,
    DARK,
    ENAMEL,
    ICE,
    IRON,
    LEATHER,
    METAL,
    ORANGE,
    RED,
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
    blender,
    collection,
    snow,
    tint,
)

PITCH = 0.535
BLUE = (0x245289, ENAMEL)
STEEL_BLUE = (0x39505F, METAL)
STRAP = (0x48515A, VINYL)
EMBOSS = (0x626971, VINYL)


def joint(m, x, y, z, r, depth=0.03, n=10):
    m.revolve((x, y, z), Z, [(-depth, r), (depth * 0.76, r), (depth, r * 0.8)], ZINC, n)
    m.rod((x, y, z + depth), (x, y, z + depth + 0.009), r * 0.48, CHROME, 6)


def coil(m, a, b, r, turns):
    q = V(b) - V(a)
    up = q.normalized()
    u = up.cross(X if abs(up.x) < 0.8 else Z).normalized()
    v = up.cross(u)
    points = []
    for i in range(turns * 7 + 1):
        angle = i * tau / 7
        points.append(
            V(a) + q * (i / (turns * 7)) + r * (cos(angle) * u + sin(angle) * v)
        )
    m.tube(points, 0.008, IRON, 5)


def grip(fixed, small=False):
    """El punto local 0,0,0 está en el eje del cable, no en la cubierta."""
    m = Mesh()
    n = 6 if small else 12
    length = 0.29 if fixed else 0.486
    m.box((0.065, 0.044, 0), (0.214, 0.073, length), ZINC, 0.017 if not small else 0)
    m.box((0.213, 0.004, 0), (0.325, 0.107, 0.174), STEEL, 0.019 if not small else 0)
    m.rod((0.263, -0.024, 0), (0.542, -0.024, 0), 0.052, IRON, n)
    if small:
        return m
    for side in SIDES:
        z = side * (length * 0.5 - 0.043)
        m.box((-0.039, 0.008, z), (0.054, 0.096, 0.076), ZINC, 0.014)
        m.box((0.024, -0.024, z), (0.056, 0.067, 0.096), IRON, 0.013)
        m.rod((0.012, 0.067, z), (0.012, 0.103, z), 0.024, CHROME, 6)
        joint(m, 0.459, -0.029, side * 0.044, 0.043, 0.019)
    m.revolve(
        (0.526, -0.025, 0),
        Z,
        [(-0.095, 0.056), (-0.082, 0.071), (0.084, 0.071), (0.094, 0.058)],
        ZINC,
        14,
    )
    if fixed:
        m.box((0.213, 0.087, 0), (0.156, 0.065, 0.185), ZINC, 0.013)
        for z in SIDES:
            m.rod((0.219, 0.11, z * 0.046), (0.219, 0.135, z * 0.046), 0.022, IRON, 6)
    else:
        # Rodillos de circulación en el carril y tren de muelles.
        for sign in SIDES:
            for x in (0.191, 0.342):
                z = 0.26 * sign
                m.beam((x, 0.025, 0), (x, 0.073, z), 0.047, 0.062, ZINC)
                m.revolve(
                    (x, 0.073, z),
                    X,
                    [(-0.043, 0.044), (-0.031, 0.066), (0.031, 0.066), (0.043, 0.044)],
                    RUBBER,
                    12,
                )
                m.rod((x - 0.052, 0.073, z), (x + 0.052, 0.073, z), 0.026, STEEL, 8)
            m.beam(
                (0.06, 0.07, 0.159 * sign),
                (0.42, 0.156, 0.159 * sign),
                0.046,
                0.044,
                STEEL,
                0.006,
            )
            m.rod(
                (0.265, 0.08, 0.105 * sign),
                (0.265, 0.272, 0.105 * sign),
                0.027,
                CHROME,
                10,
            )
            coil(
                m, (0.265, 0.087, 0.105 * sign), (0.265, 0.225, 0.105 * sign), 0.045, 5
            )
        m.box((0.255, 0.256, 0), (0.136, 0.04, 0.32), IRON, 0.011)
        m.beam((0.236, 0.25, 0), (0.436, 0.328, 0), 0.037, 0.044, STEEL, 0.008)
        m.rod((0.434, 0.335, -0.037), (0.434, 0.335, 0.037), 0.067, RUBBER, 14)
    return m


def cab(n, kind, small=False):
    # Posición vertical relativa al eje del cable, incluidas las estaciones.
    m = Mesh()
    fixed = kind == "fija"
    modern = kind == "nueva"
    poma = kind == "poma"
    width = n * PITCH
    x = width * 0.5 + 0.047
    k = 5 if small else 9
    res = 1 if small else 5
    support = STEEL if modern or fixed else ZINC
    tube = 0.044 if n == 6 else 0.039
    rear = 0.232
    tip = -1.263 if not poma else -1.164
    # El gancho lateral deja pasar los trenes de poleas de la pilona.
    m.tube(
        [
            (0.526, -0.025, 0),
            (0.526, -0.404, 0.05),
            (0.357, -0.813, 0.16),
            (0.357, -1.092, 0.218),
            (0.015, -1.092, 0.225),
            (0.015, tip, 0.23),
        ],
        0.052 if n == 6 else 0.047,
        support,
        k,
        0.106,
        res,
    )
    if small:
        m.rod((0.08, 0.025, 0), (0.546, -0.02, 0), 0.066, ZINC, 5)
        m.box((0.048, 0.035, 0), (0.17, 0.133, 0.375), IRON)
    else:
        m.rod((0.526, -0.027, -0.08), (0.526, -0.027, 0.08), 0.068, ZINC, 12)
        m.rod((0.526, -0.027, -0.094), (0.526, -0.027, 0.094), 0.031, CHROME, 6)
    # Arco que recibe todos los asientos. Las dos esquinas son tangentes.
    lean = 0.72 if poma else 0.83 if modern else 0.84
    path = [
        (-x, -2.636, 0.16),
        (-x, -2.2, 0.254),
        (-x * lean, tip, rear),
        (x * lean, tip, rear),
        (x, -2.2, 0.254),
        (x, -2.636, 0.16),
    ]
    m.tube(path, tube, support, k, 0.22 if poma else 0.177, res)
    m.box(
        (0, tip, rear),
        (0.321, 0.175, 0.146),
        STEEL_BLUE if modern else IRON,
        0.019 if not small else 0,
    )
    if not small:
        for i in SIDES:
            joint(m, 0.124 * i, tip, rear, 0.023, 0.079, 8)
            m.beam(
                (0.085 * i, tip - 0.062, rear),
                (0.398 * i, tip + 0.013, rear),
                0.034,
                0.046,
                ZINC,
            )
            m.rod((x * i, -2.173, 0.132), (x * i, -2.173, 0.327), 0.073, IRON, 10)
            m.box((x * i, -2.169, 0.307), (0.093, 0.055, 0.026), YELLOW, 0.009)
        m.box((0, tip, rear + 0.08), (0.172, 0.092, 0.01), ICE)
        for i in (-1, 0, 1):
            m.box((0.038 * i, tip, rear + 0.088), (0.019, 0.066, 0.007), DARK)
    # Bastidor con base y dos travesaños. La espuma es una pieza por plaza.
    m.rod((-x, -2.704, 0.168), (x, -2.704, 0.168), 0.051, IRON, k)
    m.rod((-x, -2.686, -0.291), (x, -2.686, -0.291), 0.029, ZINC, k)
    m.rod((-x, -2.134, 0.304), (x, -2.134, 0.304), 0.029, ZINC, k)
    m.box(
        (0, -2.689, -0.041),
        (width + 0.04, 0.067, 0.558),
        ZINC,
        0.023 if not small else 0,
    )
    back = (0x2F4251, VINYL) if modern else LEATHER
    frame = (X, V((0, 0.989, 0.148)), V((0, -0.148, 0.989)))
    if small:
        m.box((0, -2.363, 0.211), (width, 0.451, 0.119), back, frame=frame)
        m.box((0, -2.61, -0.056), (width, 0.105, 0.555), RUBBER)
        for i in range(1, n):
            m.box(
                ((i - n * 0.5) * PITCH, -2.363, 0.211),
                (0.013, 0.435, 0.137),
                STRAP,
                frame=frame,
            )
    else:
        m.box((0, -2.355, 0.285), (width + 0.018, 0.432, 0.052), ZINC, 0.014, frame)
        m.box(
            (0, -2.352, 0.319),
            (width - 0.059, 0.35, 0.017),
            STEEL_BLUE if modern else DARK,
            0.006,
            frame,
        )
        for i in range(n):
            u = (i - (n - 1) * 0.5) * PITCH
            m.box(
                (u, -2.611, -0.059),
                (0.523, 0.141, 0.559),
                tint(LEATHER, 1 + (i % 3) * 0.035),
                0.054,
                steps=3,
            )
            m.box(
                (u, -2.345, 0.201), (0.522, 0.451, 0.137), back, 0.051, frame, steps=3
            )
            m.box((u, -2.172, 0.159), (0.425, 0.019, 0.016), STRAP, 0.012, frame, 2)
            m.box((u, -2.635, -0.333), (0.436, 0.006, 0.009), STRAP, 0.005)
            if modern:
                m.box((u, -2.234, 0.137), (0.417, 0.081, 0.035), BLUE, 0.012, frame, 2)
                m.box((u, -2.229, 0.115), (0.186, 0.012, 0.012), ICE, 0.004)
            for s in SIDES:
                # Ribete y costuras del acolchado.
                m.rod(
                    (u + s * 0.207, -2.5, 0.103),
                    (u + s * 0.207, -2.186, 0.15),
                    0.004,
                    EMBOSS,
                    4,
                )
                m.rod(
                    (u + s * 0.211, -2.541, -0.286),
                    (u + s * 0.211, -2.541, 0.115),
                    0.004,
                    EMBOSS,
                    4,
                )
                joint(m, u + s * 0.225, -2.351, 0.337, 0.018, 0.009, 6)
        for i in range(n + 1):
            u = (i - n * 0.5) * PITCH
            m.tube(
                [
                    (u, -2.705, -0.297),
                    (u, -2.71, 0.292),
                    (u, -2.506, 0.334),
                    (u, -2.134, 0.349),
                ],
                0.017,
                STEEL,
                6,
                0.095,
                3,
            )
    for s in SIDES:
        m.tube(
            [(x * s, -2.165, 0.245), (x * s, -2.706, 0.206), (x * s, -2.69, -0.321)],
            tube * 0.78,
            ZINC,
            k,
            0.088,
            res,
        )
        m.tube(
            [(x * s, -2.445, 0.171), (x * s, -2.389, -0.236), (x * s, -2.648, -0.28)],
            tube * 0.59,
            IRON,
            k,
            0.081,
            res,
        )
        if not small:
            m.beam(
                (x * s, -2.426, 0.084),
                (x * s, -2.399, -0.195),
                0.057,
                0.04,
                RUBBER,
                0.014,
            )
            for j in range(3):
                m.box(
                    ((x - 0.213 + 0.069 * j) * s, -2.356, 0.36),
                    (0.04, 0.081, 0.008),
                    RED if j != 1 else ICE,
                )
    return m


def rest_bar(m, u, small):
    """T de dos plazas: 61 cm de punta a punta, con el tubo en el centro.

    La goma queda justo bajo la suela de quien ya va sentado en la línea.
    """
    k = 5 if small else 9
    m.tube(
        [
            (u, -0.117, -0.768),
            (u, -0.23, -0.81),
            (u, -0.986, -0.81),
            (u, -1.016, -0.835),
        ],
        0.02,
        STEEL,
        k,
    )
    m.rod((u - 0.279, -1.018, -0.835), (u + 0.279, -1.018, -0.835), 0.026, IRON, k)
    if small:
        return
    for sign in SIDES:
        x = u + sign * 0.17
        m.box((x, -1.009, -0.835), (0.27, 0.04, 0.096), RUBBER, 0.014)
        for z in SIDES:
            m.rod(
                (x - 0.118, -0.985, -0.835 + 0.027 * z),
                (x + 0.118, -0.985, -0.835 + 0.027 * z),
                0.005,
                ZINC,
                5,
            )
    m.box((u, -0.146, -0.804), (0.078, 0.106, 0.066), ORANGE, 0.014)
    m.box((u, -0.144, -0.839), (0.06, 0.046, 0.006), ICE)


def rest_wedge(m, u, small):
    """Apoyo individual de Castanesa: tubo acodado entre las piernas, tope
    contra el deslizamiento a media altura y un taco triangular para las dos
    tablas, con el lado ancho hacia delante."""
    m.tube(
        [
            (u, -0.113, -0.774),
            (u, -0.17, -0.812),
            (u, -0.47, -0.868),
            (u, -1.002, -0.829),
        ],
        0.016,
        STEEL,
        4 if small else 9,
        None if small else 0.09,
        3,
    )
    if small:
        m.rod((u - 0.09, -1.0, -0.86), (u + 0.09, -1.0, -0.86), 0.02, RUBBER, 4)
        return
    outline = rounded_plan([(-0.112, -0.893), (0.112, -0.893), (0, -0.757)], 0.026)
    rows = []
    for y, inset in ((-1.029, 0.92), (-1.022, 1), (-0.988, 1), (-0.98, 0.93)):
        rows.append([(u + x * inset, y, -0.848 + (z + 0.848) * inset) for x, z in outline])
    m.loft(rows, RUBBER, top=RUBBER, bottom=RUBBER)
    # Tope delgado del lado de la persona, soldado al tubo.
    guard = [(-0.262, -0.82), (-0.392, -0.845), (-0.372, -0.774), (-0.318, -0.758)]
    m.loft(
        [[(u + sign * 0.013, y, z) for y, z in guard] for sign in SIDES],
        RUBBER,
        top=RUBBER,
        bottom=RUBBER,
    )


def rounded_plan(corners, radius, steps=3):
    """Contorno en planta (x, z) con las esquinas redondeadas."""
    out = []
    for i, b in enumerate(corners):
        a, c = corners[i - 1], corners[(i + 1) % len(corners)]
        arms = []
        for q in (a, c):
            d = ((q[0] - b[0]) ** 2 + (q[1] - b[1]) ** 2) ** 0.5
            arms.append((b[0] + (q[0] - b[0]) * radius / d, b[1] + (q[1] - b[1]) * radius / d))
        for j in range(steps + 1):
            t = j / steps
            out.append(
                tuple(
                    (1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r
                    for p, q, r in zip(arms[0], b, arms[1])
                )
            )
    return out


def restraint(n, small=False, single=False):
    """Eje X por los dos cojinetes laterales. El juego aplica el ángulo.

    Las sillas de los noventa llevan un tubo cada dos plazas y una T. En
    Castanesa (`single`) cada plaza tiene el suyo.
    """
    m = Mesh()
    half = n * PITCH * 0.5 + 0.101
    m.tube(
        [
            (-half, 0, 0),
            (-half, -0.094, -0.639),
            (-half + 0.084, -0.111, -0.778),
            (half - 0.084, -0.111, -0.778),
            (half, -0.094, -0.639),
            (half, 0, 0),
        ],
        0.024,
        ZINC,
        5 if small else 9,
        0.078,
        2 if small else 5,
    )
    for i in range(n) if single else range(1, n, 2):
        u = (i + 0.5 * single - 0.5 * n) * PITCH
        (rest_wedge if single else rest_bar)(m, u, small)
        if small:
            continue
        # Fundas de agarre a los dos lados del tubo.
        reach, grip = (0.134, 0.082) if single else (0.254, 0.142)
        for x in (u - reach, u + reach):
            m.rod((x - grip, -0.111, -0.778), (x + grip, -0.111, -0.778), 0.031, RUBBER, 10)
    if not small:
        for i in SIDES:
            q = i * half
            m.rod((q - i * 0.105, 0, 0), (q + i * 0.038, 0, 0), 0.044, ZINC, 10)
            m.rod((q + i * 0.036, 0, 0), (q + i * 0.052, 0, 0), 0.024, CHROME, 6)
            m.rod((q, -0.043, -0.27), (q, -0.077, -0.525), 0.03, STRAP, 10)
    return m


def ladder():
    """Cuatro peldaños y un amarre. Se repite a escala junto al fuste."""
    m = Mesh()
    for s in SIDES:
        x = s * 0.213
        m.box((x, 0.6, 0.607), (0.041, 1.2, 0.063), ZINC)
        m.box((x, 0.234, 0.395), (0.037, 0.087, 0.426), IRON, 0.004)
        m.rod(
            (x + s * 0.018, 0.234, 0.551),
            (x + s * 0.035, 0.234, 0.551),
            0.026,
            STEEL,
            6,
        )
        m.beam((x, 0.271, 0.412), (x, 0.496, 0.592), 0.019, 0.034, STEEL)
    for i in range(4):
        y = 0.128 + i * 0.30
        m.rod((-0.231, y, 0.606), (0.231, y, 0.606), 0.016, STEEL, 7)
    # Guía anticaídas y grapa de unión a la escalera.
    m.rod((0, 0, 0.667), (0, 1.2, 0.667), 0.009, CHROME, 6, cap=False)
    m.box((0, 0.428, 0.639), (0.044, 0.075, 0.075), IRON, 0.006)
    return m


def flange():
    """Unión de los tramos cónicos, referida a un radio de 40 cm."""
    m = Mesh()
    for s in SIDES:
        m.revolve(
            (0, 0, 0),
            Y * s,
            [
                (0.003, 0.39),
                (0.004, 0.494),
                (0.039, 0.494),
                (0.043, 0.484),
                (0.043, 0.417, snow(ZINC, 0.37) if s == 1 else ZINC),
                (0.064, 0.395),
            ],
            ZINC,
            36,
            False,
        )
    m.revolve((0, 0, 0), Y, [(-0.007, 0.478), (0.007, 0.478)], IRON, 36, False)
    for i in range(16):
        a = tau * (i + 0.5) / 16
        x = 0.453 * cos(a)
        z = 0.453 * sin(a)
        m.rod((x, -0.061, z), (x, 0.067, z), 0.023, IRON, 6)
        m.rod((x, 0.043, z), (x, 0.049, z), 0.03, STEEL, 9)
        m.rod((x, 0.061, z), (x, 0.078, z), 0.014, ZINC, 8)
    return m


def head(r, modern):
    m = Mesh()
    paint = ZINC if modern else (0x304747, ENAMEL)
    # Travesaño en doble T con cartelas y plataformas en los extremos.
    m.box((0, 0.776, 0), (r * 2 + 0.32, 0.318, 0.08), paint)
    for f in SIDES:
        m.box(
            (0, 0.775 + 0.161 * f, 0),
            (r * 2 + 0.46, 0.043, 0.436),
            snow(paint, 0.46) if f > 0 else paint,
            0.008,
        )
    m.box((0, 0.975, 0), (0.93, 0.132, 0.57), IRON, 0.014)
    for side in SIDES:
        x = r * side
        m.beam((0, -0.741, 0), (x - 0.29 * side, 0.625, 0), 0.094, 0.151, paint, 0.011)
        # La articulación del balancín puede trabajar por arriba o por abajo.
        m.box((x - 0.312 * side, 0.167, 0), (0.177, 1.18, 0.495), paint, 0.018)
        m.box((x - 0.546 * side, 1.06, 0), (0.763, 0.121, 4.14), ZINC)
        for k in range(-19, 20):
            m.box(
                (x - 0.546 * side, 1.123, 0.103 * k),
                (0.741, 0.018, 0.036),
                snow(STEEL, 0.47),
            )
        for z in (-1.99, 0, 1.99):
            m.rod(
                (x - 0.889 * side, 1.02, z),
                (x - 0.889 * side, 2.073, z),
                0.023,
                STEEL,
                7,
            )
            m.beam(
                (x - 0.346 * side, 0.526, 0),
                (x - 0.346 * side, 1.01, z),
                0.049,
                0.082,
                IRON,
            )
        for h in (1.621, 2.054):
            m.tube(
                [
                    (x - 0.891 * side, h, -2),
                    (x - 0.891 * side, h, 2),
                    (x - 0.266 * side, h, 2),
                ],
                0.024,
                STEEL,
                7,
                0.065,
                3,
            )
        for j in SIDES:
            m.rod(
                (side * 0.269, 0.99, j * 0.18),
                (side * 0.269, 1.115, j * 0.18),
                0.034,
                ZINC,
                6,
            )
            m.beam(
                (x - 0.31 * side, 0.41, j * 0.078),
                (x - 0.043 * side, 0.651, j * 0.078),
                0.05,
                0.129,
                STEEL,
            )
        # Pasamanos curvos y descansillo por donde desemboca la escalera.
        x = side * 0.213
        m.tube(
            [
                (x, 0.788, 0.607),
                (x, 1.791, 0.607),
                (x, 1.791, 0.188),
                (x, 0.969, 0.188),
            ],
            0.024,
            ZINC,
            8,
            0.154,
        )
        m.beam((x, 0.392, 0.216), (x, 0.938, 0.487), 0.039, 0.061, IRON)
    for i in range(5):
        m.box((0, 0.997, 0.268 + 0.055 * i), (0.448, 0.034, 0.031), STEEL)
    m.box((0, 1.036, 0.542), (0.49, 0.046, 0.054), YELLOW)
    return m


def roller():
    """Rodillo independiente con banda de goma, flancos y tapa del buje."""
    m = Mesh()
    m.revolve(
        (0, 0, 0),
        X,
        [
            (-0.091, 0.055),
            (-0.087, 0.081),
            (-0.078, 0.084),
            (-0.078, 0.151),
            (-0.069, 0.188),
            (-0.053, 0.218),
            (-0.04, 0.218),
            (-0.034, 0.197, RUBBER),
            (0.034, 0.197, RUBBER),
            (0.04, 0.218),
            (0.053, 0.218),
            (0.069, 0.188),
            (0.078, 0.151),
            (0.078, 0.084),
            (0.087, 0.081),
            (0.091, 0.055),
        ],
        ZINC,
        24,
    )
    for s in SIDES:
        for i in range(6):
            a = tau * i / 6
            y, z = 0.123 * cos(a), 0.123 * sin(a)
            m.rod((s * 0.077, y, z), (s * 0.085, y, z), 0.011, IRON, 6)
        # Una marca breve permite ver el sentido de giro de la rueda.
        m.box((s * 0.08, 0.119, 0.027), (0.005, 0.048, 0.013), YELLOW)
    return m


def sheaves(stop=0, inside=1):
    """Dos ruedas solidarias. El origen coincide con el centro del cable."""
    m = Mesh()
    m.rod((-0.191, -0.286, 0), (0.191, -0.286, 0), 0.077, ZINC, 14)
    if not stop:
        m.rod(
            (0.091 * inside, -0.286, 0), (0.462 * inside, -0.286, 0), 0.093, STEEL, 14
        )
        m.rod((0.414 * inside, -0.286, 0), (0.475 * inside, -0.286, 0), 0.108, IRON, 8)
    for side in SIDES:
        m.rod((0.179 * side, -0.286, 0), (0.204 * side, -0.286, 0), 0.053, IRON, 10)
        m.rod((0.202 * side, -0.286, 0), (0.217 * side, -0.286, 0), 0.036, CHROME, 6)
    for side in SIDES:
        m.beam(
            (0.104 * side, -0.211, -0.351),
            (0.104 * side, -0.211, 0.351),
            0.035,
            0.112,
            STEEL,
            0.013,
        )
    for sign in SIDES:
        z = sign * 0.276
        m.rod((-0.165, -0.222, z), (0.165, -0.222, z), 0.054, IRON, 10)
        for side in SIDES:
            m.rod(
                (0.164 * side, -0.222, z),
                (0.183 * side, -0.222, z),
                0.036,
                CHROME,
                6,
            )
            m.box((0.126 * side, -0.173, z), (0.037, 0.069, 0.17), STEEL, 0.013)
    if stop:
        sign = stop
        m.box((0, -0.287, sign * 0.614), (0.335, 0.059, 0.175), IRON, 0.016)
        m.box((0, -0.248, sign * 0.614), (0.318, 0.044, 0.143), YELLOW, 0.009)
        m.rod((0, -0.294, sign * 0.577), (0, -0.496, sign * 0.695), 0.029, STEEL, 8)
        for side in SIDES:
            m.beam(
                (0.103 * side, -0.326, sign * 0.152),
                (0.103 * side, -0.282, sign * 0.618),
                0.04,
                0.066,
                ZINC,
                0.006,
            )
    return m


def link(side=1):
    """Biela entre pivotes. Distancia de referencia de 1,178 m."""
    m = Mesh()
    for x in (-0.147, 0.147):
        m.box((x, -0.041, 0.589 * side), (0.035, 0.158, 1.176), ZINC, 0.011)
        m.box((x, -0.127, 0.589 * side), (0.065, 0.021, 1.151), STEEL, 0.004)
        m.box((x, 0.039, 0.589 * side), (0.058, 0.019, 1.145), IRON)
        for z in (0, 1.178 * side):
            m.rod((x - 0.021, 0, z), (x + 0.021, 0, z), 0.089, ZINC, 16)
    return m


def run():
    w = Workshop("Cerler · Telesillas")
    for j, (n, kind) in enumerate(
        [(4, "clasica"), (4, "poma"), (4, "fija"), (6, "clasica"), (6, "nueva")]
    ):
        x = 4.5 * (j - 2)
        pos = (x, 3.8, 0)
        coll = f"{n} plazas · {kind}"
        w.add(f"silla-{n}-{kind}", cab(n, kind), coll, pos, 10)
        w.add(f"mordaza-{n}-{kind}", grip(kind == "fija"), coll, pos, 6)
        bar = restraint(n, single=kind == "nueva")
        w.add(f"seguro-{n}-{kind}", bar, coll, (x, 3.8 - 2.173, 0.245), 6)
    wheel = None
    for n, r in [(4, 2.44), (6, 2.76)]:
        w.add(f"silla-{n}-linea", cab(n, "clasica", True), "", small=True, samples=4)
        w.add(f"seguro-{n}-linea", restraint(n, True), "", small=True, samples=2)
        if n == 6:
            bar = restraint(n, True, True)
            w.add(f"seguro-{n}-nueva-linea", bar, "", small=True, samples=2)
        for sign in SIDES:
            modern = sign > 0
            x = 4.27 * sign
            z = n * 3.1 - 20.0
            coll = f"Pilonas de {n} plazas · " + ("zinc" if modern else "esmalte")
            name = f"yugo-{n}-" + ("zinc" if modern else "pintado")
            w.add(name, head(r, modern), coll, (x, 3, z), 6)
            for s in SIDES:
                primary = n == 4 and not modern and s == -1
                prefix = f"poleas-{n}-{sign}-{s}"
                name = "balancines" if primary else prefix
                w.add(name, sheaves(inside=-s), coll, (x + s * r, 3, z), 6)
                for pair in (-1, 0, 1):
                    for az in SIDES:
                        pos = (x + s * r, 3 - 0.222, z + pair * 1.178 + az * 0.276)
                        if wheel is None:
                            wheel = w.add("rodillo", roller(), coll, pos, 6)
                        else:
                            instance = wheel.copy()
                            instance.name = f"{prefix}-rueda-{pair}-{az}"
                            instance["clave_cerler"] = instance.name
                            instance.location = blender(pos)
                            collection(coll, w.main).objects.link(instance)
                for end in SIDES:
                    master = primary and end == 1
                    key = "balancin-extremo" if master else f"{prefix}-par-{end}"
                    w.add(
                        key, sheaves(stop=end), coll, (x + s * r, 3, z + 1.178 * end), 6
                    )
                    key = "biela-balancin" if master else f"{prefix}-biela-{end}"
                    w.add(key, link(end), coll, (x + s * r, 3 - 0.286, z), 6)
    w.add("tramo-escalera", ladder(), "Montaje del fuste", (0, 0.17, -4))
    w.add("brida", flange(), "Montaje del fuste", (0, 0.77, -4))
    # Distintos conjuntos del archivo editable comparten malla en la web.
    w.models = {
        k: v
        for k, v in w.models.items()
        if not k.startswith("poleas-")
        and (
            not k.startswith("mordaza-") or k in ("mordaza-4-fija", "mordaza-4-clasica")
        )
        and (not k.startswith("seguro-") or k.endswith(("clasica", "nueva", "linea")))
    }
    w.save("Cerler-telesillas.blend", "sillas.json")


if __name__ == "__main__":
    run()
