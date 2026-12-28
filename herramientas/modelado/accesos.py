"""Elementos de escala humana junto al remonte. Dimensiones aproximadas."""

from math import cos, pi, sin, tau

from taller import (
    BLACK,
    CHROME,
    DARK,
    ENAMEL,
    GLASS,
    ICE,
    IRON,
    RED,
    RUBBER,
    SHELL,
    SIDES,
    STEEL,
    VINYL,
    WOOD,
    YELLOW,
    ZINC,
    Mesh,
    V,
    Workshop,
    Y,
    Z,
    snow,
)

FABRIC = (0xEE491B, VINYL)
SEAM = (0xBA301B, VINYL)
BELT = (0x6C2625, VINYL)
FLUOR = (0xFF7917, ENAMEL)
FROST = snow(ICE, 0.927)
NAVY = (0x11304C, SHELL)
WOODEN = (0x855536, WOOD)
LARCH = (0x603825, WOOD)
PANE = (0x254751, GLASS)
SIGNAL = (0x58CF92, ENAMEL)
ALU = (0xDBDDDF, SHELL)


def pad():
    """Funda acolchada lobulada con dos cinchas ajustables sobre la junta."""
    m = Mesh()
    m.revolve(
        (0, 0, 0),
        Y,
        [(-1.51, 0.611), (-0.23, 0.613), (-0.081, 0.759), (0.072, 0.727)],
        ZINC,
        16,
    )
    n = 48
    levels = [
        (-0.411, 0.645),
        (-0.072, 0.669),
        (0.227, 0.681),
        (0.382, 0.657),
        (0.459, 0.657),
        (0.57, 0.675),
        (0.841, 0.687),
        (1.079, 0.686),
        (1.314, 0.67),
        (1.405, 0.657),
        (1.477, 0.657),
        (1.614, 0.671),
        (1.806, 0.662),
        (1.851, 0.661),
        (1.914, 0.645),
        (1.966, 0.601),
        (1.957, 0.52),
        (1.872, 0.48),
    ]

    def seam(i):
        return 2 * pi * i / n

    def shell(y, r):
        row = []
        for i in range(n):
            angle = seam(i)
            R = r + 0.014 * cos(8 * angle) + 0.006 * sin(3 * angle + y * 4.92)
            row.append((R * sin(angle), y + 0.008 * cos(4 * angle + y), R * cos(angle)))
        return row

    palette = [
        FABRIC,
        FABRIC,
        FABRIC,
        SEAM,
        FABRIC,
        FABRIC,
        FABRIC,
        FABRIC,
        SEAM,
        FABRIC,
        FABRIC,
        SEAM,
        FLUOR,
        FLUOR,
        FABRIC,
        snow(FABRIC, 0.59),
        SEAM,
    ]
    m.loft([shell(y, r) for y, r in levels], palette, smooth=True)
    for i in range(8):
        t = tau * (i + 0.5) / 8
        m.tube(
            [((r - 0.01) * sin(t), y, (r - 0.01) * cos(t)) for y, r in levels[1:-1]],
            0.009,
            SEAM,
            5,
        )
    for y in (0.412, 1.441):
        m.loft([shell(y - 0.025, 0.666), shell(y + 0.025, 0.666)], BELT, smooth=True)
        for d in SIDES:
            m.box((0.112 * d, y, 0.677), (0.216, 0.072, 0.036), BELT, 0.008)
        m.box((0.025, y, 0.703), (0.111, 0.094, 0.035), IRON, 0.013)
        m.box((0.025, y, 0.719), (0.065, 0.067, 0.029), STEEL, 0.007)
    for k in range(4):
        t = pi * 0.5 * k
        u = V((cos(t), 0, -sin(t)))
        v = V((sin(t), 0, cos(t)))
        # Pictograma de obstáculo visto desde los cuatro lados.
        p = v * 0.711 + Y * 1.011
        m.box(p, (0.311, 0.312, 0.019), ICE, 0.015, (u, Y, v))
        for d, l, color in ((0.013, 0.142, BLACK), (0.017, 0.119, YELLOW)):
            a = p + v * d
            m.plate(
                [a - u * l - Y * l * 0.84, a + u * l - Y * l * 0.84, a + Y * l * 0.927],
                color,
            )
        m.box(p + v * 0.021, (0.027, 0.085, 0.011), BLACK, 0.004, (u, Y, v))
        m.box(p + v * 0.021 - Y * 0.074, (0.027, 0.027, 0.011), BLACK, 0.004, (u, Y, v))
    return m


