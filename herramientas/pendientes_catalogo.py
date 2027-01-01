"""Medir la superficie del juego frente al MDT del recorte de Cerler de 50 cm.

Utiliza los ejes continuos del catálogo. La versión anterior, opcional, se
evalúa en los mismos puntos. No interviene en la referencia ni en el CSV.
"""

import argparse
import base64
import csv
import io
import json
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import rasterio
from scipy.ndimage import map_coordinates

from comun import CORE, DATA, E, N, ROOT, dumps
from depurar_nieve import depurar
from rellanos import leer as abrir_parche


def leer(name):
    return json.loads((DATA / (name + ".json")).read_text(encoding="utf-8"))


def muestras(archivo=None):
    cmd = ["node", str(ROOT / "herramientas/muestreo_nieve.mjs")]
    if archivo:
        cmd.append(str(archivo))
    entradas = subprocess.check_output(cmd, encoding="utf-8").splitlines()
    return {r["key"]: np.array(r["samples"]).T for r in map(json.loads, entradas)}


def angulos(d, alturas, metros):
    """Ventanas solapadas en planta. Incluir el último intervalo fraccionario."""
    ini = np.r_[np.arange(0, d[-1] - metros), d[-1] - metros]
    caidas = [np.interp(ini, d, h) - np.interp(ini + metros, d, h) for h in alturas]
    return ini, np.rad2deg(np.arctan2(caidas, metros))


def rellenos(x, z):
    """Nieve añadida a propósito en los rellanos (rellanos.py) bajo cada punto."""
    total = np.zeros_like(x)
    for px, pz, falta in map(abrir_parche, leer("rellanos").values()):
        total += map_coordinates(falta, [z - pz - 0.25, x - px - 0.25], order=1, cval=0)
    return total


def redondear(n):
    return round(float(n), 3)


def codificar(h, series):
    # Diferencias en milímetros para la visualización local. El CSV y los
    # controles se calculan antes, con las lecturas sin esta cuantización.
    mm = np.rint(h * 1000).astype(np.int32)
    datos = [np.diff(mm, prepend=mm[0])]
    datos += [np.rint(serie * 1000).astype(np.int32) - mm for serie in series]
    if np.max(np.abs(datos)) > 32767:
        raise ValueError("Desnivel fuera de rango")
    valores = np.asarray(datos, dtype="<i2")
    return [int(mm[0]), base64.b64encode(valores.tobytes()).decode("ascii")]


def perfil_laser(serie, x, z, terreno):
    """Separar huecos del vuelo y limitar el tamaño del informe sin conexión."""
    np.testing.assert_array_equal(serie[:, :2], np.rint(np.column_stack([x, z]) * 1000))
    ok = serie[:, 3] > 0
    errores = serie[ok, 2] - np.rint(terreno[ok] * 1000)
    if np.any(np.abs(errores) >= 32768):
        raise ValueError("Desnivel LiDAR fuera de rango")
    delta = np.full(len(terreno), -32768, dtype="<i2")
    delta[ok] = errores
    return base64.b64encode(delta.tobytes()).decode("ascii")


