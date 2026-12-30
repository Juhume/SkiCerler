"""Contrastar las palas del juego directamente con retornos de suelo del PNOA.

La nube y el MDT proceden de la misma campaña. Este control independiente
de la interpolación del raster no mide el grosor ni el pisado de la nieve.
"""

import argparse
import csv
import io
from collections import defaultdict
from pathlib import Path

import laspy
import numpy as np
from scipy.spatial import cKDTree

from comun import DATA, E, N, ROOT
from pendientes_catalogo import angulos, muestras, redondear

RADIO = 2.0
CAMPOS = laspy.DecompressionSelection.base().decompress_z().decompress_classification()


def objetivos(filas, lecturas):
    centros = []
    for fila in filas:
        d, x, z, _, _ = lecturas[fila["clave"]]
        for tag in ("pala_inicio_m", "pala_fin_m"):
            t = float(fila[tag])
            centros.append([E + np.interp(t, d, x), N - np.interp(t, d, z)])
    return np.array(centros)


def detectar(fichero, centros, grupos):
    with laspy.open(fichero, decompression_selection=CAMPOS) as nube:
        cab = nube.header
        if cab.parse_crs().to_epsg() != 25831 or not np.allclose(cab.scales, 0.001):
            raise ValueError(f"{fichero.name} · proyección o escala distinta del recorte de Cerler")
        lower = cab.mins[:2] - RADIO
        upper = cab.maxs[:2] + RADIO
        ids = np.where(np.all((centros > lower) & (centros < upper), axis=1))[0]
        if not len(ids):
            return 0
        # Índice de celdas de 5 m para descartar puntos lejos de las dos
        # secciones de control. Mantener todos los archivos de los bordes.
        delta = np.round((cab.offsets[:2] - lower) * 1000).astype(np.int32)
        malla = np.zeros(np.ceil((upper - lower) / 5).astype(int) + 2, dtype=bool)
        for u, v in ((centros[ids] - lower) / 5).astype(int):
            malla[u:u+3, v:v+3] = True
        for puntos in nube.chunk_iterator(600000):
            c = np.asarray(puntos.classification)
            col = (np.asarray(puntos.X) + delta[0]) // 5000
            row = (np.asarray(puntos.Y) + delta[1]) // 5000
            select = (c == 2) & malla[col+1, row+1]
            if not np.any(select):
                continue
            xyz = np.column_stack([np.asarray(getattr(puntos, tag))[select] for tag in "XYZ"])
            xyz = xyz * cab.scales + cab.offsets
            vecinos = cKDTree(xyz[:, :2]).query_ball_point(centros[ids], RADIO)
            for i, indices in zip(ids, vecinos):
                if indices:
                    muestra = xyz[indices]
                    muestra[:, :2] -= centros[i]
                    grupos[i].append(muestra)
        return cab.point_count


def base_continua(p):
    """Separar dos capas de retornos de clase 2 en una explanada.

    En el acceso a Castanesa hay objetos altos clasificados como suelo.
    Con un grupo de puntos tan compacto y desplazado hacia un lado, el
    primer ajuste por mínimos cuadrados inclina todo el plano y la poda
    por residuo deja de distinguirlos. Comprobar la separación en cota
    antes de ajustar, sin consultar el juego ni el modelo del terreno.
    """
    if len(p) < 12:
        return p
    z = p[:, 2]
    suelo = z.min()
    if z.max() - suelo < 1:
        return p
    bajos = z <= suelo + 0.5
    # Exigir al menos dos tercios de las muestras en una banda de 50 cm
    # y un hueco vertical sin retornos de al menos un metro. Las laderas
    # continuas y los dos niveles con apoyo similar se evalúan completos.
    if 3 * np.count_nonzero(bajos) < 2 * len(z) or z[~bajos].min() - z[bajos].max() < 1:
        return p
    return p[bajos]


def plano(partes):
    """Plano local robusto, sólo con apoyo a ambos lados de los dos ejes."""
    if not partes:
        return None, 0
    p = base_continua(np.unique(np.concatenate(partes), axis=0))
    for i in range(2):
        x, y, z = p.T
        if (len(p) < 12 or min(x.max(), y.max(), -x.min(), -y.min()) < 0.4):
            return None, len(p)
        A = np.column_stack([x, y, np.ones_like(x)])
        coef, _, rango, _ = np.linalg.lstsq(A, z, rcond=None)
        if rango < 3:
            return None, len(p)
        res = z - A @ coef
        if i == 0:
            med = np.median(res)
            lim = max(0.08, 3 * 1.4826 * np.median(np.abs(res - med)))
            p = p[np.abs(res - med) <= lim]
    return float(coef[2]), len(p)


