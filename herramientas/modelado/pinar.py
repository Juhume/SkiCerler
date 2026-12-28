"""Bosque de montaña de Cerler, con ramas compartidas y proyecciones en Cycles.

El eje local X atraviesa cada ramillete de 2 m. Las dos proyecciones se
recolocan en el navegador en la misma base ortonormal de Blender. El archivo
.blend conserva las acículas y los brotes originales instanciados.
"""

from __future__ import annotations

import argparse
import base64
import subprocess
import tempfile
import zlib
from math import cos, pi, sin, sqrt, tau
from pathlib import Path
from random import Random

import bpy
import numpy as np
from mathutils import Matrix
from taller import (
    BARK,
    BASE,
    PINE,
    SHELL,
    SIDES,
    Mesh,
    V,
    Workshop,
    X,
    Y,
    Z,
    blender,
    collection,
    reset,
    tint,
    unit,
)

BROWN = (0x584232, BARK)
BARKS = [
    (0x665145, BARK),
    (0x594C3F, BARK),
    (0x6B5541, BARK),
    (0x483D34, BARK),
    (0x584C40, BARK),
    (0x625441, BARK),
    (0x754F39, BARK),
    (0x9E958C, BARK),
]
GREENS = [
    (c, PINE)
    for c in [
        0x273528,
        0x293F32,
        0x37513C,
        0x41543C,
        0x536144,
        0x46603F,
        0x283B2B,
        0x2F433B,
    ]
]
WHITE = (0xCFDFE8, SHELL)
BUD = (0x8B6540, BARK)
# Fondos transparentes y un margen para el filtrado entre celdas del atlas.
BRANCH_W = 2
TREE_H = 10.4
CELL_W = TREE_H * 0.5


def puff(m, p, axis, length, width, depth, rand, paint=WHITE, n=10):
    """Nieve asentada en el lado alto de una horquilla de ramaje."""
    dx = unit(axis)
    dz = unit(dx.cross(Y)) if abs(dx.y) < 0.98 else Z
    dy = unit(dz.cross(dx))
    rows = []
    for h, k in [
        (-0.59, 0.66),
        (-0.39, 0.945),
        (0.124, 1),
        (0.665, 0.742),
        (0.925, 0.386),
    ]:
        row = []
        for i in range(n):
            angle = tau * i / n
            r = k * rand.uniform(0.832, 1.173)
            a = length * r * cos(angle)
            b = width * r * sin(angle)
            c = depth * (h + rand.uniform(-0.136, 0.129))
            row.append(p + dx * a + dz * b + dy * c)
        rows.append(row)
    # El contorno de cada hilera es horario visto desde arriba.
    m.loft([row[::-1] for row in rows], paint, paint, paint, True)


def needles(m, base, direction, age, rand, count):
    """Haces de dos acículas. Apertura y tono distintos para yemas terminales."""
    u = unit(direction)
    v = unit(u.cross(Y if abs(u.y) < 0.8 else X))
    w = u.cross(v)
    length = direction.length
    size = rand.uniform(0.055, 0.108)
    phase = rand.random() * tau
    for i in range(count):
        t = (i + rand.random()) / count
        angle = phase + 2.39996323 * i + rand.uniform(-0.27, 0.27)
        out = v * cos(angle) + w * sin(angle)
        normal = w * cos(angle) - v * sin(angle)
        anchor = base + u * (length * t)
        advance = (0.404 + 0.667 * t) * rand.uniform(0.851, 1.12)
        ray = unit(out * (1.12 - 0.416 * t) + u * advance)
        scale = size * rand.uniform(0.59, 1.19) * (0.855 + 0.218 * sin(t * pi))
        # La base ancha es subpíxel en el atlas. Las puntas sí se separan.
        stem = anchor + ray * scale
        color = GREENS[
            rand.choice((0, 1, 2, 6, 7)) if age else rand.choice((1, 2, 3, 4, 5, 7))
        ]
        a = m.point(anchor - normal * 0.0053)
        b = m.point(anchor + normal * 0.0053)
        c = m.point(anchor + ray * scale * 0.43 + normal * 0.001)
        d = m.point(stem - normal * scale * 0.137)
        e = m.point(stem + normal * scale * 0.175)
        m.face((a, c, d), color)
        m.face((c, b, e), color)
        m.face((a, b, c), color)
    m.rod(base, base + direction, 0.0074, BUD if not age else BROWN, 4, 0.0022, False)


