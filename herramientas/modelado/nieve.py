"""Lanza de innivación y cañón de ventilador. Medidas estimadas en metros."""

from math import cos, pi, sin, tau

from taller import (
    BLACK,
    CHROME,
    DARK,
    ENAMEL,
    ICE,
    IRON,
    METAL,
    RED,
    RUBBER,
    SHELL,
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
    rectangle,
    snow,
)

PAD = (0xED4820, VINYL)
SEAM = (0xA43122, VINYL)
HOSE = (0x222836, VINYL)
GOLD = (0xBE8849, METAL)
BLUE = (0x1571A8, ENAMEL)
FROST = snow(ICE, 0.862)
LACQUER = (0xF5B91A, SHELL)


def guard(m, width, depth, top):
    def level(y, r):
        return [
            (x, y, -z) for x, z in rectangle(width + 2 * r, depth + 2 * r, 0.11 + r, 4)
        ]

    m.loft(
        [
            level(y, r)
            for y, r in [
                (-0.56, -0.027),
                (0.34, 0),
                (0.67, 0.009),
                (top - 0.24, -0.003),
                (top - 0.078, 0.002),
                (top - 0.026, -0.012),
                (top, -0.046),
            ]
        ],
        [PAD, PAD, PAD, PAD, SEAM, PAD],
        SEAM,
        PAD,
        True,
    )
    # Solapa y correas tensadas.
    for y in (0.22, top - 0.24):
        m.loft([level(y, 0.009), level(y + 0.044, 0.01)], SEAM)
        m.box(
            (0.012, y + 0.024, depth * 0.5 + 0.023), (0.161, 0.074, 0.025), DARK, 0.005
        )
        m.box(
            (0.012, y + 0.024, depth * 0.5 + 0.039), (0.04, 0.04, 0.019), STEEL, 0.004
        )
    m.box((-0.025, top * 0.49, depth * 0.5 + 0.012), (0.053, top + 0.036, 0.015), SEAM)
    for d in SIDES:
        m.box(
            (d * (width * 0.5 + 0.007), top - 0.42, 0.015),
            (0.013, 0.109, 0.178),
            ICE,
            0.006,
        )
        m.box(
            (d * (width * 0.5 + 0.019), top - 0.42, 0.015), (0.013, 0.054, 0.107), BLUE
        )
    m.box((0, top - 0.349, -depth * 0.5 - 0.005), (0.149, 0.162, 0.014), YELLOW, 0.019)
    m.plate(
        [
            (-0.059, top - 0.399, -depth * 0.5 - 0.013),
            (0.059, top - 0.399, -depth * 0.5 - 0.013),
            (0, top - 0.283, -depth * 0.5 - 0.013),
        ],
        BLACK,
    )


def panel(m, p, w):
    x, y, z = p
    m.box(p, (w, w * 1.17, w * 0.619), ICE, 0.018, steps=2)
    d = z + w * 0.31
    m.box((x, y + 0.055, d + 0.006), (w * 0.834, w * 0.609, 0.034), IRON, 0.014)
    m.box(
        (x - 0.027, y + 0.092, d + 0.025),
        (w * 0.412, w * 0.173, 0.01),
        (0x669FA4, SHELL),
    )
    for j in range(3):
        m.rod(
            (x - 0.058 + j * 0.041, y + 0.016, d + 0.022),
            (x - 0.058 + j * 0.041, y + 0.016, d + 0.039),
            0.012,
            ICE,
            7,
        )
    m.rod(
        (x + 0.087, y - 0.087, d), (x + 0.087, y - 0.087, d + 0.039), 0.043, YELLOW, 12
    )
    m.rod(
        (x + 0.087, y - 0.087, d + 0.032),
        (x + 0.087, y - 0.087, d + 0.082),
        0.033,
        RED,
        12,
        0.045,
    )
    for i in range(4):
        m.box((x - 0.063, y - 0.152 + i * 0.014, d + 0.001), (0.113, 0.008, 0.01), ZINC)
    for d0 in SIDES:
        m.rod(
            (x + w * d0 * 0.282, y - w * 0.561, z),
            (x + w * d0 * 0.282, y - w * 0.683, z),
            0.029,
            IRON,
            9,
        )


