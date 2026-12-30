"""Contrasta recorridos, costes y capturas sin interferir en el renderizado."""

import argparse
import csv
import json
from datetime import datetime
from pathlib import Path
from statistics import median

import numpy as np
from PIL import Image

MODES = ["original", "fija", "adaptativa"]


def read(folder):
    records = {}
    devices = set()
    for path in folder.glob("*-[0-9]*.json"):
        block = json.loads(path.read_text())
        devices.add((block["gpu"], block["chrome"]))
        for row in block["results"]:
            key = row["scene"], row["pass"], block["mode"], block["iteration"]
            assert key not in records
            records[key] = row
    assert len(devices) == 1
    return records, devices.pop()


def summarize(samples):
    assert all(min(r) > 0 for r in samples)
    means = [round(float(np.mean(row)), 5) for row in samples]
    return {
        "meanMs": means,
        "medianMeanMs": median(means),
        "p95Ms": round(float(np.percentile(samples, 95)), 5),
    }


def frequencies(folder):
    file = folder / "gpu.csv"
    if not file.exists():
        return []
    with file.open() as stream:
        lines = csv.reader(stream)
        next(lines)
        return [
            (
                datetime.strptime(line[0], "%Y/%m/%d %H:%M:%S.%f").timestamp() * 1000,
                int(line[2].split()[0]),
            )
            for line in lines
        ]


def measure(scene, data, runs, clocks):
    paired = [data[scene, "pareja", "adaptativa", i] for i in range(runs)]
    first = paired[0]
    result = {
        k: first[k] for k in ("size", "clouds", "quality", "light", "lift", "warmup")
    }
    result["frames"] = len(first["rows"])
    fast = [i for i, row in enumerate(first["rows"]) if row["angle"] > 0.04]
    result["fastFrames"] = len(fast)
    result["peakTurnDeg"] = round(
        float(np.rad2deg(max(row["angle"] for row in first["rows"]))), 3
    )
    result["sameCamera"] = True
    for mode in MODES:
        layer = [data[scene, "nubes", mode, i] for i in range(runs)]
        full = [data[scene, "escena", mode, i] for i in range(runs)]
        phases = [r["phase"] for r in layer[0]["rows"]]
        for record in layer + full + paired:
            for field in ("size", "clouds", "quality", "light", "lift", "warmup"):
                assert record[field] == first[field], (scene, field)
            for i, (r, ref) in enumerate(
                zip(record["rows"], first["rows"], strict=True)
            ):
                assert r["pose"] == ref["pose"], (scene, mode, i)
                phase = r["phases"][mode] if "phases" in r else r["phase"]
                assert phase == phases[i], (scene, mode, i, phase, phases[i])
        if mode == "adaptativa":
            assert all(phases[i] != 4 for i in fast)
        scores = {
            "reprojected": phases.count(4),
            "reprojectedFast": sum(phases[i] == 4 for i in fast),
            "paired": summarize(
                [[r["paired"][mode] for r in item["rows"]] for item in paired]
            ),
            "layer": summarize([[r["gpuMs"] for r in item["rows"]] for item in layer]),
            "scene": summarize([[r["gpuMs"] for r in item["rows"]] for item in full]),
            "policyUs": [
                round(item["policyUs"], 4)
                for item in layer
                if item["policyUs"] is not None
            ],
        }
        mhz = [f for t, f in clocks if any(s["start"] <= t <= s["end"] for s in full)]
        if mhz:
            scores["sceneMHz"] = [min(mhz), median(mhz), max(mhz)]
        result[mode] = scores
    return result


def compare(scene, folder, captures):
    source = captures[scene, "imagen", "original", 0]
    files = sorted(
        folder.glob(f"original-{scene}-*.png"),
        key=lambda path: int(path.stem.split("-")[-1]),
    )
    assert len(files) >= 10
    result = {"captures": len(files)}
    for mode in MODES[1:]:
        variant = captures[scene, "imagen", mode, 0]
        for a, b in zip(source["rows"], variant["rows"], strict=True):
            assert a["pose"] == b["pose"]
        hist = np.zeros(256, dtype=np.int64)
        transitions = []
        peaks = {}
        prior = None
        upper = []
        for path in files:
            frame = int(path.stem.split("-")[-1])
            target = folder / path.name.replace("original", mode)
            with Image.open(path) as a, Image.open(target) as b:
                assert a.size == b.size
                delta = np.asarray(b.convert("RGB"), np.int16) - np.asarray(
                    a.convert("RGB"), np.int16
                )
            d = np.abs(delta).max(axis=2)
            hist += np.bincount(d.ravel(), minlength=256)
            upper.append(d[: len(d) // 3].mean())
            if prior is not None and prior[0] + 1 == frame and frame != 60:
                transitions.append(float(np.abs(delta - prior[1]).max(axis=2).mean()))
            prior = (frame, delta)
            if frame in (68, 75) or (frame == 60 and scene == "giro"):
                assert variant["rows"][frame]["phase"] == -1
                peaks[str(frame)] = int(d.max())
        assert len(peaks) >= 2 and transitions
        result[mode] = {
            "meanMaxChannel": round(float(np.average(np.arange(256), weights=hist)), 5),
            "upperThirdMean": round(float(np.mean(upper)), 5),
            "p999": int(np.searchsorted(np.cumsum(hist), hist.sum() * 0.999)),
            "peak": int(np.nonzero(hist)[0][-1]),
            "above16Pct": round(float(100 * hist[17:].sum() / hist.sum()), 5),
            "consecutivePairs": len(transitions),
            "meanTemporalDifference": round(float(np.mean(transitions)), 5),
            "resetPeaks": peaks,
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("series", type=Path)
    parser.add_argument("capturas", type=Path)
    parser.add_argument("--salida", type=Path, required=True)
    opts = parser.parse_args()
    data, device = read(opts.series)
    captures, other = read(opts.capturas)
    assert device == other
    runs = 1 + max(key[3] for key in data)
    assert runs >= 3
    clocks = frequencies(opts.series)
    output = {"gpu": device[0], "chrome": device[1], "repetitions": runs, "scenes": {}}
    for scene in sorted({key[0] for key in data}):
        result = measure(scene, data, runs, clocks)
        result["pixels"] = compare(scene, opts.capturas, captures)
        output["scenes"][scene] = result
        print(
            scene,
            [result[mode]["paired"]["medianMeanMs"] for mode in MODES],
            [result[mode]["scene"]["medianMeanMs"] for mode in MODES],
            flush=True,
        )
    opts.salida.write_text(
        json.dumps(output, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    main()
