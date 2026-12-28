// Se ejecuta en el navegador de pruebas sin acceder a altavoces ni micrófonos.
// Cada escalón dura un segundo. Se mide después de estabilizar los filtros.
async () => {
  const hz = 48000;
  let t = 0;
  const audio = new cerler.audio.constructor();
  const sequence = [0, 20, 40, 70, 100, 70, 70, 70, 0];
  class Render extends OfflineAudioContext {
    constructor() {
      super(2, hz * sequence.length, hz);
    }
    get currentTime() {
      return t;
    }
  }
  audio.init(Render);
  audio.enabled = true;
  const foot = (side) => ({ weight: 0.5, x: side * 0.16, z: 0, edge: 0, slip: 0, bump: 0 });
  const run = {
    condition: { spray: 1, tone: 1 },
    freeSki: true,
    turn: 0,
    brake: 0,
    yaw: 0,
    tuck: 0.75,
    skid: 0,
    x: 0,
    z: 0,
    load: 1,
    skiAngle: 0,
    height: 0,
    left: foot(-1),
    right: foot(1),
  };
  const markings = { poles: [], badges: [], nets: [], guns: [], boards: [{ x: 1.55, z: 0 }] };
  const empty = { ...markings, boards: [] };
  for (let i = 0; i < sequence.length; i++) {
    t = i;
    run.speed = sequence[i] / 3.6;
    run.airborne = i === 5;
    run.x = i === 6 ? 0.2 : i === 7 ? 2.9 : 0;
    audio.update(i === 8 ? null : run, i === 6 || i === 7 ? markings : empty);
  }
  const buffer = await audio.ctx.startRendering(),
    left = buffer.getChannelData(0),
    right = buffer.getChannelData(1);
  return sequence.map((speed, j) => {
    let a = 0,
      b = 0,
      cross = 0,
      peak = 0;
    for (let i = j * hz + hz / 2; i < (j + 1) * hz; i++) {
      a += left[i] * left[i];
      b += right[i] * right[i];
      cross += left[i] * right[i];
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    }
    return {
      speed,
      peak,
      rms: Math.sqrt((a + b) / hz),
      ratio: Math.sqrt(a / (b || 1)),
      correlation: cross / Math.sqrt(a * b || 1),
    };
  });
};