def lance():
    m = Mesh()
    guard(m, 0.563, 0.607, 1.386)
    m.revolve(
        (0, 0, 0),
        Y,
        [
            (1.365, 0.197),
            (1.412, 0.2),
            (1.452, 0.104),
            (1.568, 0.098),
            (1.582, 0.128, IRON),
            (1.64, 0.128, IRON),
            (1.654, 0.092),
            (1.832, 0.092),
        ],
        ZINC,
        18,
    )
    pivot = V((0, 1.89, 0))
    axis = V((0, 0.9486, -0.3165)).normalized()
    front = V((0, axis.z, -axis.y))

    def point(t, x=0, r=0):
        return pivot + axis * t + X * x + front * r

    m.revolve(
        pivot,
        axis,
        [
            (-0.29, 0.116),
            (-0.193, 0.118),
            (-0.143, 0.092),
            (0.252, 0.092),
            (0.279, 0.069),
            (2.03, 0.068),
            (2.064, 0.079),
            (2.122, 0.079),
            (2.141, 0.061),
            (4.666, 0.055),
            (4.693, 0.068),
            (4.741, 0.068),
            (4.752, 0.049),
            (5.709, 0.047),
        ],
        CHROME,
        14,
    )
    # Dos tubos longitudinales menores y dos orejetas de sujeción.
    for d in SIDES:
        m.rod(point(0.183, d * 0.069), point(5.65, d * 0.045), 0.009, STEEL, 6)
        m.beam(
            (0.118 * d, 1.565, 0.021),
            (0.118 * d, 1.947, -0.012),
            0.04,
            0.179,
            IRON,
            0.014,
        )
        m.rod(point(0, d * 0.09), point(0, d * 0.161), 0.077, ZINC, 12)
        m.rod(point(0, d * 0.16), point(0, d * 0.194), 0.046, STEEL, 6)
        # Latiguillos con bucle de servicio.
        m.tube(
            [
                (0.157 * d, 1.362, 0.098),
                (0.242 * d, 1.609, 0.209),
                (0.188 * d, 1.932, 0.193),
                point(0.44, 0.102 * d, -0.141),
                point(0.44, 0.067 * d, -0.04),
            ],
            0.025,
            HOSE,
            8,
            0.117,
        )
        m.rod(
            point(0.44, 0.088 * d, -0.11),
            point(0.44, 0.068 * d, -0.039),
            0.037,
            GOLD,
            8,
        )
    for t in (0.354, 0.521, 1.146, 3.257, 4.846, 5.584):
        radius = 0.093 if t < 2 else 0.076 if t < 4 else 0.06
        m.rod(point(t), point(t + 0.039), radius, BLUE if t < 0.52 else ZINC, 12)
    m.rod((0, 1.449, -0.103), point(0.96, 0, 0.098), 0.034, ZINC, 9)
    m.rod(point(0.46, 0, 0.122), point(0.96, 0, 0.098), 0.028, CHROME, 9)
    m.rod((0, 1.478, 0.05), (0, 1.478, 0.279), 0.047, IRON, 9)
    panel(m, (0, 1.598, 0.352), 0.298)
    m.tube(
        [
            (0.081, 1.453, 0.352),
            (0.098, 1.289, 0.353),
            (0.272, 1.26, 0.296),
            (0.278, 1.399, 0.156),
            (0.033, 1.459, 0.094),
        ],
        0.018,
        RUBBER,
        7,
        0.055,
    )
    # Cabeza angulada con varios bancos de boquillas y cierre de aluminio.
    m.revolve(
        pivot,
        axis,
        [
            (5.61, 0.054),
            (5.674, 0.084),
            (5.909, 0.08, DARK),
            (5.991, 0.075),
            (6.012, 0.045),
            (6.021, 0.034),
        ],
        STEEL,
        14,
    )
    for i in range(4):
        t = 5.695 + 0.071 * i
        m.rod(point(t), point(t + 0.015), 0.084, CHROME, 12)
        for j in (-1, 0, 1):
            d = (front + X * j * 0.76 + axis * (i * 0.08 + 0.129)).normalized()
            a = point(t + 0.024)
            m.rod(a + d * 0.061, a + d * 0.113, 0.022, GOLD, 7, 0.014)
            m.rod(a + d * 0.113, a + d * 0.119, 0.011, BLACK, 7)
    return m


