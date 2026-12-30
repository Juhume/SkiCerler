"""Agrega las mediciones de banco_movil.py y sesion_movil.py sin ejecutar el juego.

python3 pruebas/informe_movil.py --datos DIRECTORIO --salida DIRECTORIO
"""

import argparse
import csv
import itertools
import json
import math
import re
from collections import defaultdict
from pathlib import Path
from statistics import median


def number(value):
    return value if type(value) in (float, int) and math.isfinite(value) else None


def fields(obj, names):
    return {name: number((obj or {}).get(name)) for name in names.split()}


def available(values):
    return [v for v in values if number(v) is not None]


def middle(values):
    values = available(values)
    return median(values) if values else None


def ratio(a, b, factor=1):
    if number(a) is None or not number(b):
        return None
    return round(factor * a / b, 5)


def medians(rows):
    """Mediana de cada magnitud ya calculada en una pasada, sin combinar muestras."""
    keys = dict.fromkeys(
        k for row in rows for k in row if k not in ("numero", "cambios")
    )
    result = {}
    for key in keys:
        values = [row.get(key) for row in rows]
        objects = [v for v in values if isinstance(v, dict)]
        if objects:
            result[key] = medians(objects)
        elif any(isinstance(v, list) for v in values):
            # Categorías observadas, sin fabricar una resolución intermedia.
            result[key] = list(dict.fromkeys(x for v in values if v for x in v))
        else:
            result[key] = middle(values)
    return result


def clocks(folder):
    for name in ("cpu.csv", "CPU.csv"):
        path = folder / name
        if not path.is_file():
            continue
        with path.open(newline="") as stream:
            rows = []
            for line in csv.DictReader(stream):
                row = {}
                for key in ("time", "mhz_max", "cpu_pressure10", "ac", "battery_pct"):
                    try:
                        row[key] = number(float(line.get(key) or ""))
                    except ValueError:
                        row[key] = None
                if row["time"] is not None:
                    states = (
                        "Charging",
                        "Discharging",
                        "Not charging",
                        "Full",
                        "Unknown",
                    )
                    row["status"] = (
                        line.get("status") if line.get("status") in states else None
                    )
                    rows.append(row)
            return sorted(rows, key=lambda x: x["time"])
    return []


def clock_summary(rows, start, end):
    if not rows or start is None or end is None:
        return None
    window = [row for row in rows if start <= row["time"] < end]
    if not window:
        return None
    mhz = available(r["mhz_max"] for r in window)
    charge = available(r["battery_pct"] for r in window)
    ac = available(r["ac"] for r in window)
    return {
        "n": len(window),
        "mhz_max": middle(mhz),
        "minMHz": min(mhz, default=None),
        "maxMHz": max(mhz, default=None),
        "cpu_pressure10": middle(r["cpu_pressure10"] for r in window),
        "acPct": ratio(sum(ac), len(ac), 100),
        "battery_pct": middle(charge),
        "batteryStart": charge[0] if charge else None,
        "batteryEnd": charge[-1] if charge else None,
        "status": list(dict.fromkeys(r["status"] for r in window if r["status"])),
    }


def distribution(row):
    return fields(row, "n sample p50 p95 p99 max") if row else None


def phase(row):
    result = fields(row, "draws measuredSeconds fps late over50")
    for key in [
        "interval",
        "submission",
        "cpu",
        "simulation",
        "preparation",
        "render",
        "gpu",
        "calls",
        "triangles",
    ]:
        result[key] = distribution(row.get(key))
    result["latePct"] = ratio(result["late"], (result["interval"] or {}).get("n"), 100)
    return result


