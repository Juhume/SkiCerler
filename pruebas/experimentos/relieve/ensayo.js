import { unzlibSync } from 'fflate';
import { inflate, localWorker } from '../../../fuentes/codec.js';
import { calcular, crearLectores, lado, nativo, puntos } from './lectores.js';

const ahora = () => performance.now();
const redondear = (x) => +x.toFixed(4);
const lotes = 5;

function resumen(serie) {
  const sorted = serie.slice().sort((a, b) => a - b);
  const mid = (sorted.length - 1) / 2;
  return {
    p50: redondear((sorted[Math.floor(mid)] + sorted[Math.ceil(mid)]) / 2),
    p95: redondear(sorted[Math.ceil(sorted.length * 0.95) - 1]),
    serie: serie.map(redondear),
  };
}

function mapear(obj, fn) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v)]));
}

function iguales(x, y) {
  if (x.constructor !== y.constructor || x.length !== y.length) throw Error('Tamaño o tipo incorrecto');
  for (let i = 0; i < x.length; i++) {
    if (x[i] !== y[i]) throw Error('Diferencia en ' + i + ': ' + x[i] + ' frente a ' + y[i]);
  }
}

async function descargar(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw Error(response.statusText);
  return new Uint8Array(await response.arrayBuffer());
}

async function iniciar(veces) {
  const modulos = {};
  const medidas = {};
  for (const nombre of ['escalar', 'simd']) {
    const ms = { descarga: [], descargaBr: [], compilar: [], instanciar: [] };
    const url = '/' + nombre + '.wasm';
    let memoria;
    for (let i = 0; i < veces; i++) {
      let t = ahora();
      const bin = await descargar(url);
      ms.descarga.push(ahora() - t);
      t = ahora();
      const br = await descargar(url + '.br');
      ms.descargaBr.push(ahora() - t);
      iguales(bin, br);
      t = ahora();
      const modulo = await WebAssembly.compile(bin);
      ms.compilar.push(ahora() - t);
      t = ahora();
      const instancia = new WebAssembly.Instance(modulo);
      ms.instanciar.push(ahora() - t);
      memoria = instancia.exports.memory.buffer.byteLength;
      modulos[nombre] = modulo;
    }
    medidas[nombre] = { memoriaLinealBytes: memoria, ...mapear(ms, resumen) };
  }
  return { modulos, medidas };
}

// Un único mensaje en vuelo, igual para todas las variantes. Se pasa el
// mismo texto que recibe Decoder.decode y se mide hasta recibir el Float32Array.
async function abrirWorker(modulos) {
  const codigo = await (await fetch('/trabajador.js')).text();
  const t = ahora();
  const worker = localWorker(codigo);
  if (!worker) throw Error('Falta el worker');
  let id = 0;
  let bloqueo;
  function enviar(datos) {
    return new Promise((resolve, reject) => {
      worker.onerror = (e) => reject(Error(e.message));
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Error(data.error));
        else if (data.listo || data.id === datos.id) resolve(data.h);
        else reject(Error('Respuesta de otro lote'));
      };
      const comienzo = ahora();
      worker.postMessage(datos);
      bloqueo = ahora() - comienzo;
    });
  }
  await enviar({ modulos });
  return {
    inicio: redondear(ahora() - t),
    leer: (modo, args) => enviar({ modo, args, id: ++id }),
    bloqueo: () => bloqueo,
    cerrar: () => worker.terminate(),
  };
}

