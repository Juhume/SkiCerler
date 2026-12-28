"""Copas de LiDAR y CHMv2, máscara de nieve preparada y sombra lejana."""

import base64
import hashlib
import json
import zlib

import numpy as np
import rasterio as rio
import shapely
from comun import CORE, DATA, E, N, dumps
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform_bounds
from rasterio.windows import Window, from_bounds
from scipy import ndimage as ndi
from shapely.geometry import LineString, Polygon
from sol import lights

# La imagen del juego no usa imágenes de satélite. Este ráster describe alturas
# estimadas en m (no una posición o especie confirmada por árbol).
URL = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/"
KEYS = ["1202222003", "1202222021"]
SOURCE = DATA / "Alturas_copas_CHMv2.tif"
T = from_origin(E - 4000, N + 3250, 1, 1)
PLAYABLE = {1290234898, 27153891, 27160513, 27161171}
NOTE = (
    "Meta and World Resources Institute (WRI) - 2026. Version 2 High Resolution Canopy Height Maps (CHMv2). "
    "Source imagery for CHM © 2016 Vantor. Accessed 27 December 2026. Derived grid in ETRS89/UTM 31N, "
    "CC BY 4.0, https://registry.opendata.aws/dataforgood-fb-forestsv2/"
)


def canopy():
    if SOURCE.exists():
        with rio.open(SOURCE) as src:
            assert src.crs.to_epsg() == 25831 and src.transform == T
            return src.read(1)
    out = np.zeros((6500, 8000), np.uint8)
    with rio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
        GDAL_HTTP_MAX_RETRY=2,
        GDAL_HTTP_RETRY_DELAY=2,
        GDAL_HTTP_TIMEOUT=60,
    ):
        for key in KEYS:
            with rio.open(URL + key + ".tif") as src:
                box = transform_bounds(
                    25831, src.crs, E - 4000, N - 3250, E + 4000, N + 3250
                )
                c = from_bounds(*box, src.transform).round_offsets().round_lengths()
                win = c.intersection(Window(0, 0, src.width, src.height))
                a = src.read(1, window=win)
                reproject(
                    a,
                    out,
                    src_transform=src.window_transform(win),
                    src_crs=src.crs,
                    dst_transform=T,
                    dst_crs=25831,
                    resampling=Resampling.bilinear,
                    init_dest_nodata=False,
                    num_threads=2,
                )
    assert 20 <= out.max() < 80
    with rio.open(
        SOURCE,
        "w",
        driver="GTiff",
        width=8000,
        height=6500,
        count=1,
        dtype="uint8",
        tiled=True,
        compress="deflate",
        transform=T,
        crs=25831,
    ) as dst:
        dst.write(out, 1)
        dst.update_tags(
            Attribution=NOTE, Source=" ".join(URL + k + ".tif" for k in KEYS)
        )
    return out


def mask(h):
    paths = json.loads((DATA / "referencias.json").read_text())["paths"]
    scene = json.loads((DATA / "estacion.json").read_text())
    lodges = scene["houses"]
    cuts = []
    groom = []
    for p in paths:
        line = LineString(p["line"])
        road = p["id"] in PLAYABLE
        # Conservar los grupos de Labert a 10–21 m del eje. La protección
        # del tendido se aplica aparte para descartar retornos de pilonas.
        cuts.append(line.buffer(10 if road else 7 if p["lift"] else 8))
        if not p["lift"]:
            groom.append(line.buffer(16.5 if road else 10.5))
    # Proteger también los corredores ajustados al vuelo de 2023.
    for lift in scene["lifts"]:
        if lift.get("osm"):
            cuts.append(LineString(np.array(lift["nodes"])[:, :2]).buffer(7.21))
        # Los relieves bruscos de los andenes y de los accesos de nieve
        # pisada no deben interpretarse como paredes rocosas de alta cota.
        if lift["seats"]:
            nodes = np.asarray(lift["nodes"])[:, :2]
            for a, b in (nodes[:2], nodes[-1:-3:-1]):
                direction = (b - a) / np.linalg.norm(b - a)
                groom.append(
                    LineString([a - 17 * direction, a + 11 * direction]).buffer(9.2)
                )
    for house in lodges:
        footprint = Polygon(np.array(house["base"]) + house["center"])
        cuts.append(footprint.buffer(4))
        if house["id"] in {98602084, 98601333, 98601334, 574819600}:
            groom.append(footprint.buffer(14))
    # X local hacia el este, Z local hacia el sur.
    tf = rio.Affine.translation(-4000, -3250)
    removed = rasterize(cuts, out_shape=h.shape, transform=tf, default_value=1)
    h[removed != 0] = 0
    return removed, rasterize(
        groom,
        out_shape=(2048, 2048),
        transform=rio.Affine(4, 0, -4096, 0, 4, -4096),
        default_value=255,
    )