def medir(mdt, anterior=None, controles=None):
    todas = muestras()
    viejas = muestras(anterior) if anterior else {}
    pistas = leer("catalogo")
    perfiles = leer("perfiles_catalogo")
    balizas = Counter()
    for _, key, puntos in leer("balizas")["poles"]:
        balizas[key] += len(puntos) // 6
    if len(pistas) != len(todas) or len(todas) != 75:
        raise ValueError("Faltan salidas")
    errores = defaultdict(list)
    filas, informe = [], []
    with rasterio.open(mdt) as raster:
        if (raster.crs.to_epsg() != 25831 or raster.shape != (13000, 16000)
                or raster.res != (0.5, 0.5) or raster.bounds.left != E - 4000
                or raster.bounds.top != N + 3250):
            raise ValueError("Se necesita el recorte de 8 × 6,5 km del MDT50 de Cerler")
        # La transformación afín del GeoTIFF se refiere a la esquina, no al
        # centro de la celda. La Z de Three.js es positiva hacia el sur.
        g = raster.read(1)
        puntos, crudas = {}, {}
        for k, (_, x, z, *_) in todas.items():
            col, row = ~raster.transform * (E + x, N - z)
            puntos[k] = (row - 0.5, col - 0.5)
            crudas[k] = map_coordinates(g, puntos[k], order=1)
    print("Celdas tratadas en memoria", depurar(g, leer("estacion")["lifts"]))
    for pista in pistas:
        k = pista["key"]
        d, x, z, malla, contacto = todas[k]
        if (not np.all(np.isfinite(todas[k])) or np.any(np.diff(d) <= 0)
                or d[-1] < 50 or d[0] != 0):
            raise ValueError(f"{k} · muestreo discontinuo")
        orig = crudas[k]
        h = map_coordinates(g, puntos[k], order=1)
        alturas = [h, orig, malla, contacto]
        if anterior:
            np.testing.assert_array_equal(todas[k][:3], viejas[k][:3])
            alturas.append(viejas[k][4])
        ajustes = np.count_nonzero(h != orig)
        # Las columnas comparan lo que pisa el esquí con el MDT. Los límites,
        # con el MDT más los rellanos: así solo miden lo que hace el filtro.
        objetivo = h + rellenos(x, z)
        neto = (contacto[0] - contacto[-1]) - (float(h[0]) - float(h[-1]))
        errores["desnivel_m"].append([neto])
        errores["malla_contacto_m"].append(malla - contacto)
        fila = {
            "clave": k, "nombre": pista["name"], "sector": pista["sector"],
            "nivel": pista["level"], "estado": pista["status"],
            "planta_m": redondear(d[-1]), "muestras": len(d),
            "muestras_ajustadas": int(ajustes),
            "desnivel_mdt_m": redondear(float(h[0]) - float(h[-1])),
            "desnivel_contacto_m": redondear(contacto[0] - contacto[-1]),
            "dif_desnivel_m": redondear(neto), "balizas_asignadas": balizas[k],
        }
        ficha = perfiles["pista-" + k]
        indices = {}
        for n in (50, 10):
            ini, medidas = angulos(d, alturas, n)
            ref, bruto, vis, real = medidas[:4]
            nieve = angulos(d, [objetivo], n)[1][0]
            i = np.argmax(ref)
            indices[str(n)] = int(i)
            delta = real - ref
            j = np.argmax(abs(delta))
            errores[f"contacto_{n}m"].append(real - nieve)
            errores[f"malla_{n}m"].append(vis - nieve)
            if anterior:
                errores[f"anterior_{n}m"].append(medidas[4] - ref)
            if n == 50:
                if (ficha["peak"] != round(float(ref[i]), 1)
                        or ficha["where"] != round(float(ini[i]), 1)):
                    raise ValueError(f"{k} · la pala del plano no coincide con el MDT")
                errores["contacto_pala_50m"].append([real[i] - nieve[i]])
                fila.update({
                    "pala_inicio_m": redondear(ini[i]), "pala_fin_m": redondear(ini[i] + n),
                    "mdt_original_50m_grados": redondear(bruto[i]),
                    "mdt_50m_grados": redondear(ref[i]),
                    "mdt_50m_pct": redondear(100 * np.tan(np.deg2rad(ref[i]))),
                    "malla_50m_grados": redondear(vis[i]),
                    "contacto_50m_grados": redondear(real[i]),
                    "dif_pala_grados": redondear(delta[i]),
                })
            fila.update({
                f"ventanas_{n}m": len(ini),
                f"p95_abs_{n}m_grados": redondear(np.percentile(abs(delta), 95)),
                f"mayor_dif_{n}m_grados": redondear(delta[j]),
                f"inicio_mayor_dif_{n}m_m": redondear(ini[j]),
            })
        filas.append(fila)
        informe.append({
            **{a: fila[a] for a in ("clave", "nombre", "sector", "nivel", "estado")},
            "l": float(d[-1]), "p": indices, "n": int(ajustes),
            "h": codificar(h, alturas[2:]),
        })
        if controles is not None:
            informe[-1]["lz"] = perfil_laser(controles[k], x, z, h)
    print(len(filas), "salidas ·", sum(r["muestras"] for r in filas), "puntos ·",
          sum(r["muestras_ajustadas"] for r in filas), "muestras con ajuste")
    limites = {"contacto_50m": (0.16, 0.7), "contacto_10m": (0.73, 4.1),
               "contacto_pala_50m": (0.22, 0.3), "desnivel_m": (0.13, 0.26)}
    for nombre, partes in errores.items():
        delta = np.concatenate(partes)
        mediana, p95, mayor = np.percentile(abs(delta), [50, 95, 100])
        print(f"{nombre:22s} {len(delta):6d} · error absoluto mediana {mediana:.4f} "
              f"p95 {p95:.4f} máx {mayor:.4f} · sesgo {delta.mean():+.4f}")
        if nombre in limites:
            a, b = limites[nombre]
            if p95 > a or mayor > b:
                raise ValueError(f"Revisar el error de {nombre}")
    return filas, informe


