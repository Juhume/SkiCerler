// Se carga únicamente bajo petición. El piloto de Playwright instala este
// mismo observador en las versiones anteriores, sin alterar sus fuentes.
(() => {
  if (window.cerlerProbe) return;
  const now = () => performance.now();
  const round = (n) => Math.round(n * 100) / 100;
  const tasks = [];
  const memory = [];
  const changes = [];
  const marks = {};
  const shaders = { compile: 0, link: 0, cpuMs: 0 };
  const phases = {};
  const bins = [];
  let inputCount = 0;
  let pulse;
  let active,
    longTasks,
    reading,
    current,
    previous,
    sent,
    budget,
    lastSample = -Infinity;
  let app, renderer, gpu, gl, ext;
  const queries = [];
  const states = new WeakMap();
  const probes = new WeakSet();
  const supported = window.PerformanceObserver?.supportedEntryTypes?.includes('longtask');
  if (supported) {
    longTasks = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) tasks.push([round(e.startTime), round(e.duration)]);
    });
    longTasks.observe({ type: 'longtask', buffered: true });
  }
  performance.setResourceTimingBufferSize?.(1500);
  // Tiempo del envío de compilaciones. La ejecución asíncrona del driver
  // puede continuar después de volver a JavaScript.
  if (window.WebGL2RenderingContext) {
    for (const name of ['compileShader', 'linkProgram']) {
      const proto = WebGL2RenderingContext.prototype;
      const original = proto[name];
      proto[name] = function (object) {
        const start = now();
        const value = original.call(this, object);
        shaders[name === 'linkProgram' ? 'link' : 'compile']++;
        shaders.cpuMs += now() - start;
        return value;
      };
    }
  }
  const metrics = [
    'interval',
    'submission',
    'cpu',
    'simulation',
    'preparation',
    'render',
    'gpu',
    'calls',
    'triangles',
  ];
  // Exacto hasta 16 384 muestras por serie. A partir de ahí el conjunto
  // uniforme conserva el coste acotado y no se sincroniza con los ciclos
  // de las sombras. Duración, retrasos y máximos siempre son exactos.
  class Samples {
    constructor() {
      this.data = [];
      this.count = this.sum = 0;
      this.max = -Infinity;
      this.seed = 27011;
    }
    push(value) {
      this.sum += value;
      this.max = Math.max(this.max, value);
      this.count++;
      if (this.data.length < 16384) this.data.push(value);
      else {
        this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
        const index = Math.floor((this.seed / 4294967296) * this.count);
        if (index < this.data.length) this.data[index] = value;
      }
    }
  }
  const stepLatency = new Samples(),
    submitLatency = new Samples();
  function group(key) {
    const row = { key, draws: 0, start: null, end: null, late: 0, over50: 0 };
    for (const k of metrics) row[k] = new Samples();
    return row;
  }
  function stats(list) {
    if (!list.count) return null;
    const values = [...list.data].sort((a, b) => a - b);
    const at = (p) => round(values[Math.ceil(values.length * p) - 1]);
    return {
      n: list.count,
      sample: values.length,
      p50: at(0.5),
      p95: at(0.95),
      p99: at(0.99),
      max: round(list.max),
    };
  }
  function summarize(row) {
    const elapsed = row.interval.sum;
    const result = {
      key: row.key,
      draws: row.draws,
      start: row.start,
      end: row.end,
      measuredSeconds: round(elapsed / 1000),
      fps: elapsed ? round((1000 * row.interval.count) / elapsed) : null,
      late: row.late,
      over50: row.over50,
    };
    for (const k of metrics) result[k] = stats(row[k]);
    return result;
  }
  function phase() {
    if (app.journey.active) {
      const j = app.journey;
      return j.paused || j.pending ? 'pausa' : j.run ? 'travesia' : 'remonte';
    }
    if (app.replay?.active) return app.replay.paused ? 'pausa' : 'repetición';
    if (app.view !== 'race') return app.view;
    if (app.dialog.opened || app.photo.active) return 'pausa';
    return app.count > 0 ? 'cuenta' : 'pista';
  }
  function heap(t) {
    const { memory: mem } = gpu?.info ?? {};
    memory.push({
      ms: round(t),
      heap: performance.memory?.usedJSHeapSize ?? null,
      textures: mem?.textures,
      geometries: mem?.geometries,
      programs: gpu?.info.programs?.length,
      tiles: app.dem.tiles.size,
      blocks: renderer.stats?.cached,
    });
    lastSample = t;
  }
  function collect() {
    if (!queries.length || app.contextLost) return;
    if (!gl.getQueryParameter(queries[0].query, gl.QUERY_RESULT_AVAILABLE)) return;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for (const { query } of queries) gl.deleteQuery(query);
      queries.length = 0;
      return;
    }
    const { query, row, bin } = queries.shift();
    const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
    if (ms > 0) {
      row.gpu.push(ms);
      bin.gpu.push(ms);
    }
    gl.deleteQuery(query);
  }
  function probeRun(run) {
    if (!run || probes.has(run)) return;
    probes.add(run);
    const original = run.step;
    run.step = function (input) {
      const entry = states.get(app.input.held);
      const value = original.call(this, input);
      if (
        entry &&
        entry.step === undefined &&
        (input?.steer || input?.brake || input?.tuck || input?.jump)
      ) {
        entry.step = round(now() - entry.at);
        entry.tick = this.ticks;
        if (
          (input.tuck && this.tuck) ||
          (input.brake && this.brake) ||
          (input.steer && this.steer) ||
          (input.jump && this.charge)
        )
          current = entry;
      }
      return value;
    };
  }
  function attach(a, options = {}) {
    if (app) return;
    app = a;
    renderer = a.render;
    gpu = renderer.gpu;
    gl = gpu?.getContext();
    if (gpu) {
      gpu.info.autoReset = false;
      const reset = () => {
        queries.length = 0;
        ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      };
      reset();
      renderer.canvas.addEventListener('webglcontextrestored', reset);
    }
    marks.ready = round(now());
    heap(marks.ready);
    const capture = a.input.capture;
    a.input.capture = function (event, cancel) {
      const count = this.events.length;
      capture.call(this, event, cancel);
      if (this.events.length === count) return;
      const { time, state } = this.events.at(-1);
      if (!state.steer && !state.brake && !state.tuck && !state.jump) return;
      const entry = { at: round(time), type: event.type, countdown: a.count > 0 && !a.journey.active };
      states.set(state, entry);
      inputCount++;
    };
    function time(obj, key, metric) {
      const original = obj[key];
      obj[key] = function (...args) {
        if (!reading) return original.apply(this, args);
        const t = now();
        const value = original.apply(this, args);
        reading[metric] += now() - t;
        return value;
      };
    }
    time(a.input, 'advance', 'simulation');
    time(a.resort, 'prepare', 'preparation');
    const render = renderer.render;
    let draws = 0;
    renderer.render = function (...args) {
      if (!reading) return render.apply(this, args);
      const q = ext && ++draws % 13 === 1 && queries.length < 4 && !a.contextLost ? gl.createQuery() : null;
      if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const t = now();
      const ret = render.apply(this, args);
      sent = now();
      reading.render += sent - t;
      if (q) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        queries.push({ query: q, row: active, bin: reading.bin });
      }
      return ret;
    };
    const tick = a.tick;
    let lastSize, lastPulse, lastMinute;
    pulse = new Samples();
    const sample = { simulation: 0, preparation: 0, render: 0, bin: null };
    a.tick = function (stamp, animate) {
      if (a.contextLost || document.hidden) {
        previous = lastPulse = null;
        return tick.call(a, stamp, animate);
      }
      const key = phase();
      if (lastPulse && stamp > lastPulse) pulse.push(stamp - lastPulse);
      lastPulse = stamp;
      probeRun(a.journey.active ? a.journey.run : a.run);
      if (key === 'pista' || key === 'cuenta') marks.race ??= round(now());
      active = phases[key] ??= group(key);
      const minute = Math.floor(now() / 60000);
      const bin = (bins[minute] ??= group(minute));
      if (ext && queries.length) collect();
      if (lastMinute !== minute) {
        lastMinute = minute;
        // Dejar dos minutos de margen para recoger consultas GPU pendientes.
        const old = minute - 2;
        if (bins[old]) {
          const seal = () => {
            bins[old] = summarize(bins[old]);
          };
          if (window.requestIdleCallback) requestIdleCallback(seal);
          else setTimeout(seal, 0);
        }
      }
      gpu?.info.reset();
      sent = 0;
      sample.simulation = sample.preparation = sample.render = 0;
      sample.bin = bin;
      reading = sample;
      const start = now();
      const value = tick.call(a, stamp, animate);
      const cpu = now() - start;
      reading = null;
      if (!sent) return value;
      if (current) {
        current.sent = round(sent - current.at);
        if (!current.countdown) {
          stepLatency.push(current.step);
          submitLatency.push(current.sent);
        }
        if (!marks.control) {
          marks.control = round(sent);
          marks.input = current.at;
          marks.step = round(current.at + current.step);
        }
        current = null;
      }
      if (a.view === 'race' && a.run?.clock > 0) marks.moving ??= round(sent);
      if (a.full) marks.full ??= round(sent);
      if (a.dem.detailed) marks.core ??= round(sent);
      budget = options.target || (a.pacer?.active && a.pacer.target) || renderer.budget?.target || 60;
      const { width, height } = renderer.canvas;
      const size = [width, height, renderer.quality, renderer.slow, renderer.budget?.level, budget].join(
        '/'
      );
      if (lastSize !== size) {
        changes.push({
          ms: round(sent),
          key,
          width,
          height,
          quality: renderer.quality,
          slow: renderer.slow,
          level: renderer.budget?.level,
          target: budget,
        });
        lastSize = size;
      }
      for (const row of [active, bin]) {
        row.start ??= round(sent);
        row.end = round(sent);
        row.draws++;
        if (previous?.key === key && stamp > previous.stamp && key !== 'pausa') {
          const gap = stamp - previous.stamp;
          row.interval.push(gap);
          row.submission.push(sent - previous.sent);
          if (gap > 1000 / budget + 0.5) row.late++;
          if (gap > 50.5) row.over50++;
        }
        row.cpu.push(cpu);
        row.simulation.push(sample.simulation);
        row.preparation.push(sample.preparation);
        row.render.push(sample.render);
        if (gpu) {
          row.calls.push(gpu.info.render.calls);
          row.triangles.push(gpu.info.render.triangles);
        }
      }
      if (sent - lastSample > 5000) heap(sent);
      previous = { stamp, sent, key };
      return value;
    };
    document.addEventListener('visibilitychange', () => {
      previous = lastPulse = null;
    });
  }
  function report(includeObservation = true) {
    const t = now();
    if (t - lastSample > 750) heap(t);
    const resources = [
      ...performance.getEntriesByType('navigation'),
      ...performance.getEntriesByType('resource'),
    ]
      .filter((e) => e.name.startsWith(location.origin + '/'))
      .map((e) => ({
        name: new URL(e.name).pathname,
        end: round(e.responseEnd),
        start: round(e.startTime),
        encoded: e.encodedBodySize,
        transfer: e.transferSize,
        decoded: e.decodedBodySize,
      }));
    const sum = (ms) => resources.filter((e) => e.end <= ms).reduce((s, e) => s + e.transfer, 0);
    const run = app.run ?? app.journey.run;
    return {
      version: 1,
      observation: includeObservation ? window.cerlerObserva?.snapshot() : undefined,
      browser: navigator.userAgent,
      gpu: app.gpuName,
      renderer: renderer.mode,
      dpr: devicePixelRatio,
      viewport: [app.w, app.h],
      quality: app.quality,
      scene: app.course.def.name,
      elapsed: round(t),
      marks,
      changes,
      shaders: { ...shaders, cpuMs: round(shaders.cpuMs) },
      memory,
      longTasks: supported ? tasks : null,
      raf: stats(pulse),
      phases: Object.values(phases).map(summarize),
      minutes: bins.filter(Boolean).map((b) => (b.interval instanceof Samples ? summarize(b) : b)),
      bytes: {
        ready: sum(marks.ready),
        control: marks.control ? sum(marks.control) : null,
        minute: t >= 60000 ? sum(60000) : null,
        total: sum(t),
      },
      resources,
      inputs: { received: inputCount, step: stats(stepLatency), sent: stats(submitLatency) },
      result: run && {
        clock: run.clock,
        meters: run.d,
        ticks: run.ticks,
        passed: run.pass,
        recovered: run.recovered,
        completed: run.completed,
      },
    };
  }
  window.cerlerProbe = {
    attach,
    report,
    marks,
    fps: () => {
      const row = active?.interval;
      if (!row?.count || active.key === 'pausa') return null;
      return (1000 * row.count) / row.sum;
    },
  };
})();