def display(changes):
    def states(key):
        return list(dict.fromkeys(r[key] for r in changes if r[key] is not None))

    def count(*keys):
        # Excluir la lectura inicial y los campos que la sonda no registró.
        seq = [
            tuple(r[k] for k in keys)
            for r in changes
            if all(r[k] is not None for k in keys)
        ]
        return sum(a != b for a, b in itertools.pairwise(seq)) if seq else None

    sizes = dict.fromkeys(
        f"{r['width']}×{r['height']}" for r in changes if r["width"] and r["height"]
    )
    return {
        "resoluciones": list(sizes),
        "calidades": states("quality"),
        "niveles": states("level"),
        "objetivos": states("target"),
        "cambiosResolucion": count("width", "height"),
        "cambiosCalidad": count("quality"),
        "cambiosNivel": count("level"),
        "cambiosObjetivo": count("target"),
    }


def clean_change(row):
    data = fields(row, "ms width height level slow target")
    data["quality"] = quality(row)
    return data


def quality(row):
    value = row.get("quality")
    return value if value in ("auto", "baja", "media", "alta", "ultra") else None


def screen_size(row):
    viewport = row.get("viewport")
    if (
        not isinstance(viewport, list)
        or len(viewport) != 2
        or not all(number(n) for n in viewport)
    ):
        raise ValueError("Tamaño de pantalla inválido")
    return viewport


def tasks(items):
    if items is None:
        return None
    durations = available(row[1] for row in items)
    return {
        "n": len(durations),
        "totalMs": round(sum(durations), 3),
        "maxMs": max(durations, default=None),
    }


def measures(report):
    track = next((p for p in report["phases"] if p["key"] == "pista"), {})
    inputs = report.get("inputs", {})
    marks = fields(
        report.get("marks"), "ready race input step control moving core full"
    )
    for key in ("step", "control"):
        if marks["input"] is not None and marks[key] is not None:
            marks[key + "DesdeEntrada"] = round(marks[key] - marks["input"], 3)
    changes = [clean_change(r) for r in report.get("changes", [])]
    raf = distribution(report.get("raf"))
    trace = report.get("trace")
    return {
        "elapsed": number(report.get("elapsed")),
        "marks": marks,
        "pista": phase(track),
        "inputs": {
            "received": number(inputs.get("received")),
            "step": distribution(inputs.get("step")),
            "sent": distribution(inputs.get("sent")),
        },
        "raf": raf,
        "rafHz": ratio(1000, raf["p50"]) if raf else None,
        "pantalla": display(changes),
        "cambios": changes,
        "shaders": fields(report.get("shaders"), "compile link cpuMs"),
        "tareas": tasks(report.get("longTasks")),
        "trace": fields(
            trace, "allocationSamples sampledBytes gcCount gcMs longestGcMs"
        )
        if trace
        else None,
        "heap": fields(
            report.get("heap"),
            "usedSize totalSize backingStorageSize embedderHeapUsedSize",
        ),
        "memory": fields(
            (report.get("memory") or [{}])[-1],
            "heap textures geometries programs tiles blocks",
        ),
        "bytes": fields(report.get("bytes"), "ready control minute total"),
        "bytesCDP": fields(report.get("bytesCDP"), "ready control minute total"),
        "completedBytesCDP": number(report.get("completedBytesCDP")),
        "result": fields(report.get("result"), "clock meters ticks passed recovered"),
    }


def session_window(report, clock, origin, lo, hi):
    """Los límites son segundos desde la navegación. No mezclar fases con minutos."""
    bins = [m for m in report["minutes"] if lo <= m["key"] * 60 < hi]
    pairs = [
        (m["fps"], m["measuredSeconds"])
        for m in bins
        if number(m.get("fps")) is not None and number(m.get("measuredSeconds"))
    ]
    duration = sum(seconds for _, seconds in pairs)
    intervals = [
        m
        for m in bins
        if (m.get("interval") or {}).get("n") and number(m.get("late")) is not None
    ]
    samples = [s for s in report["samples"] if lo <= s["time"] < hi]
    runs = [r for r in report["runs"] if lo <= r["time"] < hi]
    verified = [r for r in runs if isinstance(r.get("finishVisible"), bool)]
    return {
        "desde": lo,
        "hasta": hi,
        "measuredSeconds": round(duration, 3) if pairs else None,
        "fps": ratio(sum(fps * seconds for fps, seconds in pairs), duration),
        "latePct": ratio(
            sum(m["late"] for m in intervals),
            sum(m["interval"]["n"] for m in intervals),
            100,
        ),
        "muestras": len(samples),
        "memoria": {
            key: middle(s.get(key) for s in samples)
            for key in [
                "usedSize",
                "totalSize",
                "backingStorageSize",
                "geometries",
                "textures",
                "tiles",
                "blocks",
            ]
        },
        "llegadas": len(runs),
        "verificadas": len(verified),
        "visibles": sum(r["finishVisible"] for r in verified) if verified else None,
        "reloj": clock_summary(clock, origin + lo, origin + hi)
        if origin is not None
        else None,
    }