def agregar_control(archivo, filas, informe):
    """Rechazar mediciones de otro trazado o de otra versión de la superficie."""
    with archivo.open(encoding="utf-8-sig") as src:
        controles = {r["clave"]: r for r in csv.DictReader(src)}
    for fila, pista in zip(filas, informe):
        r = controles[pista["clave"]]
        if (float(r["pala_inicio_m"]) != fila["pala_inicio_m"]
                or float(r["pala_fin_m"]) != fila["pala_fin_m"]
                or float(r["mdt_grados"]) != fila["mdt_50m_grados"]
                or float(r["contacto_grados"]) != fila["contacto_50m_grados"]):
            raise ValueError(f"Vuelve a medir el control LiDAR de {pista['nombre']}")
        if r["lidar_grados"]:
            pista["lidar"] = float(r["lidar_grados"])
            pista["puntos"] = [int(r["puntos_inicio"]), int(r["puntos_fin"])]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mdt", type=Path, default=CORE)
    parser.add_argument("--anterior", type=Path, help="nieve_jornada.json de la versión anterior")
    parser.add_argument("--informe", type=Path, help="comparación interactiva sin conexión")
    parser.add_argument("--perfiles", type=Path, help="guardar las mediciones para compilar el informe sin el MDT")
    parser.add_argument("--control-lidar", type=Path, help="CSV de control_laderas.py para el informe")
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--guardar", action="store_true", help="escribir el CSV de las 75 pistas")
    modo.add_argument("--comprobar", action="store_true", help="contrastar el CSV guardado")
    args = parser.parse_args()
    series = args.control_lidar and args.control_lidar.with_name("perfiles_lidar.npz")
    if (args.informe or args.perfiles) and series and series.is_file():
        with np.load(series) as controles:
            filas, informe = medir(args.mdt, args.anterior, controles)
    else:
        filas, informe = medir(args.mdt, args.anterior)
    buf = io.StringIO()
    tabla = csv.DictWriter(buf, fieldnames=filas[0].keys(), lineterminator="\n")
    tabla.writeheader()
    tabla.writerows(filas)
    destino = DATA / "Pendientes_pistas.csv"
    if args.guardar:
        destino.write_text(buf.getvalue(), encoding="utf-8-sig")
    if args.comprobar and destino.read_text(encoding="utf-8-sig") != buf.getvalue():
        raise ValueError("Pendientes_pistas.csv no coincide con las medidas")
    if args.informe or args.perfiles:
        if args.control_lidar:
            agregar_control(args.control_lidar, filas, informe)
        datos = dumps({"anterior": bool(args.anterior), "pistas": informe}).replace("<", "\\u003c")
        if args.perfiles:
            args.perfiles.write_text(datos + "\n", encoding="utf-8")
        if args.informe:
            plantilla = (ROOT / "herramientas/perfil_pistas.html").read_text(encoding="utf-8")
            args.informe.write_text(plantilla.replace("/*FICHAS*/null", datos), encoding="utf-8")


if __name__ == "__main__":
    main()