def plume(key):
    """Cuatro ramillas de referencia para la copa, una de ellas sin hojas."""
    m = Mesh()
    rand = Random(8274 + key * 5947)
    bare = key == 3
    wood = BROWN if not bare else BARKS[1]

    def center(t):
        h = 0.036 * sin(5 * t + 1) + 0.094 * t - 0.055 * sin(pi * t)
        return V((0.027 + 1.796 * t, h, 0.034 * sin(7 * t + key * 2.26)))

    m.tube(
        [center(i / 11) for i in range(12)],
        [0.027 - 0.024 * i / 11 for i in range(12)],
        wood,
        8,
    )
    for j in range(23 if bare else 21):
        t = (j + 0.106 + rand.random() * 0.59) / (23 if bare else 21)
        s = (-1) ** j
        a = center(t)
        rot = rand.uniform(0.076, 0.47)
        r = (
            (0.222 + 0.181 * sin(pi * t))
            * (1.212 - 0.642 * t)
            * rand.uniform(0.71, 1.08)
        )
        if j % 5 == 1 and not bare:
            rot += 0.61
            r *= 0.812
        sideways = V((0, sin(rot), s * cos(rot)))
        direction = X * r * rand.uniform(0.67, 1.29) + sideways * r * 0.891
        if a.x + direction.x > 1.82:
            direction.x = max(0.014, 1.82 - a.x)
        q = a + 0.49 * direction - Y * 0.036 + Z * rand.uniform(-0.034, 0.034)
        b = a + direction
        m.tube([a, q, b], [0.0144, 0.0093, 0.0036], wood, 5)
        for k in range(5 if bare else 6):
            pos = (k + rand.uniform(0.057, 0.69)) / 6
            p = a.lerp(q, pos * 2) if pos < 0.5 else q.lerp(b, 2 * pos - 1)
            dr = (
                unit(direction) * 0.52
                + X * rand.uniform(0.15, 0.43)
                + Y * rand.uniform(0.04, 0.77)
                + Z * ((-1) ** k) * rand.uniform(0.29, 0.83)
            )
            delta = unit(dr) * rand.uniform(0.099, 0.202)
            if bare:
                m.rod(p, p + delta, 0.0048, BARKS[3], 4, 0.0011, False)
                for qk in SIDES:
                    c = p + delta * rand.uniform(0.31, 0.971)
                    m.rod(
                        c,
                        c + delta * 0.573 + Z * 0.047 * qk + Y * 0.037,
                        0.0027,
                        wood,
                        3,
                        0.001,
                        False,
                    )
            else:
                needles(m, p, delta, k < 2, rand, 33)
                if k % 2 == 0:
                    base = p + delta * 0.52
                    sprig = unit(delta + Y * 0.115 + Z * rand.uniform(-0.117, 0.117))
                    needles(
                        m, base, sprig * rand.uniform(0.053, 0.108), False, rand, 19
                    )
        if not bare:
            needles(m, b, unit(direction + Y * 0.126) * 0.109, False, rand, 27)
            if rand.random() < (0.016, 0.36, 0.83)[key] and j < 20:
                c = a.lerp(b, 0.573) + Y * 0.101
                puff(
                    m, c, direction, r * 0.82, r * 0.38 + 0.04, 0.063 + r * 0.107, rand
                )
                if key == 2 and j % 2 == 1:
                    puff(m, b + Y * 0.076, direction, 0.136, 0.092, 0.068, rand)
        elif j % 5 == 0:
            puff(
                m,
                (a + q) * 0.5 + Y * 0.013,
                q - a,
                (q - a).length * 0.42,
                0.023,
                0.013,
                rand,
            )
    if not bare:
        for i in range(10):
            t = 0.035 + 0.09 * i
            needles(
                m,
                center(t),
                unit(Y + X * 0.418 + Z * rand.uniform(-0.7, 0.7)) * 0.137,
                False,
                rand,
                27,
            )
            if key == 2 or key == 1 and i in {2, 3, 8}:
                puff(m, center(t) + Y * 0.122, X, 0.178, 0.125, 0.11, rand)
    return m


