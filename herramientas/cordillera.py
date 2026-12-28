"""Modelo para los valles exteriores. MDT05 del IGN, reproyectado en ETRS89 31N."""

import argparse
import hashlib
import json
import shutil
import time
import urllib.request

import numpy as np
import rasterio as rio
from comun import DATA, ROOT, E, N
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as ndi

URL = "https://servicios.idee.es/wcs-inspire/mdt?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=Elevacion25830_5&FORMAT=image/tiff&SUBSET=x({},{})&SUBSET=y({},{})"
ORIGIN = ROOT.parent / "Cerler-Coberturas" / "MDT05"
MANIFEST = DATA / "origen_sierra.json"
SIDE = 9000
COUNT = 4
TILE = SIDE // 5
WEST, SOUTH = 775000, 4701000
SPAN = 16384
CREDIT = (
    "Obra derivada del servicio WCS MDT del IGN · Elevacion25830_5 · CC BY 4.0 scne.es"
)


def files(fetch):
    ORIGIN.mkdir(parents=True, exist_ok=True)
    entries = []
    expected = {}
    if MANIFEST.is_file():
        expected = {t["name"]: t for t in json.loads(MANIFEST.read_text())["tiles"]}
    for j in range(COUNT):
        for i in range(COUNT):
            x = WEST + i * SIDE
            y = SOUTH + (COUNT - 1 - j) * SIDE
            url = URL.format(x, x + SIDE, y, y + SIDE)
            path = ORIGIN / f"mdt05-{x}-{y}.tif"
            if fetch and not path.exists():
                tmp = path.with_suffix(".part")
                for attempt in range(3):
                    try:
                        with (
                            urllib.request.urlopen(url, timeout=90) as response,
                            tmp.open("wb") as target,
                        ):
                            shutil.copyfileobj(response, target)
                        with rio.open(tmp) as d:
                            assert d.shape == (TILE, TILE) and d.crs.to_epsg() == 25830
                        tmp.replace(path)
                        break
                    except (OSError, ValueError):
                        if attempt == 2:
                            raise
                        time.sleep(2**attempt)
            with path.open("rb") as f:
                checksum = hashlib.file_digest(f, "sha256").hexdigest()
            entry = {"name": path.name, "url": url, "sha256": checksum}
            if expected and expected.get(path.name) != entry:
                raise ValueError(
                    f"{path.name} no coincide con la versión de referencia"
                )
            entries.append(entry)
            with rio.open(path) as d:
                assert (
                    d.shape == (TILE, TILE)
                    and d.crs.to_epsg() == 25830
                    and d.dtypes == ("int16",)
                )
                assert tuple(d.bounds) == (x, y, x + SIDE, y + SIDE)
                h = d.read(1)
                print(path.name, h.min(), h.max(), np.count_nonzero(h > 0), flush=True)
                yield j, i, h
    if not expected:
        MANIFEST.write_text(
            json.dumps(
                {"credit": CREDIT, "tiles": entries}, indent=2, ensure_ascii=False
            )
            + "\n"
        )
    shutil.copyfile(MANIFEST, ORIGIN.parent / MANIFEST.name)


CACHE = DATA / "aux_sierra.npy"


def project(fetch=False):
    """Los centros de los nodos coinciden con la cuadrícula jugable.

    Reservar una franja de transición de 256 m en el borde y en la
    frontera. El cero es una falta de cobertura, nunca una cota real.
    """
    src = np.zeros((COUNT * TILE,) * 2, np.int16)
    for j, i, h in files(fetch):
        src[j * TILE : (j + 1) * TILE, i * TILE : (i + 1) * TILE] = h
    cells = 2 * SPAN // 8 + 1
    dst = np.zeros((2, cells, cells), np.float32)
    reproject(
        src,
        dst[0],
        src_crs="EPSG:25830",
        src_transform=from_origin(WEST, SOUTH + COUNT * SIDE, 5, 5),
        dst_crs="EPSG:25831",
        dst_transform=from_origin(E - SPAN + 0.25 - 4, N + SPAN - 0.25 + 4, 8, 8),
        src_nodata=0,
        dst_nodata=0,
        resampling=Resampling.cubic,
        num_threads=2,
    )
    del src
    valid = dst[0] > 0
    assert valid[1024:3073, 1024:3073].all()
    assert dst[0][valid].min() > 450 and 3300 < dst[0].max() < 3600
    dist = ndi.distance_transform_edt(np.pad(valid, 1))[1:-1, 1:-1] - 1
    f = np.clip(dist / 32, 0, 1).astype("f")
    dst[1] = f * f * (3 - 2 * f)
    print(
        "MDT05 · cobertura a 8 m",
        np.mean(valid),
        "altura máxima",
        dst[0].max(),
        flush=True,
    )
    np.save(CACHE, dst)


def blend(dst, extent, step):
    if not CACHE.is_file():
        project()
    field = np.load(CACHE, mmap_mode="r")
    assert step % 8 == 0 and extent % step == 0
    width = min(extent, SPAN)
    start = (SPAN - width) // 8
    q = slice(start, 4097 - start, step // 8)
    d = (extent - width) // step
    f = slice(d, len(dst) - d)
    h, w = field[:, q, q]
    dst[f, f] += (h - dst[f, f]) * w


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--descargar", action="store_true", help="Recuperar recortes que falten"
    )
    options = cli.parse_args()
    project(options.descargar)
