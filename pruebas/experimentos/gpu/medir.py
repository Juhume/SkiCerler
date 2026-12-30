"""A/B local de malla con Chrome y Playwright, sin desplegar el juego."""

import argparse
import json
import os
import shutil
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from statistics import median

from playwright.sync_api import sync_playwright

DIR = Path(__file__).resolve().parent
ROOT = DIR.parents[2]
TILE = "terreno/-1_1.js"


def run_once(pw, opt, flags, env, bundle, index):
    with pw.chromium.launch(
        executable_path=os.getenv("CERLER_BROWSER") or shutil.which("google-chrome"),
        headless=True,
        args=flags,
        env={**os.environ, **env},
    ) as browser:
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda m: print(m.type, m.text[:400], file=sys.stderr))
        # Sin servidor. El origen local y el aislamiento habilitan el contexto
        # seguro y el reloj de alta resolución de la página de prueba.
        page.route(
            "**/*",
            lambda route: route.fulfill(
                content_type="text/html",
                body="<!doctype html><meta charset=utf-8>",
                headers={
                    "Cross-Origin-Opener-Policy": "same-origin",
                    "Cross-Origin-Embedder-Policy": "require-corp",
                },
            ),
        )
        page.goto("http://127.0.0.1/")
        page.add_script_tag(content=bundle)
        result = {"chrome": browser.version, **page.evaluate("inspectApis()")}
        if not opt.sonda:
            if opt.nvidia and "NVIDIA" not in result["webgl2"]["renderer"]:
                raise RuntimeError("WebGL 2 no usa NVIDIA")
            if (
                opt.vulkan
                and opt.nvidia
                and (result["webgpu"] or {}).get("vendor") != "nvidia"
            ):
                raise RuntimeError(f"WebGPU no usa NVIDIA: {result}")
            page.add_script_tag(path=ROOT / TILE)
            result.update(page.evaluate("(n) => run(n)", index))
        if errors:
            raise RuntimeError(errors)
        return result


def summarize(rows, key=""):
    first = rows[0]
    if key == "maxAbs" and any(any(r) for r in rows):
        raise ValueError("Diferencia entre los vértices de CPU y GPU")
    if isinstance(first, dict):
        if not all(r is not None and r.keys() == first.keys() for r in rows):
            raise ValueError(f"Han cambiado las métricas de {key}")
        return {k: summarize([r[k] for r in rows], k) for k in first}
    if key in {
        "webgl2InitMs",
        "webgpuInitMs",
        "cpuBuildMs",
        "cpuToWebGL2",
        "packMs",
        "pipeline",
        "firstUpload",
        "firstDispatch",
        "barrier",
        "submit",
        "total",
        "read",
        "gpuResident",
        "toWebGL2",
    }:
        valid = [v for v in rows if v is not None]
        if not valid:
            return None
        if key == "gpuResident" and len(valid) < 3:
            return None
        if len(valid) != len(rows):
            raise ValueError(f"Medición incompleta de {key}")
        return [round(f(valid), 6) for f in (min, median, max)]
    if not all(v == first for v in rows):
        raise ValueError(f"Configuración diferente en {key}")
    return first


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--veces", type=int, default=8)
    parser.add_argument("--nvidia", action="store_true")
    parser.add_argument("--vulkan", action="store_true")
    parser.add_argument("--angle-vulkan", action="store_true")
    parser.add_argument("--sonda", action="store_true")
    parser.add_argument("--salida", type=Path)
    opt = parser.parse_args()
    if opt.veces < 3:
        parser.error("Se necesitan al menos tres repeticiones")
    if opt.angle_vulkan and not opt.vulkan:
        parser.error("--angle-vulkan requiere --vulkan")
    env = {}
    angle = "vulkan" if opt.angle_vulkan else "gl"
    flags = ["--enable-gpu", "--use-gl=angle", f"--use-angle={angle}"]
    if opt.nvidia:
        env.update(__NV_PRIME_RENDER_OFFLOAD="1", __GLX_VENDOR_LIBRARY_NAME="nvidia")
    if opt.vulkan:
        flags += [
            "--enable-features=Vulkan",
            "--disable-vulkan-surface",
            "--disable-gpu-compositing",
        ]
        if opt.nvidia:
            env.update(
                __VK_LAYER_NV_optimus="NVIDIA_only",
                VK_DRIVER_FILES="/usr/share/vulkan/icd.d/nvidia_icd.json",
            )
    bundle = subprocess.check_output(
        [
            ROOT / "node_modules/.bin/esbuild",
            DIR / "ensayo.js",
            "--bundle",
            "--format=iife",
        ],
        cwd=ROOT,
        text=True,
    )
    runs = 1 if opt.sonda else opt.veces
    start = datetime.now(UTC).isoformat(timespec="seconds")
    with sync_playwright() as pw:
        rows = [run_once(pw, opt, flags, env, bundle, i) for i in range(runs)]
    result = {
        "utc": start,
        "runs": runs,
        "flags": flags,
        "env": env,
        "tile": TILE,
        "timesMs": ["min", "p50", "max"],
        **summarize(rows),
    }
    text = json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if opt.salida:
        opt.salida.write_text(text)
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