def rig(width, height, span, folder, label, camera, quality, backend):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = quality
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 0
    scene.cycles.use_denoising = False
    scene.cycles.seed = 514
    scene.render.film_transparent = True
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 5
    scene.render.filter_size = 1.19
    scene.render.filepath = str(folder / (label + ".png"))
    scene.view_settings.view_transform = "Standard"
    scene.world.color = (1.03, 1.075, 1.101)
    if backend != "CPU":
        addon = bpy.context.preferences.addons["cycles"].preferences
        addon.compute_device_type = backend
        addon.get_devices()
        for device in addon.devices:
            device.use = device.type == backend
        scene.cycles.device = "GPU"
    camera_data = bpy.data.cameras.new("Orto · " + label)
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = span
    cam = bpy.data.objects.new("Orto · " + label, camera_data)
    scene.collection.objects.link(cam)
    cam.location = blender(camera)
    cam.rotation_euler = V((0, 1, 0)).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    light = bpy.data.lights.new("Bóveda de cielo", type="SUN")
    light.energy = 1.31
    light.angle = 0.48
    source = bpy.data.objects.new("Bóveda de cielo", light)
    scene.collection.objects.link(source)
    source.rotation_euler = (
        V((-0.211, 0.253, -0.986)).to_track_quat("-Z", "Y").to_euler()
    )
    bpy.ops.render.render(write_still=True)
    for v in (source, cam):
        bpy.data.objects.remove(v, do_unlink=True)
    scene.render.film_transparent = False


def branch_atlas(folder, backend):
    reset()
    coll = collection("Acículas y brotes")
    for key in range(4):
        obj = plume(key).mesh(f"Rama {key}", coll, (-4 + key * 2, 0.391, 0))
        other = obj.copy()
        coll.objects.link(other)
        other.location = blender((-4 + key * 2, -0.5, 0))
        other.rotation_euler[0] = -pi / 2
        print(key, len(obj.data.polygons), "caras de plumero", flush=True)
    rig(2048, 512, 8, folder, "ramas", (0, 0, 14), 18, backend)


def radial(angle):
    return cos(angle) * X + sin(angle) * Z


