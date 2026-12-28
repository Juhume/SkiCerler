"""Graba una referencia repetible del juego WebGL sin servidor ni altavoces."""

import argparse
import base64
import itertools
import json
import math
import os
import shutil
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = Path(__file__).with_suffix(".js").read_text()
HZ = 60
SKIP = 90
FRAMES = HZ * 8


def capture(browser, html, folder, chase, sparse):
    folder.mkdir(exist_ok=True, parents=True)
    page = browser.new_page(
        viewport={"width": 960, "height": 600}, device_scale_factor=1
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(html.resolve().as_uri(), timeout=120000)
    page.wait_for_function(
        "window.cerler?.stage?.classList.contains('ready') && cerler.full",
        timeout=120000,
    )
    info = page.evaluate(SCRIPT, {"chase": chase, "frames": FRAMES, "skip": SKIP})
    assert info[:2] == [960, 600], info
    print(folder, info, flush=True)
    for n in range(-SKIP, FRAMES):
        save = n >= 0 and (not sparse or n % 60 == 0 or n == 479)
        content = page.evaluate("save=>take.next(save)", save)
        if save:
            (folder / f"{n:04}.jpg").write_bytes(base64.b64decode(content))
        if (n + 1) % 120 == 0:
            print(n + 1, flush=True)
    data = page.evaluate("()=>take.finish()")
    page.close()
    assert not errors, errors
    points = data["positions"]
    speed = [v[3] * 3.6 for v in points]
    elapsed = points[-1][4] - points[0][4]
    distance = sum(math.dist(a[:3], b[:3]) for a, b in itertools.pairwise(points))
    assert len(speed) == FRAMES and min(speed) >= 69.5 and max(speed) < 70.5
    assert abs(elapsed - (FRAMES - 1) / HZ) < 1e-7
    assert abs(distance / elapsed * 3.6 - 70) < 0.1
    assert 0 < data["peak"] < 1
    print(
        "km/h",
        min(speed),
        max(speed),
        "m",
        distance,
        "s",
        elapsed,
        "pico",
        data["peak"],
        flush=True,
    )
    with wave.open(str(folder / "juego.wav"), "wb") as stream:
        stream.setparams((2, 2, 48000, 0, "NONE", ""))
        stream.writeframes(base64.b64decode(data.pop("pcm")))
    (folder / "toma.json").write_text(json.dumps(data))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--juego", type=Path, default=ROOT / "index.html")
    parser.add_argument("--nvidia", action="store_true")
    parser.add_argument("--muestra", action="store_true")
    parser.add_argument(
        "--vista", choices=["ojos", "seguimiento", "ambas"], default="ambas"
    )
    opt = parser.parse_args()
    env = os.environ.copy()
    if opt.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            env=env,
            executable_path=env.get("CERLER_BROWSER") or shutil.which("google-chrome"),
            args=["--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=gl"],
        )
        try:
            for tag in ("ojos", "seguimiento"):
                if opt.vista in ("ambas", tag):
                    capture(
                        browser,
                        opt.juego,
                        opt.folder / tag,
                        tag == "seguimiento",
                        opt.muestra,
                    )
        finally:
            browser.close()


if __name__ == "__main__":
    main()
