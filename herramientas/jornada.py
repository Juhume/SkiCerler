"""Itinerarios de la jornada. Los empalmes se hacen en vértices comunes de OSM."""

import json
from collections import defaultdict

import numpy as np
import rasterio
from comun import CORE, DATA, E, N, dumps
from depurar_nieve import limpiar, preparar_nieve
from preparar import compress
from rellanos import leer, sumar
from scipy.ndimage import map_coordinates

# Cada línea asciende del primer punto al segundo. Los enlaces entre una llegada
# y otro embarque dentro de la misma zona se indican por separado en la interfaz.
LIFTS = [
    (19138503, "molino", "mirador"),
    (19138392, "cota", "cogulla"),
    (19138537, "cota", "sarrau"),
    (19138365, "robellons", "cota"),
    (27153584, "rincon", "cielo"),
    (24307927, "ampriu", "collado"),
    (19138545, "ampriu", "basibe"),
    (19200708, "gallinero", "pico"),
    (991503599, "castanesa", "alto"),
]
STOPS = {
    "molino": "El Molino",
    "mirador": "El Mirador",
    "cota": "Cota 2000",
    "rincon": "Pie de Rincón",
    "cielo": "Rincón del Cielo",
    "robellons": "Robellons",
    "cogulla": "Cogulla",
    "sarrau": "Sarrau",
    "collado": "Collado de Ampriu",
    "gallinero": "Pie de Gallinero",
    "pico": "Gallinero",
    "ampriu": "Ampriu",
    "basibe": "Basibé",
    "castanesa": "Castanesa",
    "alto": "Alto de Castanesa",
}

# Un mismo nombre de pista puede designar varios ways. Se usan identificadores
# estables, nunca posiciones en el listado ni empalmes por mera proximidad.
PLLANES, ABEDULES, PILONAS = 23320153, 27153751, 27153822
FONTANALS, ROBELLONS = 27153770, [1580171294, 1580010768]
LABERT, PINAR, RINCON = 27153891, [27153873, 192306834], 27154010
DIAGONAL, COGULLA = 27154208, 27160513
BARRANCO, RETORNO = [27160467, 702032987], [702032989, COGULLA]
SARRAU, SOLANA, CANTAL = 27160570, 98598456, 1503666201
AMPRIU, CRUCE, FALDA = 27160859, 1580171282, 27161510
CANAL, CODORNICES = 27161256, 27161462
PERDIZ, BLANCA, PASO = 1560605893, 27161384, 702032988
BASIBE, ENLACE, LLANO = 1512217857, 24307899, 639787867
NOU_FONTS = [1578015127, 1580171292, 1581608280, 1580171293, 1553393004]

