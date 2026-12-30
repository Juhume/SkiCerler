"""Muestreo opcional del equipo de pruebas en Linux. No cambia la configuración."""

import csv
import subprocess
import threading
import time
from contextlib import ExitStack, contextmanager
from pathlib import Path


def read(path):
    try:
        return path.read_text().strip()
    except OSError:
        return ""


def cpu_samples(folder, stop):
    sensors = list(
        Path("/sys/devices/system/cpu").glob("cpu[0-9]*/cpufreq/scaling_cur_freq")
    )
    pressure = Path("/proc/pressure/cpu")
    supplies = Path("/sys/class/power_supply")
    ac = [p for p in supplies.glob("*/online") if read(p.parent / "type") == "Mains"]
    batteries = [
        p for p in supplies.glob("*/capacity") if read(p.parent / "type") == "Battery"
    ]
    with (folder / "cpu.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(
            ["time", "mhz_max", "cpu_pressure10", "ac", "battery_pct", "status"]
        )
        while not stop.is_set():
            clocks = []
            for path in sensors:
                try:
                    clocks.append(int(path.read_text()))
                except (OSError, ValueError):
                    # El sistema puede dejar un núcleo sin servicio.
                    continue
            try:
                fields = pressure.read_text().splitlines()[0].split()[1:]
                waiting = dict(field.split("=") for field in fields).get("avg10", "")
            except (OSError, ValueError, IndexError):
                waiting = ""
            if clocks:
                connected = [read(p) for p in ac]
                charge = read(batteries[0]) if batteries else ""
                status = read(batteries[0].parent / "status") if batteries else ""
                writer.writerow(
                    [
                        round(time.time(), 3),
                        round(max(clocks) / 1000),
                        waiting,
                        max(connected, default=""),
                        charge,
                        status,
                    ]
                )
                stream.flush()
            stop.wait(1.05)


@contextmanager
def capture(folder, nvidia):
    """Escribir las frecuencias junto a los JSON durante todo el ensayo."""
    if folder is None:
        yield
        return
    folder.mkdir(exist_ok=True, parents=True)
    if not any(
        Path("/sys/devices/system/cpu").glob("cpu[0-9]*/cpufreq/scaling_cur_freq")
    ):
        raise RuntimeError("No hay sensores de frecuencia de CPU accesibles en sysfs")
    with ExitStack() as stack:
        if nvidia:
            log = stack.enter_context((folder / "gpu.csv").open("w"))
            monitor = stack.enter_context(
                subprocess.Popen(
                    [
                        "nvidia-smi",
                        "--id=0",
                        (
                            "--query-gpu=timestamp,pstate,clocks.gr,clocks.mem,temperature.gpu,"
                            "utilization.gpu,power.limit,power.draw,clocks_event_reasons.sw_thermal_slowdown"
                        ),
                        "--format=csv",
                        "--loop-ms=1100",
                    ],
                    stdout=log,
                )
            )
            stack.callback(monitor.terminate)
        stop = threading.Event()
        sampler = threading.Thread(target=cpu_samples, args=(folder, stop), daemon=True)
        sampler.start()
        stack.callback(sampler.join)
        stack.callback(stop.set)
        yield
        if nvidia and monitor.poll() is not None:
            raise RuntimeError(
                "El registro de nvidia-smi se interrumpió durante la prueba"
            )
