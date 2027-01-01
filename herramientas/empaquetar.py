"""Empaqueta solo el juego, la malla, los datos procesados y el código editable."""

import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "Cerler-Web.zip"


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def assets():
    fixed = [
        "index.html",
        "Cerler-ligero.html",
        "Travesia-Cerler.html",
        "datos/altura.mp3",
        "terreno/altura.mp3",
        "Jugar-con-NVIDIA.sh",
        "README.md",
        "RENDIMIENTO_MOVIL.md",
        "OBSERVABILIDAD.md",
        "Observatorio-Cerler.html",
        "CLAUDE.md",
        "AVANCE.md",
        "EXPERIENCIA.md",
        "VERSIONES.md",
        "LICENCIAS.txt",
        "LEEME.md",
        "DISENO.md",
        "TRAVESIA.md",
        "UX.md",
        "DECISIONES.md",
        "REFERENCIAS_EQUIPO.md",
        "PISTAS.md",
        "Cuaderno-Cerler.html",
        "Mediciones-Cerler.html",
        "Velocidad-Cerler.html",
        "datos/Marmotas_antes.png",
        "datos/Marmotas_ahora.png",
        "docs/cerler-perdiz-blanca.jpg",
        "package.json",
        "package-lock.json",
        "requirements.txt",
        "herramientas/modelado/requirements.txt",
        ".prettierrc",
        ".gitignore",
        ".gitattributes",
        "modelos/Cerler-terreno.glb",
        "modelos/Cerler-telesillas.blend",
        "modelos/Cerler-terminales.blend",
        "modelos/Cerler-accesos.blend",
        "modelos/Cerler-nieve.blend",
        "modelos/Cerler-pinar.blend",
        "datos/Alturas_copas_CHMv2.tif",
    ]
    if (ROOT / "Pendientes-Cerler.html").is_file():
        fixed.append("Pendientes-Cerler.html")
    sources = [
        f.relative_to(ROOT).as_posix()
        for folder in ("fuentes", "pruebas", "herramientas")
        for f in (ROOT / folder).rglob("*")
        if f.is_file()
        and (f.suffix in {".js", ".css", ".glsl", ".html", ".py", ".mjs", ".sh", ".c"}
             or (f.is_relative_to(ROOT / "pruebas/experimentos")
                 and f.suffix in {".md", ".rs", ".csv", ".json"}))
    ]
    processed = [
        f.relative_to(ROOT).as_posix()
        for f in (ROOT / "datos").iterdir()
        if f.is_file()
        and f.suffix in {".json", ".geojson", ".csv", ".webp", ".wasm", ".npz"}
    ]
    scripts = ["terreno/base.js", "terreno/jornada.js"] + [
        f"terreno/{i}_{j}.js" for j in range(-7, 7) for i in range(-8, 8)
    ]
    assert len(scripts) == 226
    return sorted([*fixed, *sources, *processed, *scripts])


def main():
    files = assets()
    assert len(files) == len(set(files))
    checks = {name: sha(ROOT / name) for name in files}
    sums = "".join(f"{digest}  {name}\n" for name, digest in checks.items())
    (ROOT / "SHA256SUMS.txt").write_text(sums, encoding="utf-8")
    temp = OUT.with_suffix(".zip.tmp")
    with ZipFile(temp, "w", compression=ZIP_DEFLATED, compresslevel=5) as z:
        for name in files:
            z.write(ROOT / name, name)
        z.writestr("SHA256SUMS.txt", sums)
    with ZipFile(temp) as z:
        assert set(z.namelist()) == {*files, "SHA256SUMS.txt"}
        assert z.read("SHA256SUMS.txt").decode() == sums
        for name, digest in checks.items():
            assert hashlib.sha256(z.read(name)).hexdigest() == digest, name
    temp.replace(OUT)
    (ROOT / "Cerler-Web.zip.sha256").write_text(f"{sha(OUT)}  {OUT.name}\n")
    print(
        f"{OUT.name} · {len(files) + 1} ficheros · {OUT.stat().st_size / 1048576:.2f} MiB · verificado"
    )


if __name__ == "__main__":
    main()