# Origen, destino, identificador de juego, rótulo, ejes recorridos. Al pasar
# dos veces por las mismas vías se toma el último cruce disponible al volver.
ROUTES = [
    ("mirador", "cota", "mirador", "Mirador", [1548589528, 1548589529]),
    ("mirador", "rincon", "moixardons", "Moixardóns", [27153914, LABERT]),
    (
        "cota",
        "robellons",
        "fontanals",
        "Fontanals",
        [*ROBELLONS, FONTANALS, 1580171297],
    ),
    ("cota", "rincon", "ardillas", "Ardillas", [*ROBELLONS, FONTANALS, 27153715]),
    (
        "cota",
        "robellons",
        "robellons",
        "Robellons",
        [*ROBELLONS, 231241161, 231241024, 27153839],
    ),
    ("robellons", "rincon", "camino", "Camino Les Pllanes", [1516572286, 208557278]),
    ("robellons", "molino", "pilonas", "Pilonas", [1516572286, PILONAS, PLLANES]),
    (
        "robellons",
        "molino",
        "abedules",
        "Abedules",
        [1512201170, ABEDULES, PILONAS, PLLANES],
    ),
    ("rincon", "molino", "pllanes", "Les Pllanes", [PLLANES]),
    (
        "rincon",
        "molino",
        "pilonas-baja",
        "Pilonas inferior",
        [PLLANES, PILONAS, PLLANES],
    ),
    ("cielo", "rincon", "labert", "Labert", [LABERT]),
    ("cielo", "rincon", "pinar", "Pinar", [LABERT, *PINAR]),
    ("cielo", "cota", "farnuserals", "Farnuserals", [RINCON, 27154139, 1580010769]),
    ("cielo", "rincon", "rincon", "Rincón del Cielo", [RINCON, LABERT]),
    ("cogulla", "cota", "cogulla", "Cogulla", [COGULLA]),
    ("cogulla", "cota", "tubo-cogulla", "Tubo del Cogulla", [27160488]),
    ("cogulla", "rincon", "royero", "Diagonal del Royero", [DIAGONAL, LABERT]),
    ("cogulla", "cota", "barranco", "Barranco", [*BARRANCO, *RETORNO]),
    (
        "cogulla",
        "ampriu",
        "barranco-sur",
        "Barranco a Ampriu",
        [*BARRANCO, PASO, AMPRIU],
    ),
    ("sarrau", "collado", "sarrau", "Sarrau", [SARRAU]),
    ("sarrau", "cota", "tubo", "El Tubo", [SARRAU, 49343139, 27160688]),
    ("sarrau", "ampriu", "solana", "La Solana", [SOLANA, CANTAL]),
    ("sarrau", "ampriu", "olla", "La Olla", [27160813, SOLANA, CANTAL]),
    ("collado", "ampriu", "ampriu", "Ampriu", [AMPRIU]),
    ("collado", "gallinero", "gallinero", "Enlace Gallinero", [AMPRIU, CRUCE]),
    ("collado", "ampriu", "ixarsos", "Ixarsos", [27160972, AMPRIU]),
    ("collado", "cota", "barranco-oeste", "Barranco inferior", RETORNO),
    ("collado", "cota", "camino-sarrau", "Camino del Sarrau", [1548589535, 27160688]),
    ("gallinero", "ampriu", "falda", "Falda Gallinero", [FALDA, CODORNICES, AMPRIU]),
    ("pico", "ampriu", "perdiz", "Perdiz Blanca", [PERDIZ, BLANCA, PASO, AMPRIU]),
    ("pico", "cota", "perdiz-oeste", "Perdiz y Barranco", [PERDIZ, BLANCA, *RETORNO]),
    ("pico", "gallinero", "canal", "Canal del Gallinero", [PERDIZ, CANAL]),
    (
        "pico",
        "ampriu",
        "codornices",
        "Las Codornices",
        [PERDIZ, CANAL, CODORNICES, AMPRIU],
    ),
    ("pico", "gallinero", "marmotas", "Marmotas", [27161171, 27161036, AMPRIU, CRUCE]),
    ("basibe", "ampriu", "aguilas", "Águilas", [37721116, ENLACE, LLANO]),
]
for origin, head in [("basibe", []), ("alto", [1512217858])]:
    start = [*head, BASIBE]
    ROUTES += [
        (origin, "ampriu", origin + "-azul", "Basibé", [*start, ENLACE, LLANO]),
        (origin, "castanesa", origin + "-nou", "Nou Fonts", [*start, *NOU_FONTS]),
        (
            origin,
            "ampriu",
            origin + "-epic",
            "Epic Trail",
            [*start, ENLACE, LLANO, 208556334, LLANO],
        ),
    ]