def choose(h):
    # Agrupar máximos en celdas de 2 m. Desempate repetible entre cimas de igual altura.
    a = h.reshape(3250, 2, 4000, 2).transpose(0, 2, 1, 3).reshape(3250, 4000, 4)
    crown = a.max(axis=2)
    r = np.random.default_rng(5509)
    score = crown.astype(np.uint16) * 64 + r.integers(
        0, 62, crown.shape, dtype=np.uint16
    )
    dense = ndi.uniform_filter((crown >= 3).astype(np.float32), size=3)
    hot = (score == ndi.maximum_filter(score, 3)) & (crown >= 4) & (dense > 0.24)
    row, col = np.nonzero(hot)
    site = np.argmax(a[row, col], axis=1)
    x = 2 * col + site % 2
    z = 2 * row + site // 2
    with rio.open(CORE) as src:
        grid = src.read(1, out_shape=(1625, 2000), resampling=Resampling.nearest)
    alt = grid[z // 4, x // 4]
    # Evitar picos aislados en cumbres y restos de clasificación de edificios.
    ok = (alt < 2320) & (h[z, x] <= 30) & ((z > 8) & (z < 6491) & (x > 8) & (x < 7991))
    return x[ok], z[ok], h[z[ok], x[ok]], grid


def bake(x, z, height, ground, pistes):
    # Textura sólo de datos, registro 4 metros. Las copas individuales y sus
    # sombras próximas se representan con geometría independiente a esa escala.
    tree = np.zeros((2048, 2048), dtype=np.float32)
    px = (x + 96) // 4
    pz = (z + 846) // 4
    np.add.at(tree, (pz, px), np.minimum(1, height / 12) * 1.6)
    y = ground[z // 4, x // 4]
    # La luz de contacto bajo las copas no depende del ángulo del sol.
    contact = np.minimum(1, ndi.gaussian_filter(tree, 1.24) * 1.25)
    tree = np.minimum(1, ndi.gaussian_filter(tree, 0.72) * 1.9)
    # La capa de lejania se desvanece en los bordes cartográficos.
    fade = np.minimum(
        1,
        np.maximum(0, (np.minimum(np.arange(2048) - 24, 2023 - np.arange(2048))) / 30),
    )
    border = np.minimum(
        fade[None, :],
        np.clip((np.minimum(np.arange(2048) - 212, 1835 - np.arange(2048))) / 30, 0, 1)[
            :, None
        ],
    )
    # La sombra de contacto y la propensión a roca desnuda se excluyen.
    # G=136 es el neutro. Usar ambos lados de la escala evita otra textura.
    with np.load(DATA / "coberturas.npz") as env:
        mineral = env["exposure"].astype("f") / 255.0
        distant = env["land"]
    signed = 136.0 + border * np.where(
        contact > 0.026, 119.0 * contact, -136.0 * mineral
    )
    tex = np.dstack(
        [tree * border * 255, signed, ndi.gaussian_filter(pistes, 1.05)]
    ).astype("uint8")
    # Mantener los canales independientes. Una paleta reducida evita
    # contaminar las máscaras de pistas con los verdes al comprimir a YUV.
    tex = np.round(tex * (15 / 255)).astype("uint8") * 17
    Image.fromarray(tex).save(DATA / "ambiente.webp", lossless=True, method=4)
    # Sombra a media y larga distancia, sobre la cota de la ladera receptora
    # en lugar de un plano horizontal. R, G y B corresponden a las tres horas.
    shadow = np.empty((1024, 1024, 3), dtype="uint8")
    for channel, light in enumerate(lights()):
        sx, sy, sz = light["sun"]
        hyp = np.hypot(sx, sz)
        shade = np.zeros_like(tree)
        for d in np.arange(1, 120, 3):
            dx, dz = -sx * d / hyp, -sz * d / hyp
            i = np.clip((x + dx).astype(int) // 4, 0, 1999)
            j = np.clip((z + dz).astype(int) // 4, 0, 1624)
            rel = (ground[j, i] - y + sy * d / hyp) / height
            w = np.clip(1.14 - rel, 0, 1) * np.clip(0.67 + rel, 0, 1)
            np.add.at(shade, (pz + round(dz / 4), px + round(dx / 4)), w)
        shape = np.minimum(1, ndi.gaussian_filter(shade, 0.78)) * border
        shadow[:, :, channel] = (
            np.round(shape.reshape(1024, 2, 1024, 2).mean(axis=(1, 3)) * 15) * 17
        )
    # Mitad superior, sombras a tres horas. Inferior, proporciones de
    # bosque, suelo desnudo y agua en el dominio exterior a 32 m.
    Image.fromarray(np.vstack([shadow, distant])).save(
        DATA / "arboleda.webp", lossless=True, method=4
    )


def merge(x, z, height, ground, mask):
    laser = json.loads((DATA / "alturas_laser.json").read_text())
    # Una sola fuente por zona. Los huecos dentro del vuelo se respetan.
    outside = np.ones(len(x), dtype=bool)
    for u, v in laser["zones"]:
        outside &= ~((x >= u) & (x < u + 1000) & (z >= v) & (z < v + 1000))
    n = laser["count"]
    raw = zlib.decompress(base64.b64decode(laser["peaks"]))
    assert len(raw) == 6 * n
    a, b = np.frombuffer(raw, "<u2", 2 * n).reshape(2, n).astype("i")
    h, w = np.frombuffer(raw, "u1", 2 * n, 4 * n).reshape(2, n)
    alt = ground[b // 8, a // 8]
    keep = (mask[b // 2, a // 2] == 0) & (alt < 2320) & (h >= 32) & (h <= 240)
    out = np.column_stack(
        [
            2 * x[outside],
            2 * z[outside],
            height[outside].astype("i") * 8,
            np.zeros(outside.sum(), dtype="i"),
        ]
    )
    inside = np.column_stack([a[keep], b[keep], h[keep], w[keep]])
    print("LiDAR", len(inside), "exterior CHMv2", len(out), flush=True)
    return np.concatenate([inside, out]), len(inside), laser["credit"]


def verges(samples, pistes):
    """Distancia en planta y radio de las copas que limitan el paso.

    El levantamiento detecta árboles. No mide la posición de las balizas,
    la anchura de la nieve preparada ni la extensión del dominio esquiable.
    """
    a, b, h, w = samples.T
    points = shapely.points(a * 0.5 - 3999.75, b * 0.5 - 3249.75)
    paths = json.loads((DATA / "referencias.json").read_text())["paths"]
    out = {}
    for path in paths:
        if path["id"] not in PLAYABLE:
            continue
        line = LineString(path["line"])
        xmin, ymin, xmax, ymax = line.bounds
        ids = np.where(
            (a * 0.5 - 3999.75 > xmin - 24)
            & (a * 0.5 - 3999.75 < xmax + 24)
            & (b * 0.5 - 3249.75 > ymin - 24)
            & (b * 0.5 - 3249.75 < ymax + 24)
            & (w > 0)
        )[0]
        rows = []
        for i in ids[shapely.distance(points[ids], line) < 21.5]:
            p = points[i]
            d = line.project(p)
            center = line.interpolate(d)
            before = line.interpolate(max(0, d - 0.5))
            after = line.interpolate(d + 0.5)
            side = (after.x - before.x) * (p.y - center.y) - (after.y - before.y) * (
                p.x - center.x
            )
            offset = np.copysign(p.distance(center), side)
            radius = min(3.43, h[i] / 8 * 0.193 * w[i] / 128)
            if abs(offset) - radius > 17.15:
                continue
            rows.append([round(d, 2), round(float(offset), 2), round(float(radius), 2)])
            # Atenuar también el azul de la cobertura lejana junto al árbol.
            x = (p.x + 4096) / 4 - 0.5
            z = (p.y + 4096) / 4 - 0.5
            j = int(z)
            k = int(x)
            sj, sk = np.mgrid[j - 2 : j + 3, k - 2 : k + 3]
            keep = np.clip((4 * np.hypot(sj - z, sk - x) - radius + 1.0) / 3.0, 0, 1)
            pistes[sj, sk] = np.minimum(pistes[sj, sk], 255 * keep)
        if rows:
            out[path["id"]] = sorted(rows)
        print(path["name"], len(rows), "copas en el margen", flush=True)
    (DATA / "lindes.json").write_text(dumps(out))


def main():
    h = canopy()
    print("Capa 1 m", hashlib.sha256(h.tobytes()).hexdigest(), flush=True)
    removed, pistes = mask(h)
    x, z, height, ground = choose(h)
    samples, measured, credit = merge(x, z, height, ground, removed)
    # Cuatro bytes por árbol. X y Z a medio metro en la celda de 128 m,
    # cota sobre el suelo a 1/8 m y factor de anchura de la copa.
    x, z, height, width = samples.T
    tile = (x + 192) // 256 + 64 * ((z + 1692) // 256)
    cells, count = np.unique(tile, return_counts=True)
    order = np.argsort(tile, kind="stable")
    packed = np.stack(
        [(x[order] + 192) % 256, (z[order] + 1692) % 256, height[order], width[order]]
    ).astype("uint8")
    compressed = base64.b64encode(zlib.compress(packed.tobytes(), 9)).decode("ascii")
    payload = {
        "count": len(x),
        "cells": np.column_stack([cells, count]).tolist(),
        "trees": compressed,
        "flight": measured,
        "credit": credit + " · " + NOTE,
    }
    (DATA / "copas.json").write_text(dumps(payload))
    print(
        len(x),
        "copas",
        len(cells),
        "sectores",
        max(count),
        "máx por sector",
        len(compressed),
        "bytes",
        flush=True,
    )
    verges(samples, pistes)
    bake(x // 2, z // 2, height / 8, ground, pistes)


if __name__ == "__main__":
    main()
