"""Comprobar o exportar los modelos de Cerler tras editarlos en Blender.

Sin --escribir se limita a contrastar los archivos con los del navegador.
Se leen las mallas locales finales, sin ejecutar scripts del archivo.
"""

import argparse
import base64
import json
import tempfile
import zlib
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from pinar import CELL_W, combine, rig
from taller import BASE, game, pack

CATALOGUES = {
    "sillas.json",
    "terminales.json",
    "telesquis.json",
    "accesos.json",
    "canones.json",
    "pinos.json",
}


def srgb(x):
    """Color de la vista sólida de Blender, almacenado en el espacio lineal."""
    c = min(1.0, max(0.0, x))
    return round(
        255 * (12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055)
    )


def check_object(obj):
    if obj.type != "MESH" or obj.modifiers or obj.data.shape_keys or obj.parent:
        raise ValueError(
            f"{obj.name}: aplica los modificadores y utiliza una malla local sin padre"
        )
    if any(
        abs(obj.matrix_basis[row][col] - int(row == col)) > 1.0e-5
        for row in range(3)
        for col in range(3)
    ):
        raise ValueError(f"{obj.name}: aplica la rotación y la escala")
    if (obj.location - Vector(obj["anclaje_cerler"])).length > 0.0001:
        raise ValueError(
            f"{obj.name}: conserva el origen de la pieza y edita los vértices en modo Edición"
        )
    if obj.data.validate(verbose=True):
        raise ValueError(f"{obj.name}: geometría no válida")
    for mat in obj.data.materials:
        if mat is None or "acabado" not in mat or "nieve" not in mat:
            raise ValueError(
                f"{obj.name}: usa materiales del taller o duplica uno existente"
            )
        if mat["acabado"] not in range(14) or not 0 <= mat["nieve"] <= 1:
            raise ValueError(f"{mat.name}: comprueba acabado (0–13) y nieve (0–1)")
        r, g, b = map(srgb, mat.diffuse_color[:3])
        mat["pigmento"] = r * 65536 + g * 256 + b


def branches(stem, leaves):
    if len(leaves) < 1 or len(leaves) > 2048:
        raise ValueError(f"{stem.name}: se esperan de 1 a 2048 brotes")
    rows = []
    for clone in sorted(leaves, key=lambda o: (o["indice_brote"], o.name)):
        m = clone.matrix_world
        columns = m.to_3x3().col
        axes = [m.translation - stem.location, columns[0], columns[2], -columns[1]]
        values = [round(1000 * v) for a in axes for v in game(a)]
        kind = clone.data["tipo_brote"]
        gain = clone["tono_brote"]
        if (
            max(map(abs, values)) > 32767
            or kind not in range(4)
            or not 300 <= gain < 2000
        ):
            raise ValueError(
                f"{clone.name}: brote fuera del intervalo de la cuadrícula"
            )
        rows.append([*values, kind, gain])
    payload = np.asarray(rows, dtype="<i2").T.tobytes()
    return {
        "count": len(rows),
        "axes": base64.b64encode(zlib.compress(payload, 9)).decode("ascii"),
    }


def forest_texture(scene, folder, engine):
    # La luz de presentación y la cámara del fichero no forman parte del atlas.
    for obj in scene.objects:
        if obj.type == "LIGHT":
            obj.hide_render = True
    rig(2048, 512, CELL_W * 8, folder, "copas", (0, 4.95, 21), 16, engine)
    masters = {
        obj["maestro_cerler"]: obj for obj in scene.objects if "maestro_cerler" in obj
    }
    if set(masters) != set(range(4)):
        raise ValueError("Faltan brotes maestros")
    for obj in scene.objects:
        obj.hide_render = True
    for i, proto in masters.items():
        for j, h in enumerate([0.391, -0.5]):
            obj = bpy.data.objects.new(f"Rama {i}-{j}", proto.data)
            scene.collection.objects.link(obj)
            obj.location = (-4 + i * 2, 0, h)
            obj.rotation_euler[0] = -np.pi * j / 2
    rig(2048, 512, 8, folder, "ramas", (0, 0, 14), 18, engine)
    combine(folder, folder / "coniferas.webp")


