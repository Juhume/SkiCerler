"""Lectura selectiva de la nube PNOA de 2023 para Cerler.

Requiere las veinte hojas del inventario de datos/vuelo.json. Cada recorte
intermedio guarda máximos de vegetación de medio metro y puntos elevados
en torno a los edificios y las líneas. No se cargan nubes LAZ en el juego.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

import laspy
import numpy as np
import rasterio as rio
from comun import CORE, DATA, E, N, dumps
from rasterio.features import rasterize
from shapely.geometry import LineString, Polygon

CREDIT = "Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es"
SOURCE = "https://centrodedescargas.cnig.es/CentroDescargas/detalleArchivo?sec="
INDEX = DATA / "vuelo.json"
NODES = DATA / "estacion.json"
BIN = laspy.DecompressionSelection.base().decompress_z().decompress_classification()


def regions():
    data = json.loads(NODES.read_text())
    paths = json.loads((DATA / "referencias.json").read_text())["paths"]
    chair_ids = {b["id"] for b in data["lifts"] if b["seats"]}
    line = [LineString(p["line"]).buffer(19) for p in paths if p["id"] in chair_ids]
    houses = [
        Polygon(np.array(h["base"]) + h["center"]).buffer(6) for h in data["houses"]
    ]
    return line + houses


def key(file):
    return file.name.split("_")[3]


def patch(file, reg, repo, src, meta):
    base = key(file)
    e, n = (1000 * int(part) for part in base.split("-"))
    lower = np.array([e, n - 1000])
    x0, z0 = e - E, N - n
    dest = repo / (base + ".npz")
    with file.open("rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    if meta.get("sha256") and sha != meta["sha256"]:
        raise ValueError("Ha cambiado " + file.name)
    footprint = rasterize(
        reg,
        out_shape=(1000, 1000),
        transform=rio.Affine.translation(x0, z0),
        default_value=1,
    )
    shape_key = hashlib.sha256(footprint).hexdigest()
    if dest.exists():
        with np.load(dest) as f:
            note = json.loads(str(f["note"]))
            if note["sha256"] == sha and str(f.get("area", "")) == shape_key:
                return note
    start = time.monotonic()
    size = 2000
    cover = np.zeros(size * size, dtype=np.uint8)
    hits = np.zeros(256, dtype=np.int64)
    group = []
    ground = src.read(
        1,
        window=rio.windows.from_bounds(e, n - 1000, e + 1000, n, src.transform),
        boundless=True,
        fill_value=-9999,
    )
    with laspy.open(file, decompression_selection=BIN) as cloud:
        h = cloud.header
        assert np.allclose(h.scales, 0.001)
        assert (
            np.max(np.abs(h.mins[:2] - lower)) < 3
            and np.max(np.abs(h.maxs[:2] - lower - 1000)) < 3
        )
        assert h.parse_crs().to_epsg() == 25831
        shift = np.rint((h.offsets[:2] - [e, n]) * 1000).astype(np.int32)
        zoffset = round(float(h.offsets[2]) * 1000)
        for p in cloud.chunk_iterator(600000):
            c = np.asarray(p.classification)
            hits += np.bincount(c, minlength=256)
            # Ignorar suelo, ruido, imágenes fantasma y duplicados del solape.
            ok = (c < 7) & (c != 2)
            x = np.asarray(p.X)[ok] + shift[0]
            z = -(np.asarray(p.Y)[ok] + shift[1])
            y = np.asarray(p.Z)[ok] + zoffset
            c = c[ok]
            col = np.clip(x // 500, 0, size - 1)
            row = np.clip(z // 500, 0, size - 1)
            actual = ground[row, col]
            height = y * 0.001 - actual
            valid = (actual > 800) & (height > 1.17) & (height < 52)
            veg = valid & (c >= 3) & (c <= 5) & (height < 31.75)
            # Un máximo en cada celda de 50 cm, a 1/8 m en altura.
            np.maximum.at(
                cover,
                row[veg] * size + col[veg],
                np.rint(height[veg] * 8).astype(np.uint8),
            )
            near = valid & (footprint[row // 2, col // 2] != 0)
            if np.any(near):
                group.append(
                    np.column_stack([x[near], z[near], y[near], c[near]]).astype(
                        np.int32
                    )
                )
        if hits.sum() != h.point_count:
            raise ValueError("Nube incompleta " + file.name)
    near = np.concatenate(group) if group else np.empty((0, 4), dtype=np.int32)
    info = {
        "file": file.name,
        "e": e,
        "n": n,
        "points": int(hits.sum()),
        "terrain": int(hits[2]),
        "vegetation": int(hits[3:6].sum()),
        "buildings": int(hits[6]),
        "bytes": file.stat().st_size,
        "sha256": sha,
        "id": meta["id"],
        "url": SOURCE + str(meta["id"]),
    }
    np.savez_compressed(
        dest,
        cover=cover.reshape(size, size),
        near=near,
        classes=hits,
        origin=np.array([x0, z0]),
        note=dumps(info),
        area=shape_key,
    )
    print(
        base,
        info["points"],
        "puntos",
        len(near),
        "próximos",
        round(time.monotonic() - start, 1),
        "s",
        flush=True,
    )
    return info


def read_all(input_dir, repo, inventory):
    repo.mkdir(parents=True, exist_ok=True)
    target = inventory["tiles"]
    reg = regions()
    result = []
    with rio.open(CORE) as src:
        for i in target:
            file = input_dir / i["file"]
            if not file.exists() or file.stat().st_size != i["bytes"]:
                print(i["file"], "incompleto o pendiente", flush=True)
                continue
            result.append(patch(file, reg, repo, src, i))
    if len(result) != len(target):
        raise SystemExit("Faltan archivos del inventario LiDAR")
    total = sum(item["points"] for item in result)
    print("Total", total, flush=True)
    manifest = {
        "credit": CREDIT,
        "source": "https://centrodedescargas.cnig.es/CentroDescargas/lidar-tercera-cobertura",
        "year": 2023,
        "level": "NPC02",
        "epsg": 25831,
        "points": total,
        "bytes": sum(item["bytes"] for item in result),
        "tiles": result,
    }
    INDEX.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("carpeta", type=Path, help="Archivos LAZ del CNIG")
    parser.add_argument("cache", type=Path, help="Carpeta temporal, reutilizable")
    parser.add_argument("--inventario", type=Path, default=INDEX)
    opt = parser.parse_args()
    read_all(opt.carpeta, opt.cache, json.loads(opt.inventario.read_text()))


if __name__ == "__main__":
    main()
