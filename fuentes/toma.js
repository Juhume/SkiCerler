import { clamp, mix, wrap } from './dem.js';
import { poseFields, footFields } from './movimiento.js';
import { t as say } from './idioma.js';
import { length } from './unidades.js';

const step = 6;
const block = 128;
const slots = 28 * block; // 179,2 s a 20 Hz. Después se sustituye el bloque más antiguo.
const clock = poseFields.indexOf('clock');
const speed = poseFields.indexOf('speed');
const height = poseFields.indexOf('height');
const edge = poseFields.indexOf('edge');
const skid = poseFields.indexOf('skid');
const stride = poseFields.length + footFields.length * 2 + 5;
const interpolate = (a, b, f, k) => (k === 'yaw' ? a + wrap(b - a) * f : mix(a, b, f));

// Registro visual efímero. Es independiente del fantasma de las marcas y
// nunca reinyecta órdenes en la física. Los bloques se reservan al llenarlos.
export class Take {
  constructor(run, party, company = false) {
    this.frames = [];
    this.gates = [];
    this.party = party;
    this.company = company;
    this.count = 0;
    this.pose = {
      course: run.course,
      snow: run.snow,
      condition: run.condition,
      freeSki: run.freeSki,
      left: { side: -1 },
      right: { side: 1 },
      p: { offset: 0 },
    };
    if (party) {
      // Los visitantes mantienen su reloj y la decisión ya tomada al
      // cruzarse. Esta copia no escribe en la partida que terminó.
      this.cast = Object.assign(Object.create(party), {
        run: this.pose,
        yieldSide: new Int8Array(party.count),
        retired: new Uint8Array(party.count),
      });
    }
    this.record(run);
  }
  get first() {
    return Math.max(0, this.count - slots);
  }
  get start() {
    return this.time(this.first);
  }
  get end() {
    return this.time(this.count - 1);
  }
  time(i) {
    return this.frames[Math.floor((i % slots) / block)].values[(i % block) * stride + clock];
  }
  // Sólo en la sala de repeticiones. Buscar un cambio de orden sobre el
  // eje de pista y confirmar que ambos siguen deslizándose. Ni la cercanía
  // de dos tramos de una horquilla ni pasar junto a alguien parado cuentan.
  pass() {
    const group = this.cast;
    if (!group?.sampleInto || !this.pose.freeSki) return null;
    const prior = new Float32Array(group.count).fill(NaN);
    let best = null,
      score = 0,
      lastCut = -1,
      lastTime = 0;
    const other = {};
    for (let i = this.first; i < this.count; i += 5) {
      const time = this.time(i);
      const s = this.sample(time);
      if (s.recovered !== lastCut) prior.fill(NaN);
      for (let j = 0; j < group.count; j++) {
        const prev = prior[j];
        prior[j] = NaN;
        if (
          !s.company ||
          !group.yieldSide[j] ||
          s.speed < 6 ||
          !group.sampleInto(time, j, other) ||
          other.speed < 2
        )
          continue;
        const gap = (prior[j] = s.d - other.d);
        if (!(prev < 0 && gap >= 0) || gap - prev > 9) continue;
        const distance = Math.hypot(s.x - other.x, s.z - other.z);
        if (distance > 10 || distance < 1.15 || Math.cos(s.yaw - other.yaw) < 0.6) continue;
        const value = ((gap - prev) * Math.min(20, s.speed)) / Math.max(distance, 3);
        if (value <= score) continue;
        const side = Math.sign((other.x - s.x) * Math.cos(s.yaw) + (other.z - s.z) * Math.sin(s.yaw)) || 1;
        best = {
          kind: say('repeticion.cruce'),
          time: mix(lastTime, time, -prev / (gap - prev)),
          side,
          cut: s.recovered,
          person: j,
        };
        score = value;
      }
      lastCut = s.recovered;
      lastTime = time;
    }
    return best;
  }
  // El crono del resultado suma las penalizaciones. Las cámaras usan
  // el instante físico en que se cortó la línea entre los banderines.
  gate(index, run) {
    const time = this.gates[index];
    if (!(time >= this.start && time <= this.end)) return null;
    const g = run.course.gates[index];
    const { ok, gap } = run.outcomes[index];
    const point = (distance) => run.course.at(g.d, g.offset + distance);
    const delta = Math.abs(gap) - g.r;
    const margin = Math.ceil(delta * 10) / 10;
    const meters = length(Math.abs(margin));
    const side = ok ? 'margen' : gap < 0 ? 'masDerecha' : 'masIzquierda';
    const cue = say('repeticion.' + side, { distancia: meters });
    let from = time;
    const cut = this.sample(time).recovered;
    for (let i = 1; i <= 46; i++) {
      const t = Math.max(this.start, time - 0.05 * i);
      if (this.sample(t).recovered !== cut) break;
      from = t;
    }
    // Si se golpeó la puerta, seguir algo más de un segundo para ver cómo
    // vuelve el palo. La cámara lenta se centra en el primer contacto.
    const struck = (run.hits ?? []).filter((h) => h.gate === index && h.t >= from && h.t <= time + 0.6);
    const hit = struck.length ? struck[0].t : null;
    const end = hit === null ? time : Math.min(this.end, Math.max(time, struck.at(-1).t) + 1.1);
    return {
      index,
      time,
      from,
      hit,
      end,
      cue,
      ok,
      yaw: g.yaw,
      radius: g.r,
      gap,
      meters,
      left: point(-g.r),
      right: point(g.r),
      cross: point(gap),
      // Tres metros más arriba por la misma línea: de ahí llega el esquiador.
      uphill: run.course.at(g.d - 3, g.offset + gap),
    };
  }
  // Se busca una sola vez, al abrir la repetición. Usar muestras guardadas
  // permite saltar exactamente al mismo fotograma en cualquier pantalla.
  moment() {
    return this.moments()[0] ?? null;
  }
  moments() {
    let flight = 0,
      angle = 0,
      velocity = 0;
    let jump = -1,
      turn = -1,
      fast = -1;
    for (let i = this.first; i < this.count; i++) {
      const f = this.frames[Math.floor((i % slots) / block)].values;
      const j = (i % block) * stride;
      const v = f[j + speed],
        h = f[j + height],
        lean = f[j + edge];
      if (v < 3) continue;
      // Prioridad al punto alto del salto. En pista, preferir una curva
      // rápida y limpia a un derrape o a una corrección casi en parado.
      const air = !!f[j + stride - 4] && h > 0.12;
      const carve = Math.abs(lean) * Math.min(1, v / 14) * (1 - clamp(f[j + skid], 0, 1));
      if (air && h > flight) {
        flight = h;
        jump = i;
      }
      if (!air && carve > 0.29 && carve > angle) {
        angle = carve;
        turn = i;
      }
      if (v > velocity) {
        velocity = v;
        fast = i;
      }
    }
    const saved = (kind, i) => {
      if (i < 0) return null;
      const f = this.frames[Math.floor((i % slots) / block)].values;
      const j = (i % block) * stride;
      return { kind, time: f[j + clock], side: f[j + edge] < 0 ? -1 : 1, cut: f[j + stride - 2] };
    };
    const moments = [];
    for (const candidate of [
      saved(say('repeticion.salto'), jump),
      this.pass(),
      saved(say('repeticion.viraje'), turn),
      saved(say('repeticion.rapida'), fast),
    ]) {
      if (!candidate) continue;
      // Saltos y cruces tienen encuadres propios. Evitar ofrecer una recta
      // y un viraje que en realidad enseñan el mismo instante.
      if (candidate.person === undefined && moments.some((m) => Math.abs(m.time - candidate.time) < 2.2))
        continue;
      const clip = this.clip(candidate);
      if (clip) moments.push(clip);
    }
    return moments;
  }
  clip(best) {
    // No atravesar una recolocación al buscar la entrada de la curva.
    const other = {};
    const same = (t) => {
      const subject = this.sample(t);
      if (subject.recovered !== best.cut) return false;
      if (best.person === undefined) return true;
      return (
        subject.company &&
        this.cast.sampleInto(t, best.person, other) &&
        other.speed > 1.5 &&
        Math.hypot(subject.x - other.x, subject.z - other.z) < 21
      );
    };
    best.from = best.to = best.time;
    for (let i = 1; i <= 38; i++) {
      const t = Math.max(this.start, best.time - 0.05 * i);
      if (!same(t)) break;
      best.from = t;
    }
    for (let i = 1; i <= 31; i++) {
      const t = Math.min(this.end, best.time + 0.05 * i);
      if (!same(t)) break;
      best.to = t;
    }
    return best.to - best.from > 0.54 ? best : null;
  }
  record(s) {
    // Los golpes contra las puertas no ocupan memoria de la toma: se
    // comparte la lista de la bajada, que ya no cambia al terminar.
    this.pose.hits = s.hits;
    if (s.ticks % step && !s.completed) return;
    const i = this.count++ % slots;
    const party = this.party;
    const buffer = (this.frames[Math.floor(i / block)] ??= {
      values: new Float32Array(stride * block),
      company: party ? new Int8Array(party.count * block) : null,
    });
    const f = buffer.values;
    let j = (i % block) * stride;
    for (const k of poseFields) f[j++] = s[k];
    for (const k of footFields) {
      f[j++] = s.left[k];
      f[j++] = s.right[k];
    }
    f[j++] = s.p.offset;
    f[j++] = s.airborne ? 1 : 0;
    f[j++] = s.next;
    f[j++] = s.recovered;
    f[j++] = +!!this.company;
    if (party)
      for (let k = 0; k < party.count; k++)
        buffer.company[(i % block) * party.count + k] = party.retired[k] ? 2 : party.yieldSide[k];
  }
  // No interpolar a través del monte cuando el jugador salió de pista.
  sample(t) {
    let a = this.first,
      b = this.count - 1;
    t = clamp(t, this.start, this.end);
    while (b - a > 1) {
      const m = Math.floor((b + a) / 2);
      if (this.time(m) <= t) a = m;
      else b = m;
    }
    if (t >= this.end) a = b;
    const slot = this.frames[Math.floor((a % slots) / block)];
    const f = slot.values,
      g = this.frames[Math.floor((b % slots) / block)].values;
    let j = (a % block) * stride,
      l = (b % block) * stride;
    const cut = f[j + stride - 2] !== g[l + stride - 2] || f[j + clock] === g[l + clock];
    const frac = cut ? 0 : (t - f[j + clock]) / (g[l + clock] - f[j + clock]);
    const p = this.pose;
    for (const k of poseFields) p[k] = interpolate(f[j++], g[l++], frac, k);
    for (const k of footFields) {
      p.left[k] = interpolate(f[j++], g[l++], frac, k);
      p.right[k] = interpolate(f[j++], g[l++], frac, k);
    }
    p.p.offset = mix(f[j++], g[l++], frac);
    p.airborne = !!f[j++];
    p.next = f[j++];
    p.recovered = f[j++];
    p.company = !!f[j++];
    const q = this.cast;
    if (q)
      for (let k = 0; k < q.count; k++) {
        const v = slot.company[(a % block) * q.count + k];
        q.retired[k] = +(v === 2);
        q.yieldSide[k] = v === 2 ? 0 : v;
      }
    return p;
  }
}
