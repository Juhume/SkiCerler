"""Luz del terreno en UTM. Normales, apertura del cielo y visibilidad del disco
son campos distintos. El cálculo caro se hace aquí, nunca al cargar una carrera.
"""

import argparse

import numpy as np
import rasterio as rio
from comun import DATA, VRT, E, N, dumps, read_lines
from PIL import Image, ImageDraw
from preparar import context
from scipy import ndimage as ndi
from sol import lights


def region(n, dx, dz, pad=0):
    # Dos ventanas del mismo tamaño sin envolver los bordes. El origen se
    # expresa en la zona central, la segunda ventana en el relieve extendido.
    x0, x1 = max(0, -pad - dx), min(n, n + pad - dx)
    z0, z1 = max(0, -pad - dz), min(n, n + pad - dz)
    return (slice(z0, z1), slice(x0, x1)), (
        slice(z0 + dz + pad, z1 + dz + pad),
        slice(x0 + dx + pad, x1 + dx + pad),
    )


def terrain():
    # Muestrear exactamente los mismos nodos que preparar.py, sin interpolación.
    cache = DATA / "aux_2m.npy"
    if cache.exists():
        return np.load(cache)
    with rio.open(VRT) as src:
        window = src.window(E - 4096, N - 4096.5, E + 4096.5, N + 4096)
        grid = np.empty((4097, 4097), dtype=np.float32)
        for i in range(0, 4097, 128):
            tile = rio.windows.Window(
                window.col_off, window.row_off + i * 4, 16385, min(512, 16385 - i * 4)
            )
            grid[i : i + 128] = src.read(1, window=tile)[::4, ::4]
    assert 400 < grid.min() < grid.max() < 4000
    return grid


def visible_sky(h, grid, step):
    # Factor de vista del cielo de una superficie horizontal. En cada sector
    # azimutal bloquea sen² del ángulo del horizonte sobre la horizontal.
    n = len(h)
    pad = (len(grid) - n) // 2
    blocked = np.zeros_like(h)
    samples = 16
    for theta in np.arange(samples) * (2 * np.pi / samples):
        peak = np.zeros_like(h)
        for d in np.geomspace(2, 5500 / step, 14):
            dx = round(d * np.cos(theta))
            dz = round(d * np.sin(theta))
            a, b = region(n, dx, dz, pad)
            radius = np.float32(step * np.hypot(dx, dz))
            np.maximum(peak[a], (grid[b] - h[a]) / radius, out=peak[a])
        blocked += peak**2 / (1 + peak**2)
    return 1 - blocked / samples


def terrain_sun(h, grid, step, sun):
    # Recorrer el rayo en la dirección del sol. Se interpola en el eje menor
    # para no escalonar las sombras de crestas casi paralelas a los nodos.
    n = len(h)
    pad = (len(grid) - n) // 2
    x, y, z = sun
    if abs(z) > abs(x):
        return terrain_sun(h.T, grid.T, step, (z, y, x)).T
    tangent = y / np.hypot(x, z)
    pitch = step * np.hypot(1, z / x)
    slope = np.zeros_like(h)
    for k in np.unique(np.rint(np.geomspace(1, 9600 / pitch, 184))).astype(int):
        dx = k if x > 0 else -k
        dz = int(np.floor(dx * z / x))
        f = np.float32(dx * z / x - dz)
        a, b = region(n, dx, dz, pad)
        if b[0].stop == len(grid):
            a = (slice(a[0].start, a[0].stop - 1), a[1])
            b = (slice(b[0].start, b[0].stop - 1), b[1])
        c = (slice(b[0].start + 1, b[0].stop + 1), b[1])
        other = grid[b] + f * (grid[c] - grid[b])
        # Tolerancia al microrelieve. La orientación local se resuelve
        # con la normal métrica. Aquí buscamos oclusores por encima de ella.
        radius = np.float32(k * pitch)
        rise = (other - h[a] - (0.14 * step + 0.18)) / radius
        np.maximum(slope[a], rise, out=slope[a])
    # Penumbra del disco (~0,53°) con un margen para el muestreo de las cotas.
    margin = 0.014 * (1 + tangent**2)
    f = np.clip(0.5 + (tangent - slope) / (2 * margin), 0, 1)
    return ndi.gaussian_filter(f * f * (3 - 2 * f), 0.54, mode="nearest")


def radiation(h, grid, step, name):
    sky = visible_sky(h, grid, step)
    print(name, "Apertura de cielo", np.percentile(sky, [1, 50, 99]), flush=True)
    pack = np.empty(h.shape + (3,), np.uint8)
    for i, t in enumerate(lights()):
        f = terrain_sun(h, grid, step, t["sun"])
        print(t["hour"], "sol", round(100 * f.mean(), 2), "%", flush=True)
        # Cinco bits y codificación sin pérdidas. Los canales pertenecen a
        # horas distintas, el submuestreo de crominancia mezclaría las sombras.
        pack[:, :, i] = np.round(np.round(f * 31) * (255 / 31))
    Image.fromarray(pack).save(DATA / (name + ".webp"), lossless=True, method=5)
    return sky