def fan():
    m = Mesh()
    guard(m, 0.714, 0.754, 1.087)
    pivot = V((0, 2.489, 0))
    axis = V((0, 0.41, -0.912)).normalized()
    up = axis.cross(-X)

    def radial(a):
        return X * cos(a) + up * sin(a)

    def p(t, r=0, a=0):
        return pivot + axis * t + radial(a) * r

    # Plinto, anillo de giro, soportes con cabezal articulado y manómetro.
    m.revolve(
        (0, 0, 0),
        Y,
        [
            (1.031, 0.252),
            (1.127, 0.254),
            (1.18, 0.212),
            (1.432, 0.207),
            (1.454, 0.308),
            (1.51, 0.308),
            (1.515, 0.287, DARK),
            (1.541, 0.287, DARK),
            (1.55, 0.309),
            (1.608, 0.309),
            (1.633, 0.239),
        ],
        IRON,
        20,
    )
    m.box((0, 1.663, 0), (1.12, 0.148, 0.312), ZINC, 0.032)
    for i in range(12):
        a = i * pi / 6
        m.rod(
            (0.27 * cos(a), 1.593, 0.27 * sin(a)),
            (0.27 * cos(a), 1.635, 0.27 * sin(a)),
            0.021,
            CHROME,
            6,
        )
    for d in SIDES:
        m.tube(
            [(0.341 * d, 1.677, 0), (0.719 * d, 1.677, 0), (0.719 * d, 2.492, 0)],
            0.084,
            STEEL,
            10,
            0.153,
        )
        m.box((0.722 * d, 2.274, 0), (0.126, 0.556, 0.267), IRON, 0.037)
        m.revolve(
            pivot,
            d * X,
            [
                (0.45, 0.111),
                (0.702, 0.104),
                (0.737, 0.12),
                (0.814, 0.117),
                (0.849, 0.08, ZINC),
                (0.861, 0.03, CHROME),
                (0.871, 0.031, STEEL),
            ],
            STEEL,
            14,
        )
        m.rod((0.578 * d, 1.715, 0.041), (0.718 * d, 2.057, 0.011), 0.033, STEEL, 8)
    panel(m, (-0.454, 1.335, 0.246), 0.423)
    m.rod((0.313, 1.46, 0.01), (0.313, 1.46, 0.318), 0.086, IRON, 14)
    m.rod((0.313, 1.46, 0.318), (0.313, 1.46, 0.339), 0.076, ICE, 14)
    m.rod((0.313, 1.46, 0.34), (0.347, 1.506, 0.34), 0.006, BLACK, 6)
    for d in SIDES:
        pts = [
            (0.25 * d, -0.269, 0.312),
            (0.537 * d, 0.26, 0.532),
            (0.479 * d, 1.041, 0.603),
            (0.295 * d, 1.599, 0.358),
            (0.362 * d, 1.712, 0.247),
            (0.645 * d, 1.645, 0.135),
            (0.728 * d, 1.841, 0.117),
            (0.713 * d, 2.176, 0.127),
            (0.524 * d, 2.339, 0.125),
        ]
        m.tube(pts, 0.034 if d > 0 else 0.024, RUBBER, 7, 0.122)
        for t in (0.0, 0.068):
            m.rod(
                (0.727 * d, 1.954 + t, 0.122),
                (0.727 * d, 1.996 + t, 0.122),
                0.043,
                ZINC,
                8,
            )
    # La pared se cierra por dentro tras el labio, dejando visible el rotor.
    m.revolve(
        pivot,
        axis,
        [
            (-0.827, 0.515),
            (-0.773, 0.571),
            (-0.622, 0.633),
            (-0.473, 0.644),
            (-0.446, 0.648, BLACK),
            (-0.418, 0.647, IRON),
            (-0.397, 0.656, LACQUER),
            (0.028, 0.619, LACQUER),
            (0.049, 0.626, LACQUER),
            (0.068, 0.625, LACQUER),
            (0.093, 0.613, LACQUER),
            (0.411, 0.555, LACQUER),
            (0.454, 0.552, BLACK),
            (0.466, 0.561, IRON),
            (0.614, 0.559, ZINC),
            (0.641, 0.538, STEEL),
            (0.679, 0.537, ZINC),
            (0.699, 0.501, CHROME),
            (0.688, 0.469, ZINC),
            (0.647, 0.453, IRON),
            (-0.376, 0.476, DARK),
            (-0.741, 0.463, DARK),
            (-0.817, 0.456, IRON),
            (-0.827, 0.515, STEEL),
        ],
        IRON,
        36,
        False,
    )
    # Álabes curvados con distinto ángulo de ataque al acercarse a la punta.
    for i in range(10):
        a = tau * i / 10
        for j in range(4):

            def blade(k, u, a=a):
                return p(
                    -0.229 + u * (0.155 - k * 0.019) + 0.009 * k * k,
                    0.124 + 0.084 * k,
                    a + k * 0.046 + u * 0.285,
                )

            m.plate([blade(j, 0), blade(j + 1, 0), blade(j + 1, 1), blade(j, 1)], ZINC)
    m.revolve(
        pivot,
        axis,
        [
            (-0.854, 0.134),
            (-0.798, 0.179),
            (-0.63, 0.18),
            (-0.621, 0.14),
            (-0.136, 0.14),
            (0.029, 0.127),
            (0.118, 0.089),
            (0.156, 0.021),
        ],
        IRON,
        18,
    )
    # Grilla de protección trasera y anillo de inyectores delantero.
    for r in (0.19, 0.25, 0.31, 0.373, 0.435):
        m.tube(
            [p(-0.848, r, i * tau / 32) for i in range(33)], 0.006, STEEL, 5, cap=False
        )
    for i in range(18):
        a = tau * i / 18
        m.rod(p(-0.843, 0.137, a), p(-0.841, 0.51, a), 0.008, ZINC, 5)
    for t, r in ((0.554, 0.581), (0.652, 0.527)):
        m.tube([p(t, r, i * tau / 40) for i in range(41)], 0.017, CHROME, 6, cap=False)
    for i in range(32):
        a = tau * i / 32
        d = (axis - radial(a) * 0.126).normalized()
        m.revolve(
            p(0.641, 0.509, a),
            d,
            [
                (0, 0.023),
                (0.056, 0.026),
                (0.064, 0.021, GOLD),
                (0.102, 0.019, GOLD),
                (0.11, 0.017, CHROME),
                (0.117, 0.012, DARK),
            ],
            STEEL,
            6,
        )
        if i % 4 == 0:
            m.rod(p(0.506, 0.57, a), p(0.506, 0.59, a), 0.048, IRON, 10)
            m.tube(
                [
                    p(0.506, 0.58, a),
                    p(0.509, 0.623, a),
                    p(0.698, 0.623, a),
                    p(0.775, 0.56, a),
                ],
                0.019,
                STEEL,
                6,
                0.037,
            )
    return m


def main():
    w = Workshop("Cerler · Innivación")
    w.add("lanza", lance(), "Lanza de aire y agua", (-1.72, 0.56, 0), 8, 0.44)
    w.add("ventilador", fan(), "Cañón de ventilador", (1.72, 0.56, 0), 8, 0.59)
    w.save("Cerler-nieve.blend", "canones.json")


if __name__ == "__main__":
    main()