class Crown:
    def __init__(self, index, prototypes, group, pivot):
        self.index = index
        self.rand = Random(18247 + index * 15997)
        self.mesh = Mesh()
        self.prototypes = prototypes
        self.group = group
        self.pivot = pivot
        self.leaves = []
        self.paint = BARKS[index]
        self.hue = self.rand.uniform(0.947, 1.076)

    def sprig(self, p, a, width, kind, roll=0, gain=1.0):
        """Base local para instanciar una rama y sus dos proyecciones."""
        rand = self.rand
        u = unit(a)
        v = unit(Y - u * u.y if abs(u.y) < 0.987 else X - u * u.x)
        v = v * cos(roll) + u.cross(v) * sin(roll)
        w = u.cross(v)
        r = a.length / BRANCH_W
        u *= r
        v *= r * width * rand.uniform(0.839, 1.212)
        w *= r * width * rand.uniform(0.876, 1.206)
        # Prevenir que las puntas invadan la vista del árbol contiguo.
        limit = 1.0
        for point in (
            2 * u + 0.47 * v,
            2 * u - 0.31 * v,
            1.36 * u + 0.5 * w,
            1.36 * u - 0.5 * w,
        ):
            if abs(p.x + point.x) > CELL_W * 0.488:
                limit = min(limit, (CELL_W * 0.488 - abs(p.x)) / abs(point.x))
            if p.y + point.y > 10.067:
                limit = min(limit, (10.067 - p.y) / point.y)
        if limit < 0.18:
            return
        u *= limit
        v *= limit
        w *= limit
        clone = self.prototypes[kind].copy()
        clone.name = f"Brote {self.index} · {len(self.leaves)}"
        self.group.objects.link(clone)
        matrix = Matrix([blender(b) for b in (u, -w, v)]).transposed().to_4x4()
        matrix.translation = blender(self.pivot + p)
        clone.matrix_world = matrix
        variation = rand.uniform(0.872, 1.136) * gain * self.hue
        clone["fuste_cerler"] = self.index
        clone["indice_brote"] = len(self.leaves)
        clone["tono_brote"] = round(variation * 1000)
        clone.data["tipo_brote"] = kind
        self.leaves.append(
            [
                *(round(d * 1000) for row in (p, u, v, w) for d in row),
                kind,
                round(variation * 1000),
            ]
        )

    def pack(self):
        data = np.asarray(self.leaves, dtype="<i2").T.tobytes()
        return {
            "count": len(self.leaves),
            "axes": base64.b64encode(zlib.compress(data, 9)).decode("ascii"),
        }

    def trunk(self, path, radius):
        m = self.mesh
        rand = self.rand
        # Fuste levemente acanalado. Las costillas mantienen su orientación
        # al crecer y se retuercen algo hacia la punta.
        bark = [tint(self.paint, c) for c in (0.834, 0.896, 0.951, 1.0, 1.074, 1.127)]
        roots = 9
        n = 22 if self.index != 7 else 14
        twist = rand.uniform(-0.041, 0.039)
        flutes = [rand.uniform(0.965, 1.043) for i in range(n)]
        prev = None
        for y in [
            -0.12,
            -0.019,
            0.194,
            0.643,
            1.43,
            2.1,
            2.99,
            3.8,
            4.52,
            5.1,
            5.72,
            6.31,
            7.0,
            7.86,
            8.48,
            9.12,
            9.69,
        ]:
            a = path(max(0, y))
            a.y = y
            r = radius * (1.0 - max(0, y) * 0.098) ** 0.81
            row = []
            for j in range(n):
                t = tau * j / n + twist * y
                d = flutes[j] + rand.uniform(-0.026, 0.037)
                if y < 0.75:
                    d += (1.0 - y * 1.29) * (0.272 if j % 2 == 0 else 0.044)
                row.append(m.point(a + radial(-t) * (r * d)))
            if prev:
                for j in range(n):
                    paint = bark[
                        rand.randrange(1, 6) if j % 2 == 0 else rand.randrange(4)
                    ]
                    m.face((prev[j - 1], prev[j], row[j], row[j - 1]), paint, True)
            else:
                m.face(reversed(row), self.paint)
            prev = row
        m.face(prev, self.paint)
        for i in range(roots):
            d = radial(tau * i / roots)
            p = path(0.018) + d * radius
            m.tube(
                [
                    path(0.139) + d * radius * 0.61,
                    p + d * radius * 0.47 - Y * 0.024,
                    path(0.018) + d * radius * rand.uniform(1.64, 2.34) - Y * 0.158,
                ],
                [radius * 0.52, radius * 0.394, 0.016],
                bark[i % 5],
                5,
            )
        for k in range(23):
            y = rand.uniform(0.75, 5.34)
            offset = radial(k * 2.39 + rand.uniform(-0.227, 0.274))
            length = radius * (1 - y * 0.103) + rand.uniform(0.037, 0.193)
            q = path(y)
            tip = q + offset * length + Y * rand.uniform(-0.038, 0.125)
            m.rod(
                q,
                tip,
                rand.uniform(0.023, 0.037),
                self.paint,
                5,
                rand.uniform(0.007, 0.019),
            )

    def fork(self, root, azimuth, span, rise, load):
        """Una guía lateral que se vuelve vertical tras perder la yema terminal."""
        rand = self.rand
        axis = radial(azimuth)
        side = axis.cross(Y)

        def branch(t):
            step = 1.0 - (1.0 - t) ** 2.8
            return (
                root
                + axis * span * step
                + Y * rise * t
                + side * (0.174 * sin(t * 5.96) - t * 0.053)
                + axis * 0.11 * sin(t * 9.169)
            )

        turns = 12
        spine = [branch(i / turns) for i in range(turns + 1)]
        self.mesh.tube(
            spine,
            [0.081 * (1.0 - i / turns) ** 0.81 + 0.009 for i in range(turns + 1)],
            self.paint,
            7,
        )
        for i in range(2, turns):
            for j in range(rand.randint(2, 4)):
                t = (i + rand.random() * 0.93) / turns
                p = branch(t)
                theta = i * 2.39 + j * 1.94 + rand.uniform(-0.524, 0.617)
                direction = radial(theta)
                reach = rand.uniform(0.579, 1.219) * (1.0 - t) ** 0.36
                if direction.dot(axis) < -0.45:
                    reach *= 0.71
                ray = reach * (direction + Y * rand.uniform(-0.154, 0.672))
                bend = p.lerp(p + ray, 0.511) - Y * 0.094
                self.mesh.tube(
                    [p, bend, p + ray * 0.764],
                    [0.026, 0.018, 0.006],
                    self.paint,
                    4,
                    cap=False,
                )
                kind = 1 if rand.random() < load else 0
                self.sprig(
                    p, ray, rand.uniform(1.206, 1.745), kind, rand.uniform(-0.43, 0.57)
                )
                self.sprig(
                    bend,
                    ray * 0.41 + direction.cross(Y) * (0.259 * (-1) ** j) + Y * 0.219,
                    1.43,
                    kind,
                )
        for j in range(6):
            self.sprig(
                branch(0.933),
                radial(j * 2.4) * 0.254 + Y * rand.uniform(0.392, 0.739),
                1.46,
                0,
                j * 0.63,
            )

    def pine(self):
        rand = self.rand
        m = self.mesh
        # Altura de la primera rama viva, radio máximo, densidad, exponente
        # del perfil, carga de nieve y sesgo de la copa por el viento.
        low, radius, n, curve, load, lean = [
            (1.83, 2.18, 20, 0.75, 0.176, 0.124),
            (2.92, 1.99, 19, 0.48, 0.317, 0.307),
            (0.782, 2.426, 20, 0.54, 0.208, 0.427),
            (1.49, 2.07, 21, 0.71, 0.742, 0.195),
            (3.46, 2.3, 18, 0.396, 0.172, 0.434),
            (0.519, 2.41, 23, 0.717, 0.476, 0.321),
            (1.61, 2.361, 16, 0.433, 0.248, 0.676),
        ][self.index]
        wind = rand.random() * tau
        tilt = radial(wind) * lean

        def center(y):
            drift = (y * 0.1) ** 1.48
            if self.index in (4, 6):
                drift += 0.421 * sin(y * 0.88) * min(1.0, y * 0.342)
            return (
                Y * y
                + tilt * drift
                + V((sin(y * 1.14) * 0.068, 0, cos(y * 1.652) * 0.049)) * (y * 0.11)
            )

        self.trunk(center, rand.uniform(0.147, 0.212))
        # Ramas inferiores desnudas desgajadas por el peso de la nieve.
        for i in range(4 + int(low * 3)):
            y = rand.uniform(low * 0.52, low + 0.884)
            a = center(y)
            azimuth = 2.399963 * i
            direction = radial(azimuth)
            b = (
                a
                + direction * rand.uniform(0.33, 0.616)
                - Y * rand.uniform(0.095, 0.29)
            )
            c = (
                b
                + radial(azimuth + 0.184) * rand.uniform(0.175, 0.533)
                + Y * rand.uniform(-0.053, 0.168)
            )
            m.tube(
                [a, a.lerp(b, 0.39) + Y * 0.065, b, c],
                [0.043, 0.038, 0.023, 0.009],
                self.paint,
                5,
            )
            if i % 2 == 0:
                m.rod(
                    b,
                    b + radial(azimuth - 0.794) * 0.326 + Y * 0.093,
                    0.018,
                    self.paint,
                    4,
                    0.005,
                )
        if self.index == 1:
            self.fork(center(4.735), wind + 2.878, 1.079, 3.951, load)
        elif self.index == 4:
            self.fork(center(4.029), wind + 1.723, 1.218, 4.217, load)
            self.fork(center(5.33), wind - 1.865, 1.065, 3.549, load)
        elif self.index == 6:
            self.fork(center(2.493), wind + 2.708, 1.379, 4.661, load)
        # Verticilos irregulares con las puntas levantadas y huecos entre ramas.
        for ring in range(n):
            t = ring / n
            height = low + (9.436 - low) * t + 0.132 * sin(ring * 32.89 + self.index)
            azimuth = ring * 2.278 + 0.354 * sin(ring * 6.912)
            reach = (
                radius
                * (1.0 - t) ** curve
                * (0.935 + 0.125 * sin(13 * t + self.index * 2.9))
            )
            if t < 0.24:
                reach *= 0.861 + 0.581 * t
            if self.index in (1, 4, 6):
                reach *= 0.847 + 0.247 * sin(pi * t)
                if ring in (2, 7):
                    continue
            total = rand.randint(5, 8) if t < 0.751 else rand.randint(4, 6)
            if self.index in (2, 6) and ring % 4 == 0:
                total -= 2
            gust = rand.random() * 0.342
            for slot in range(total):
                if rand.random() < (0.125 if self.index in (1, 4, 6) else 0.046):
                    continue
                theta = azimuth + tau * (slot + rand.uniform(-0.233, 0.231)) / total
                direction = radial(theta)
                side = direction.cross(Y)
                amount = (
                    1.0
                    + (0.071 if self.index != 6 else 0.19) * sin(3 * theta)
                    + 0.184 * direction.dot(tilt)
                )
                if self.index == 6:
                    amount *= 0.88 + 0.227 * direction.dot(radial(wind))
                extent = reach * rand.uniform(0.578, 1.137) * amount
                a = center(height + rand.uniform(-0.308, 0.22))
                toe = (
                    rand.uniform(-0.51, 0.021)
                    + 0.319 * t
                    + 0.244 * direction.dot(tilt)
                    + gust
                    - 0.176
                )
                if self.index == 3:
                    toe -= 0.118
                if self.index in (1, 2, 4, 6):
                    toe += 0.146 * t + 0.143 * sin(2.373 * theta + height)
                # Brazo arqueado, dos o tres ejes foliares por brazo.
                wrist = (
                    a
                    + direction * (0.398 * extent)
                    + side * rand.uniform(-0.115, 0.131)
                    + Y * toe * extent * 0.589
                )
                tip = (
                    a
                    + (direction + Y * toe) * (0.746 * extent)
                    + side * rand.uniform(-0.087, 0.076)
                )
                tip.y += 0.016 + 0.069 * t
                size = 0.014 + 0.023 * extent
                m.tube(
                    [a, wrist, tip],
                    [size, size * 0.66, 0.011],
                    self.paint,
                    5 if t < 0.52 else 4,
                    cap=False,
                )
                high = rand.uniform(-0.152, 0.313) + 0.361 * t * t
                first = rand.uniform(0.11, 0.276)
                p = a.lerp(wrist, first / 0.398)
                end = tip + (direction * 0.311 + Y * high) * extent
                end.y += 0.016
                envelope = rand.uniform(1.104, 1.665)
                exposure = rand.random() + 0.109 * direction.x - 0.065 * t
                kind = (
                    0
                    if exposure > load
                    else 1
                    if exposure > load * (0.49 if self.index in (2, 3, 5) else 0.313)
                    else 2
                )
                self.sprig(
                    p,
                    end - p,
                    envelope,
                    kind,
                    rand.uniform(-0.368, 0.379),
                    0.897 + 0.196 * t,
                )
                for s in SIDES:
                    if rand.random() < (0.206 if t > 0.78 else 0.063):
                        continue
                    p = wrist.lerp(tip, rand.uniform(-0.431, 0.481))
                    ray = unit(
                        direction * rand.uniform(0.32, 0.899)
                        + s * side * 0.723
                        + Y * rand.uniform(0.113, 0.668)
                    )
                    ray *= max(0.218, extent * rand.uniform(0.318, 0.621))
                    if t < 0.77:
                        m.rod(p, p + ray * 0.694, 0.019, self.paint, 4, 0.006, False)
                    snow = (
                        kind
                        if rand.random() < 0.571
                        else (0 if rand.random() > load * 0.757 else 1)
                    )
                    self.sprig(
                        p,
                        ray,
                        rand.uniform(1.172, 1.637),
                        snow,
                        rand.uniform(-0.82, 0.715),
                        1.0 - 0.058 * rand.random(),
                    )
                if (
                    (kind == 2 or kind == 1 and rand.random() < 0.217)
                    and t < 0.856
                    and extent > 0.913
                ):
                    q = wrist.lerp(tip, 0.26) + Y * (0.123 * extent)
                    puff(
                        m,
                        q,
                        tip - wrist,
                        extent * 0.226,
                        extent * 0.146,
                        0.096 * extent,
                        rand,
                        n=7,
                    )
                    if kind == 2:
                        puff(
                            m,
                            q.lerp(tip, 0.832) + Y * 0.122,
                            tip - wrist,
                            extent * 0.186,
                            extent * 0.132,
                            0.076 * extent,
                            rand,
                            n=6,
                        )
        for i in range(12):
            a = center(8.93 + i * 0.052)
            ray = radial(i * 2.42) * (0.51 - i * 0.032) + Y * rand.uniform(0.128, 0.376)
            self.sprig(
                a, ray, 1.36, 1 if rand.random() < load * 0.447 else 0, i * 0.591
            )
        for i in range(4):
            a = center(9.215 + i * 0.034)
            ray = radial(i * 2.4) * (0.174 - i * 0.041) + Y * (0.421 + i * 0.091)
            self.sprig(a, ray, 1.104, 0, i * 1.031)

    def bare(self):
        rand = self.rand
        m = self.mesh

        def center(y):
            return V((0.21 * sin(y * 0.892), y, 0.161 * sin(y))) + X * (y * 0.024)

        self.trunk(center, 0.172)
        for j in range(24):
            y = 1.971 + (j + rand.random()) * 0.299
            root = center(y)
            theta = j * 2.39996323
            extent = rand.uniform(1.291, 1.885) * sqrt(1.0 - (y * 0.098) ** 4)
            axis = radial(theta)
            bend = (Y * rand.uniform(0.636, 1.316) + axis) * extent
            a = root + bend * 0.29 + Y * rand.uniform(-0.272, 0.29)
            b = root + bend * 0.634 + axis * 0.174
            c = root + bend
            c.y = min(rand.uniform(8.95, 9.578), c.y)
            paint = rand.choice((BARKS[1], BARKS[3], BARKS[7]))
            m.tube([root, a, b, c], [0.073, 0.049, 0.03, 0.011], paint, 6)
            for k in range(6):
                p = a.lerp(b, k / 3) if k < 3 else b.lerp(c, (k - 3) / 3)
                az = theta + (-1) ** k * rand.uniform(0.276, 1.509)
                ray = radial(az) * rand.uniform(0.115, 0.62) + Y * rand.uniform(
                    0.335, 0.882
                )
                ray.y = min(rand.uniform(9.53, 9.964) - p.y, ray.y)
                r = p + ray + radial(az + 1.23) * 0.071
                m.tube(
                    [p, p.lerp(r, 0.636) - axis * 0.081, r],
                    [0.019, 0.011, 0.006],
                    paint,
                    4,
                    cap=False,
                )
                self.sprig(p, ray * 1.14, 1.14, 3, rand.random() * tau)
                self.sprig(
                    p + ray * 0.45,
                    (ray * 0.473 + 0.37 * radial(az + 0.66)),
                    1.221,
                    3,
                    theta,
                )
                if k % 2 == 1:
                    tip = radial(theta) * 0.306 + Y * rand.uniform(0.191, 0.372)
                    self.sprig(r, tip, 1, 3, rand.random() * tau)


