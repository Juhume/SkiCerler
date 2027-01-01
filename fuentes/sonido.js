import { clamp, smooth } from './dem.js';
import { snowTextureSampler } from './huellas.js';
import { Nearby } from './cercania.js';
import { paletteFor } from './embarque.js';
import { landings, tubeSide } from './reposapies.js';
import { jackets } from './vestuario.js';

// Las lonas de las puertas sólo existen en contrarreloj. En las dos
// modalidades cuentan las balizas y los carteles situados junto a la nieve.
function passSources(s, trails) {
  const points = new Nearby(32);
  const add = (p, r, gain) => points.add({ x: p.x, z: p.z, r, gain }, r);
  if (!s.freeSki)
    for (const g of s.course.gates) {
      for (const side of [-1, 1]) add(s.course.at(g.d, g.offset + side * (g.r + 0.5)), 5.2, 1);
    }
  if (trails) {
    for (const p of trails.poles) add(p, 2.9, 0.45);
    for (const p of trails.boards) add(p, 6.7, 0.96);
    for (const p of trails.guns) add(p, 4.6, 0.68);
    for (const net of trails.nets) for (const p of net) add(p, 5.6, 0.54);
  }
  return points;
}

// Fase del cable cuando pasa la pinza sobre cada rueda del ramal de
// subida. La geometría incluye los vanos de entrada y salida del balancín.
export function rollerContacts(line) {
  const events = [];
  for (const tower of line.supports)
    for (const train of tower.trains ?? []) {
      if (!line.spans[train.k].up) continue;
      for (const [i, wheel] of train.wheels.entries()) {
        const span = line.spans[train.k - 1 + Math.floor(i / 2)];
        const along =
          (wheel.x - span.p.x) * span.dx + (wheel.y - span.p.y) * span.dy + (wheel.z - span.p.z) * span.dz;
        const t = clamp(along / (span.len * span.len), 0, 1);
        const distance = span.progress + t * span.interval;
        if (distance >= line.mount && distance <= line.release) events.push(distance);
      }
    }
  return events.sort((a, b) => a - b);
}

// Fase del cable en que cada esquí del jugador, sentado en la última plaza de
// la silla seguida, llega al reposapiés.
export function footrestContacts(line) {
  const seats = line.data.seats;
  const id = (seats + paletteFor(line, 0)) % jackets.length;
  return landings(tubeSide(line, seats - 1), id).map((s) => line.shut + s * line.speed);
}

