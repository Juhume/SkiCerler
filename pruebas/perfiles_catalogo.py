"""Contraste independiente de las fichas del catálogo con el MDT nativo.

Ejecutar con python pruebas/perfiles_catalogo.py --mdt /ruta/Cerler_50cm.tif.
No regenera ningún archivo de datos.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "herramientas"))
from comun import CORE, DATA, E, N
from depurar_nieve import MARGEN, preparar_nieve
from muestreo_perfil import muestrear_perfil
from perfiles import calcular


def controles():
    # Un filtro de nieve no debe rebajar una pala uniforme ni inclinar una
    # pista horizontal. El solape de las teselas es de 16 celdas por lado.
    y, x = np.indices((96, 128))
    for pendiente in (0, 0.1, 0.77, -1.05):
        campo = (2100 + 0.5 * (x * pendiente - y * 0.2)).astype("f")
        original = campo.copy()
        nieve = preparar_nieve(campo)
        np.testing.assert_array_equal(original, campo)
        np.testing.assert_allclose(nieve[16:-16, 16:-16], campo[16:-16, 16:-16], rtol=0, atol=0.0005)
    # Una pared junto al camino y un cambio de pendiente dejan exactamente
    # las mismas alturas tanto en el mosaico entero como en cada ventana.
    banco = (2100 + 0.81 * np.maximum(0, x-64) + 2.4 * np.tanh((y-41) / 5)).astype("f")
    completo = preparar_nieve(banco)
    for b in (0, 32, 48, 64):
        pieza = preparar_nieve(banco[:, b:b+64])
        np.testing.assert_array_equal(completo[:, b+16:b+48], pieza[:, 16:-16])
    assert 0 <= completo[71, 63] - banco[71, 63] < 0.22

    # Una sola lectura de la ventana local. La celda central queda a
    # 2,5 m del eje del remonte, justo bajo el ramal de subida.
    c, lado = MARGEN, 2 * MARGEN + 2

    class Terreno:
        width, height = 16000, 13000

        def read(self, band, *, window):
            assert band == 1 and window == Window(8000 - c, 6500 - c, lado, lado)
            return self.h.copy()

    dem = Terreno()

    def medir(h, eje=-2.25, tipo="chair_lift"):
        dem.h = h
        tramo = dict(kind=tipo, nodes=[[eje, -5], [eje, 5]], radius=2.5)
        return muestrear_perfil(dem, np.array([0.25]), np.array([0.25]), [tramo])[0]

    base = np.full((lado, lado), 2000, dtype=np.float32)
    spike = base.copy()
    spike[c, c] += 12
    assert medir(spike) == 2000
    assert medir(spike, eje=0.25) == 2012
    assert medir(spike, eje=-3.25) == 2012
    assert medir(spike, tipo="magic_carpet") == 2012
    for rise in [-4, 1, 2]:
        mound = base.copy()
        mound[c, c] += rise
        assert medir(mound) == 2000 + rise
    ridge = base.copy()
    np.fill_diagonal(ridge, 2006)
    assert medir(ridge) == 2006
    plateau = base.copy()
    plateau[c - 2:c + 2, c - 2:c + 2] += 4
    assert medir(plateau) == 2004
    slope = base + np.indices(base.shape)[0] * 1.5
    assert medir(slope) == 2000 + 1.5 * c
    # Una subida sostenida no se redondea. Eliminar únicamente el artefacto.
    slope[c, c] += 9
    slope[c, c - 1] += 0.9
    assert medir(slope) == 2000 + 1.5 * c
    halo = base.copy()
    halo[c, c] += 0.6
    halo[c, c - 1] += 14
    assert medir(halo) == 2000
    assert medir(halo, eje=-9) == np.float32(2000.6)


def original(mdt, x, z):
    # Usar la transformación del GeoTIFF y los centros de píxel. Esta
    # referencia no comparte la conversión a índices del nuevo muestreador.
    col, row = ~mdt.transform * (E + x, N - z)
    col, row = col - 0.5, row - 0.5
    left, top = int(col.min()), int(row.min())
    width, height = int(col.max()) - left + 2, int(row.max()) - top + 2
    raw = mdt.read(1, window=Window(left, top, width, height))
    return map_coordinates(raw, [row - top, col - left], order=1)


def estadisticas(d, h):
    starts = np.arange(0, d[-1] - 50)
    drops = np.interp(starts, d, h) - np.interp(starts + 50, d, h)
    best = np.argmax(drops)
    angle = np.degrees(np.arctan2(drops[best], 50))
    distance = np.hypot(np.diff(d), np.diff(h)).sum()
    return round(float(distance), 2), round(float(angle), 1), int(starts[best])


def verificar(mdt):
    def get(name):
        return json.loads((DATA / (name + ".json")).read_text())

    lifts = get("estacion")["lifts"]
    extra = get("enlaces")
    individuales = get("referencias")["paths"]
    perfiles, _ = calcular(mdt, individuales, remontes=lifts)
    assert perfiles == get("perfiles"), "Los perfiles de Explorar difieren de la nieve preparada"
    print(len(perfiles), "perfiles individuales verificados, incluidas las líneas de remontes")
    axes = {p["id"]: p["line"] for p in individuales + extra}
    paths = {str(p["id"]): p["line"] for p in extra}
    for p in get("catalogo"):
        if not p["sections"]:
            continue
        line = []
        for axis, a, b in p["sections"]:
            part = axes[axis][min(a, b) : max(a, b) + 1]
            if a > b:
                part = part[::-1]
            if line:
                assert line[-1] == part[0]
                part = part[1:]
            line.extend(part)
        paths[p["key"]] = line

    expected = {
        "tempestades": ([165], (896.19, 32.3, 165), (872.91, 30.0, 418)),
        "perdiz-blanca": ([624, 625], (1758.78, 25.5, 625), (1749.63, 21.2, 1189)),
        "canal-amplla": ([371, 372], (2449.34, 30.7, 850), (2444.68, 30.7, 850)),
        "cresta": ([96, 97], (219.23, 28.0, 88), (219.23, 28.0, 88)),
        "nou-fons": ([2027, 2028, 2029], (2069.35, 13.2, 792), (2067.91, 13.2, 792)),
    }
    assert expected.keys() <= paths.keys()
    for key, line in paths.items():
        points = np.array(line)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        d = np.r_[np.arange(0, s[-1]), s[-1]]
        x, z = (np.interp(d, s, axis) for axis in points.T)
        raw = original(mdt, x, z)
        revised = muestrear_perfil(mdt, x, z, lifts)
        changed = np.flatnonzero(np.abs(raw - revised) > 0.001).tolist()
        if key not in expected:
            assert not changed, (key, changed)
            continue
        indices, before, after = expected[key]
        assert changed == indices, (key, changed)
        assert estadisticas(d, raw) == before
        assert estadisticas(d, revised) == after
        assert np.max(np.abs(np.diff(revised))) < 2
        # Comprobar también la rama del generador que exporta el CSV.
        path = dict(id=key, name=key, level=None, line=line, lift=False)
        profiles, rows = calcular(mdt, [path], remontes=lifts)
        assert not profiles[key]["reverse"]
        assert (rows[0][5], *rows[0][9:11]) == after
        print(key, before, "→", after)
    print(len(paths), "perfiles contrastados con el MDT ·",
          sum(len(value[0]) for value in expected.values()), "muestras corregidas")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mdt", type=Path, default=CORE)
    args = parser.parse_args()
    controles()
    with rasterio.open(args.mdt, "r") as source:
        verificar(source)
