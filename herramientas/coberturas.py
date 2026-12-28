"""Indicadores geomorfológicos y cobertura de los valles exteriores.

Usa el MDT y el color de la ortofoto PNOA para estimar la propensión
a aflorar. La inferencia no identifica la profundidad de nieve real.
El contexto a 32 m agrega las clases de ESA WorldCover 2021 v200.
"""

import hashlib
import json
import warnings

import numpy as np
import rasterio as rio
from comun import CORE, DATA, ROOT, E, N
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from rasterio.windows import Window
from scipy import ndimage as ndi

BASE = ROOT.parent / "Cerler-Coberturas"
ORTHO = "https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX={},{},{},{}&FORMAT=image/jpeg&WIDTH=4000&HEIGHT=3250"
ESA = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N42E000_Map.tif"
SOURCES = {
    "Ortofoto/pnoa-296500-4712000.jpg": "57b460ec83978461d8e7842ee02f3db021f3daf6123f4efb026dea1eedee08c0",
    "Ortofoto/pnoa-296500-4715250.jpg": "fc21a40dba59e2c0b1be73781f4582983dc371863fc9f5287cdd070b94c898fc",
    "Ortofoto/pnoa-300500-4712000.jpg": "b15a8e72532b574eda03272ffcc84eecfc6b10b2276298edec5ee1bcb4fac848",
    "Ortofoto/pnoa-300500-4715250.jpg": "d8b7fea8df9d1a183043ed1f6283b34e7fdff5ced3291dafa53aa3fdbf93e28f",
    "WorldCover/"
    + ESA.split("/")[
        -1
    ]: "6f00549b7d0a3df766ca2366b30b98bd2cf3ece726da01aea4ad42143abe9016",
}


def verify():
    sources = []
    for name, digest in SOURCES.items():
        p = BASE / name
        if not p.exists():
            raise FileNotFoundError(p)
        with p.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != digest:
                raise ValueError(
                    f"La versión de {name} difiere de la cartografía utilizada"
                )
        if name.startswith("Ortofoto"):
            e, n = map(int, p.stem.split("-")[1:])
            url = ORTHO.format(e, n, e + 4000, n + 3250)
        else:
            url = ESA
        sources.append({"file": name, "sha256": digest, "url": url})
    data = {
        "credit": [
            "Obra derivada de Ortofoto-PNOA Máxima Actualidad CC-BY 4.0 scne.es",
            "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium",
            "Zanaga et al. (2022). ESA WorldCover 10 m 2021 v200. https://doi.org/10.5281/zenodo.7254221 · CC BY 4.0",
        ],
        "sources": sources,
    }
    (DATA / "origen_coberturas.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    )


def ramp(lo, hi, x):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def classify():
    # Alinear los límites de los bloques de 4 m con las texturas del juego.
    # El MDT comienza 2 m al sur de una celda completa del atlas.
    score = np.empty((6500, 8000), np.uint8)
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", category=rio.errors.NotGeoreferencedWarning)
        for i in [0, 4000]:
            for j in [0, 3250]:
                x = E - 4000 + i
                y = N - j
                with rio.open(BASE / f"Ortofoto/pnoa-{x}-{y}.jpg") as src:
                    assert src.shape == (3250, 4000)
                    # Las praderas suelen tener menos rojo y su color es más
                    # saturado. Atenuar tanto las sombras cerradas como la nieve.
                    for k in range(0, 3250, 325):
                        r, g, b = src.read(
                            window=Window(0, k, 4000, 325), out_dtype="float32"
                        )
                        lum = 0.34 * r + 0.45 * g + 0.21 * b
                        light = ramp(108, 167, lum) * (1 - ramp(193, 233, lum))
                        grey = ramp(-27, -9, b - 0.5 * (r + g))
                        red = ramp(-1.5, 8.5, r - g)
                        color = np.maximum(grey, 0.68 * red + 0.32 * grey)
                        score[j + k : j + k + 325, i : i + 4000] = np.rint(
                            (0.41 * light + 0.59 * color) * ramp(54, 116, lum) * 255
                        )
    return score


def roughness(score):
    # Dos escalas de rugosidad de la superficie. Aplicar una banda de
    # solape y descartar los bordes de cada bloque evita costuras.
    out = np.zeros((2048, 2048), dtype="f")
    with rio.open(CORE) as src:
        assert src.shape == (13000, 16000) and src.transform == from_origin(
            E - 4000, N + 3250, 0.5, 0.5
        )
        for j in range(2, 6498, 256):
            length = min(256, 6498 - j)
            a = max(0, j - 12)
            b = min(6500, j + length + 12)
            h = src.read(
                1,
                window=Window(0, 2 * a, 16000, 2 * (b - a)),
                out_shape=(b - a, 8000),
                resampling=Resampling.average,
                out_dtype="float32",
            )
            # La diferencia con la media es nula en cualquier plano,
            # incluso en una pista lisa de mucha pendiente.
            short = ndi.uniform_filter(h, 5, mode="nearest")
            relief = ndi.uniform_filter(np.abs(short - h), 5)
            broad = ndi.uniform_filter(np.abs(short - ndi.uniform_filter(h, 15)), 7)
            sharp = 0.72 * ramp(0.043, 0.212, relief) + 0.28 * ramp(0.081, 0.742, broad)
            r = slice(j - a, j - a + length)
            spectral = score[j : j + length].astype("f") / 255
            mineral = 0.62 * sharp[r] + 0.38 * spectral + 0.19 * sharp[r] * spectral
            row = (846 + j) // 4
            out[row : row + length // 4, 24:2024] = mineral.reshape(
                length // 4, 4, 2000, 4
            ).mean(axis=(1, 3))
    return np.rint(255 * ramp(0.171, 0.788, ndi.gaussian_filter(out, 0.49))).astype(
        "u1"
    )


def context():
    # Trabajar a 8 m en el sistema del juego y agregar superficies, sin
    # interpolar numéricamente los códigos de clase de WorldCover.
    cats = np.zeros((4096, 4096), "u1")
    with rio.open(BASE / "WorldCover" / ESA.split("/")[-1]) as src:
        assert src.crs.to_epsg() == 4326
        reproject(
            rio.band(src, 1),
            cats,
            dst_transform=from_origin(E - 16384, N + 16384, 8, 8),
            dst_crs=25831,
            resampling=Resampling.nearest,
            num_threads=2,
        )
    assert np.count_nonzero(cats) == cats.size
    out = []
    for code in (10, 60, 80):
        fraction = (cats == code).reshape(1024, 4, 1024, 4).mean((1, 3), dtype="f")
        out.append(np.rint(15 * ndi.gaussian_filter(fraction, 0.512)).astype("u1") * 17)
    return np.stack(out, axis=-1)


def main():
    verify()
    far = context()
    score = classify()
    near = roughness(score)
    print("Ocupación media de bosque, suelo desnudo, agua", far.mean(axis=(0, 1)) / 255)
    print(
        "Índice de exposición local, percentiles 25/50/75/90/95",
        np.percentile(near[212:1836, 24:2024], [25, 50, 75, 90, 95]),
    )
    # Este intermedio sólo se usa al rehacer los atlas. El arranque del
    # juego usa los campos finales directamente desde el HTML.
    np.savez_compressed(DATA / "coberturas.npz", exposure=near, land=far)


if __name__ == "__main__":
    main()
