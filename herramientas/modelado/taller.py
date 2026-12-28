"""Taller de mallas de Cerler en Blender. Unidades en metros.

Las piezas se diseñan con los ejes locales del juego (Y arriba, -Z avance).
Los objetos de Blender usan Z arriba. La conversión es una rotación de
90 grados sobre X y no invierte el orden de las caras.
"""

from __future__ import annotations

import base64
import functools
import itertools
import json
import math
import zlib
from pathlib import Path

import bpy

# isort: split
# El módulo bpy registra bmesh y mathutils al cargarse como paquete Python.
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

BASE = Path(__file__).resolve().parents[2]
PI = math.pi
TAU = math.tau
V = Vector
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
SIDES = (-1, 1)
# La numeración se comparte con SURFACE en fuentes/mallas.js.
(
    MATTE,
    WOOD,
    STONE,
    GLASS,
    WARM,
    METAL,
    SLATE,
    ENAMEL,
    VINYL,
    BARK,
    PINE,
    SHELL,
    ROPE,
    SMOKED,
) = range(14)
STEEL = (0xAEBBC4, METAL)
ZINC = (0x7A8894, METAL)
IRON = (0x45535E, METAL)
DARK = (0x28333B, ENAMEL)
RUBBER = (0x1B2227, VINYL)
LEATHER = (0x26303B, VINYL)
CHROME = (0xE2E9EC, METAL)
ICE = (0xE9EEF2, SHELL)
GLAZE = (0x30546E, GLASS)
ORANGE = (0xEB5121, ENAMEL)
RED = (0xBA3031, ENAMEL)
YELLOW = (0xF5BD31, ENAMEL)
BLACK = (0x172432, ENAMEL)


def rgb(hex_):
    return ((hex_ >> 16) & 255, (hex_ >> 8) & 255, hex_ & 255)


