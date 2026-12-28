"""Malla autónoma ligera para usar fuera del visor con GLTFLoader de Three.js."""

import struct

import numpy as np
import rasterio
from comun import CORE, CREDIT, ROOT, E, N, dumps
from pydelatin import Delatin


def main():
    (ROOT / "modelos").mkdir(exist_ok=True)
    # Posición de los nodos sobre los límites exactos del recorte. En el borde
    # exterior se prolonga la última cota en la franja de 25 cm sin centros.
    ix = np.clip(4 * np.arange(4001) - 0.5, 0, 15999)
    iy = np.clip(4 * np.arange(3251) - 0.5, 0, 12999)
    height = np.empty((3251, 4001), np.float32)
    with rasterio.open(CORE) as d:
        for i in range(0, len(iy), 128):
            v = iy[i : i + 128]
            top = int(np.floor(v[0]))
            bot = int(np.ceil(v[-1])) + 1
            band = d.read(1, window=((top, bot), (0, 16000)))
            x = np.floor(ix).astype(int)
            r = np.ceil(ix).astype(int)
            y = (np.floor(v) - top).astype(int)
            q = (np.ceil(v) - top).astype(int)
            h = (band[y] + band[q]) * 0.5
            height[i : i + len(v)] = (h[:, x] + h[:, r]) * 0.5
    print("Rejilla de referencia", height.shape, flush=True)
    mesh = Delatin(height, max_error=1.1)
    raw = mesh.vertices
    faces = mesh.triangles.astype("<u4")
    print("Vértices", len(raw), "triángulos", len(faces), "error máx.", mesh.error, flush=True)
    u = raw[:, 0].astype(int)
    v = 3250 - raw[:, 1].astype(int)
    assert np.max(np.abs(raw[:, 2] - height[v, u])) < 0.001
    pos = np.c_[u * 2 - 4000, raw[:, 2], v * 2 - 3250].astype("<f4")
    uv = np.c_[u / 4000, v / 3250].astype("<f4")
    dz, dx = np.gradient(height, 2.0)
    n = np.c_[-dx[v, u], np.ones(len(v)), -dz[v, u]].astype("<f4")
    n /= np.linalg.norm(n, axis=1)[:, None]
    p0, p1, p2 = (pos[faces[:, i]] for i in range(3))
    signed = np.cross(p1 - p0, p2 - p0)[:, 1]
    if np.max(signed) < 0:
        faces = faces[:, [0, 2, 1]].copy()
        signed = -signed
    assert signed.min() > 0 and signed.sum(dtype="f8") / 2 == 52000000
    assert (pos.max(0) - pos.min(0))[[0, 2]].tolist() == [8000.0, 6500.0]
    assert faces.min() == 0 and faces.max() == len(pos) - 1
    about = {
        "origen_UTM": [E, N],
        "epsg": 25831,
        "metros_por_unidad": 1,
        "ejes": ["E - 300500", "altura ortométrica", "4715250 - N"],
        "muestreo_referencia_m": 2,
        "error_vertical_maximo_sobre_rejilla_de_2m": round(float(mesh.error), 4),
        "vuelo": 2023,
        "fuente": "https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm",
        "licencia": "https://creativecommons.org/licenses/by/4.0/",
    }
    doc = {
        "asset": {"version": "2.0", "generator": "Cerler · Delatin", "copyright": CREDIT},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "Cerler · 52 km²", "extras": about}],
        "meshes": [
            {
                "name": "Relieve del dominio de estudio",
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [
            {
                "name": "Arcilla",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.67, 0.633, 0.577, 1.0],
                    "metallicFactor": 0,
                    "roughnessFactor": 0.91,
                },
            }
        ],
        "bufferViews": [],
        "accessors": [],
    }
    data = bytearray()
    for i, (a, kind) in enumerate(
        [(pos, "VEC3"), (n, "VEC3"), (uv, "VEC2"), (faces.reshape(-1), "SCALAR")]
    ):
        doc["bufferViews"].append(
            {
                "buffer": 0,
                "byteOffset": len(data),
                "byteLength": a.nbytes,
                "target": 34963 if i == 3 else 34962,
            }
        )
        spec = {
            "bufferView": i,
            "componentType": 5125 if i == 3 else 5126,
            "count": len(a),
            "type": kind,
        }
        if i == 0:
            spec.update(min=pos.min(0).tolist(), max=pos.max(0).tolist())
        doc["accessors"].append(spec)
        data += a.tobytes()
    doc["buffers"] = [{"byteLength": len(data)}]
    meta = dumps(doc).encode()
    meta += b" " * (-len(meta) % 4)
    glb = ROOT / "modelos" / "Cerler-terreno.glb"
    with glb.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(meta) + len(data)))
        f.write(struct.pack("<I4s", len(meta), b"JSON"))
        f.write(meta)
        f.write(struct.pack("<I4s", len(data), b"BIN\0"))
        f.write(data)
    print(glb.name, glb.stat().st_size)


if __name__ == "__main__":
    main()