def session(report, clock, stage, device):
    start = number((report.get("observer") or {}).get("start"))
    # Las sesiones antiguas no contienen timeOrigin. El registro de CPU arranca
    # antes de lanzar el navegador, así que este alineamiento es aproximado.
    origin = start / 1000 if start is not None else clock[0]["time"] if clock else None
    duration = report["elapsed"] / 1000
    boundary = int(duration // 60) * 60

    def window(lo, hi):
        return session_window(report, clock, origin, lo, hi)

    minutes = []
    for row in report["minutes"]:
        lo = row["key"] * 60
        if lo < duration:
            minutes.append({"key": row["key"], **window(lo, min(lo + 60, duration))})
    return {
        "etapa": stage,
        "dispositivo": device,
        "pantalla": screen_size(report),
        "dpr": number(report.get("dpr")),
        "calidad": quality(report),
        "errores": len(report["errors"]) if "errors" in report else None,
        "relojAproximado": start is None and bool(clock),
        "global": {**measures(report), **window(0, duration)},
        "primeros5": window(0, 300) if boundary >= 300 else None,
        "ultimos5": window(boundary - 300, boundary) if boundary >= 300 else None,
        "minutos": minutes,
    }


def aggregate(root):
    groups = {}
    sessions = []
    devices = {}
    profiles = {}
    environments = {}

    def device(report):
        gpu = report.get("gpu", "")
        if "Iris" in gpu and "Xe" in gpu:
            return "Iris Xe"
        if "RTX 4060 Laptop" in gpu:
            return "RTX 4060 Laptop"
        # No publicar el identificador de controlador ni nombres de anfitrión.
        return devices.setdefault(gpu, f"GPU {len(devices) + 1}")

    for stage in ("antes", "despues"):
        for folder in sorted(root.glob(stage + "-*")):
            if not folder.is_dir():
                continue
            suffix = folder.name[len(stage) + 1 :]
            if re.fullmatch(
                r"(?:movil|tactil|rtx|xe|larga|traza)(?:-(?:auto|media|baja|alta|ultra|libre|rapida|bosque|movil|valle|traza|total|lenta|fija|nativa|[0-9]+))*",
                suffix,
            ):
                profile = suffix
            else:
                profile = profiles.setdefault(suffix, f"perfil-{len(profiles) + 1}")
            clock = clocks(folder)
            for path in sorted(folder.glob("*.json")):
                match = re.fullmatch(
                    r"(arranque|ampriu|bosque|cogulla)-(fria|caliente)-(\d+)\.json",
                    path.name,
                )
                if not match:
                    continue
                report = json.loads(path.read_text())
                test = report["test"]
                scene, cache, index = match.groups()
                if (test["scene"], test["cache"]) != (scene, cache):
                    raise ValueError("La escena o la caché no coinciden con la pasada")
                flags = {
                    k: test.get(k) if isinstance(test.get(k), bool) else None
                    for k in ("free", "quick", "valley", "mobile")
                }
                identity = {
                    "etapa": stage,
                    "perfil": profile,
                    "dispositivo": device(report),
                    "pantalla": screen_size(report),
                    "dpr": number(report.get("dpr")),
                    "movil": flags["mobile"],
                    "calidad": quality(test),
                    "escena": scene,
                    "cache": cache,
                    "libre": flags["free"],
                    "rapida": flags["quick"],
                    "valle": flags["valley"],
                    "traza": bool(report.get("trace")),
                    **fields(test, "mbps rtt"),
                }
                # Mantener distintas las combinaciones de GPU y navegador incluso
                # si su nombre abreviado coincide, sin publicar sus identificadores.
                context = (report.get("gpu"), test.get("browser"))
                identity["entorno"] = environments.setdefault(
                    context, len(environments) + 1
                )
                key = json.dumps(identity)
                group = groups.setdefault(key, {**identity, "pasadas": []})
                row = measures(report)
                row["numero"] = int(index)
                start = number((report.get("observer") or {}).get("start"))
                row["reloj"] = (
                    clock_summary(clock, start / 1000, (start + row["elapsed"]) / 1000)
                    if start is not None and row["elapsed"] is not None
                    else None
                )
                group["pasadas"].append(row)
        name = stage + "-30min"
        for parent in (root / "repeticion", root):
            path = parent / name / "sesion.json"
            if path.is_file():
                report = json.loads(path.read_text())
                sessions.append(
                    session(report, clocks(path.parent), stage, device(report))
                )
                break

    series = list(groups.values())
    for group in series:
        group["pasadas"].sort(key=lambda row: row["numero"])
        group["n"] = len(group["pasadas"])
        group["mediana"] = medians(group["pasadas"])
    series.sort(
        key=lambda g: (
            g["dispositivo"],
            g["perfil"],
            g["escena"],
            g["cache"],
            g["etapa"],
        )
    )
    return {"version": 1, "series": series, "sesiones": sessions}


def fmt(v, digits=2):
    if number(v) is None:
        return "—"
    text = f"{v:,.{digits}f}"
    if digits:
        text = text.rstrip("0").rstrip(".")
    return text.replace(",", " ").replace(".", ",")


def mb(value):
    return fmt(ratio(value, 1_000_000))


def pct(stats):
    if not stats:
        return "—"
    return " / ".join(fmt(stats[p]) for p in ("p50", "p95", "p99"))


def joined(values):
    return ", ".join(str(v) for v in values) or "—"


def clock_cells(row):
    rec = row.get("reloj") or {}
    return [
        fmt(rec.get("mhz_max"), 1),
        fmt(rec.get("acPct"), 1),
        fmt(rec.get("battery_pct"), 1),
        joined(rec.get("status", [])),
    ]


def render_table(out, headers, rows):
    def line(cells):
        return "| " + " | ".join(cells) + " |"

    out.extend([line(headers), line(["---"] + ["---:"] * (len(headers) - 1))])
    for row in rows:
        out.append(line(row))
    out.append("")


def detail_tables(out, rows):
    def table(title, cols, function):
        out.extend([f"#### {title}", ""])
        render_table(
            out, ["Caso", *cols], ([label, *function(row)] for label, row in rows)
        )

    def pacing(row):
        p = row["pista"]
        return [
            fmt(p["measuredSeconds"]),
            fmt(p["fps"]),
            fmt(p["latePct"]),
            pct(p["interval"]),
            pct(p["submission"]),
            fmt(p["over50"]),
        ]

    def work(row):
        p = row["pista"]
        return [
            pct(p["cpu"]),
            pct(p["gpu"]),
            fmt((p["gpu"] or {}).get("n")),
            fmt((p["calls"] or {}).get("p50")),
            fmt((p["triangles"] or {}).get("p50")),
        ]

    def screen(row):
        info = row["pantalla"]
        return [
            joined(info["resoluciones"]),
            joined(info["calidades"]),
            joined(info["objetivos"]),
            " / ".join(
                fmt(info[k])
                for k in (
                    "cambiosResolucion",
                    "cambiosCalidad",
                    "cambiosNivel",
                    "cambiosObjetivo",
                )
            ),
            pct(row["raf"]),
            fmt(row["rafHz"]),
        ]

    def inputs(row):
        events = row["inputs"]
        return [
            fmt(events["received"]),
            fmt((events["sent"] or {}).get("n")),
            pct(events["step"]),
            pct(events["sent"]),
        ]

    def tasks_and_memory(row):
        t = row["tareas"] or {}
        s = row["shaders"]
        return [
            " / ".join(fmt(s[k]) for k in ("compile", "link", "cpuMs")),
            " / ".join(fmt(t.get(k)) for k in ("n", "totalMs", "maxMs")),
            mb(row["heap"]["usedSize"]),
            mb(row["heap"]["backingStorageSize"]),
            fmt(row["memory"]["geometries"]),
            fmt(row["memory"]["textures"]),
        ]

    table(
        "Inicio y primera respuesta en ms",
        ["Total", "Listo", "Carrera", "Control", "Entrada a paso", "Entrada a envío"],
        lambda row: (
            [fmt(row["elapsed"])]
            + [
                fmt(row["marks"].get(k))
                for k in (
                    "ready",
                    "race",
                    "control",
                    "stepDesdeEntrada",
                    "controlDesdeEntrada",
                )
            ]
        ),
    )
    table(
        "Ritmo en pista",
        ["s en pista", "FPS", "Tarde %", "Intervalo ms", "Entre envíos ms", ">50,5 ms"],
        pacing,
    )
    table(
        "Trabajo en pista",
        ["CPU ms", "GPU ms", "Muestras GPU", "Llamadas P50", "Triángulos P50"],
        work,
    )
    table(
        "Fases de CPU en pista",
        ["Simulación ms", "Preparación ms", "Renderizado ms"],
        lambda row: [
            pct(row["pista"][key]) for key in ("simulation", "preparation", "render")
        ],
    )
    table(
        "Entradas en movimiento sin cuenta atrás",
        ["Recibidas en total", "Medidas", "Hasta paso ms", "Hasta envío ms"],
        inputs,
    )
    table(
        "Resolución y cadencia",
        [
            "Lienzos",
            "Calidades",
            "Objetivos FPS",
            "Cambios R / C / N / O",
            "rAF ms",
            "rAF Hz",
        ],
        screen,
    )
    table(
        "Programas, tareas y memoria",
        [
            "Shaders C / E / ms",
            "Tareas n / ms / máx.",
            "Heap MB",
            "Backing MB",
            "Geometrías",
            "Texturas",
        ],
        tasks_and_memory,
    )
    if any(row.get("reloj") for _, row in rows):
        table(
            "CPU y alimentación",
            ["MHz", "En red %", "Batería %", "Estado"],
            clock_cells,
        )
    keys = ("ready", "control", "minute", "total")
    table(
        "Resource Timing en bytes",
        ["Listo", "Control", "Minuto", "Total"],
        lambda row: [fmt(row["bytes"][k]) for k in keys],
    )
    if any(
        row.get("completedBytesCDP") is not None or row["bytesCDP"]["total"] is not None
        for _, row in rows
    ):
        table(
            "CDP en bytes",
            ["Listo", "Control", "Minuto", "Total", "Completados"],
            lambda row: (
                [fmt(row["bytesCDP"][k]) for k in keys]
                + [fmt(row["completedBytesCDP"])]
            ),
        )
    traces = [(label, row["trace"]) for label, row in rows if row["trace"]]
    if traces:
        out.extend(["#### Trazas de V8", ""])
        render_table(
            out,
            [
                "Caso",
                "GC",
                "GC ms",
                "Mayor GC ms",
                "Muestras de asignación",
                "Bytes muestreados",
            ],
            (
                [label]
                + [
                    fmt(trace[k])
                    for k in (
                        "gcCount",
                        "gcMs",
                        "longestGcMs",
                        "allocationSamples",
                        "sampledBytes",
                    )
                ]
                for label, trace in traces
            ),
        )


def markdown(summary):
    out = [
        "# Mediciones de esquí",
        "",
        (
            "Cada caso conserva su equipo, perfil, calidad solicitada, escena y caché. Los valores del banco son "
            "medianas de las pasadas con dato. Las ternas de tiempos muestran P50 / P95 / P99. Se calcula la "
            "mediana de cada percentil por separado, sin reunir cuadros de distintas pasadas. El guion indica "
            "una medición ausente. El JSON conserva las pasadas individuales y los tamaños de muestra. Cuando "
            "la sonda registra una muestra menor que el recuento, los percentiles se estiman con esa muestra."
        ),
        "",
        (
            "El tiempo total cubre desde la navegación hasta el cierre de la medición. La primera respuesta "
            "puede incluir cuenta atrás. Los percentiles de entrada solo incluyen las acciones medidas fuera "
            "de ella. Envío indica trabajo remitido al renderizador. No mide la presentación física."
        ),
        "",
        (
            "El tiempo en pista suma intervalos consecutivos válidos de esa fase. La columna de tardíos divide "
            "los intervalos que superaron el objetivo vigente en más de 0,5 ms por los intervalos medidos. "
            "El rAF en Hz se estima como 1000 dividido por el intervalo P50 de sus callbacks. El refresco "
            "físico del panel no se registró."
        ),
        "",
        (
            "Los lienzos, calidades y objetivos reúnen los estados observados. R / C / N / O cuentan los "
            "cambios de resolución, calidad, nivel y objetivo tras el estado inicial. Los shaders indican "
            "compilaciones, enlaces y tiempo de CPU. Las tareas largas incluyen cantidad, duración acumulada "
            "y máximo. El heap y el almacenamiento auxiliar del banco proceden de CDP al final, en MB decimales. "
            "Geometrías y texturas corresponden al último muestreo."
        ),
        "",
        (
            "Resource Timing suma las transferencias terminadas del mismo origen. Los hitos CDP incluyen "
            "los fragmentos registrados hasta cada corte. La columna de completados usa las solicitudes "
            "finalizadas. El minuto solo existe si la pasada alcanzó 60 s."
        ),
        "",
        (
            "La frecuencia es la mediana de los máximos de CPU por muestra. En red expresa el porcentaje de "
            "lecturas con alimentación externa y batería indica la mediana de carga."
        ),
        "",
    ]
    blocks = defaultdict(list)
    for row in summary["series"]:
        key = row["dispositivo"], row["movil"], tuple(row["pantalla"]), row["dpr"]
        blocks[key].append(row)
    for (device, mobile, viewport, dpr), series in blocks.items():
        channel = "táctil emulado" if mobile else "escritorio"
        out.extend(
            [
                f"## {device} · {channel} · {viewport[0]}×{viewport[1]} · DPR {fmt(dpr)}",
                "",
            ]
        )
        rows = []
        cases = []
        for i, group in enumerate(series, 1):
            stage = "Antes" if group["etapa"] == "antes" else "Después"
            name = f"{i:02} · {group['escena']}"
            tags = [
                label
                for key, label in (
                    ("libre", "libre"),
                    ("rapida", "rápida"),
                    ("valle", "valle"),
                    ("traza", "traza"),
                )
                if group[key]
            ]
            cases.append(
                [
                    name,
                    stage,
                    group["perfil"],
                    group["calidad"] or "—",
                    "fría" if group["cache"] == "fria" else "caliente",
                    joined(tags),
                    fmt(group["mbps"]),
                    fmt(group["rtt"]),
                    fmt(group["n"]),
                ]
            )
            rows.append((name, group["mediana"]))
        render_table(
            out,
            [
                "Caso",
                "Serie",
                "Perfil",
                "Calidad",
                "Caché",
                "Variantes",
                "Mbps",
                "RTT ms",
                "Pasadas",
            ],
            cases,
        )
        detail_tables(out, rows)

    for entry in summary["sesiones"]:
        stage = "Antes" if entry["etapa"] == "antes" else "Después"
        out.extend(
            [
                f"## Sesión larga · {stage} · {entry['dispositivo']} · {entry['calidad'] or '—'}",
                "",
                (
                    "Los FPS de la sesión ponderan el valor de cada minuto por los segundos medidos en todas las "
                    "fases. Los cinco minutos finales terminan en el último límite de minuto completo. La memoria "
                    "es la mediana de las muestras CDP del intervalo. Se comprobó la visibilidad de la llegada "
                    f"200 ms después. La sesión registró {fmt(entry['errores'])} errores."
                ),
                "",
            ]
        )
        if entry["relojAproximado"]:
            out.extend(
                [
                    "El reloj de CPU toma como origen aproximado la primera lectura previa al lanzamiento del navegador.",
                    "",
                ]
            )
        windows = [
            (label, entry[key])
            for label, key in (
                ("Sesión", "global"),
                ("Primeros 5 min", "primeros5"),
                ("Últimos 5 min", "ultimos5"),
            )
            if entry[key]
        ]
        render_table(
            out,
            [
                "Tramo",
                "s medidos",
                "FPS",
                "Tarde %",
                "Llegadas",
                "Comprobadas",
                "Visibles",
            ],
            (
                [label]
                + [
                    fmt(w[k])
                    for k in (
                        "measuredSeconds",
                        "fps",
                        "latePct",
                        "llegadas",
                        "verificadas",
                        "visibles",
                    )
                ]
                for label, w in windows
            ),
        )
        render_table(
            out,
            [
                "Tramo",
                "Muestras",
                "Heap MB",
                "Backing MB",
                "Geometrías",
                "Texturas",
                "MHz",
                "En red %",
                "Batería %",
                "Estado",
            ],
            (
                [
                    label,
                    fmt(w["muestras"]),
                    mb(w["memoria"]["usedSize"]),
                    mb(w["memoria"]["backingStorageSize"]),
                    fmt(w["memoria"]["geometries"]),
                    fmt(w["memoria"]["textures"]),
                    *clock_cells(w),
                ]
                for label, w in windows
            ),
        )
        out.extend(
            [
                "Los percentiles siguientes pertenecen a la sesión individual. La pista excluye menús y cuenta atrás.",
                "",
            ]
        )
        detail_tables(out, [(stage, entry["global"])])
    return "\n".join(out).rstrip() + "\n"


def matching_views(series):
    """Una vista doble exige una única pareja en las mismas condiciones."""
    pairs = defaultdict(list)
    for i, group in enumerate(series):
        setting = group["calidad"]
        if not setting:
            continue
        valley = group["valle"] if group["escena"] == "bosque" else False
        # El banco anterior exigía a.full en Labert. Confirmarlo en todas
        # las pasadas antes de admitir una pareja con el bosque completo.
        if (
            valley is None
            and group["etapa"] == "antes"
            and all(p["marks"]["full"] is not None for p in group["pasadas"])
        ):
            valley = True
        if valley is None:
            continue
        quick = group["rapida"]
        if quick is None and (group["etapa"] == "antes" or group["libre"] is False):
            # La salida rápida se añadió después y siempre abre el esquí libre.
            quick = False
        criteria = (
            group["entorno"],
            group["dispositivo"],
            tuple(group["pantalla"]),
            group["dpr"],
            group["movil"],
            group["escena"],
            group["cache"],
            group["mbps"],
            group["rtt"],
            group["libre"],
            quick,
            valley,
            group["traza"],
        )
        pairs[("etapas", criteria, group["perfil"], setting)].append(i)
        family = re.sub(rf"-{setting}(?=-|$)", "", group["perfil"], count=1)
        pairs[("calidades", criteria, family, group["etapa"])].append(i)

    views = []
    for key, indices in pairs.items():
        if key[0] == "etapas":
            before = [i for i in indices if series[i]["etapa"] == "antes"]
            after = [i for i in indices if series[i]["etapa"] == "despues"]
            if len(before) == len(after) == 1:
                views.append({"tipo": "etapas", "ids": [before[0], after[0]]})
        else:
            auto = [i for i in indices if series[i]["calidad"] == "auto"]
            for quality_name in ("baja", "media", "alta", "ultra"):
                fixed = [i for i in indices if series[i]["calidad"] == quality_name]
                if len(auto) == len(fixed) == 1:
                    views.append({"tipo": "calidades", "ids": [auto[0], fixed[0]]})
    views.extend({"tipo": "serie", "ids": [i]} for i in range(len(series)))
    return views


def screenshot(folder, group):
    """Una imagen local por serie cuando exista en la carpeta de entrega."""
    name = f"{group['etapa']}-{group['perfil']}"
    if not re.fullmatch(r"[a-z0-9-]+", name):
        return None
    for row in group["pasadas"]:
        stem = f"{group['escena']}-{group['cache']}-{row['numero']}"
        if not re.fullmatch(r"[a-z0-9-]+", stem):
            continue
        for ext in ("webp", "png", "jpg"):
            path = Path("capturas") / name / (stem + "." + ext)
            if (folder / path).is_file() and (folder / path).resolve().is_relative_to(
                folder.resolve()
            ):
                return {"src": path.as_posix(), "numero": row["numero"]}
    return None


def html_report(summary, folder):
    """Conservar solo los campos utilizados en la página, sin cargar los JSON por red."""
    series = []
    for group in summary["series"]:
        brief = {k: v for k, v in group.items() if k != "pasadas"}
        brief["captura"] = screenshot(folder, group)
        brief["pasadas"] = [
            {
                "numero": row["numero"],
                "ready": row["marks"]["ready"],
                "control": row["marks"]["control"],
                "total": row["bytes"]["total"],
                "fps": row["pista"]["fps"],
                "latePct": row["pista"]["latePct"],
                "cpu": (row["pista"]["cpu"] or {}).get("p95"),
                "gpu": (row["pista"]["gpu"] or {}).get("p95"),
            }
            for row in group["pasadas"]
        ]
        series.append(brief)
    sessions = []
    for entry in summary["sesiones"]:
        brief = {k: v for k, v in entry.items() if k not in ("global", "minutos")}
        brief["global"] = {k: v for k, v in entry["global"].items() if k != "cambios"}
        brief["minutos"] = [
            {
                "key": row["key"],
                "fps": row["fps"],
                "seconds": row["measuredSeconds"],
                "latePct": row["latePct"],
                "mhz": (row["reloj"] or {}).get("mhz_max"),
                "heap": row["memoria"]["usedSize"],
                "backing": row["memoria"]["backingStorageSize"],
            }
            for row in entry["minutos"]
        ]
        sessions.append(brief)
    payload = {
        "series": series,
        "vistas": matching_views(summary["series"]),
        "sesiones": sessions,
    }
    encoded = json.dumps(
        payload, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    )
    template = Path(__file__).with_suffix(".html").read_text(encoding="utf-8")
    return template.replace("__CERLER_DATOS__", encoded.replace("<", "\\u003c"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--datos", type=Path, required=True)
    parser.add_argument("--salida", type=Path, required=True)
    args = parser.parse_args()
    summary = aggregate(args.datos)
    if not summary["series"] and not summary["sesiones"]:
        parser.error("No se encontraron pasadas del banco ni sesiones finalizadas")
    tables = markdown(summary)
    args.salida.mkdir(parents=True, exist_ok=True)
    (args.salida / "resumen.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False, allow_nan=False) + "\n",
        encoding="utf-8",
    )
    (args.salida / "tablas.md").write_text(tables, encoding="utf-8")
    (args.salida / "informe.html").write_text(
        html_report(summary, args.salida), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
