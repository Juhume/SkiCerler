"""Comprobación independiente de los 208 millones de celdas que consume el visor."""

import base64
import json
import re
import sys
import zlib
from pathlib import Path

import numpy as np
import rasterio

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "herramientas"))
from comun import CORE, DATA, OUT, ROOT
from depurar_nieve import depurar


def decode(name):
    txt = name.read_text()
    m = re.fullmatch(r'window\.cerlerTile\((-?\d+),(-?\d+),"([A-Za-z0-9+/=]+)"\);\s*', txt)
    assert m and str(name.stem) == f"{m[1]}_{m[2]}"
    packed = np.frombuffer(zlib.decompress(base64.b64decode(m[3])), dtype="u1").reshape(
        2, 1025, 1025
    )
    b = packed[0].astype("u2") | (packed[1].astype("u2") << 8)
    d = (b >> 1) ^ (-(b & 1))
    v = np.cumsum(d, axis=0, dtype=np.uint16)
    return np.cumsum(v, axis=1, dtype=np.uint16)


def main():
    count = 0
    maximum = 0
    sum_error = 0.0
    lastBottom = None
    seams = 0
    with rasterio.open(CORE) as src:
        assert src.width == 16000 and src.height == 13000
        assert src.xy(0, 0) == (296500.25, 4718499.75)
        assert src.res == (0.5, 0.5) and src.crs.to_epsg() == 25831
        # El visor dibuja el MDT sin los retornos de cables e instalaciones.
        dem = src.read(1)
        depurar(dem, json.loads((DATA / "estacion.json").read_text())["lifts"], nieve=False)
        for j in range(-7, 7):
            table = np.empty((1025, 16385), np.uint16)
            for i in range(-8, 8):
                block = decode(OUT / f"{i}_{j}.js")
                col = (i + 8) * 1024
                if i > -8:
                    assert np.array_equal(table[:, col], block[:, 0])
                    seams += 1
                table[:, col : col + 1025] = block
            if lastBottom is not None:
                assert np.array_equal(lastBottom, table[0])
                seams += 16
            lastBottom = table[-1].copy()
            start = 6500 + 1024 * j
            low = max(0, start)
            high = min(13000, start + 1024)
            physical = table[low - start : high - start, 192:16192].astype("f") / 32 + 1024
            orig = dem[low:high]
            assert np.array_equal(
                np.rint((orig - 1024) * 32).astype("u2"),
                table[low - start : high - start, 192:16192],
            )
            err = np.abs(physical - orig)
            maximum = max(maximum, float(err.max()))
            sum_error += float(err.sum(dtype="f8"))
            count += err.size
            print("Verificadas", count, "/ 208000000", flush=True)
    assert count == 208000000 and maximum <= 0.015625
    assert seams == 418
    report = {
        "celdas": count,
        "bordes_coincidentes": seams,
        "error_maximo_m": maximum,
        "error_medio_absoluto_m": sum_error / count,
    }
    print(report)
    (ROOT / "datos" / "control_detalle.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
