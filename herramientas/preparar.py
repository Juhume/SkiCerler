"""Pirámide métrica. Los nodos de distintos niveles siempre coinciden en planta."""

import argparse
import base64
import hashlib
import json
import os
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio as rio
from comun import (
    CORE,
    DATA,
    OUT,
    ROOT,
    SHA_COP,
    SHA_CORE,
    URL,
    VRT,
    E,
    N,
    dumps,
    guardar_referencias,
)
from cordillera import blend
from depurar_nieve import depurar
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as ndi


def digest(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def compress(a, base=0, scale=32):
    # Diferencia bidimensional reversible. Se separan bytes de peso bajo y alto.
    q = np.rint((a - base) * scale)
    assert q.min() >= 0 and q.max() <= 65535
    b = q.astype(np.uint16)
    b[:, 1:] -= b[:, :-1]
    b[1:] -= b[:-1]
    b = (b << 1) ^ (b.view("i2") >> 15).view("u2")
    raw = b.astype("u1").tobytes() + (b >> 8).astype("u1").tobytes()
    return base64.b64encode(zlib.compress(raw, 6)).decode("ascii")


def layer(a, extent, step, base, scale):
    n = 2 * extent // step + 1
    assert a.shape == (n, n), (a.shape, n)
    return {
        "extent": extent,
        "step": step,
        "base": base,
        "scale": scale,
        "h": compress(a, base, scale),
    }


# Rectángulos de acceso y desembarque en coordenadas del juego. Los centros
# y semianchos se ajustan a bloques de 32 m de la malla ligera de 16 m.
BASES = (
    (-2336, -2592, 160),  # Molino, edificio de servicios y cintas de Ansils
    (-2144, -352, 192),  # Cota 2000, cuatro terminales y escuela
    (-128, 448, 256),  # Ampriu, explanada y zona de debutantes
    (-1984, -1216, 64),  # Robellons
    (-2240, 832, 64),  # La Cogulla
    (-1440, 192, 64),  # Sarrau
    (-928, 1056, 64),  # Gallinero
    (-1184, 2176, 64),
    (-1376, 960, 64),  # Batisielles
    (-2272, -1088, 64),  # Rincón del Cielo
    (-2848, 480, 64),
    (1632, 1632, 128),  # Basibé y Castanesa
    (2976, 1376, 64),
)


def bases(a):
    fragments = []
    for x, z, r in BASES:
        # Un nodo de cada dos del original. Misma fase de 25 cm y
        # misma cuantización vertical que las teselas de 50 cm.
        top, left = 2 * (4096 + z - r), 2 * (4096 + x - r)
        raw = a[top : top + 4 * r + 1 : 2, left : left + 4 * r + 1 : 2]
        fragments.append({"x": x, "z": z, **layer(raw, r, 1, 1024, 32)})
    return fragments


def context(extent, step):
    dst = np.zeros((2 * extent // step + 1,) * 2, np.float32)
    tf = from_origin(
        E - extent + 0.25 - step / 2, N + extent - 0.25 + step / 2, step, step
    )
    with rio.open(DATA / "Pirineos_GLO30.tif") as d:
        reproject(
            rio.band(d, 1),
            dst,
            src_crs=d.crs,
            src_transform=d.transform,
            dst_crs="EPSG:25831",
            dst_transform=tf,
            resampling=Resampling.cubic,
            num_threads=4,
        )
    blend(dst, extent, step)
    assert dst.min() > 0 and dst.max() < 4000
    return dst


def main(with_tiles):
    for folder in (OUT, DATA, ROOT / "modelos"):
        folder.mkdir(exist_ok=True)
    cop = DATA / "Pirineos_GLO30.tif"
    if not cop.exists():
        urllib.request.urlretrieve(URL, cop)
    assert digest(cop) == SHA_COP and digest(CORE) == SHA_CORE
    # El VRT conserva el relieve de los alrededores hasta 4096 m del centro.
    # El rectángulo de la estación procede explícitamente del recorte de 50 cm.
    with rio.open(VRT) as src:
        box = src.window(E - 4096, N - 4096.5, E + 4096.5, N + 4096)
        a = src.read(1, window=box)
    assert a.shape == (16385, 16385) and a.min() > 1024 and a.max() < 3071
    row, col = 2 * (4096 - 3250), 2 * (4096 - 4000)
    with rio.open(CORE) as src:
        assert src.crs.to_epsg() == 25831 and src.xy(0, 0) == (E - 3999.75, N + 3249.75)
        for y in range(0, src.height, 512):
            block = src.read(
                1, window=rio.windows.Window(0, y, src.width, min(512, src.height - y))
            )
            sl = a[row + y : row + y + block.shape[0], col : col + src.width]
            assert np.array_equal(block, sl)
            sl[:] = block
    print("Centro y borde registrados. Rango ampliado", a.min(), a.max(), flush=True)
    # El dato original no se toca. En la copia, el retorno de un cable o de una
    # valla sería una aguja de roca de hasta 20 m en medio de la pista.
    remontes = json.loads((DATA / "estacion.json").read_text())["lifts"]
    print("Celdas de instalaciones", depurar(a, remontes, -4095.75, -4095.75, nieve=False))
    if with_tiles:
        # En el disco cada tesela guarda 512 m y un nodo común con la siguiente.
        # La aplicación lee las vecinas antes de refinar los bordes.
        def tile(ij):
            i, j = ij
            start = 8192
            block = a[
                start + 1024 * j : start + 1024 * (j + 1) + 1,
                start + 1024 * i : start + 1024 * (i + 1) + 1,
            ]
            assert block.shape == (1025, 1025)
            data = compress(block, 1024, 32)
            (OUT / f"{i}_{j}.js").write_text(f'window.cerlerTile({i},{j},"{data}");\n')

        with ThreadPoolExecutor(max_workers=min(6, os.cpu_count() or 2)) as ex:
            for n, _ in enumerate(
                ex.map(tile, [(i, j) for j in range(-7, 7) for i in range(-8, 8)]), 1
            ):
                if n % 32 == 0:
                    print("Detalle", n, "/ 224", flush=True)
    mid = context(8192, 8)
    far = context(32768, 32)
    # Empalmar con las hojas IGN allí donde existen. Se amortigua la diferencia con el DSM
    # sólo FUERA del recorte, sobre 300 m. A 4096 m los 3 niveles comparten nodos.
    with rio.open(VRT) as src:
        actual = np.zeros_like(mid)
        tf = from_origin(E - 8192 + 0.25 - 4, N + 8192 - 0.25 + 4, 8, 8)
        reproject(
            rio.band(src, 1),
            actual,
            src_transform=src.transform,
            src_crs=src.crs,
            src_nodata=-9999,
            dst_nodata=0,
            dst_transform=tf,
            dst_crs=src.crs,
            resampling=Resampling.nearest,
            num_threads=2,
        )
    inner = np.maximum(0, (np.abs(np.arange(2049) - 1024) - 512) * 8)
    inner = np.maximum(inner[:, None], inner[None, :])
    w = np.clip(ndi.distance_transform_edt(actual > 0) * 8 / 300, 0, 1)
    w = np.where(actual > 0, np.maximum(w, np.clip(1 - inner / 200, 0, 1)), 0)
    w = w * w * (3 - 2 * w)
    mid[:] += (actual - mid) * w
    mid[512:1537, 512:1537] = a[::16, ::16]
    far[768:1281, 768:1281] = mid[::4, ::4]
    # Se sustituyen los interiores redundantes por ceros. El lector los restituye de
    # la capa más fina al iniciar el visor, incluidas las cotas del perímetro común.
    mid[512:1537, 512:1537] = 0
    far[768:1281, 768:1281] = 0
    full = [
        layer(a[::8, ::8], 4096, 4, 1024, 32),
        layer(mid, 8192, 8, 0, 16),
        layer(far, 32768, 32, 0, 8),
    ]
    mini = [
        layer(a[::32, ::32], 4096, 16, 1024, 4),
        layer(mid[::4, ::4], 8192, 32, 0, 2),
        layer(far[::4, ::4], 32768, 128, 0, 2),
    ]
    mini[0]["bases"] = bases(a)
    (DATA / "niveles.json").write_text(dumps(full))
    (DATA / "ligero.json").write_text(dumps(mini))
    guardar_referencias()
    np.save(DATA / "aux_2m.npy", a[::4, ::4])
    print(
        "Pirámide completa",
        [(p.name, p.stat().st_size) for p in DATA.glob("*.json")],
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--sin-teselas", action="store_true")
    main(not parser.parse_args().sin_teselas)