# Extensiones de Jornada. Empalmes exactos en nodos de OSM.
ROUTES += [
    (
        "cogulla",
        "cota",
        "quebrantahuesos",
        "Quebrantahuesos",
        [27160467, 702032987, 49343132, 702032989, 27160513],
    ),
    (
        "cogulla",
        "cota",
        "cabanera",
        "La Cabanera",
        [27160467, 702032987, 37747537, 702032989, 27160513],
    ),
    (
        "cogulla",
        "collado",
        "barranco-collado",
        "Barranco a Colladeta",
        [27160467, 702032987],
    ),
    (
        "cogulla",
        "cota",
        "chinebros",
        "Chinebros",
        [27160513, 37853818, 702032989, 27160513],
    ),
    ("cogulla", "cota", "urogallo", "Urogallo", [27160513, 37747539, 27154139, 1580010769]),
    ("cogulla", "cota", "esparbe", "Esparbé", [27160513, 37747539, 37747480, 1580010769]),
    (
        "cogulla",
        "cota",
        "pitarroy",
        "Pitarroy",
        [27160513, 37747539, 37747480, 1512201171, 1580010769],
    ),
    (
        "cogulla",
        "cota",
        "abelles",
        "Les Abelles",
        [27160513, 37747539, 37747480, 37747481, 1580010765, 27154139, 1580010769],
    ),
    (
        "cielo",
        "cota",
        "royero-esparbe",
        "El Royero por Esparbé",
        [27154020, 1580010774, 37747480, 1580010769],
    ),
    ("cielo", "cota", "liebre", "La Liebre", [27154020, 27160488]),
    ("cielo", "rincon", "rabosa", "Rabosa", [27154010, 37721031, 27153891]),
    (
        "cielo",
        "rincon",
        "estad-chrono",
        "Estadium y Cronoslalom",
        [27153891, 27161946, 1580010763, 27153891],
    ),
    ("cielo", "rincon", "guelles", "Güelles", [27153891, 1580010767, 1580010771, 27153891]),
    ("sarrau", "cota", "muidors", "Muidors", [98598456, 121391564]),
    ("sarrau", "ampriu", "ibon", "El Ibón", [27160813, 208556005, 98598456, 1503666201]),
    (
        "collado",
        "ampriu",
        "cantal",
        "Cantal por Ixarsos",
        [27160972, 1503666202, 1503666201],
    ),
    (
        "pico",
        "gallinero",
        "edelweiss",
        "Edelweiss",
        [1560605893, 27161256, 49342358, 27161256],
    ),
    (
        "pico",
        "gallinero",
        "barraina",
        "Barraina",
        [1560605893, 27161256, 49342358, 1580171281, 27161256],
    ),
    ("pico", "gallinero", "fuina", "La Fuina", [1560605893, 27161256, 27161514, 27161256]),
    ("pico", "gallinero", "tempestades", "Tempestades", [1560605893, 27161384, 208556845]),
    ("pico", "ampriu", "canal-amplla", "Canal Amplla", [1560605893, 27161256, 49342425]),
    (
        "pico",
        "ampriu",
        "els-falcons",
        "Els Falcons",
        [1560605893, 27161256, 27161491, 27161510, 27161462, 27160859],
    ),
    (
        "pico",
        "ampriu",
        "padellasos",
        "Padellasos",
        [1560605893, 27161384, 49342920, 27161036, 27160859],
    ),
    (
        "pico",
        "cota",
        "torcaces",
        "Las Torcaces",
        [1560605893, 27161384, 37747578, 702032987, 702032989, 27160513],
    ),
    (
        "pico",
        "ampriu",
        "cresta",
        "Cresta",
        [27161171, 27161255, 27161384, 702032988, 27160859],
    ),
    (
        "rincon",
        "molino",
        "abedules-azul",
        "Abedules desde Les Pllanes",
        [23320153, 192306857, 27153751, 27153822, 23320153],
    ),
    (
        "cota",
        "robellons",
        "bosque-encantado",
        "Bosque Encantado",
        [1580171294, 1580010768, 231241161, 231241024, 1516572290, 986702925, 1291740600, 27153830],
    ),
    (
        "cota",
        "robellons",
        "snowspeed",
        "Snowspeed",
        [1580171294, 1580010768, 231241161, 231241024, 27153839, 1516572289, 27153811],
    ),
    (
        "basibe",
        "castanesa",
        "pala-dreta",
        "Pala Dreta",
        [1512217857, 1011462803, 1578015127, 1580171292, 1581608280, 1580171293, 1553393004],
    ),
    (
        "basibe",
        "castanesa",
        "els-fallas",
        "Els Fallas",
        [1512217857, 1011462804, 1578015127, 1580171292, 1581608280, 1580171293, 1553393004],
    ),
    (
        "basibe",
        "castanesa",
        "salineras",
        "Els Salineras",
        [1512217857, 1578015127, 1581608279, 1011462802, 1580171293, 1553393004],
    ),
    (
        "basibe",
        "ampriu",
        "fetiella",
        "La Fetiella",
        [1512217857, 24307899, 49342518, 208556334, 639787867],
    ),
    (
        "basibe",
        "ampriu",
        "pasolobino",
        "Pasolobino",
        [1512217857, 24307899, 37747615, 49342518, 208556334, 639787867],
    ),
    (
        "basibe",
        "ampriu",
        "boardercross",
        "Boardercross",
        [1512217857, 24307899, 27161585, 126352104, 639787867],
    ),
    (
        "basibe",
        "ampriu",
        "funny-track",
        "Funny Track",
        [1512217857, 24307899, 639787867, 1580171291, 639787867],
    ),
]


def splice(paths, ids):
    line, sections = [], []
    start = 0
    for i, key in enumerate(ids):
        way = paths[key]["line"]
        last = len(way) - 1
        if i + 1 < len(ids):
            following = paths[ids[i + 1]]["line"]
            joins = [
                (k, following.index(q))
                for k, q in enumerate(way)
                if k > start and q in following
            ]
            assert joins, (ids, key, start)
            # Conservar el tramo inferior de El Tubo hasta su segundo cruce.
            last, after = joins[-1 if key in (PILONAS, FALDA, 27161036, 49343139) else 0]
        if i:
            assert line[-1] == way[start]
        line.extend(way[start + int(bool(i)) : last + 1])
        sections.append([key, start, last])
        start = after if i + 1 < len(ids) else 0
    return np.array(line), sections


