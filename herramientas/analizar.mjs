import { parseArgs } from 'node:util';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { metrics, session } from './sesion.mjs';
import { guidance, number, time, trace } from '../fuentes/lectura.js';
import { viewer } from './visor.mjs';

const usage = `node herramientas/analizar.mjs [opciones] sesion.json [otra.json …]
  --html salida.html      Visor portátil con los informes
  --traza traza.json      Traza de una sola sesión
  --json                  Resumen procesable
  --exigir                Fallar si la partida no llegó a estar lista o hay avisos activos
  --arranque-ms N         Tiempo máximo hasta poder jugar
  --intervalo-ms N        P95 máximo entre dibujos
  --control-ms N          P95 máximo desde la entrada hasta el dibujo
  --fps-min N             Cadencia mínima
  --mb N                  Transferencia máxima en MB decimales
  --base sesion.json      Comparar el rendimiento con esta referencia
  --margen N              Regresión porcentual permitida con --base (10 por defecto)`;

const fields = [
  ['ready', 'arranque-ms', 'arranque (ms)'],
  ['fps', 'fps-min', 'FPS'],
  ['p95', 'intervalo-ms', 'intervalo P95 (ms)'],
  ['input', 'control-ms', 'control P95 (ms)'],
  ['bytes', 'mb', 'transferencia (bytes)'],
];
const cached = (name) => readFile(new URL('../.cache/observabilidad/' + name, import.meta.url));
let sourceMap;
async function locate(r) {
  const issues = [...r.active, ...r.incidents].filter((e) => e.data?.line && e.data.column);
  if (!issues.length) return;
  try {
    const meta = JSON.parse(await cached(r.edition + '.json'));
    if (meta.build !== r.build) return;
    if (!sourceMap) {
      const file = await cached('juego.js.map');
      sourceMap = {
        map: new SourceMap(JSON.parse(file)),
        id: createHash('sha256').update(file).digest('hex').slice(0, 16),
      };
    }
    if (sourceMap.id !== meta.mapId) return;
    for (const e of issues) {
      const { line, column } = e.data;
      if (!Number.isSafeInteger(line) || line <= meta.offset || !Number.isSafeInteger(column) || column < 1)
        continue;
      const frame = sourceMap.map.findEntry(line - meta.offset - 1, column - 1);
      if (frame.originalSource && frame.generatedLine === line - meta.offset - 1)
        e.source = [frame.originalSource, frame.originalLine + 1, frame.originalColumn + 1].join(':');
    }
  } catch {
    // Se puede leer un informe en otra máquina sin los mapas de compilación.
  }
}
async function load(path) {
  const size = (await stat(path)).size;
  if (size > 16 * 1024 * 1024) throw Error('Informe de más de 16 MiB.');
  const file = await readFile(path, 'utf8');
  let value;
  try {
    value = JSON.parse(file);
  } catch {
    throw Error('El archivo no contiene un JSON válido.');
  }
  const r = session(value);
  await locate(r);
  return r;
}

export function evaluate(r, options, baseline) {
  const values = metrics(r);
  const violations = [];
  if (options.exigir && values.ready == null) violations.push('Arranque incompleto');
  if (options.exigir && values.active) violations.push('Avisos activos · ' + values.active);
  if (baseline && baseline.phase !== values.phase)
    violations.push('Fases diferentes en la referencia y en esta sesión');
  for (const [field, option, title] of fields) {
    const value = values[field];
    const minimum = field === 'fps';
    const test = (limit, label) => {
      if (!Number.isFinite(value)) violations.push(title + ' · sin muestras');
      else if (minimum ? value < limit : value > limit)
        violations.push(title + ' · ' + number(value) + (minimum ? ' < ' : ' > ') + number(limit) + label);
    };
    if (options[option] != null) test(Number(options[option]) * (field === 'bytes' ? 1000000 : 1), '');
    if (Number.isFinite(baseline?.[field])) {
      const fraction = Number(options.margen ?? 10) / 100;
      test(baseline[field] * (1 + (minimum ? -fraction : fraction)), ' frente a la referencia');
    }
  }
  const history = new Map([...r.incidents, ...r.active].map((e) => [e.seq, e]));
  const issues = [...history.values()].map(({ code, ms, count, resolved, data, source }) => ({
    code,
    ms,
    count,
    resolved,
    data,
    source,
  }));
  return {
    build: r.build,
    session: r.session,
    version: r.version,
    status: r.status,
    values,
    issues,
    violations,
  };
}

async function main() {
  const options = Object.fromEntries(
    [...fields.map(([, k]) => k), 'html', 'traza', 'base', 'margen'].map((key) => [key, { type: 'string' }])
  );
  for (const key of ['exigir', 'json', 'ayuda']) options[key] = { type: 'boolean' };
  const { values, positionals } = parseArgs({ options, allowPositionals: true });
  if (values.ayuda) return console.log(usage);
  if (!positionals.length || positionals.length + Number(!!values.base) > 12) throw Error(usage);
  if (values.traza && positionals.length !== 1) throw Error('Elige una sola sesión para --traza.');
  if (values.margen != null && !values.base) throw Error('Usa --margen junto con --base.');
  for (const key of [...fields.map(([, k]) => k), 'margen']) {
    const v = values[key];
    if (v !== undefined && (!v.trim() || !Number.isFinite(+v) || +v < 0 || (key === 'margen' && +v > 100)))
      throw Error('Valor de --' + key + ' fuera de rango.');
  }
  const inputs = new Set([...positionals, values.base].filter(Boolean).map((p) => resolve(p)));
  for (const path of [values.traza, values.html].filter(Boolean)) {
    if (inputs.has(resolve(path))) throw Error('Cada salida necesita un archivo independiente.');
    inputs.add(resolve(path));
  }
  const reports = await Promise.all(positionals.map(load));
  const baseline = values.base && (await load(values.base));
  const results = reports.map((r) => evaluate(r, values, baseline && metrics(baseline)));
  if (values.traza) await writeFile(values.traza, JSON.stringify(trace(reports[0])));
  if (values.html) await writeFile(values.html, await viewer(baseline ? [baseline, ...reports] : reports));
  if (values.json) console.log(JSON.stringify(results, null, 2));
  else
    for (const r of results) {
      const m = r.values;
      console.log('Cerler ' + r.version + ' · ' + r.build + ' · ' + r.session + ' · ' + r.status);
      console.log(fields.map(([k, , label]) => label + ' ' + number(m[k])).join('  /  '));
      for (const e of r.issues)
        console.log(
          '  ' +
            [
              time(e.ms),
              guidance(e.code)[0],
              e.data?.resource,
              e.data?.status,
              e.source,
              e.resolved != null ? 'recuperado' : '×' + e.count,
            ]
              .filter(Boolean)
              .join(' · ')
        );
      for (const warning of r.violations) console.log('  ! ' + warning);
    }
  if (results.some((r) => r.violations.length)) process.exitCode = 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 2;
  });
}
