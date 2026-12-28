"""Contrasta los perfiles del juego con el GeoTIFF original del CNIG, sin regenerarlos."""

import argparse
from pathlib import Path

import numpy as np
import rasterio
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[1]
ORIGINAL = ROOT.parent / "Cerler-MDT50cm" / "Cerler_50cm.tif"


def check(path):
    total = 0
    worst = 0.0
    with rasterio.open(path) as dem:
        assert dem.crs.to_epsg() == 25831, dem.crs
        assert dem.res == (0.5, 0.5), dem.res
        for piste in ("Ampriu", "Labert", "Cogulla", "Marmotas"):
            data = ROOT / "datos" / f"Perfil_{piste}.csv"
            distance, _, east, north, y, _ = np.loadtxt(
                data, delimiter=",", skiprows=1
            ).T
            x, z = ~dem.transform * (east, north)
            i = int(min(x)) - 2
            j = int(min(z)) - 2
            window = ((j, int(max(z)) + 3), (i, int(max(x)) + 3))
            values = dem.read(1, window=window, masked=True)
            assert not np.ma.getmaskarray(values).any()
            # Las coordenadas afines se refieren a una esquina. Cada muestra
            # del MDT representa el centro de su píxel. Leer con interpolación
            # bilineal sin suavizar, reproyectar ni atribuir espesor de nieve.
            raw = map_coordinates(
                values.data, [z - 0.5 - j, x - 0.5 - i], order=1, output=np.float64
            )
            error = float(np.max(np.abs(y - raw)))
            assert error < 0.0015, (piste, error)
            total += len(y)
            worst = max(worst, error)
            print(piste, len(y), "cotas, diferencia máxima", round(error, 6), "m")
            for span in (10, 50):
                starts = np.where(
                    np.isclose(
                        distance[span:] - distance[:-span], span, rtol=0, atol=0.00001
                    )
                )[0]
                grades = (raw[starts] - raw[starts + span]) / span
                peak = np.argmax(grades)
                print(
                    "   ",
                    span,
                    "m desde",
                    distance[starts[peak]],
                    "m ·",
                    round(np.degrees(np.arctan(grades[peak])), 3),
                    "°",
                )
    print(total, "puntos, máxima diferencia respecto al GeoTIFF", round(worst, 6), "m")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mdt", type=Path, nargs="?", default=ORIGINAL)
    check(parser.parse_args().mdt)
