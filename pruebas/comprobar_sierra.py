"""Registro del MDT exterior y las mallas del juego donde se solapan."""

import base64
import json
import sys
import zlib
from pathlib import Path

import numpy as np
import rasterio

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "herramientas"))
from comun import CORE, DATA
from cordillera import CACHE


def grid(layer):
    n = 2 * layer["extent"] // layer["step"] + 1
    halves = np.frombuffer(
        zlib.decompress(base64.b64decode(layer["h"])), dtype=np.uint8
    ).reshape((2, n, n))
    code = halves[0].astype("u2") | (halves[1].astype("u2") << 8)
    d = (code >> 1) ^ (-(code & 1))
    v = d.cumsum(axis=0, dtype="u2").cumsum(axis=1, dtype="u2")
    return layer["base"] + v.astype("f") / layer["scale"]


def check():
    heights, mask = np.load(CACHE, mmap_mode="r")
    assert heights.shape == (4097, 4097) and mask.min() >= 0 and mask.max() <= 1
    assert (heights[1024:3073, 1024:3073] > 0).all()
    # Tomar los centros cada 32 m desde la columna inicial y la fila 100.
    # El margen en el norte lleva el primer nodo a un múltiplo de 8.
    with rasterio.open(CORE) as source:
        ground = source.read(1)[100:12901:64, 0:16000:64]
    a = (16384 - 3200) // 8
    b = (16384 - 4000) // 8
    error = (
        heights[a : a + 4 * len(ground) : 4, b : b + 4 * ground.shape[1] : 4] - ground
    )
    p50, p95 = np.percentile(np.abs(error), [50, 95])
    assert abs(np.median(error)) < 0.2 and p50 < 1 and p95 < 3
    report = {
        "paso_comparacion_m": 32,
        "muestras_en_solape": int(error.size),
        "mediana_diferencia_m": float(np.median(error)),
        "mediana_diferencia_absoluta_m": float(p50),
        "p95_diferencia_absoluta_m": float(p95),
        "nota": "Comparación entre dos modelos de terreno de distinta procedencia y resolución. No mide la precisión absoluta.",
    }
    # Donde la malla exterior usa MDT05 al 100 %, cada vértice del
    # anillo 8–16 km debe ser el mismo nodo, salvo la cuantización.
    for file in ("ligero", "niveles"):
        layer = json.loads((DATA / (file + ".json")).read_text())[-1]
        q = layer["step"]
        assert layer["extent"] == 32768
        n = 16384 // q
        outer = grid(layer)[n : 3 * n + 1, n : 3 * n + 1]
        offsets = np.abs(np.arange(-n, n + 1)) * q
        ring = np.maximum(offsets[:, None], offsets[None, :]) > 8192
        ring &= mask[:: q // 8, :: q // 8] == 1
        delta = np.abs(outer - heights[:: q // 8, :: q // 8])[ring]
        assert delta.size > 10000 and np.max(delta) <= 0.5 / layer["scale"]
        report[file] = {
            "nodos_exteriores": int(delta.size),
            "error_maximo_codificacion_m": float(delta.max()),
        }
    print(report)
    (DATA / "control_sierra.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    )


if __name__ == "__main__":
    check()