async function ensayar(capa, motores, worker, veces) {
  const { step, extent, base, scale, h } = capa;
  if ((2 * extent) / step + 1 !== lado || ![8, 16, 32].includes(scale) || ![0, 1024].includes(base))
    throw Error('Esta prueba requiere las tres rejillas de niveles.json');
  const args = [h, lado, base, scale];
  const packed = Uint8Array.fromBase64(h);
  const raw = unzlibSync(packed);
  const ref = inflate(...args);
  const bits = new Uint32Array(ref.buffer);
  let comparaciones = 0;
  const validar = (x) => {
    if (!(x instanceof Float32Array)) throw Error('Se esperaban cotas Float32');
    iguales(new Uint32Array(x.buffer, x.byteOffset, x.length), bits);
    comparaciones++;
  };
  const tiempos = {};

  // Rotar el primero en cada vuelta. Una vuelta de calentamiento completa,
  // con las mismas comprobaciones, queda fuera de las series.
  async function medir(grupo, pruebas) {
    const nombres = Object.keys(pruebas);
    const ms = (tiempos[grupo] = mapear(pruebas, () => []));
    if (grupo === 'worker') tiempos.postMessage = mapear(pruebas, () => []);
    for (let i = 0; i <= veces; i++) {
      for (let j = 0; j < nombres.length; j++) {
        const nombre = nombres[(j + i) % nombres.length];
        const [fn, comprobar = validar, repeticiones = 1] = pruebas[nombre];
        const t = ahora();
        let salida;
        for (let k = 0; k < repeticiones; k++) salida = fn();
        if (salida instanceof Promise) salida = await salida;
        const dt = (ahora() - t) / repeticiones;
        comprobar(salida);
        if (!i) continue;
        ms[nombre].push(dt);
        if (grupo === 'worker') tiempos.postMessage[nombre].push(worker.bloqueo());
      }
    }
  }

  const js = new Float32Array(puntos);
  const last = new Uint16Array(lado);
  const { lectores, escalar, simd } = motores;
  for (const motor of [escalar, simd]) motor.canales.set(raw);
  const loteWasm = (motor) => [
    () => {
      motor.reconstruir(base, scale);
      return motor.cotas;
    },
    validar,
    lotes,
  ];
  await medir('calculo', {
    js: [() => calcular(raw, base, scale, last, js), validar, lotes],
    escalar: loteWasm(escalar),
    simd: loteWasm(simd),
  });

  const reserva = new Uint8Array(raw.length + 1);
  const canal = simd.canales.subarray(0, raw.length);
  const validarCanales = (x) => iguales(x, raw);
  await medir('fases', {
    base64: [() => Uint8Array.fromBase64(h), (x) => iguales(x, packed)],
    fflate: [() => unzlibSync(packed), validarCanales],
    fflateReserva: [() => unzlibSync(packed, { out: reserva }), validarCanales],
    deflateNativo: [() => nativo(packed, reserva), validarCanales],
    copiarEntrada: [
      () => {
        canal.set(raw);
        return canal;
      },
      validarCanales,
    ],
    copiarSalida: [() => simd.cotas.slice()],
  });
  const modos = Object.keys(lectores);
  await medir(
    'local',
    mapear(lectores, (fn) => [() => fn(args)])
  );
  await medir(
    'worker',
    Object.fromEntries([...modos, 'actualCopia'].map((modo) => [modo, [() => worker.leer(modo, args)]]))
  );
  const info = {
    paso: step,
    base,
    escala: scale,
    bytesZlib: packed.byteLength,
    comparacionesCompletas: comparaciones,
    diferencias: 0,
    p50Ms: mapear(tiempos, (grupo) => mapear(grupo, (serie) => resumen(serie).p50)),
  };
  return { tiempos, info };
}

window.ejecutar = async (veces) => {
  const capas = await (await fetch('/niveles.json')).json();
  if (capas.length !== 3 || !crossOriginIsolated) throw Error('Entorno de prueba imprevisto');
  const { modulos, medidas } = await iniciar(veces);
  const motores = crearLectores(modulos);
  const worker = await abrirWorker(modulos);
  const detalles = [];
  let acumulado;
  try {
    for (const capa of capas) {
      console.log('Midiendo la capa de ' + capa.step + ' m');
      const { tiempos, info } = await ensayar(capa, motores, worker, veces);
      detalles.push(info);
      if (!acumulado) acumulado = tiempos;
      else {
        for (const [grupo, modos] of Object.entries(tiempos)) {
          for (const [modo, serie] of Object.entries(modos))
            serie.forEach((v, i) => {
              acumulado[grupo][modo][i] += v;
            });
        }
      }
    }
  } finally {
    worker.cerrar();
  }
  return {
    veces,
    lotesPorMuestraDeCalculo: lotes,
    lado,
    puntosPorCapa: puntos,
    puntosTotales: puntos * capas.length,
    inicioWasmMs: medidas,
    inicioWorkerDePruebaMs: worker.inicio,
    capas: detalles,
    tresCapasMs: mapear(acumulado, (grupo) => mapear(grupo, resumen)),
  };
};