def read(path):
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    bpy.context.view_layer.update()
    scene = bpy.context.scene
    target = scene.get("catalogo_cerler")
    if target not in CATALOGUES:
        raise ValueError(f"{path.name}: no contiene un catálogo de Cerler")
    keys = json.loads(scene["claves_cerler"])
    objects = {}
    foliage = {}
    for obj in scene.objects:
        if "fuste_cerler" in obj:
            foliage.setdefault(obj["fuste_cerler"], []).append(obj)
        if not obj.get("exportar_cerler"):
            continue
        key = obj["clave_cerler"]
        if key in objects:
            raise ValueError(f"{key}: hay dos objetos con la misma clave")
        objects[key] = obj
    if set(keys) != set(objects):
        raise ValueError(f"Claves distintas en {path.name}: {set(keys) ^ set(objects)}")
    output = {}
    for key in keys:
        obj = objects[key]
        check_object(obj)
        item = pack(obj, obj["muestras_oclusion"], obj["radio_oclusion_mm"] / 1000)
        if key.startswith("fuste-"):
            item["foliage"] = branches(obj, foliage[int(key.split("-")[-1])])
        output[key] = item
    return target, output


def verify(name, result):
    reference = json.loads((BASE / "datos" / name).read_text())
    if set(reference) != set(result):
        raise ValueError(f"Lista distinta de piezas en {name}")
    for key, row in result.items():
        old = reference[key]
        if (row["n"], row["j"]) != (old["n"], old["j"]) or zlib.decompress(
            base64.b64decode(row["mesh"])
        ) != zlib.decompress(base64.b64decode(old["mesh"])):
            raise ValueError(f"{name}: malla distinta en {key}")
        if "foliage" not in row:
            continue

        def values(g):
            raw = zlib.decompress(base64.b64decode(g["foliage"]["axes"]))
            return np.frombuffer(raw, "<i2").reshape(14, -1).astype("i4")

        a, b = values(old), values(row)
        # Al volver a leer la matriz global, la traslación se redondea una
        # vez más a milímetros. El tipo y la intensidad deben ser exactos.
        if (
            a.shape != b.shape
            or not np.array_equal(a[12:], b[12:])
            or np.max(np.abs(a[:12] - b[:12])) > 1
        ):
            raise ValueError(f"{name}: distribución distinta de ramas en {key}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archivos", type=Path, nargs="*")
    parser.add_argument("--motor", choices=["CPU", "OPTIX", "CUDA"], default="CPU")
    parser.add_argument("--destino", type=Path, default=BASE / "datos")
    parser.add_argument(
        "--escribir",
        action="store_true",
        help="Actualizar los datos web de los archivos indicados",
    )
    opt = parser.parse_args()
    paths = opt.archivos or sorted((BASE / "modelos").glob("Cerler-*.blend"))
    if not paths:
        parser.error("No se han encontrado modelos")
    if opt.escribir:
        opt.destino.mkdir(exist_ok=True, parents=True)
    total = 0
    done = set()
    with tempfile.TemporaryDirectory(dir=opt.destino if opt.escribir else None) as temp:
        folder = Path(temp)
        for path in paths:
            name, result = read(path.resolve())
            if name in done:
                raise ValueError(f"Dos archivos para {name}")
            done.add(name)
            total += len(result)
            if opt.escribir:
                if name == "pinos.json":
                    forest_texture(bpy.context.scene, folder, opt.motor)
                (folder / name).write_text(
                    json.dumps(result, separators=(",", ":")) + "\n"
                )
            else:
                verify(name, result)
            print(f"{path.name} · {len(result)} piezas · {name}", flush=True)
        if not opt.archivos and done != CATALOGUES:
            raise ValueError(f"Faltan catálogos: {CATALOGUES - done}")
        if opt.escribir:
            for file in folder.iterdir():
                if file.name in CATALOGUES or file.name == "coniferas.webp":
                    file.replace(opt.destino / file.name)
    print(total, "piezas", "exportadas" if opt.escribir else "verificadas")


if __name__ == "__main__":
    main()
