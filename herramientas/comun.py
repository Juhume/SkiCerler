"""Parámetros de registro compartidos por el visor y los dos formatos de intercambio."""

import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
DATA, DEM = ROOT / "datos", ROOT.parent / "Cerler-MDT50cm"
OUT = ROOT / "terreno"
CORE = DEM / "Cerler_50cm.tif"
VRT = DEM / "Hojas_completas_50cm.vrt"
E, N = 300500, 4715250
CREDIT = "Obra derivada de MDT50cm-cob3 2022-2025 CC-BY 4.0 scne.es"
OSM = "© colaboradores de OpenStreetMap · ODbL 1.0 · https://www.openstreetmap.org/copyright/es"
COP = (
    "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and "
    "Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved."
)
URL = (
    "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N42_00_E000_00_DEM/"
    "Copernicus_DSM_COG_10_N42_00_E000_00_DEM.tif"
)
SHA_COP = "5eaed2f61e759d502b945e1f01a130eb88dd4d047ffa1d44dac6f49c0fc00c8f"
SHA_CORE = "10e588d5b01f95c2a296a482f77007ad5e96e323b27eccbdd03b3c8434cdcbab"


def dumps(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def proyectar(original):
    """Conservar el orden de los nodos y el GeoJSON de OpenStreetMap."""
    convert = Transformer.from_crs(4326, 25831, always_xy=True).transform
    paths = []
    for feat in json.loads(original)["features"]:
        p = feat["properties"]
        if str(p["osm_way"]) == "23322452":  # antiguo telesilla Ampriu
            continue
        x, y = convert(*np.array(feat["geometry"]["coordinates"]).T)
        paths.append(
            {
                "id": int(p["osm_way"]),
                "name": p["nombre"],
                "lift": p["clase"] == "remonte",
                "level": p["dificultad_osm"],
                "line": np.column_stack([x - E, N - y]).round(2).tolist(),
            }
        )
    assert sum(p["lift"] for p in paths) == 19 and len(paths) == 150
    return paths


def read_lines():
    from plataformas import ajustar

    fuente = DATA / "Trazados_OSM.geojson"
    local = ROOT.parent / "Cerler-cartografia.zip"
    if local.is_file():
        with ZipFile(local) as archive:
            fuente.write_bytes(archive.read("Cerler/Trazados_OSM.geojson"))
    return ajustar(proyectar(fuente.read_bytes()))


def guardar_referencias():
    paths = read_lines()
    (DATA / "referencias.json").write_text(
        dumps({"paths": paths, "credit": CREDIT, "cop": COP, "osm": OSM})
    )
    return paths
