"""Superficies de las cuatro contrarrelojes. Solo alteran el contacto dentro del juego."""

import numpy as np
import rasterio
from comun import CORE, DATA, E, N, dumps, read_lines
from preparar import compress
from scipy.ndimage import gaussian_filter, map_coordinates

COURSES = {
    1290234898: "Ampriu",
    27153891: "Labert",
    27160513: "Cogulla",
    27161171: "Marmotas",
}


def prepare(terrain, line, name):
    # La corona de 128 m cubre el límite virtual de 35 m, la cámara, la normal
    # y el fundido visual de 56 m. Los nodos se alinean con los del MDT original.
    x0, z0 = (np.floor((line.min(0) - 128) / 32) * 32).astype(int).tolist()
    x1, z1 = (np.ceil((line.max(0) + 128) / 32) * 32).astype(int).tolist()
    w, l = x1 - x0, z1 - z0
    win = terrain.window(E + x0 - 8, N - z1 - 8.5, E + x1 + 8.5, N - z0 + 8)
    native = terrain.read(1, window=win)
    raw = native[16:-16, 16:-16]
    assert raw.shape == (2 * l + 1, 2 * w + 1)
    # Aproximación de nieve preparada. Sigma = 1,20 m a una resolución de medio metro.
    snow = gaussian_filter(native, 2.4)[16:-16:2, 16:-16:2]
    base = int(snow.min() // 128) * 128
    pack = {
        "w": snow.shape[1],
        "l": snow.shape[0],
        "x": x0,
        "z": z0,
        "step": 1,
        "base": base,
        "scale": 64,
        "h": compress(snow, base, 64),
    }
    dist = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    s = np.r_[np.arange(0, dist[-1], 1.0), dist[-1]]
    x, z = (np.interp(s, dist, j) for j in line.T)
    h = map_coordinates(raw, [(z - z0 - 0.25) * 2, (x - x0 - 0.25) * 2], order=1)
    assert h[0] > h[-1]
    d = np.r_[0, np.cumsum(np.hypot(np.diff(h), np.diff(s)))]
    a = np.maximum(0, s - 12.5)
    b = np.minimum(s[-1], s + 12.5)
    alpha = np.degrees(np.arctan((np.interp(a, s, h) - np.interp(b, s, h)) / (b - a)))
    np.savetxt(
        DATA / f"Perfil_{name}.csv",
        np.c_[s, d, x + E, N - z, h, alpha],
        fmt="%.3f",
        delimiter=",",
        comments="",
        header="planta_m,recorrido_3D_m,E_25831_m,N_25831_m,cota_MDT_m,bajada_25m_grados",
    )
    print(name, snow.shape, len(pack["h"]), s[-1], d[-1], h[0], h[-1], flush=True)
    return pack


def main():
    paths = {p["id"]: np.array(p["line"]) for p in read_lines() if p["id"] in COURSES}
    with rasterio.open(CORE) as terrain:
        tracks = {k: prepare(terrain, paths[k], name) for k, name in COURSES.items()}
    (DATA / "circuitos.json").write_text(dumps(tracks))


if __name__ == "__main__":
    main()