def perfiles(lecturas, grupos, inicio):
    """Separar muestras sin soporte y conservar el número de retornos válidos."""
    datos, comparaciones = {}, {10: [], 50: []}
    puntos = validos = 0
    for key, (d, x, z, _, contacto) in lecturas.items():
        medidos = [plano(grupos.pop(i, ())) for i in range(inicio, inicio + len(d))]
        cotas, cuenta = np.asarray(medidos, dtype=float).T
        inicio += len(d)
        puntos += len(d)
        usable = np.isfinite(cotas)
        validos += int(usable.sum())
        # Columnas en milímetros. Cota y cuenta nulas indican ausencia de
        # apoyo, no una altitud de cero. Incluir X y Z para detectar cambios
        # del eje aun cuando el número de muestras coincida.
        datos[key] = np.column_stack([np.rint(x * 1000), np.rint(z * 1000),
                                     np.rint(np.where(usable, cotas * 1000, 0)),
                                     np.where(usable, cuenta, 0)]).astype("<i4")
        for n in comparaciones:
            _, (real, juego) = angulos(d, [cotas, contacto], n)
            comparaciones[n].append(juego - real)
    print(validos, "de", puntos, "puntos con apoyo de suelo en 2 m de radio")
    for n, partes in comparaciones.items():
        delta = np.concatenate(partes)
        errores = abs(delta[np.isfinite(delta)])
        if not len(errores):
            raise ValueError(f"No hay tramos con dos extremos válidos en {n} m")
        print(len(errores), "de", len(delta), "tramos de", n, "m · mediana, p95 y máximo en grados",
              np.round(np.percentile(errores, [50, 95, 100]), 3))
    return datos


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--laz", type=Path, nargs="+", default=[ROOT.parent / "Cerler-LiDAR-2023/originales"])
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--guardar", action="store_true")
    modo.add_argument("--comprobar", action="store_true", help="contrastar el CSV guardado y la cobertura")
    args = parser.parse_args()
    archivos = sorted({f.name: f for folder in args.laz
                       for f in folder.glob("PNOA_2023_ARA_*-*_H31_NPC02.laz")}.values())
    if not archivos:
        raise FileNotFoundError("Indica con --laz la carpeta de ficheros LAZ del vuelo de Cerler")
    with (DATA / "Pendientes_pistas.csv").open(encoding="utf-8-sig") as src:
        filas = list(csv.DictReader(src))
    lecturas = muestras()
    centros = objetivos(filas, lecturas)
    inicio = len(centros)
    centros = np.vstack([centros, *(np.column_stack([E + a[1], N - a[2]]) for a in lecturas.values())])
    grupos = defaultdict(list)
    total = sum(detectar(f, centros, grupos) for f in archivos)
    print(total, "retornos leídos ·", len(archivos), "archivos disponibles")
    tabla, errores = [], []
    for i, fila in enumerate(filas):
        a, j = plano(grupos[2*i])
        b, k = plano(grupos[2*i+1])
        resultado = {key: fila[key] for key in ("clave", "nombre", "estado", "pala_inicio_m", "pala_fin_m")}
        resultado.update(puntos_inicio=j, puntos_fin=k, lidar_grados="", mdt_grados=fila["mdt_50m_grados"],
                         contacto_grados=fila["contacto_50m_grados"], dif_contacto_lidar_grados="")
        if a is not None and b is not None:
            grados = np.degrees(np.arctan2(a-b, 50.0))
            dif = float(fila["contacto_50m_grados"]) - grados
            errores.append(abs(dif))
            resultado.update(lidar_grados=redondear(grados), dif_contacto_lidar_grados=redondear(dif))
        tabla.append(resultado)
    if not errores:
        raise ValueError("Sin control de los extremos de ninguna pala")
    print(len(errores), "palas con dos extremos · mediana, p95 y máximo en grados",
          np.round(np.percentile(errores, [50, 95, 100]), 3))
    datos = perfiles(lecturas, grupos, inicio)
    destino = DATA / "Control_lidar_pistas.csv"
    archivo = DATA / "perfiles_lidar.npz"
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=tabla[0].keys(), lineterminator="\n")
    writer.writeheader()
    writer.writerows(tabla)
    if args.guardar:
        destino.write_text(buf.getvalue(), encoding="utf-8-sig")
        np.savez_compressed(archivo, **datos)
    if args.comprobar:
        if len(errores) != len(filas):
            raise ValueError("Faltan puntos de suelo en uno o más extremos")
        if destino.read_text(encoding="utf-8-sig") != buf.getvalue():
            raise ValueError("Control_lidar_pistas.csv no coincide con los puntos medidos")
        with np.load(archivo) as guardado:
            if set(guardado.files) != set(datos):
                raise ValueError("Faltan pistas en el control LiDAR")
            for key, serie in datos.items():
                np.testing.assert_array_equal(serie, guardado[key], err_msg=key)


if __name__ == "__main__":
    main()
