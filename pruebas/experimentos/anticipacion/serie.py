"""Serie Linux de anticipación. Solo lectura de sysfs y procfs."""

import csv
import subprocess
import time
from pathlib import Path


base = Path(__file__).resolve().parent
fuentes = Path("/sys/class/power_supply")
relojes = Path("/sys/devices/system/cpu/cpufreq")
sensores = {
    int(d.name[6:]): d / "scaling_cur_freq"
    for d in relojes.glob("policy[0-9]*")
}
red = next(d for d in fuentes.iterdir() if (d / "type").read_text().strip() == "Mains")
bat = next(d for d in fuentes.iterdir() if (d / "type").read_text().strip() == "Battery")


def leer(p):
    try:
        return p.read_text().strip()
    except OSError:
        return ""


def registro(pid):
    # Campo 39 de stat, último procesador del hilo principal al consultar.
    stat = leer(Path(f"/proc/{pid}/stat")).rsplit(")", 1)[-1].split()
    if len(stat) < 37:
        return None
    cpu = int(stat[36])
    inicio = time.time_ns() // 1_000_000
    mhz = {}
    for indice, sensor in sensores.items():
        valor = leer(sensor)
        if valor.isdecimal():
            mhz[indice] = round(int(valor) / 1000)
    return [
        inicio, stat[16], cpu, mhz.get(cpu), max(mhz.values(), default=None),
        leer(red / "online"), leer(bat / "status"), leer(bat / "capacity"),
    ]


def medir():
    cmd = [
        "nice", "-n", "18", "node", str(base / "medir.mjs"),
        "--completa", "--salida", str(base / "resultados.json"),
    ]
    with (base / "estado.csv").open("w", newline="") as out:
        tabla = csv.writer(out, lineterminator="\n")
        tabla.writerow([
            "unix_ms", "nice", "cpu", "mhz_hilo", "mhz_max", red.name,
            f"{bat.name}_estado", f"{bat.name}_porcentaje",
        ])
        with subprocess.Popen(cmd) as tarea:
            while tarea.poll() is None:
                fila = registro(tarea.pid)
                if fila:
                    tabla.writerow(fila)
                    out.flush()
                try:
                    tarea.wait(timeout=0.2)
                except subprocess.TimeoutExpired:
                    pass
            if tarea.returncode:
                raise subprocess.CalledProcessError(tarea.returncode, cmd)


if __name__ == "__main__":
    medir()
