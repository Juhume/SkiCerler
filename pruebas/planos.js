// Se ejecuta en una pestaña de prueba, sin cambiar el código del juego.
// Cada plano procede del modo espectador o de una bajada real del piloto.
// La grabación sin interfaz se hace fuera de las mediciones de rendimiento.
async ({ quality, shot, fps, seconds }) => {
  const a = window.cerler;
  if (!window.roll) {
    window.requestAnimationFrame = () => 0;
    window.roll = true;
    // El lienzo de CPU cambia al mover la cámara. Pedir la resolución
    // del modo Foto para codificar los planos sin remuestrearlos.
    if (!a.render.gpu) a.render.exportScale = 1;
    a.setQuality(quality);
    await a.requestTerrain();
  }
  if (a.replay.active) a.replay.leave();
  if (a.watch.active) a.watch.leave();
  a.dialog.hide();
  a.home();
  a.stable = false;
  a.ghostEnabled = false;
  a.company = true;
  a.setLight(shot.light);
  const walking = shot.who === 'silla' || shot.who === 'visitante';
  const w = a.watch,
    replay = a.replay;
  let start, encounter, meta;
  if (walking) {
    a.explore(false);
    w.enter(true, shot.who === 'silla');
    w.reduced = false;
    w.state.still = false;
    if (w.ride) {
      const index = w.ride.lines.findIndex((l) => l.data.name === shot.name);
      if (index < 0) throw Error('Telesilla desconocido ' + shot.name);
      w.select(index);
      w.seat(!!shot.onboard);
      w.state.chair.steady = false;
    } else {
      w.select(shot.track);
      if (shot.distance) a.rig.r = shot.distance;
    }
    start = Math.min(w.end - seconds, Math.max(0, shot.from ?? w.time - seconds / 2));
    w.time = start;
    w.pause(false);
    meta = { view: shot.who, name: w.ride?.line.data.name || w.course.name, start };
  } else {
    a.freeSki = !!shot.free;
    a.surface = shot.snow || 'pista';
    a.mode = 'guia';
    a.guide = !a.freeSki;
    await a.selectCourse(shot.track);
    if (a.course.def.id !== shot.track) throw Error('No llegó la pista');
    a.play(true);
    a.count = -1;
    const run = a.run,
      course = run.course;
    const angle = (v) => Math.atan2(Math.sin(v), Math.cos(v));
    // Mismas decisiones que el piloto de fisica.mjs, a 120 pasos por segundo.
    // No escribe posiciones ni fuerza el resultado de ningún obstáculo.
    for (let i = 0; !run.completed && i < 120 * 220; i++) {
      const d = run.d,
        look = d + 7 + run.speed * 0.87;
      const p = course.at(look, course.racingLine(look));
      const aim = Math.atan2(p.x - run.x, run.z - p.z);
      const turn = angle(aim - run.yaw) * 3.1 - run.turn * 0.26;
      const brake =
        run.speed > 20.3 || Math.abs(angle(course.at(look + 12).yaw - run.yaw)) * run.speed > 11;
      const s = course.def.jumpAt;
      run.advance(1 / 120, {
        steer: turn < -0.067 ? -1 : turn > 0.067 ? 1 : 0,
        digital: true,
        brake,
        tuck: !brake,
        jump: shot.who === 'salto' && d > s && d < s + 10,
      });
      if (!a.party || i % 6 || run.speed < 12 || d < 65 || d > course.length - 95) continue;
      for (let j = 0; j < a.party.count; j++) {
        const other = a.party.sample(run.clock, j);
        if (!other) continue;
        // Cruce cercano de dos trazadas independientes, sin tocar las colisiones.
        const distance = Math.hypot(run.x - other.x, run.z - other.z);
        if (!encounter || encounter.distance > distance)
          encounter = { at: run.clock, d: run.d, distance, index: j };
      }
    }
    if (!run.completed || a.dialog.opened !== 'finish' || !run.take)
      throw Error('La bajada no se pudo completar');
    replay.start();
    if (shot.who === 'duo') {
      const index = replay.moments.findIndex((m) => m.kind === 'Cruce');
      if (index < 0) throw Error('El piloto no ha adelantado a otro esquiador');
      for (let k = 0; k <= index; k++) replay.action('replayMoment');
      if (!replay.duo) throw Error('Falta el plano de los dos esquiadores');
      replay.time = Math.max(replay.moment.from, replay.moment.time - 1.06);
    } else if (shot.who === 'salto') {
      if (!run.jumps) throw Error('El piloto no ha saltado');
      replay.action('replayMoment');
      replay.time = Math.max(run.take.start, replay.moment.time - 1.42);
    } else {
      replay.camera(shot.view ?? 1);
      const center = encounter?.at || run.clock * 0.5;
      const at = shot.from ?? center - seconds * 0.64;
      replay.time = Math.max(run.take.start, Math.min(run.take.end - seconds, at));
    }
    start = replay.time;
    meta = {
      view: shot.who,
      name: course.def.name,
      start,
      clock: run.clock,
      passed: run.pass,
      jumps: run.jumps,
      recoveries: run.recovered,
      moment: replay.moment,
      encounter,
    };
  }
  const out = document.createElement('canvas'),
    src = a.render.canvas;
  const g = out.getContext('2d', { alpha: false });
  let index = 0;
  window.sampleSki = (skip = 0) => {
    const dt = index === 0 ? 0 : 1 / fps;
    if (walking) {
      if (skip) w.time = Math.min(w.end, start + skip);
      a.dirty = true;
      w.frame(skip ? 0 : dt, performance.now());
    } else {
      if (skip) {
        replay.time = Math.min(replay.take.end, start + skip);
        replay.cut = true;
      }
      a.dirty = true;
      replay.frame(skip ? 0 : dt);
    }
    // Crédito del modo Foto, sobre un lienzo privado del banco.
    if (!index) {
      out.width = src.width;
      out.height = src.height;
      g.font = '500 ' + Math.max(9, Math.ceil(out.width / 118)) + 'px sans-serif';
      g.textAlign = 'right';
      g.fillStyle = 'rgba(255,255,255,.94)';
    }
    if (src.width !== out.width || src.height !== out.height) throw Error('Cambió la resolución');
    g.drawImage(src, 0, 0);
    g.save();
    g.shadowColor = 'rgba(0,0,0,.98)';
    g.shadowBlur = 3;
    g.shadowOffsetY = 1;
    const sz = Math.max(9, Math.ceil(out.width / 118));
    const text = [
      'Cerler  ·  IGN/PNOA  ·  Copernicus GLO-30  ·  © OpenStreetMap  ·  CHMv2 Meta/WRI',
      '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
    ];
    text.forEach((s, j) =>
      g.fillText(s, out.width - sz, out.height - sz * (2.25 - 1.25 * j), out.width - 2 * sz)
    );
    g.restore();
    const clock = walking ? w.time : replay.time;
    const pose = a.rig.cam.position.toArray();
    if (!pose.every(Number.isFinite)) throw Error('Cámara no finita');
    return {
      i: index++,
      clock,
      pose,
      size: [out.width, out.height],
      close: a.resort.skiers.close?.length,
      image: out.toDataURL('image/jpeg', 0.962).split(',')[1],
    };
  };
  return { ...meta, device: a.gpuName || a.render.mode, quality: a.quality };
};
