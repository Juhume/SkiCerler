// Se instala sólo en el perfil temporal de Playwright. No altera ni la cadencia,
// ni el reloj, ni las órdenes del piloto, ni los ajustes del juego.
() => {
  const a = window.cerler,
    frames = [],
    renders = a.render;
  const draw = renders.render,
    tick = a.tick;
  const changes = [];
  let observed, step;
  function observe(run) {
    observed = run;
    step = run.step;
    // Dos lecturas en los extremos de una imagen no indican en qué instante
    // cambió la velocidad de golpe. Tomar sólo tiempo y velocidades, sin leer
    // coordenadas del aterrizaje ni corregir el desplazamiento observado.
    run.step = function (input) {
      const start = this.clock,
        wasAir = this.airborne,
        speed = this.speed;
      const value = step.call(this, input);
      const f = this.flight;
      if (f && !this.completed) {
        const velocity = (t) => 3.6 * Math.hypot(f.forward + t * f.df, f.up + t * f.du);
        if (!wasAir) changes.push([start, 3.6 * speed, velocity(0)]);
        if (!this.airborne)
          changes.push([start + (this.clock - start) * f.until, velocity(f.until), 3.6 * this.speed]);
      }
      return value;
    };
  }
  function meanSpeed(p, r, average) {
    if (r.simulated <= p.simulated) return average;
    let t = p.simulated,
      v = p.expected,
      integral = 0;
    for (const [at, before, after] of changes) {
      if (at < p.simulated) continue;
      if (at > r.simulated) break;
      integral += (at - t) * (v + before) * 0.5;
      t = at;
      v = after;
    }
    return (integral + (r.simulated - t) * (v + r.expected) * 0.5) / (r.simulated - p.simulated);
  }
  let submitted = 0;
  const speed = document.querySelector('#velocity strong');
  renders.render = function (...args) {
    const value = draw.apply(this, args);
    submitted++;
    return value;
  };
  a.tick = function (now) {
    const begin = performance.now(),
      before = submitted;
    if (a.view === 'race' && a.run && !observed) observe(a.run);
    const value = tick.call(this, now);
    if (before !== submitted && a.view === 'race' && !document.hidden && !a.photo.active) {
      const canvas = renders.canvas;
      const pose = a.sports.run;
      frames.push({
        now,
        wall: begin,
        js: performance.now() - begin,
        d: a.run.d,
        clock: a.run.clock,
        indicated: Number(speed.textContent),
        expected: a.count > 0 ? 0 : 3.6 * pose.speed,
        x: pose.x,
        y: pose.y,
        z: pose.z,
        simulated: pose.clock,
        recoveries: a.run.recovered,
        width: canvas?.width,
        height: canvas?.height,
        tier: renders.slow,
        quality: renders.quality,
        air: pose.airborne,
        done: a.run.completed,
        trees: a.resort.stats.trees,
        blocks: renders.stats?.generated,
      });
    }
    return value;
  };
  const rounded = (x) => +x.toFixed(3);
  function profile(rows) {
    if (rows.length < 2) return null;
    const quantile = (values, q) => rounded(values[Math.ceil(values.length * q) - 1]);
    const deltas = rows.slice(1).map((row, i) => row.now - rows[i].now);
    const long = rows
      .slice(1)
      .map((r, i) => [deltas[i], r.d, rows[i].js, rows[i].blocks, rows[i].trees])
      .sort((a, b) => b[0] - a[0])
      .slice(0, 8)
      .map(([interval, d, js, blocks, trees]) => ({
        interval: rounded(interval),
        d: rounded(d),
        js: rounded(js),
        blocks,
        trees,
      }));
    deltas.sort((a, b) => a - b);
    const js = rows.map((r) => r.js).sort((a, b) => a - b);
    const errors = rows.map((r) => Math.abs(r.indicated - r.expected)).sort((a, b) => a - b);
    const motion = [],
      presentation = [],
      seconds = [],
      endpoints = [],
      periods = [],
      whole = [];
    let ms = 0,
      metres = 0,
      integral = 0,
      sampled = 0,
      onScreen = 0,
      images = 0,
      covered = 0,
      clockMs = 0,
      expectedDistance = 0;
    let path = 0;
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i],
        p = rows[i - 1];
      if (r.recoveries !== p.recoveries) {
        ms = metres = integral = sampled = onScreen = images = 0;
        continue;
      }
      const ds = Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z);
      path += ds;
      if (p.simulated > 0) {
        const average = (r.expected + p.expected) * 0.5;
        if (r.simulated > p.simulated)
          motion.push(Math.abs((3.6 * ds) / (r.simulated - p.simulated) - average));
        // El tiempo entre dos requestAnimationFrame lo pone el navegador.
        // La última imagen se detiene justo en meta, antes de agotar el
        // intervalo del monitor. No pertenece a un segundo en marcha.
        const dt = r.now - p.now;
        if (r.done || dt <= 0) continue;
        presentation.push(Math.abs((3600 * ds) / dt - average));
        ms += dt;
        images++;
        metres += ds;
        const physical = meanSpeed(p, r, average);
        integral += dt * physical;
        sampled += dt * average;
        onScreen += dt * (r.indicated + p.indicated) * 0.5;
        clockMs += dt;
        covered += ds;
        expectedDistance += (dt * physical) / 3600;
        if (ms >= 1000) {
          // Fin del intervalo (s), distancia recorrida (m), velocidad medida,
          // estimada por la física y leída en el HUD (km/h), imágenes/s.
          periods.push(
            [
              clockMs / 1000,
              covered,
              (3600 * metres) / ms,
              integral / ms,
              onScreen / ms,
              (1000 * images) / ms,
            ].map(rounded)
          );
          seconds.push(Math.abs(3600 * metres - integral) / ms);
          endpoints.push(Math.abs(3600 * metres - sampled) / ms);
          whole.push(Math.abs(3600 * metres - onScreen) / ms);
          ms = metres = integral = sampled = onScreen = images = 0;
        }
      }
    }
    motion.sort((a, b) => a - b);
    for (const list of [presentation, seconds, endpoints, whole]) list.sort((a, b) => a - b);
    const elapsed = rows.at(-1).wall - rows[0].wall;
    const settings = {};
    for (const f of rows) {
      const key = [f.width + 'x' + f.height, f.quality, f.tier].join('/');
      settings[key] = (settings[key] || 0) + 1;
    }
    return {
      frames: rows.length,
      elapsed: rounded(elapsed),
      fps: rounded((1000 * (rows.length - 1)) / elapsed),
      median: quantile(deltas, 0.5),
      p95: quantile(deltas, 0.95),
      p99: quantile(deltas, 0.99),
      max: rounded(deltas.at(-1)),
      over25: deltas.filter((x) => x > 25).length,
      over50: deltas.filter((x) => x > 50).length,
      js50: quantile(js, 0.5),
      js95: quantile(js, 0.95),
      js99: quantile(js, 0.99),
      jsMax: rounded(js.at(-1)),
      distance: rounded(path),
      speedErrorMax: rounded(errors.at(-1)),
      motionErrorP95: motion.length ? quantile(motion, 0.95) : null,
      browser: !seconds.length
        ? null
        : {
            seconds: seconds.length,
            elapsed: rounded(clockMs / 1000),
            distance: rounded(covered),
            integrated: rounded(expectedDistance),
            meanKmh: rounded((3600 * covered) / clockMs),
            frameP95: quantile(presentation, 0.95),
            secondP95: quantile(seconds, 0.95),
            secondMax: rounded(seconds.at(-1)),
            endpointSecondP95: quantile(endpoints, 0.95),
            endpointSecondMax: rounded(endpoints.at(-1)),
            hudSecondP95: quantile(whole, 0.95),
            hudSecondMax: rounded(whole.at(-1)),
            periods,
          },
      settings,
      slowest: long,
    };
  }
  window.endMeasurement = () => {
    a.tick = tick;
    renders.render = draw;
    if (observed) observed.step = step;
    // Jornada libera la pista al llegar. Conservarla solo hasta cerrar el ensayo.
    const run = observed ?? a.run;
    return {
      gpu: a.gpuName || renders.mode,
      viewport: [a.w, a.h],
      dpr: devicePixelRatio,
      selected: a.quality,
      mode: run.mode,
      surface: run.surface,
      gates: run.pass,
      jumps: run.jumps,
      recoveries: run.recovered,
      finish: rounded(run.clock),
      peak: rounded(run.maxSpeed * 3.6),
      countdown: profile(frames.filter((f) => f.clock === 0)),
      descent: profile(frames.filter((f) => f.clock > 0)),
      all: profile(frames),
    };
  };
};