def normals(h, step, sky, fine=None):
    if fine is None:
        dx = ndi.sobel(h, axis=1, mode="nearest") / (8 * step)
        dz = ndi.sobel(h, axis=0, mode="nearest") / (8 * step)
    else:
        # Derivadas sobre los nodos a 8 m. A 16 m se difuminarían las
        # paredes de los contrafuertes al otro lado de Benasque.
        assert fine.shape == (2 * len(h) - 1,) * 2
        dx = ndi.sobel(fine, axis=1, mode="nearest")[::2, ::2] / (4 * step)
        dz = ndi.sobel(fine, axis=0, mode="nearest")[::2, ::2] / (4 * step)
    norm = 1 / np.sqrt(1 + dx * dx + dz * dz)
    result = np.empty(h.shape + (3,), np.uint8)
    result[:, :, 0] = np.rint((0.5 - 0.5 * dx * norm) * 255)
    result[:, :, 1] = np.rint((0.5 - 0.5 * dz * norm) * 255)
    if len(sky) != len(h):
        sky = ndi.zoom(sky, len(h) / len(sky), order=1)
    # Corregir la inclinación propia, que el shader ya pondera con n.y.
    # El término de concavidad modela el sombreado local de canales y cornisas.
    curve = np.zeros_like(h)
    for w in [7, 31, 151, 519] if step == 2 else [5, 17, 51]:
        close = ndi.uniform_filter(h, w, mode="nearest")
        curve += np.clip((h - close) / (w * step), -0.12, 0.12)
    ao = np.clip(
        0.938 - 1.18 * np.maximum(0, 1 - sky - 0.42 * (1 - norm)) + 0.66 * curve,
        0.36,
        1,
    )
    result[:, :, 2] = np.rint(255 * ao)
    print("Oclusión", np.percentile(ao, [1, 50, 99]), flush=True)
    return Image.fromarray(result)


def map_image(h):
    # El plano cenital mantiene el sombreado cartográfico fijo del noroeste.
    dx = ndi.sobel(h, axis=1, mode="nearest") / 16
    dz = ndi.sobel(h, axis=0, mode="nearest") / 16
    norm = 1 / np.sqrt(1 + dx * dx + dz * dz)
    shade = np.zeros_like(h)
    for i in np.unique(np.rint(np.geomspace(2, 3400, 92))).astype(int):
        j = round(0.32 * i)
        a, b = region(len(h), -i, -j)
        r = 2 * np.hypot(float(i), float(j))
        np.maximum(shade[a], (h[b] - h[a]) / (r + 1), out=shade[a])
    light = np.clip((0.55 - shade) / 0.14, 0, 1)
    light *= light * (3 - 2 * light)
    convex = np.zeros_like(h)
    for w in [9, 49, 241, 961]:
        mean = ndi.uniform_filter(h, w, mode="nearest")
        convex += np.clip((h - mean) / w, -0.3, 0.3)
    ao = np.clip(0.88 + convex * 0.46, 0.5, 1)

    diffuse = np.clip((dx + 0.32 * dz + 0.504) * norm * 0.854, 0, 1)
    shade = (0.45 + (0.46 * diffuse + 0.09) * light) * ao
    shade = shade[423:3674, 48:4049]
    mini = np.array([44, 68, 76], dtype="f") + shade[:, :, None] * np.array(
        [164, 154, 134], dtype="f"
    )
    hh = h[423:3674, 48:4049]
    lines = np.clip(1 - abs((hh + 50) % 100 - 50) / 3, 0, 1)
    mini *= (1 - 0.17 * lines)[:, :, None]
    mini = Image.fromarray(np.uint8(np.clip(mini, 0, 255))).resize(
        (960, 780), Image.Resampling.LANCZOS
    )
    track = ImageDraw.Draw(mini, "RGBA")
    for p in read_lines():
        points = [
            (round((x + 4000) * 0.12), round((z + 3250) * 0.12)) for x, z in p["line"]
        ]
        track.line(
            points,
            fill=(35, 46, 48, 192) if p["lift"] else (249, 251, 242, 150),
            width=3 if p["lift"] else 2,
        )
    mini.save(DATA / "mapa.webp", quality=90)
    mini.resize((480, 390), Image.Resampling.LANCZOS).save(
        DATA / "mapa_min.webp", quality=83
    )


def main(args):
    h = terrain()
    if args.mapa:
        map_image(h)
    (DATA / "sol.json").write_text(dumps(lights()))
    if not args.local:
        far = context(26624, 16)
        fine = context(16384, 8)
        # Integrar la orografía local en el trazado de sombras del fondo.
        far[1408:1921, 1408:1921] = h[::8, ::8]
        fine[1536:2561, 1536:2561] = h[::4, ::4]
        outer = far[640:-640, 640:-640].copy()
        sky = radiation(outer, far, 16, "sol_lejano")
        normals(outer, 16, sky, fine).save(
            DATA / "horizonte.webp", quality=90, method=4
        )
        del fine, far, outer
    if not args.fondo:
        # Extender la sierra a ambos lados para que una cresta situada fuera
        # del recorte de 8 km pueda ocultar también el sol en la estación.
        border = ndi.zoom(context(13824, 8), 6913 / 3457, order=1)
        local = np.ascontiguousarray(h[::2, ::2])
        border[2432:4481, 2432:4481] = local
        sky = radiation(local, border, 4, "sol")
        atlas = normals(h, 2, sky)
        atlas.save(DATA / "luz.webp", quality=94, method=4)
        atlas.resize((1537, 1537), Image.Resampling.LANCZOS).save(
            DATA / "luz_min.webp", quality=92
        )
    print(
        "Mapas de iluminación",
        [(p.name, p.stat().st_size) for p in DATA.glob("*.webp")],
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--mapa", action="store_true", help="Regenerar además el mapa topográfico"
    )
    region_group = parser.add_mutually_exclusive_group()
    region_group.add_argument(
        "--local", action="store_true", help="Solo el recorte de 8 km"
    )
    region_group.add_argument(
        "--fondo", action="store_true", help="Solo el entorno exterior"
    )
    main(parser.parse_args())