// Ruido filtrado generado localmente. La suela, los dos cantos, el viento y
// la nieve removida son capas independientes y se mezclan en tiempo real.
export class MountainAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }
  init(Audio = window.AudioContext || window.webkitAudioContext) {
    if (this.ctx) {
      this.ctx.resume().catch(() => globalThis.cerlerObserva?.problem('audio.inicio'));
      return;
    }
    if (!Audio) return;
    const c = (this.ctx = new Audio());
    this.master = c.createGain();
    this.master.gain.value = 0.56;
    this.master.connect(c.destination);
    const b = c.createBuffer(1, Math.floor(c.sampleRate * 3.4), c.sampleRate),
      data = b.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.buffer = b;
    const loop = (type, hz, q, pan = 0) => {
      const s = c.createBufferSource(),
        f = c.createBiquadFilter(),
        v = c.createGain();
      s.buffer = b;
      s.loop = true;
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      v.gain.value = 0;
      s.connect(f);
      f.connect(v);
      if (c.createStereoPanner && pan) {
        const stereo = c.createStereoPanner();
        stereo.pan.value = pan;
        v.connect(stereo);
        stereo.connect(this.master);
      } else v.connect(this.master);
      s.start(0, Math.random() * 3);
      return { v, f };
    };
    this.wind = loop('lowpass', 400, 0.58);
    this.glide = loop('bandpass', 1180, 0.89);
    this.left = loop('bandpass', 3370, 0.78, -0.68);
    this.right = loop('bandpass', 3370, 0.78, 0.68);
    this.powder = loop('lowpass', 950, 0.82);
    this.airL = loop('bandpass', 890, 0.73, -0.84);
    this.airR = loop('bandpass', 890, 0.73, 0.84);
    this.passL = loop('bandpass', 630, 0.82, -0.91);
    this.passR = loop('bandpass', 630, 0.82, 0.91);
    this.skiersL = loop('bandpass', 1450, 0.72, -0.83);
    this.skiersR = loop('bandpass', 1450, 0.72, 0.83);
    this.layers = [
      this.wind,
      this.glide,
      this.left,
      this.right,
      this.powder,
      this.airL,
      this.airR,
      this.passL,
      this.passR,
      this.skiersL,
      this.skiersR,
    ];
    this.texture = snowTextureSampler();
  }
  set(on) {
    clearTimeout(this.suspendTimer);
    if (on)
      try {
        this.init();
      } catch {
        globalThis.cerlerObserva?.problem('audio.inicio');
        on = false;
      }
    this.enabled = !!(this.ctx && this.layers && on);
    if (this.enabled) globalThis.cerlerObserva?.resolve('audio.inicio');
    globalThis.cerlerObserva?.event('audio', { enabled: this.enabled });
    if (!this.enabled) {
      this.update(null);
      // Dejar acabar el aterrizaje más largo y la caída de los filtros
      // antes de detener también los bucles de ruido del hilo de audio.
      if (this.ctx?.suspend)
        this.suspendTimer = setTimeout(() => {
          if (!this.enabled && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
        }, 450);
    }
    return this.enabled;
  }
  hit(type, ok, impact = 1, rough = 0) {
    if (!this.enabled) return;
    const c = this.ctx,
      t = c.currentTime;
    const burst = (length, hz, gain, kind = 'lowpass', pan = 0) => {
      const s = c.createBufferSource(),
        v = c.createGain(),
        f = c.createBiquadFilter();
      s.buffer = this.buffer;
      f.type = kind;
      f.frequency.value = hz;
      v.gain.value = 0;
      v.gain.linearRampToValueAtTime(gain, t + 0.009);
      v.gain.exponentialRampToValueAtTime(0.0001, t + length);
      s.connect(f);
      f.connect(v);
      if (pan && c.createStereoPanner) {
        const p = c.createStereoPanner();
        p.pan.value = pan;
        v.connect(p);
        p.connect(this.master);
      } else v.connect(this.master);
      s.start(t, Math.random() * 2, length + 0.025);
    };
    if (type === 'land') {
      burst(0.38, 300 + impact * 325, 0.55 + impact * 0.77);
      burst(0.29, 1990, 0.11 + impact * 0.15, 'bandpass');
      // Caer de cola o de espátula añade el golpe seco de la tabla y un
      // raspado largo mientras se recupera el apoyo.
      if (rough > 0.08) {
        burst(0.11, 780, 0.5 * rough, 'bandpass');
        burst(0.3 + 0.4 * rough, 1250, 0.2 * rough, 'bandpass');
      }
    } else if (type === 'pole') {
      burst(0.087, 2800, 0.24, 'bandpass', -0.52);
      burst(0.123, 1940, 0.22, 'bandpass', 0.52);
    } else burst(0.105, ok ? 2150 : 340, 0.24);
  }
  // Ruido filtrado de corta duración. La forma de la envolvente la decide
  // quien llama; el punto de partida del ruido viene del golpe, no del azar.
  noise(t, length, hz, q, kind, pan, offset) {
    const c = this.ctx;
    const s = c.createBufferSource(),
      v = c.createGain(),
      f = c.createBiquadFilter();
    s.buffer = this.buffer;
    f.type = kind;
    f.frequency.value = hz;
    f.Q.value = q;
    v.gain.setValueAtTime(0, t);
    s.connect(f);
    f.connect(v);
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      v.connect(p);
      p.connect(this.master);
    } else v.connect(this.master);
    s.start(t, offset % 3, length + 0.03);
    return v.gain;
  }
  // Golpe contra una puerta. El tubo de polietileno suena hueco, con dos
  // modos de flexión; la malla da un latigazo sordo y luego aletea.
  gate(hit, pan = 0, gain = 1) {
    if (!this.enabled) return;
    const t = this.ctx.currentTime;
    const level = clamp(hit.approach / 8, 0.15, 1) * gain;
    if (level < 0.01) return;
    const seed = (hit.tick * 0.618034 + hit.key * 0.414214) % 1;
    const env = (g, length, peak, attack = 0.004) => {
      g.linearRampToValueAtTime(peak, t + attack);
      g.exponentialRampToValueAtTime(0.0001, t + length);
    };
    if (hit.piece === 2) {
      env(this.noise(t, 0.09, 1050, 0.7, 'bandpass', pan, 3 * seed), 0.09, 0.5 * level, 0.006);
      // Aleteo de la lona: pulsos cada vez más débiles a unos 13 Hz.
      const flutter = this.noise(t, 0.55, 1750, 1.1, 'bandpass', pan, 3 * seed + 1.3);
      for (let i = 0; i < 7; i++) {
        const at = t + 0.03 + i / 13,
          peak = 0.16 * level * Math.exp(-0.42 * i);
        flutter.linearRampToValueAtTime(peak, at + 0.012);
        flutter.linearRampToValueAtTime(0.18 * peak, at + 0.065);
      }
      flutter.exponentialRampToValueAtTime(0.0001, t + 0.58);
    } else {
      // Cada puerta afina algo distinto: el tubo vibra entre 640 y 860 Hz.
      const tone = 640 + 220 * ((hit.key * 0.754877) % 1);
      const thin = hit.piece === 1 ? 1.18 : 1;
      env(this.noise(t, 0.03, 3600, 0.9, 'bandpass', pan, 3 * seed), 0.03, 0.32 * level, 0.002);
      env(this.noise(t, 0.2, tone * thin, 9, 'bandpass', pan, 3 * seed + 0.7), 0.2, 1.1 * level);
      env(this.noise(t, 0.1, 2.76 * tone * thin, 9, 'bandpass', pan, 3 * seed + 1.9), 0.1, 0.5 * level);
      // La espinillera, el brazo o el tronco: un golpe seco y grave.
      if (hit.part < 4)
        env(this.noise(t, 0.08, 360, 0.8, 'lowpass', pan, 3 * seed + 2.3), 0.08, 0.45 * level);
    }
  }
  // Se suelta la lona: el velcro se despega a tirones, primero el lado del
  // golpe y unas centésimas después el otro, y la malla zumba al salir.
  tear(hit, pan = 0, gain = 1) {
    if (!this.enabled) return;
    const t = this.ctx.currentTime;
    const level = clamp(hit.approach / 10, 0.35, 1) * gain;
    if (level < 0.01) return;
    const seed = (hit.tick * 0.618034 + hit.key * 0.414214) % 1;
    // Cada lado es una ráfaga de chasquidos irregulares que se apagan. Cada
    // uno empieza después de acabar el anterior: la envolvente va en orden.
    const rip = (at, length, count, peak, hz, offset) => {
      const g = this.noise(at, length, hz, 1.1, 'bandpass', pan, offset);
      let time = at,
        k = (seed * 9.73 + offset) % 1;
      for (let i = 0; i < count && time < at + length; i++) {
        k = (k * 7.31 + 0.137) % 1;
        const pulse = peak * (0.45 + 0.55 * k) * Math.exp((-1.6 * (time - at)) / length);
        g.linearRampToValueAtTime(pulse, time + 0.0012);
        g.linearRampToValueAtTime(0.06 * pulse, time + 0.0035);
        time += 0.0036 + 0.0045 * ((k * 3.7) % 1);
      }
      g.exponentialRampToValueAtTime(0.0001, at + length + 0.02);
    };
    rip(t, 0.11, 34, 0.42 * level, 3100, 3 * seed);
    rip(t + 0.05, 0.09, 26, 0.3 * level, 2600, 3 * seed + 1.1);
    // La tela sale despedida: un soplido que se apaga en medio segundo.
    const swish = this.noise(t, 0.5, 900, 0.8, 'bandpass', pan, 3 * seed + 2.2);
    swish.linearRampToValueAtTime(0.14 * level, t + 0.05);
    swish.exponentialRampToValueAtTime(0.0001, t + 0.5);
  }
  // Un palo tumbado da contra la nieve: golpe sordo y algo de crujido.
  slap(speed, pan = 0, gain = 1) {
    if (!this.enabled) return;
    const t = this.ctx.currentTime;
    const level = clamp(speed / 6, 0.15, 1) * gain;
    if (level < 0.01) return;
    const env = (g, length, peak) => {
      g.linearRampToValueAtTime(peak, t + 0.006);
      g.exponentialRampToValueAtTime(0.0001, t + length);
    };
    const seed = (speed * 7.31) % 3;
    env(this.noise(t, 0.12, 480, 0.7, 'lowpass', pan, seed), 0.12, 0.5 * level);
    env(this.noise(t, 0.07, 2500, 0.8, 'bandpass', pan, seed + 1), 0.07, 0.14 * level);
    env(this.noise(t, 0.09, 700, 7, 'bandpass', pan, seed + 2), 0.09, 0.22 * level);
  }
  // Sin crear nodos nuevos en la subida. El ruido de baja frecuencia de
  // la máquina se queda en el andén. En el vano se oyen el aire y el cable.
  chair(ride, time, rate = 1) {
    if (!this.enabled || !this.layers) return;
    const line = ride.line;
    if (this.lift !== line) {
      this.update(null);
      this.lift = line;
      this.rollers = rollerContacts(line);
      this.landings = footrestContacts(line);
    }
    const d = ride.start + time * line.speed;
    const seconds = this.ctx.currentTime;
    const station = 1 - smooth(Math.min(d - ride.start, ride.stop - d) / 31);
    const inside = ride.onboard ? 1 : 0.64;
    const wind = (0.045 + 0.009 * line.speed) * (1 - 0.64 * station);
    const gust = Math.sin(d * 0.23) * 0.23 + Math.sin(d * 0.49) * 0.11;
    const flow = 1 + gust;
    let wheel = 0,
      near = 0;
    for (const phase of this.rollers) {
      const offset = d - phase;
      if (offset < -6) break;
      if (offset > 6) continue;
      near = Math.max(near, 1 - smooth(Math.abs(offset) / 6));
      const gap = Math.abs(offset);
      wheel = Math.max(wheel, 1 - smooth(gap / (0.19 + 0.021 * rate)));
      if (this.lastContact < phase && d >= phase && d - this.lastContact < 1.8) wheel = 1;
    }
    // Las tablas llegan despacio a la goma: un toque sordo, sin timbre.
    let touch = 0;
    for (const phase of this.landings) {
      const passed = this.lastContact < phase && d >= phase && d - this.lastContact < 1.8;
      touch = Math.max(touch, passed ? 1 : 1 - smooth(Math.abs(d - phase) / (0.17 + 0.021 * rate)));
    }
    this.lastContact = d;
    this.silent = false;
    const roller = (inside * wheel) / Math.sqrt(rate);
    touch *= inside / Math.sqrt(rate);
    const ramp = (layer, level, hz, tau) => {
      layer.v.gain.setTargetAtTime(level, seconds, tau);
      layer.f.frequency.setTargetAtTime(hz, seconds, tau);
    };
    ramp(this.wind, wind * flow, 225 + 92 * flow, 0.12);
    ramp(this.airL, wind * (0.39 + 0.41 * gust), 710 + 158 * flow, 0.09);
    ramp(this.airR, wind * (0.39 - 0.41 * gust), 745 - 120 * gust, 0.09);
    ramp(this.powder, 0.021 + 0.18 * station, 159 + line.speed * 22, 0.096);
    ramp(this.glide, 0.019 + 0.03 * station + inside * 0.068 * near, 440 + line.speed * 33, 0.04);
    ramp(this.left, 0.018 * near + 0.21 * roller + 0.17 * touch, 235 + line.speed * 16, 0.014);
    ramp(this.right, 0.01 * near + 0.075 * roller + 0.062 * touch, 1020 + line.speed * 25, 0.011);
  }
  update(s, trails, traffic) {
    const idle = !this.enabled || !s;
    if (!this.layers || (idle && this.silent)) return;
    this.lift = null;
    this.lastContact = undefined;
    const t = this.ctx.currentTime;
    if (idle) {
      this.crossing = false;
      for (const l of this.layers) l.v.gain.setTargetAtTime(0, t, 0.029);
      this.silent = true;
      return;
    }
    this.silent = false;
    const layer = (l, amp, hz, ramp) => {
      l.v.gain.setTargetAtTime(amp, t, ramp);
      l.f.frequency.setTargetAtTime(hz, t, ramp * 1.35);
    };
    const flow = clamp(s.speed / 31, 0, 1.35),
      tone = s.condition.tone;
    const touch = s.airborne ? 0 : smooth(s.speed / 6);
    const load = touch * clamp(s.load, 0, 1.62);
    // El aire queda al despegar. El casco protege más al recogerse. Las
    // ráfagas ocupan metros de pista y llegan antes cuanto más rápido se va.
    const gust = 0.085 * Math.sin(0.31 * s.x + 0.56 * s.z) + 0.047 * Math.sin(0.78 * s.z - 1.11 * s.x);
    const exposed = 1 - 0.19 * s.tuck;
    const air = flow ** 1.48 * exposed;
    const side = clamp(0.19 * s.turn + 0.38 * s.skiAngle + 0.4 * gust, -0.32, 0.32);
    const band = (390 + 1410 * flow) * (1 + gust) * (1 - 0.13 * s.tuck);
    layer(this.wind, 0.61 * air * (1 + gust), 166 + flow * 701, 0.09);
    layer(this.airL, 0.19 * air * (1 + gust + side), band * (1 + side * 0.21), 0.056);
    layer(this.airR, 0.19 * air * (1 + gust - side), band * (1 - side * 0.21), 0.056);

    // Cada canto lee las mismas huellas visibles bajo su propio patín.
    const l = this.texture(s.left.x, s.left.z),
      r = this.texture(s.right.x, s.right.z);
    const texture = l * s.left.weight + r * s.right.weight;
    layer(
      this.glide,
      load * (0.048 + 0.067 * flow) * (0.86 + 0.91 * texture),
      tone * (614 + 826 * flow + 372 * texture),
      0.032
    );
    const edge = (channel, k, rough, grip = 0) => {
      const bite = Math.min(1, Math.abs(k.edge)),
        slip = smooth(Math.abs(k.slip) / 5.5);
      const pulse = clamp(0.94 + 7 * k.bump + 0.29 * rough, 0.7, 1.28);
      // Un canto que ha abierto surco corta más limpio que uno que raspa.
      // La pérdida de apoyo devuelve el ruido ancho al oído de ese lado.
      const clean = grip * (1 - slip);
      const hiss =
        (0.015 + 0.092 * bite * (1 - 0.32 * clean) + 0.184 * slip + 0.09 * s.brake) * (0.46 + 0.62 * flow);
      layer(
        channel,
        hiss * load * k.weight * pulse,
        tone * (2180 + 920 * bite + 785 * slip + 480 * flow - 420 * clean),
        0.021
      );
    };
    edge(this.left, s.left, l, s.edging?.leftGrip);
    edge(this.right, s.right, r, s.edging?.rightGrip);
    layer(this.powder, 0.28 * load * s.skid * Math.sqrt(s.condition.spray), 510 + 780 * s.skid, 0.063);

    // El grupo aporta la energía de todos los esquiadores cercanos a cada
    // lado y su frecuencia media en Hz. Se siguen oyendo si nos detenemos.
    // Al alejarse pierden agudos y el último roce decae sin cambiar de tono.
    if (traffic && (traffic.left > 0 || traffic.right > 0)) {
      const a = clamp(traffic.left, 0, 1),
        b = clamp(traffic.right, 0, 1);
      const proximity = Math.sqrt(Math.min(1, a + b));
      const hz = clamp(traffic.rate * tone * (0.78 + 0.22 * proximity), 650, 4200);
      layer(this.skiersL, 0.14 * Math.sqrt(a), hz, 0.037);
      layer(this.skiersR, 0.14 * Math.sqrt(b), hz, 0.037);
      this.crossing = true;
    } else if (this.crossing) {
      this.skiersL.v.gain.setTargetAtTime(0, t, 0.076);
      this.skiersR.v.gain.setTargetAtTime(0, t, 0.076);
      this.crossing = false;
    }

    // Las puertas y señales no cambian al pausar ni al repetir la bajada.
    const gates = s.freeSki ? null : s.course.gates;
    if (this.gates !== gates || this.trails !== trails) {
      this.gates = gates;
      this.trails = trails;
      this.sources = passSources(s, trails);
    }
    // Reflejo breve del aire. El radio es fijo, así el paso se acorta
    // al acelerar. En una red continua los tramos no suman volumen.
    let left = 0,
      right = 0;
    const candidates = s.speed > 4 ? this.sources.at(s.x, s.z) : null;
    if (candidates?.length) {
      const cs = Math.cos(s.yaw),
        sn = Math.sin(s.yaw);
      const lift = Math.max(0, s.height - 0.65);
      for (const p of candidates) {
        const dx = p.x - s.x,
          dz = p.z - s.z;
        if (Math.abs(dx) > p.r || Math.abs(dz) > p.r) continue;
        const distance2 = dx * dx + dz * dz + lift * lift;
        if (distance2 >= p.r * p.r) continue;
        const proximity = p.gain * smooth(1 - Math.sqrt(distance2) / p.r);
        const pan = clamp(0.5 + 0.47 * (cs * dx + sn * dz), 0, 1);
        left = Math.max(left, (1 - pan) * proximity);
        right = Math.max(right, pan * proximity);
      }
    }
    const pass = 0.26 * smooth((s.speed - 4) / 23);
    layer(this.passL, pass * left, 510 + 540 * flow + 792 * left, 0.027);
    layer(this.passR, pass * right, 510 + 540 * flow + 792 * right, 0.027);
  }
}
