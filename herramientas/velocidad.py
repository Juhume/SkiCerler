"""Prepara la prueba A/B autocontenida con las dos versiones de Labert."""

import argparse
import base64
import itertools
import json
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "Velocidad-Cerler.html"
HZ = 60
COUNT = HZ * 8


def encode(folder, compact):
    path = folder / ("chat.mp4" if compact else "labert.mp4")
    files = sorted(folder.glob("*.jpg"))
    if len(files) != COUNT:
        raise ValueError(f"Toma incompleta en {folder}")
    if not path.exists() or path.stat().st_mtime < max(
        f.stat().st_mtime for f in [*files, folder / "juego.wav"]
    ):
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-y",
                "-framerate",
                str(HZ),
                "-i",
                str(folder / "%04d.jpg"),
                "-i",
                str(folder / "juego.wav"),
                "-c:v",
                "libx264",
                "-threads",
                "5",
                "-preset",
                "fast",
                "-crf",
                "27" if compact else "23",
                "-g",
                str(HZ),
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                str(path),
            ],
            check=True,
        )
    metadata = json.loads(
        subprocess.check_output(
            ["ffprobe", "-loglevel", "error", "-show_streams", "-of", "json", str(path)]
        )
    )
    video, sound = metadata["streams"]
    assert (
        video["r_frame_rate"] == "60/1"
        and int(video["nb_frames"]) == COUNT
        and video["codec_name"] == "h264"
    )
    assert (video["width"], video["height"]) == (960, 600)
    assert sound["channels"] == 2 and abs(float(sound["duration"]) - COUNT / HZ) < 0.02
    print(folder, path.stat().st_size, flush=True)
    return "data:video/mp4;base64," + base64.b64encode(path.read_bytes()).decode()


def shots(src, compact):
    if not src:
        return json.loads(
            OUT.read_text()
            .split('<script type="application/json" id="media">', 1)[1]
            .split("</script>", 1)[0]
        )
    clips = {}
    poses = None
    for era in ("ahora", "antes"):
        for camera in ("ojos", "seguimiento"):
            folder = src / era / camera
            data = json.loads((folder / "toma.json").read_text())
            trajectory = data["positions"]
            if poses is None:
                poses = trajectory
            assert poses == trajectory, f"La trayectoria de {folder} es diferente"
            assert 0 < data["peak"] < 1 and len(poses) == COUNT
            clips[era + "-" + camera] = encode(folder, compact)
    meters = [0.0]
    for p, q in itertools.pairwise(poses):
        assert abs(q[4] - p[4] - 1 / HZ) < 1e-8
        meters.append(meters[-1] + math.dist(p[:3], q[:3]))
    speed = [v[3] * 3.6 for v in poses]
    assert min(speed) >= 69.5 and max(speed) < 70.5
    print(
        "Distancia entre la primera y la última imagen",
        meters[-1],
        "m. Extremos",
        min(speed),
        max(speed),
        "km/h",
    )
    return {
        "clips": clips,
        "meters": [round(d, 3) for d in meters],
        "speed": [round(v, 2) for v in speed],
        "start": round(poses[0][5]),
        "end": round(poses[-1][5]),
    }


def build(path, src, compact=False):
    data = shots(src, compact)
    projection = subprocess.check_output(
        ["node", "pruebas/velocidad_visual.mjs", "--json"], cwd=ROOT, text=True
    ).strip()
    page = Path(__file__).with_suffix(".html").read_text()
    page = page.replace("{{vista}}", "compact" if compact else "document").replace(
        "/*FLOW*/ []", projection
    )
    page = page.replace("/*MEDIA*/", json.dumps(data, separators=(",", ":")))
    path.write_text(page)
    print(path, round(path.stat().st_size / 1048576, 2), "MiB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--tomas", type=Path, help="Carpeta con los directorios antes y ahora"
    )
    parser.add_argument(
        "--compacto", type=Path, help="Guardar una copia para insertar en otra página"
    )
    opt = parser.parse_args()
    build(OUT, opt.tomas)
    if opt.compacto:
        build(opt.compacto, opt.tomas, True)


if __name__ == "__main__":
    main()