def inward(p, q, distance):
    assert np.linalg.norm(q - p) > distance
    return np.round(p + (q - p) * distance / np.linalg.norm(q - p), 3)


def profile(line, dem):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    assert np.diff(s).min() > 0
    d = np.r_[np.arange(0, s[-1], 1.0), s[-1]]
    x, z = (np.interp(d, s, q) for q in line.T)
    h = map_coordinates(dem, [(z + 3249.75) * 2, (x + 3999.75) * 2], order=1)
    assert h.min() > 1100 and h[0] > h[-1]
    return {
        "distance": round(float(np.hypot(np.diff(d), np.diff(h)).sum()), 1),
        "drop": round(float(h[0] - h[-1]), 1),
    }


# Un bloque por posición, compartido por los dos sentidos de una jornada y
# todos los desvíos de la zona. Un único muestreo de cada punto de nieve.
SIDE = 128


def snow_blocks(bounds, terrain):
    # Los rellanos que circuitos.py cubre de nieve, con el mismo parche.
    patches = [leer(p) for p in json.loads((DATA / "rellanos.json").read_text()).values()]
    blocks = {}
    for x0, z0, x1, z1 in bounds:
        for z in range(z0, z1, SIDE):
            for x in range(x0, x1, SIDE):
                key = f"{x},{z}"
                if key in blocks:
                    continue
                left, top = 2 * (4000 + x), 2 * (3250 + z)
                native = terrain[
                    top - 16 : top + SIDE * 2 + 17, left - 16 : left + SIDE * 2 + 17
                ]
                assert native.shape == (SIDE * 2 + 33, SIDE * 2 + 33)
                snow = sumar(preparar_nieve(native)[16:-16:2, 16:-16:2], x, z, patches)
                base = int(snow.min() // 128) * 128
                blocks[key] = [base, compress(snow, base, 64)]
    return blocks


def main(mdt=CORE):
    paths = {
        p["id"]: p for p in json.loads((DATA / "referencias.json").read_text())["paths"]
    }
    with rasterio.open(mdt) as d:
        assert d.transform.c == E - 4000 and d.transform.f == N + 3250
        dem = d.read(1)
    limpiar(dem, json.loads((DATA / "estacion.json").read_text())["lifts"])
    routes = []
    patches = defaultdict(list)
    for origin, target, key, name, ids in ROUTES:
        line, sections = splice(paths, ids)
        # Los ejes de estas pistas llegan al eje mecánico de la terminal.
        # Situar la salida ya fuera de la rueda y detenerse antes del embarque.
        if origin in ("basibe", "alto"):
            line[0] = inward(line[0], line[1], 13)
        if target == "castanesa":
            line[-1] = inward(line[-1], line[-2], 12)
        group = str(ids[0])
        # Para estas dos ramas basta un borde de 96 y 76 m respectivamente.
        # Así se aprovechan las teselas actuales. La simulación exige 60 m libres.
        margin = {"rabosa": 96, "abedules-azul": 76}.get(key, 112)
        patches[group].extend((line.min(0) - margin, line.max(0) + margin))
        routes.append(
            {
                "from": origin,
                "to": target,
                "key": key,
                "name": name,
                "group": group,
                "sections": sections,
                "entry": line[0].tolist(),
                "exit": line[-1].tolist(),
                **profile(line, dem),
            }
        )
    bounds = {}
    for group, lines in patches.items():
        points = np.asarray(lines)
        lo = np.floor(points.min(0) / SIDE)
        hi = np.ceil(points.max(0) / SIDE)
        bounds[group] = (np.r_[lo, hi] * SIDE).astype(int).tolist()
    data = {
        "stops": STOPS,
        "lifts": LIFTS,
        "routes": routes,
        "bounds": bounds,
        "side": SIDE,
    }
    (DATA / "jornada.json").write_text(dumps(data))
    blocks = snow_blocks(bounds.values(), dem)
    packed = dumps(blocks)
    (DATA / "nieve_jornada.json").write_text(packed)
    print(
        f"{len(routes)} recorridos · {len(blocks)} bloques · {len(packed) / 2**20:.2f} MiB"
    )


if __name__ == "__main__":
    import argparse
    from pathlib import Path

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mdt", type=Path, default=CORE)
    main(parser.parse_args().mdt)
