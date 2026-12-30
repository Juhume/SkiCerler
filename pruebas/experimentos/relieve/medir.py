"""Compila el ensayo aislado y lo ejecuta en Chrome sin GPU ni servidor externo."""

import argparse
import hashlib
import importlib.metadata
import json
import os
import platform
import shutil
import subprocess
import threading
from contextlib import chdir
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

import brotli
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
FLAGS = [
    "--target=wasm32-unknown-unknown",
    "--edition=2021",
    "--crate-type=cdylib",
    "-Copt-level=3",
    "-Clto=fat",
    "-Cstrip=symbols",
    "-Cpanic=abort",
    "-Ccodegen-units=1",
]


def build(tmp):
    data = (ROOT / "datos/niveles.json").read_bytes()
    resources = {
        "/": (b'<!doctype html><script src="/ensayo.js"></script>', "text/html"),
        "/niveles.json": (data, "application/json"),
    }
    modules = {}
    for mode, sign in (("escalar", "-"), ("simd", "+")):
        path = tmp / f"{mode}.wasm"
        subprocess.run(
            [
                "rustc",
                *FLAGS,
                f"-Ctarget-feature={sign}simd128",
                HERE / "cotas.rs",
                "-o",
                path,
            ],
            check=True,
        )
        wasm = path.read_bytes()
        br = brotli.compress(wasm, quality=11)
        resources[f"/{mode}.wasm"] = (wasm, "application/wasm")
        resources[f"/{mode}.wasm.br"] = (br, "application/wasm")
        modules[mode] = {
            "bytes": len(wasm),
            "bytesBrotli11": len(br),
            "sha256": hashlib.sha256(wasm).hexdigest(),
        }
    for script in ("ensayo.js", "trabajador.js"):
        js = subprocess.check_output(
            [
                ROOT / "node_modules/.bin/esbuild",
                HERE / script,
                "--bundle",
                "--minify",
                "--format=iife",
                "--target=es2020",
            ]
        )
        resources[f"/{script}"] = (js, "text/javascript")
    return resources, modules


def handler(resources):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        # Evitar la espera del ACK entre las cabeceras y los módulos diminutos.
        disable_nagle_algorithm = True

        def log_message(self, *args):
            pass

        def do_GET(self):
            path = urlsplit(self.path).path
            if path not in resources:
                self.send_error(404)
                return
            body, mime = resources[path]
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
            if path.endswith(".br"):
                self.send_header("Content-Encoding", "br")
            self.end_headers()
            self.wfile.write(body)

    return Handler


def run(url, times):
    exe = (
        os.getenv("CERLER_BROWSER")
        or shutil.which("google-chrome")
        or shutil.which("chromium")
    )
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=exe,
            headless=True,
            args=["--disable-gpu", "--disable-webgl", "--disable-software-rasterizer"],
        )
        try:
            page = browser.new_page()
            page.on("console", lambda m: print(m.text) if m.type == "log" else None)
            page.goto(url)
            result = page.evaluate("n => ejecutar(n)", times)
            result["chrome"] = browser.version
            return result
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--veces", type=int, default=7)
    args = parser.parse_args()
    if args.veces < 3:
        parser.error("Se necesitan al menos tres repeticiones")
    with TemporaryDirectory(dir=HERE) as name, chdir(name):
        tmp = Path(name)
        # El socket Unix de Chromium admite una ruta corta.
        cwd = Path(f"/proc/{os.getpid()}/cwd")
        os.environ["TMPDIR"] = str(cwd) if cwd.exists() else name
        resources, modules = build(tmp)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler(resources)) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                result = run(f"http://127.0.0.1:{server.server_port}/", args.veces)
            finally:
                server.shutdown()

    cpu = platform.processor()
    if Path("/proc/cpuinfo").exists():
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                cpu = line.split(":", 1)[1].strip()
                break
    versions = {
        p: json.loads((ROOT / "node_modules" / p / "package.json").read_text())[
            "version"
        ]
        for p in ("fflate", "esbuild")
    }
    report = {
        "fechaUTC": datetime.now(UTC).isoformat(timespec="seconds"),
        "sistema": f"{platform.system()} {platform.machine()}",
        "cpu": cpu,
        "rustc": subprocess.check_output(["rustc", "--version"], text=True).strip(),
        "playwright": importlib.metadata.version("playwright"),
        "brotli": importlib.metadata.version("brotli"),
        **versions,
        "sha256Niveles": hashlib.sha256(resources["/niveles.json"][0]).hexdigest(),
        "modulos": modules,
        **result,
    }
    path = HERE / "resultados.json"
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(path)


if __name__ == "__main__":
    main()
