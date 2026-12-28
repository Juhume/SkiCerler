// Controlador exclusivo de la prueba de Labert. Corre sobre el HTML
// compilado. Después de situar al esquiador sólo usa giro, freno y flexión.
({ chase, frames, skip }) => {
  const app = window.cerler,
    clock = 60;
  const previousFrame = window.requestAnimationFrame;
  const draw = app.tick.bind(app);
  // Puede quedar en cola un último cuadro de la portada.
  app.tick = () => {};
  window.requestAnimationFrame = () => 0;
  app.selectCourse(27153891);
  app.chase = chase;
  app.stable = false;
  app.freeSki = true;
  app.mode = 'libre';
  app.company = false;
  app.guide = false;
  app.setQuality('alta');
  app.play(true);
  app.count = -1;
  app.ghostEnabled = false;
  app.resetCamera = true;
  const s = app.run;
  s.place(917, 70 / 3.6);
  s.clock = 50;
  s.ticks = 6000;
  s.tuck = 1;
  s.crouch = 0.66;
  app.input.advance = (run, dt) => {
    const aim = run.d + 17.7;
    const target = run.course.at(aim, 3.35 + 3.85 * Math.sin((aim * 2 * Math.PI) / 131));
    const diff = Math.atan2(target.x - run.x, run.z - target.z) - run.yaw;
    const steer = Math.min(
      1,
      Math.max(-1, Math.atan2(Math.sin(diff), Math.cos(diff)) * 3.1 - run.turn * 0.22)
    );
    const brake = Math.min(
      1,
      Math.max(0, run.brake + 0.155 * run.acceleration + 0.97 * (run.speed - 70 / 3.6))
    );
    run.advance(dt, { steer, brake, tuck: 1, jump: false });
  };

  // Motor sonoro real con el mismo ruido de partida en ambos ensayos.
  // El contexto sin conexión permite montar la pista a tiempo de simulación.
  let frame = 0,
    t = 0;
  const sampling = 48000;
  const nativeAudio = window.AudioContext,
    random = Math.random;
  let seed = 12737;
  try {
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    window.AudioContext = class extends OfflineAudioContext {
      constructor() {
        super(2, ((frames + skip) * sampling) / clock, sampling);
      }
      get currentTime() {
        return t;
      }
    };
    if (!app.audio.set(true)) throw new Error('No hay audio sin conexión');
  } finally {
    window.AudioContext = nativeAudio;
    Math.random = random;
  }
  const canvas = app.render.canvas,
    gl = app.render.gpu.getContext();
  app.lastFrame = 1000;
  const positions = [];
  function next(capture) {
    t = frame / clock;
    draw(1000 + (++frame * 1000) / clock);
    if (frame <= skip) return;
    const pose = app.sports.run;
    if (Math.abs(pose.clock - (50 + frame / clock - 1 / 120)) > 1e-8)
      throw new Error('El reloj de la toma se ha desviado en ' + frame);
    positions.push([pose.x, pose.y, pose.z, pose.speed, pose.clock, pose.d]);
    const error = gl.getError();
    if (error || s.recovered || s.completed || !(pose.freeSki && !s.airborne))
      throw new Error('Toma inválida en el fotograma ' + frame + ' / WebGL ' + error + ' / ' + s.recovered);
    if (capture) return canvas.toDataURL('image/jpeg', 0.965).split(',')[1];
  }
  async function finish() {
    if (frame !== frames + skip) throw new Error('Faltan fotogramas');
    const buffer = await app.audio.ctx.startRendering(),
      count = (frames * sampling) / clock;
    const stereo = new Int16Array(2 * count);
    let peak = 0;
    for (let i = 0; i < 2; i++) {
      const channel = buffer.getChannelData(i).subarray((skip * sampling) / clock);
      for (let j = 0; j < count; j++) {
        peak = Math.max(peak, Math.abs(channel[j]));
        stereo[2 * j + i] = Math.round(32767 * Math.min(1, Math.max(-1, channel[j])));
      }
    }
    const bytes = new Uint8Array(stereo.buffer);
    let data = '';
    for (let i = 0; i < bytes.length; i += 16384)
      data += String.fromCharCode(...bytes.subarray(i, i + 16384));
    window.requestAnimationFrame = previousFrame;
    app.tick = draw;
    return { positions, peak, pcm: btoa(data) };
  }
  window.take = { next, finish };
  return [canvas.width, canvas.height, app.gpuName];
};