def booth(wood):
    m = Mesh()
    frame = LARCH if wood else IRON
    body = WOODEN if wood else ALU
    m.box((0, 0.399, 0), (2.323, 1.719, 2.822), body, 0.042)
    m.box((0, 0.046, 0), (2.358, 0.294, 2.841), IRON, 0.009)
    m.box((0, 1.14, 0), (2.379, 0.132, 2.897), frame, 0.012)
    m.box((0, 1.204, 0), (2.481, 0.046, 2.923), FROST, 0.019)
    m.box((0, 1.795, 0), (2.305, 1.138, 2.802), PANE)
    for d in SIDES:
        for i in (-1, 0, 1):
            m.box((i * 1.146, 1.811, 1.419 * d), (0.086, 1.294, 0.112), frame, 0.011)
            m.box((d * 1.156, 1.811, 1.386 * i), (0.088, 1.294, 0.1), frame, 0.011)
        for h in (1.257, 2.211, 2.349):
            m.box((0, h, 1.425 * d), (2.372, 0.064, 0.086), frame, 0.007)
            m.box((d * 1.157, h, 0), (0.085, 0.064, 2.886), frame, 0.007)
        for i in range(6):
            y = 0.245 + 0.157 * i
            m.box((0, y, 1.414 * d), (2.326, 0.014, 0.017), frame)
            m.box((1.165 * d, y, 0), (0.019, 0.014, 2.823), frame)
        for x in (-1.145, 1.145):
            m.box((x, 0.632, d * 1.413), (0.069, 1.08, 0.078), frame, 0.005)
    # Puerta acristalada hacia el andén, bisagras, tirador y rejilla del zócalo.
    m.box((-0.554, 1.146, 1.49), (0.997, 2.291, 0.111), frame, 0.012)
    m.box((-0.554, 1.143, 1.542), (0.859, 2.118, 0.019), body)
    m.box((-0.554, 1.563, 1.577), (0.787, 1.166, 0.051), IRON)
    m.box((-0.554, 1.563, 1.605), (0.715, 1.088, 0.015), PANE)
    m.box((-0.554, 0.365, 1.575), (0.597, 0.362, 0.045), DARK, 0.012)
    for i in range(6):
        m.box((-0.554, 0.217 + i * 0.058, 1.602), (0.575, 0.027, 0.038), ZINC)
    for h in (0.291, 1.971):
        m.rod((-1.033, h, 1.55), (-1.033, h + 0.151, 1.55), 0.023, ZINC, 7)
    m.tube(
        [
            (-0.209, 0.878, 1.54),
            (-0.209, 0.878, 1.68),
            (-0.209, 1.243, 1.68),
            (-0.209, 1.243, 1.543),
        ],
        0.02,
        STEEL,
        8,
        0.051,
    )
    # Techo de chapa, canalón y acumulación de nieve redondeada.
    m.box((0, 2.394, 0), (2.609, 0.124, 3.126), frame, 0.032)
    m.box((0, 2.51, 0), (2.804, 0.195, 3.337), DARK, 0.023)
    m.box((0, 2.619, 0), (2.852, 0.056, 3.411), ZINC, 0.015)
    m.box((0.018, 2.681, -0.048), (2.868, 0.159, 3.373), FROST, 0.068, steps=3)
    m.box((0, 2.391, 1.531), (0.783, 0.087, 0.089), BLACK, 0.014)
    m.box((0, 2.369, 1.581), (0.711, 0.049, 0.043), ICE, 0.012)
    # Antena y semáforo.
    m.rod((0.911, 2.701, -1.207), (0.911, 2.869, -1.207), 0.061, IRON, 9, 0.042)
    m.rod((0.911, 2.837, -1.207), (0.911, 3.549, -1.207), 0.012, IRON, 5, 0.008)
    m.box((1.051, 1.813, 1.537), (0.201, 0.451, 0.114), BLACK, 0.014)
    for i in [-1, 1]:
        p = V((1.051, 1.814 + 0.103 * i, 1.576))
        m.rod(p, p + 0.064 * Z, 0.082, IRON, 14)
        m.rod(
            p + 0.063 * Z,
            p + 0.087 * Z,
            0.067,
            SIGNAL if i < 0 else (0x4F1916, SHELL),
            14,
            0.051,
        )
    return m


def reader():
    m = Mesh()
    m.box((0, 0.372, 0), (0.178, 1.184, 0.654), ZINC, 0.028, steps=2)
    m.box((0, 0.067, 0), (0.207, 0.124, 0.693), IRON, 0.014)
    m.box((0, 0.976, 0), (0.212, 0.364, 0.702), ALU, 0.037, steps=2)
    m.box((0, 1.133, 0), (0.23, 0.081, 0.731), IRON, 0.034)
    m.box((0, 1.146, 0.079), (0.102, 0.476, 0.084), STEEL, 0.007)
    m.box((0, 1.419, 0.138), (0.325, 0.438, 0.164), NAVY, 0.029, steps=2)
    m.box((0, 1.431, 0.223), (0.246, 0.293, 0.037), BLACK, 0.013)
    m.box((0, 1.511, 0.244), (0.159, 0.06, 0.02), SIGNAL, 0.006)
    m.box((0, 1.663, 0.146), (0.373, 0.106, 0.218), snow(RED, 0.559), 0.019)
    for d in SIDES:
        m.box((0.168 * d, 1.389, 0.151), (0.022, 0.194, 0.071), FLUOR, 0.008)
        m.rod((0.04 * d, 1.368, 0.232), (0.04 * d, 1.368, 0.254), 0.018, CHROME, 9)
    m.rod((0, 0.759, 0), (0.167, 0.759, 0), 0.142, IRON, 12, 0.116)
    m.rod((0.156, 0.759, 0), (0.19, 0.759, 0), 0.083, STEEL, 12)
    for i in range(3):
        a = tau * i / 3
        v = V((0, cos(a), sin(a)))
        m.rod(
            V((0.15, 0.759, 0)) + v * 0.053,
            V((0.656, 0.759, 0)) + v * 0.361,
            0.022,
            CHROME,
            8,
        )
        m.rod(
            V((0.579, 0.759, 0)) + v * 0.315,
            V((0.65, 0.759, 0)) + v * 0.36,
            0.026,
            RUBBER,
            7,
        )
    return m


def run():
    w = Workshop("Cerler · Accesos")
    w.add("caseta-aluminio", booth(False), "Caseta acristalada", (-5, 0, 0))
    w.add("caseta-pino", booth(True), "Caseta de madera", (0, 0, 0))
    w.add("funda", pad(), "Colchoneta para pilona", (3, 0, 0))
    w.add("torno", reader(), "Lectores de acceso", (5.24, 0, 0))
    w.save("Cerler-accesos.blend", "accesos.json")


if __name__ == "__main__":
    run()