def linear(x):
    v = x / 255
    return ((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92


def tint(m, k):
    r, g, b = rgb(m[0])

    def channel(x):
        return max(0, min(255, round(x * k)))

    return (channel(r) * 65536 + channel(g) * 256 + channel(b), *m[1:])


def snow(m, amount=0.83):
    return (*m[:2], amount)


def blender(p):
    return p[0], -p[2], p[1]


def game(p):
    return p[0], p[2], -p[1]


@functools.cache
def material(key):
    code, kind, *frost = key
    title = [
        "Mate",
        "Pino",
        "Piedra",
        "Vidrio",
        "Interior",
        "Galvanizado",
        "Pizarra",
        "Esmalte",
        "Caucho",
        "Corteza",
        "Acículas",
        "Lacado",
        "Cable",
        "Cristal ahumado",
    ][kind]
    mat = bpy.data.materials.new(f"{title} · {code:06X}")
    mat.diffuse_color = tuple(linear(x) for x in rgb(code)) + (1,)
    mat.metallic = 0.82 if kind == METAL else 0.36 if kind in (ROPE, SHELL) else 0
    mat.roughness = {
        METAL: 0.32,
        GLASS: 0.115,
        SMOKED: 0.14,
        SHELL: 0.219,
        ENAMEL: 0.341,
        VINYL: 0.59,
        ROPE: 0.51,
    }.get(kind, 0.81)
    mat["pigmento"] = code
    mat["acabado"] = kind
    mat["nieve"] = frost[0] if frost else 0.0
    return mat


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    material.cache_clear()
    s = bpy.context.scene
    s.unit_settings.system = "METRIC"
    s.unit_settings.scale_length = 1
    s.render.engine = "CYCLES"
    s.render.image_settings.file_format = "PNG"
    s.view_settings.view_transform = "AgX"
    s.world = bpy.data.worlds.new("Luz de invierno")
    s.world.color = (0.52, 0.62, 0.75)
    bpy.context.preferences.filepaths.save_version = 0
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.shading.color_type = "MATERIAL"
                area.spaces.active.region_3d.view_distance = 21


def collection(name, parent=None):
    if name not in bpy.data.collections:
        c = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(c)
    return bpy.data.collections[name]


def unit(p):
    v = V(p)
    if v.length_squared < 1e-14:
        raise ValueError("Tramo degenerado")
    v.normalize()
    return v


def rounded(controls, radius=0.08, arcs=4):
    """Recortar cada nudo y colocar una curva tangente a las dos barras."""
    ps = [V(q) for q in controls]
    pts = [ps[0]]
    for a, b, c in zip(ps, ps[1:], ps[2:]):
        u = a - b
        v = c - b
        r = min(radius, 0.467 * u.length, 0.467 * v.length)
        l = b + unit(u) * r
        h = b + unit(v) * r
        for j in range(arcs + 1):
            t = j / arcs
            pts.append((1 - t) ** 2 * l + (2 * t * (1 - t)) * b + t * t * h)
    pts.append(ps[-1])
    return pts


def rectangle(width, height, radius, steps=3):
    """Perímetro antihorario de una sección con esquinas redondeadas."""
    w = width * 0.5
    h = height * 0.5
    r = min(radius, w * 0.992, h * 0.992)
    if not r:
        return [(w, h), (-w, h), (-w, -h), (w, -h)]
    result = []
    for i, (a, b) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for j in range(steps + 1):
            phi = 0.5 * PI * (i + j / steps)
            result.append(
                (a * (w - r) + r * math.cos(phi), b * (h - r) + r * math.sin(phi))
            )
    return result


class Mesh:
    def __init__(self):
        self.v = []
        self.f = []
        self.m = []
        self.s = []
        self.rounds = {}

    def point(self, p):
        self.v.append(blender(p))
        return len(self.v) - 1

    def face(self, ids, paint, smooth=False):
        self.f.append(tuple(ids))
        self.m.append(paint)
        self.s.append(smooth)

    def plate(self, points, paint):
        self.face([self.point(p) for p in points], paint)

    def bridge(self, row, prev, paint, smooth):
        for i in range(len(row)):
            self.face((prev[i - 1], prev[i], row[i], row[i - 1]), paint, smooth)

    def revolve(self, origin, axis, sections, paint, n=12, cap=True):
        """Perfil de revolución de rodillos, neumáticos, arandelas y ejes."""
        origin = V(origin)
        w = unit(axis)
        u = unit(w.cross(Y if abs(w.y) < 0.85 else Z))
        v = w.cross(u)
        circle = [
            u * math.cos(i * TAU / n) + v * math.sin(i * TAU / n) for i in range(n)
        ]
        prev = None
        for part in sections:
            offset, radius = part[:2]
            row = [self.point(origin + w * offset + p * radius) for p in circle]
            if prev is None:
                if cap:
                    self.face(reversed(row), paint)
            else:
                self.bridge(row, prev, part[2] if len(part) > 2 else paint, True)
            prev = row
        if cap:
            self.face(prev, paint)

    def rod(self, a, b, r, m=STEEL, n=8, r2=None, cap=True):
        d = V(b) - V(a)
        self.revolve(a, d, [(0, r), (d.length, r2 or r)], m, n, cap)

    def tube(self, points, r, m=STEEL, n=8, bend=None, arcs=4, cap=True):
        ps = [V(p) for p in points] if bend is None else rounded(points, bend, arcs)
        dirs = [unit(b - a) for a, b in itertools.pairwise(ps)]
        side = V((1, 0, 0)) if abs(dirs[0].x) < 0.85 else V((0, 0, 1))
        prev = None
        for i, p in enumerate(ps):
            w = unit(dirs[max(0, i - 1)] + dirs[min(i, len(dirs) - 1)])
            side = unit(side - w * side.dot(w))
            up = w.cross(side)
            radius = r[i] if isinstance(r, list) else r
            row = [
                self.point(
                    p
                    + radius
                    * (math.cos(k * TAU / n) * side + math.sin(k * TAU / n) * up)
                )
                for k in range(n)
            ]
            if prev is None:
                if cap:
                    self.face(reversed(row), m)
            else:
                self.bridge(row, prev, m, True)
            prev = row
        if cap:
            self.face(prev, m)

    def box(self, p, size, m=STEEL, bevel=0, frame=(X, Y, Z), steps=1):
        p = V(p)
        u, v, w = [V(e) * (0.5 * d) for e, d in zip(frame, size)]
        offset = len(self.v)
        for s in SIDES:
            for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
                self.point(p + u * a + v * b + w * s)
        a = [offset + i for i in range(4)]
        b = [k + 4 for k in a]
        self.bridge(b, a, m, False)
        self.face(reversed(a), m)
        self.face(b, m)
        if bevel:
            r = min(bevel, min(size) * 0.459)
            self.rounds.setdefault((round(r, 5), steps, m), []).extend(
                range(offset, offset + 8)
            )

    def beam(self, a, b, width, height, m=STEEL, bevel=0):
        v = unit(V(b) - V(a))
        u = unit(v.cross(Y if abs(v.y) < 0.85 else Z))
        self.box(
            (V(a) + V(b)) * 0.5,
            (width, height, (V(b) - V(a)).length),
            m,
            bevel,
            (u, v.cross(u), v),
        )

    def loft(self, rows, m, top=None, bottom=None, smooth=False):
        prev = None
        for i, coords in enumerate(rows):
            row = [self.point(p) for p in coords]
            if prev is None:
                if bottom:
                    self.face(reversed(row), bottom)
            else:
                self.bridge(row, prev, m[i - 1] if isinstance(m, list) else m, smooth)
            prev = row
        if top:
            self.face(prev, top)

    def mesh(self, name, coll, position=(0, 0, 0)):
        geo = bpy.data.meshes.new(name)
        geo.from_pydata(self.v, [], self.f)
        palette = {mat: i for i, mat in enumerate(dict.fromkeys(self.m))}
        for mat in palette:
            geo.materials.append(material(mat))
        geo.polygons.foreach_set(
            "material_index", np.array([palette[k] for k in self.m], dtype=np.int32)
        )
        geo.polygons.foreach_set("use_smooth", np.asarray(self.s, dtype=bool))
        if geo.validate(verbose=False):
            raise ValueError(name + " no válida")
        if self.rounds:
            bm = bmesh.new()
            bm.from_mesh(geo)
            bm.verts.ensure_lookup_table()
            operations = [
                (param, [bm.verts[i] for i in ids])
                for param, ids in self.rounds.items()
            ]
            for (r, steps, m), verts in operations:
                edges = {e for v in verts for e in v.link_edges}
                bmesh.ops.bevel(
                    bm,
                    geom=verts + sorted(edges, key=lambda e: e.index),
                    offset=r,
                    segments=steps,
                    profile=0.5,
                    affect="EDGES",
                    material=palette[m],
                )
            bm.to_mesh(geo)
            bm.free()
        geo.update()
        obj = bpy.data.objects.new(name, geo)
        coll.objects.link(obj)
        obj.location = blender(position)
        return obj


def visibility(geo, samples, length=0.53):
    """Oclusión difusa de corta distancia sobre la malla final de Blender."""
    if not samples:
        return [1.0] * len(geo.vertices)
    tree = BVHTree.FromPolygons(
        [v.co for v in geo.vertices],
        [t.vertices for t in geo.loop_triangles],
        all_triangles=True,
    )
    rays = []
    for i in range(samples):
        y = (i + 0.5) / samples
        t = i * 2.39996323
        rays.append(
            V(
                (
                    math.cos(t) * math.sqrt(y),
                    math.sin(t) * math.sqrt(y),
                    math.sqrt(1 - y),
                )
            )
        )
    result = []
    for vertex in geo.vertices:
        normal = vertex.normal
        origin = vertex.co + normal * 0.002
        basis = normal.to_track_quat("Z", "Y")
        v = 0
        for direction in rays:
            d = tree.ray_cast(origin, basis @ direction, length)[3]
            if d is not None:
                v += (1.0 - d / length) ** 2
        result.append(max(0.54, 1 - 0.468 * v / samples))
    return result


def pack(obj, samples=6, span=0.53):
    """Formato lineal por componente. Zlib comprime cada pieza por separado.
    La app sólo expande las piezas que entran en la distancia visible.
    """
    g = obj.data
    g.calc_loop_triangles()
    occ = visibility(g, samples, span)
    table = {}
    for i, mat in enumerate(g.materials):
        table[i] = (rgb(mat["pigmento"]), mat["acabado"], round(mat["nieve"] * 255))
    lookup = {}
    verts = []
    idx = []
    smooth = []
    for tri in g.loop_triangles:
        for i in tri.vertices:
            key = (i, tri.material_index)
            if key not in lookup:
                v = g.vertices[i]
                l = occ[i]
                p = tuple(round(x * 1000) for x in game(v.co))
                color, kind, amount = table[tri.material_index]
                lookup[key] = len(verts)
                verts.append((*p, *(round(x * l) for x in color), kind, amount))
                smooth.append(tuple(round(x * 127) for x in game(v.normal)))
            idx.append(lookup[key])
    n, j = len(verts), len(idx)
    if (
        n > 16384
        or j > 114688
        or n < 3
        or any(abs(c) > 32767 for q in verts for c in q[:3])
    ):
        raise ValueError(
            f"{obj.name} fuera del lote del motor ({n} vértices, {j} índices)"
        )
    a = np.asarray(verts)
    bits = (
        a[:, :3].T.astype("<i2").tobytes()
        + a[:, 3:].T.astype("u1").tobytes()
        + np.array(smooth, dtype="i1").T.tobytes()
        + np.array(idx, dtype="<u2").tobytes()
    )
    assert len(bits) == 14 * n + 2 * j
    return {
        "n": n,
        "j": j,
        "mesh": base64.b64encode(zlib.compress(bits, 8)).decode("ascii"),
    }


def label_piece(obj, samples, span):
    # La colocación en el taller no cambia el punto de suspensión ni los
    # ejes de montaje que usa el motor. Se exportan coordenadas locales.
    obj["muestras_oclusion"] = samples
    obj["radio_oclusion_mm"] = round(span * 1000)
    obj["anclaje_cerler"] = tuple(obj.location)


def presentation(scene, filename, models):
    """El propio archivo conserva la lista de piezas que espera la web."""
    scene["catalogo_cerler"] = filename
    scene["claves_cerler"] = json.dumps(list(models))
    bpy.context.view_layer.update()
    visible = []
    for obj in scene.objects:
        key = obj.get("clave_cerler")
        if key:
            obj["exportar_cerler"] = key in models
        if (
            obj.type == "MESH"
            and not obj.get("detalle_reducido")
            and (key or "indice_brote" in obj)
        ):
            visible.extend(obj.matrix_world @ V(p) for p in obj.bound_box)
    bounds = np.asarray(visible)
    center = V((bounds.max(axis=0) + bounds.min(axis=0)) * 0.5)
    aim = V((0.47, -1, 0.437)).normalized()
    rotation = aim.to_track_quat("Z", "Y")
    local = np.asarray([rotation.inverted() @ (v - center) for v in visible])
    extent = np.abs(local).max(axis=0)
    lens = bpy.data.cameras.new("Vista del conjunto")
    lens.type = "ORTHO"
    lens.ortho_scale = max(extent[0] * 2.24, extent[1] * 4.03)
    lens.clip_end = max(300.0, extent[2] * 6 + 24)
    camera = bpy.data.objects.new(lens.name, lens)
    scene.collection.objects.link(camera)
    camera.location = center + aim * (extent[2] + 38)
    camera.rotation_euler = rotation.to_euler()
    scene.camera = camera
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.filepath = "//Cerler.png"
    scene.cycles.samples = 48
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            viewport = area.spaces.active
            viewport.shading.color_type = "MATERIAL"
            viewport.shading.show_cavity = True
            viewport.overlay.show_floor = False
            viewport.overlay.show_extras = False
            region = viewport.region_3d
            region.view_location = center
            region.view_distance = max(4, lens.ortho_scale * 1.17)
            region.view_rotation = rotation


class Workshop:
    def __init__(self, title):
        reset()
        self.title = title
        self.models = {}
        self.main = collection(title)
        self.preview = collection("Niveles de detalle para el navegador")
        self.preview.hide_viewport = self.preview.hide_render = True

    def add(
        self, key, mesh, group, position=(0, 0, 0), samples=6, span=0.53, small=False
    ):
        target = self.preview if small else collection(group, self.main)
        obj = mesh.mesh(key, target, position)
        obj["clave_cerler"] = key
        obj["detalle_reducido"] = small
        label_piece(obj, samples, span)
        item = pack(obj, samples, span)
        self.models[key] = item
        print(
            f"{key:<24} {item['n']:5} vértices {item['j'] // 3:6} triángulos {len(item['mesh']) // 1024:3} KiB",
            flush=True,
        )
        return obj

    def save(self, name, filename):
        (BASE / "datos" / filename).write_text(
            json.dumps(self.models, separators=(",", ":")) + "\n"
        )
        s = bpy.context.scene
        s["descripcion"] = self.title
        light = bpy.data.lights.new("Sol de marzo", type="SUN")
        light.energy = 3
        light.angle = 0.0093
        obj = bpy.data.objects.new("Sol de marzo", light)
        s.collection.objects.link(obj)
        obj.rotation_euler = (
            V((0.2418, 0.7071, -0.6645)).to_track_quat("-Z", "Y").to_euler()
        )
        obj.location = (6, -8, 14)
        presentation(s, filename, self.models)
        bpy.ops.wm.save_as_mainfile(
            filepath=str(BASE / "modelos" / name), compress=True
        )
