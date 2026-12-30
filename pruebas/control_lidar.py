"""Ensayar el ajuste local con puntos de suelo y dos niveles de retornos."""

import argparse
import base64
import csv
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "herramientas"))
from control_laderas import base_continua, plano
from comun import DATA
from pendientes_catalogo import angulos, leer, redondear


def superficie(nx, ny, pendiente, altura, desplazar=0):
    x, y = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(-1, 1, ny))
    x = x.ravel() + desplazar
    y = y.ravel()
    return np.column_stack([x, y, altura + pendiente * x + 0.02 * y])


def comprobar():
    # Un grupo elevado a un lado de la explanada. Dividir en bloques y
    # repetir datos, como puede ocurrir sobre un borde entre hojas.
    base = superficie(6, 6, 0.05, 2038.8)
    alto = superficie(3, 4, -0.02, 2040.8, -0.35)
    unidos = np.concatenate((base, alto))
    np.testing.assert_array_equal(base_continua(unidos), base)
    h, cuenta = plano([unidos[:25], unidos[23:], alto])
    assert abs(h - 2038.8) < 1e-8 and cuenta == len(base)

    # La mezcla con dos niveles igualmente poblados y la ladera continua
    # de 45 grados deben llegar sin cambios al ajuste.
    escalon = np.concatenate((base, base + [0, 0, 1.8]))
    pared = superficie(7, 5, 1, 2240)
    for grupo in (escalon, pared):
        np.testing.assert_array_equal(base_continua(grupo), grupo)
    h, cuenta = plano([pared])
    assert abs(h - 2240) < 1e-8 and cuenta == len(pared)

    # Un solo lado, una fila de retornos o menos de doce muestras
    # distintas no permiten estimar el plano completo.
    linea = np.column_stack([np.linspace(-1, 1, 20)] * 2 + [np.full(20, 2000)])
    for piezas in ([], [base[:0]], [base[:11]] * 3, [base + [1.01, 0, 0]], [linea]):
        assert plano(piezas)[0] is None
    print("LiDAR · niveles separados, pendiente continua, puntos repetidos y falta de apoyo")


def tramos(destino):
    """Reproducir el cálculo del informe, con las cotas guardadas en mm."""
    informe = leer("perfil_pistas")
    anteriores = informe["anterior"]
    filas = []
    totales = {10: [], 50: []}
    with np.load(DATA / "perfiles_lidar.npz") as registros:
        assert {p["clave"] for p in informe["pistas"]} == set(registros.files)
        for p in informe["pistas"]:
            longitud = p["l"]
            d = np.r_[np.arange(longitud), longitud]
            capas = np.frombuffer(base64.b64decode(p["h"][1]), dtype="<i2").reshape(-1, len(d))
            base = capas[0].cumsum() + p["h"][0]
            serie = registros[p["clave"]]
            delta = np.frombuffer(base64.b64decode(p["lz"]), dtype="<i2")
            validos = serie[:, 3] >= 12
            np.testing.assert_array_equal(validos, delta != -32768)
            np.testing.assert_array_equal(serie[validos, 2], (base + delta)[validos])
            lidar = np.where(validos, serie[:, 2] / 1000, np.nan)
            alturas = [lidar, (base + capas[2]) / 1000]
            if anteriores:
                alturas.append((base + capas[3]) / 1000)
            for n in totales:
                ini, grados = angulos(d, alturas, n)
                ok = np.isfinite(grados[0])
                assert ok.any(), p["nombre"]
                errores = grados[1:, ok] - grados[0, ok]
                totales[n].append(errores)
                i = np.flatnonzero(ok)[np.argmax(abs(errores[0]))]
                fila = dict(pista=p["nombre"], tramo_m=n, con_apoyo=int(ok.sum()),
                            sin_apoyo=int((~ok).sum()), peor_inicio_m=redondear(ini[i]),
                            peor_lidar_grados=redondear(grados[0, i]),
                            peor_esquis_grados=redondear(grados[1, i]))
                for nombre, error in zip(("actual", "anterior"), errores):
                    fila[nombre + "_p95_abs_grados"] = redondear(np.percentile(abs(error), 95))
                    fila[nombre + "_max_abs_grados"] = redondear(max(abs(error)))
                    fila[nombre + "_mas_de_un_grado_por_debajo"] = int((error < -1).sum())
                    fila[nombre + "_mas_de_un_grado_por_encima"] = int((error > 1).sum())
                filas.append(fila)
    with destino.open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=filas[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(filas)
    for n, lista in totales.items():
        for nombre, error in zip(("actual", "anterior"), np.concatenate(lista, axis=1)):
            print(n, "m ·", nombre, "·", len(error), "ventanas · percentil 95 y máximo absolutos",
                  np.round(np.percentile(abs(error), [95, 100]), 3), "grados · más de 1° por debajo",
                  int((error < -1).sum()), "· por encima", int((error > 1).sum()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tramos", type=Path, help="Comprobar el informe y guardar un CSV por pista e intervalo")
    args = parser.parse_args()
    comprobar()
    if args.tramos:
        tramos(args.tramos)