def grove(folder, backend):
    w = Workshop("Cerler · Pino negro y arbolado caducifolio")
    stems = collection("Ramas de referencia", w.preview)
    prototypes = [plume(i).mesh("Brote maestro " + str(i), stems) for i in range(4)]
    for i, proto in enumerate(prototypes):
        proto["maestro_cerler"] = i
    for i in range(8):
        name = "Pie sin hojas" if i == 7 else f"Pino negro {i + 1}"
        pivot = V((CELL_W * (i - 3.5), 0, 0))
        c = Crown(i, prototypes, collection(name, w.main), pivot)
        c.bare() if i == 7 else c.pine()
        key = f"fuste-{i}"
        obj = w.add(key, c.mesh, name, pivot, 6, 0.725)
        obj["posición_coord_local"] = "y=0 es el pie en la nieve"
        w.models[key]["foliage"] = c.pack()
        print(name, len(c.leaves), "ramilletes", len(c.mesh.v), "nudos")
    rig(2048, 512, CELL_W * 8, folder, "copas", (0, 4.95, 21), 16, backend)
    scene = bpy.context.scene
    scene.view_settings.view_transform = "AgX"
    scene.world.color = (0.54, 0.63, 0.77)
    scene.cycles.samples = 48
    w.save("Cerler-pinar.blend", "pinos.json")


def run():
    args = argparse.ArgumentParser()
    args.add_argument("--motor", choices=("OPTIX", "CUDA", "CPU"), default="CPU")
    args.add_argument("--cache", type=Path)
    opt = args.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        folder = opt.cache or Path(tmp)
        folder.mkdir(exist_ok=True, parents=True)
        if not (folder / "ramas.png").exists():
            branch_atlas(folder, opt.motor)
        grove(folder, opt.motor)
        combine(folder, BASE / "datos" / "coniferas.webp")


def combine(folder, target):
    subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(folder / "copas.png"),
            "-i",
            str(folder / "ramas.png"),
            "-filter_complex",
            "[0:v][1:v]vstack=inputs=2,format=yuva420p",
            "-c:v",
            "libwebp",
            "-quality",
            "90",
            "-compression_level",
            "5",
            str(target),
        ],
        check=True,
    )


if __name__ == "__main__":
    run()
