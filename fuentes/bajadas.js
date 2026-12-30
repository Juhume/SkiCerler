import { ridingGesture } from './gestos.js';
import { PassingSound } from './cruces.js';
import { Group } from 'three';
import { bytes } from './codec.js';
import { clamp, mix, wrap, smooth } from './dem.js';
import { Athlete } from './esquiador.js';
import { jackets, clothes } from './vestuario.js';
import { visitor } from './accesos.js';
import { Wake } from './estela.js';
import { edgeAt } from './lindes.js';

// Puntos de control cada 200 ms. Interpolar la posición con la tangente de
// entrada y de salida elimina el cambio de velocidad entre dos muestras.
const hz = 5;
function interpolate(line, i, t, j) {
  const a = line[Math.max(0, i - 1)][j],
    b = line[i][j],
    c = line[i + 1][j],
    d = line[Math.min(line.length - 1, i + 2)][j];
  const v0 = (c - a) * 0.5,
    v1 = (d - b) * 0.5;
  return (b + t * (v0 + t * (3 * (c - b) - 2 * v0 - v1 + t * (2 * (b - c) + v0 + v1)))) * 0.01;
}
const read = (a, b, t, j) => mix(a[j], b[j], t) * 0.001;

// Reservar las 24 medidas de una vez. Al conservar una muestra, añadirlas
// una a una a un objeto vacío crea varias tablas de propiedades intermedias.
function point() {
  return {
    x: 0,
    z: 0,
    yaw: 0,
    skiAngle: 0,
    bank: 0,
    crouch: 0,
    brake: 0,
    flex: 0,
    pressure: 0,
    edge: 0,
    stance: 0,
    lead: 0,
    wedge: 0,
    pole: 0,
    fore: 0,
    impact: 0,
    height: 0,
    speed: 0,
    slipL: 0,
    slipR: 0,
    forceL: 0,
    forceR: 0,
    d: 0,
    offset: 0,
  };
}
export class Downhill {
  constructor(trail) {
    this.id = trail.id;
    this.count = trail.count;
    this.lines = trail.lines;
    this.duration = (Math.max(...this.lines.map((a) => a.length)) - 1) / hz;
    this.period = this.duration + 5.4;
    this.delay = (trail.id % 17) * 0.41;
  }
  sample(seconds, index) {
    return this.sampleInto(seconds, index);
  }
  // Sólo los consumidores que no guardan el resultado ofrecen un destino.
  // Las consultas de la cámara, la historia y el resto del juego son copias.
  sampleInto(seconds, index, out) {
    const f = (seconds + this.delay) / this.period + index / this.count;
    const time = (f - Math.floor(f)) * this.period;
    return time >= this.duration ? null : this.at(time, index, out);
  }
  at(time, index, out = point()) {
    const line = this.lines[index % 2];
    const p = ((line.length - 1) * time) / this.duration;
    const i = Math.min(Math.floor(p), line.length - 2),
      t = p - i;
    const a = line[i],
      b = line[i + 1];
    out.x = interpolate(line, i, t, 0);
    out.z = interpolate(line, i, t, 1);
    out.yaw = a[2] * 0.001 + wrap((b[2] - a[2]) * 0.001) * t;
    out.skiAngle = read(a, b, t, 3);
    out.bank = read(a, b, t, 4);
    out.crouch = read(a, b, t, 5);
    out.brake = read(a, b, t, 6);
    out.flex = read(a, b, t, 7);
    out.pressure = read(a, b, t, 8);
    out.edge = read(a, b, t, 9);
    out.stance = read(a, b, t, 10);
    out.lead = read(a, b, t, 11);
    out.wedge = read(a, b, t, 12);
    out.pole = read(a, b, t, 13);
    out.fore = read(a, b, t, 14);
    out.impact = read(a, b, t, 15);
    out.height = read(a, b, t, 16);
    out.speed = read(a, b, t, 17) * 10;
    out.slipL = read(a, b, t, 18) * 10;
    out.slipR = read(a, b, t, 19) * 10;
    out.forceL = read(a, b, t, 20) * 10;
    out.forceR = read(a, b, t, 21) * 10;
    out.d = interpolate(line, i, t, 22);
    out.offset = interpolate(line, i, t, 23);
    return out;
  }
  within(w, limit) {
    // La ventana de seis segundos cubre unos 70 m de recorrido en planta.
    const route = this.lines[0];
    for (let i = 0; i < route.length; i += 30) {
      const x = route[i][0] * 0.01,
        z = route[i][1] * 0.01,
        p = w.camera.position;
      if ((x - p.x) ** 2 + (z - p.z) ** 2 > (limit + 103) ** 2) continue;
      if (w.distance(x, w.dem.get(x, z), z, 104, limit + 103) >= 0) return true;
    }
    return false;
  }
}

// En esquí libre el grupo sale antes que el jugador y no reaparece a
// su espalda. Las trazadas de exploración se abren al acercarnos y se
// separan a ambos lados de la llegada para detenerse de través.
export class SkiParty {
  constructor(trail, run, world) {
    this.trail = trail;
    this.run = run;
    this.count = Math.round(trail.count * 0.59);
    this.id = trail.id;
    this.yieldSide = new Int8Array(this.count);
    this.retired = new Uint8Array(this.count);
    this.probe = point();
    this.margin = [];
    const course = run.course;
    const { boards, guns } = world.trails;
    // Respetar los apoyos y las señales del propio modelo, incluida la
    // pilona situada a la derecha del eje en la parte baja de Cogulla.
    const check = (p, r) => {
      for (let j = 0; j < course.nodes.length; j += 5) {
        const q = course.nodes[j];
        if (Math.abs(p.x - q.x) > 15 || Math.abs(p.z - q.z) > 15) continue;
        const a = course.locate(p.x, p.z, q.d);
        if (a.error < 12.5 && a.error > r)
          this.margin.push({ d: a.d, side: Math.sign(a.offset), width: Math.abs(a.offset) - r });
        break;
      }
    };
    for (const l of world.lifts.lines) for (const p of l.supports) check(p, 3.54);
    for (const p of boards) check(p, 4.7);
    for (const p of guns) check(p, 3.39);
  }
  time(seconds, i) {
    return 0.919 * seconds + (this.trail.duration * (i + 0.486)) / this.count;
  }
  // La maniobra se decide en los pasos de la simulación. Mirar una foto o
  // cambiar la tasa de refresco no puede cambiar la elección de lado.
  nearPlayer() {
    const { trail, run } = this;
    for (let i = 0; i < this.count; i++) {
      if (this.retired[i]) continue;
      const time = this.time(run.clock, i);
      if (time > trail.duration && i > 1 && run.course.length - run.d > 119) {
        this.retired[i] = 1;
        continue;
      }
      const line = trail.lines[i % 2];
      const j = Math.min(line.length - 1, Math.round(((line.length - 1) * time) / trail.duration));
      const forward = line[j][22] * 0.01 - run.d;
      if (Math.abs(forward) > 46) {
        this.yieldSide[i] = 0;
        continue;
      }
      if (!this.yieldSide[i])
        this.yieldSide[i] = Math.abs(run.p.offset) > 1.72 ? -Math.sign(run.p.offset) : i % 2 ? 1 : -1;
      if (run.height > 1.91 || forward < -4.1 || (forward > 4.1 && run.d < run.course.length - 30))
        continue;
      const other = this.sampleInto(run.clock, i, this.probe);
      if ((run.x - other.x) ** 2 + (run.z - other.z) ** 2 < 0.73 ** 2) return true;
    }
    return false;
  }
  sample(seconds, i) {
    return this.sampleInto(seconds, i);
  }
  sampleInto(seconds, i, out) {
    if (this.retired[i]) return null;
    const { run, trail, count } = this;
    const { course } = run;
    const side = i % 2 ? 1 : -1;
    const time = this.time(seconds, i);
    const p = trail.at(clamp(time, 0, trail.duration), i, out);
    const forward = p.d - run.d;
    const distance = Math.abs(forward);
    const strength = smooth((43 - distance) / 34);
    const last = trail.lines[i % 2].at(-1)[22] * 0.01;
    const remaining = Math.max(0, last - p.d);
    const tail = 6.52 + 3.89 * Math.floor((count - i - 1) * 0.5) + (i % 3) * 0.463;
    const braking = clamp(1 - remaining / (2 * tail), 0, 1);
    const park = smooth(1 - remaining / (2 * tail + 24));
    if (!strength && !park) return p;
    const d = p.d + (course.length - last) * park - tail * braking * braking;
    const q = course.at(d);
    const direction = this.yieldSide[i] || side;
    const playerOffset = run.p.offset;
    const target = Math.max(5.1 + 0.246 * direction * p.offset, direction * playerOffset + 3.42);
    let free = Math.min(8.91, edgeAt(this.id, d, direction) - 1.2);
    for (const a of this.margin)
      if (direction === a.side)
        free = Math.min(free, mix(a.width, 9, smooth((Math.abs(a.d - d) - 3) / 18)));
    let x = mix(p.offset, direction * Math.min(free, target), strength);
    x = mix(x, side * (9.18 + 1.195 * Math.cos(i * 2.7 + 0.3)), park);
    // Acomodar el giro y la flexión al salir de la trazada. No se
    // modifica la postura, velocidad ni trayectoria del jugador.
    const normal = wrap(p.yaw - q.yaw);
    const rest = smooth(braking);
    const load = (1 - 0.682 * strength) * (1 - park);
    const facing = (i % 3 === 2 ? 1 : -1) * side * (1.498 + 0.243 * Math.sin(2.2 * i));
    const turn = mix(park * side * 0.389, facing, rest);
    p.yaw = q.yaw + normal * load + turn;
    p.x = q.x + Math.cos(q.yaw) * x;
    p.z = q.z + Math.sin(q.yaw) * x;
    p.d = d;
    p.offset = x;
    p.skiAngle *= load;
    p.bank *= load;
    p.edge *= load;
    p.height *= load;
    p.crouch *= 1 - rest;
    p.wedge *= 1 - rest;
    p.speed *= 1 - braking;
    p.pole *= 1 - park;
    p.brake = mix(p.brake, 0.542 * (1 - rest), park);
    p.flex = mix(p.flex, 0.13, rest);
    return p;
  }
}

// Usar los mismos huesos y prendas del jugador para el primer plano. La
// malla y sus buffers se reutilizan entre personas, igual que las instancias.
class MovingAthlete extends Athlete {
  constructor() {
    super();
    this.deformed = true;
    this.compact = true;
    this.gesture = {};
  }
  freeze() {
    return this;
  }
  dress(p, coat, camera, time, identity, player, pack = true) {
    this.filter = ((coat + 1) % 3) - 1;
    this.outfit.dress(coat, pack);
    ridingGesture(this.gesture, p, time, identity, player);
    this.pose(p, true, camera);
  }
}
function distant(color, lean, detail, bare) {
  const m = visitor(color, detail, false, false, !bare && clothes(color).pack);
  const v = m.v;
  for (let j = 0; j < v.length; j += 7) {
    const y = v[j + 1];
    const knee = clamp((y - 0.24) * 2.12, 0, 1);
    const hip = clamp((y - 0.61) * 1.95, 0, 1);
    const chest = clamp((y - 0.9) * 1.26, 0, 1);
    v[j] += lean * (0.097 * knee + 0.087 * hip - 0.04 * chest);
    v[j + 1] -= 0.13 * hip + 0.051 * chest;
    v[j + 2] += -0.114 * knee + 0.136 * hip - 0.177 * chest;
  }
  return m;
}

// Al abandonar el primer plano siguen siendo las mismas tablas de 1,92 m.
// Quitar el desfase de las botas de la cola: la trazada da el de cada pie.
function sliding(color, detail, bare) {
  const { ski } = clothes(color),
    pack = !bare && clothes(color).pack;
  const m = visitor(color, detail, false, false, pack);
  const v = m.v;
  const glove = 0.275 + (color % 2) * 0.066;
  for (let j = 0; j < v.length; j += 7) {
    const x = v[j],
      y = v[j + 1],
      side = Math.sign(x);
    // Abrir los codos y adelantar los puños. Las cestas siguen el giro del
    // esquiador y se apoyan de nuevo al detenerse.
    if (y >= 0.9) {
      const reach = smooth((Math.abs(x) - 0.194) / 0.027) * smooth((1.36 - y) / 0.18);
      v[j] += side * (0.39 - glove) * reach;
      v[j + 2] -= (0.07 + 0.1 * smooth((0.07 - v[j + 2]) / 0.2)) * reach;
      continue;
    }
    if (Math.abs(x) > 0.26) {
      v[j] += side * (0.58 - 1.25 * glove);
      v[j + 2] += 0.13;
      continue;
    }
    const stagger = side * (color % 2 ? 0.052 : -0.064);
    v[j + 2] -= stagger * smooth((0.9 - y) / 0.33);
    const z = v[j + 2];
    if (y < 0.17 && Math.abs(z) > 0.3) {
      v[j + 2] *= z > 0 ? 1.18 : detail ? 1.14 : 1.31;
    }
    // El acento del puño de la bota es el del esquí, igual que en equipo.js.
    if (y > 0.17 && y < 0.35 && v[j + 3] > 0.55 && (v[j + 4] < 0.25 || v[j + 5] > 0.6)) {
      const shade = v[j + 3] / (color % 2 ? 0xc3 : 0xea);
      v[j + 3] = (ski >> 16) * shade;
      v[j + 4] = ((ski >> 8) & 255) * shade;
      v[j + 5] = (ski & 255) * shade;
    }
  }
  return m;
}

export class Skiers {
  constructor(packed) {
    const routes = JSON.parse(new TextDecoder().decode(bytes(packed)));
    this.routes = routes.map((t) => new Downhill(t));
    this.visible = [];
    this.traffic = new PassingSound();
    this.wakes = [];
    this.people = [];
    this.close = [];
    this.slots = [{}, {}, {}];
    this.candidate = point();
  }
  // La distancia decide quién entra, pero un adelantamiento entre dos vecinos
  // no obliga a cambiar de ropa ni a reenviar ambas mallas a la tarjeta.
  assignSlots() {
    const { close, slots } = this;
    let occupied = 0;
    for (const person of close) {
      for (let j = 0; j < close.length; j++) {
        if (occupied & (1 << j)) continue;
        if (person.focus || (slots[j].trail === person.trail && slots[j].i === person.i)) {
          person.slot = j;
          occupied |= 1 << j;
          break;
        }
      }
    }
    for (const person of close) {
      if (person.slot < 0) {
        let j = 0;
        while (occupied & (1 << j)) j++;
        person.slot = j;
        occupied |= 1 << j;
      }
      const slot = slots[person.slot];
      slot.trail = person.trail;
      slot.i = person.i;
    }
    for (let j = close.length; j < slots.length; j++) slots[j].trail = null;
  }
  place(w) {
    this.visible.length = 0;
    this.traffic.reset();
    w.state.crossing = null;
    w.stats.skiers = 0;
    const partner = w.state.company;
    if (this.partner !== partner) {
      this.partner = partner;
      this.people.length = this.close.length = 0;
      for (const slot of this.slots) slot.trail = null;
      for (const wake of this.wakes) {
        wake.route = wake.lastPoint = wake.painted = wake.spray = null;
        wake.tracks.clear();
        wake.scene.visible = false;
      }
    }
    if (!w.near || w.state.style !== 1) return;
    this.far = w.cpu ? 168 : w.quality === 0 ? 253 : 418;
    if (this.arrivals) this.visible.push(...this.arrivals.place(w, this.far));
    if (partner) this.visible.push(partner);
    else if (w.state.exploring)
      for (const trail of this.routes)
        if (trail.id === w.state.observer || trail.within(w, this.far)) this.visible.push(trail);
    if (this.visible.length) w.animate = true;
    this.move(w);
  }
  move(w) {
    w.stats.skiers = 0;
    if (w.near && w.state.style === 1) this.arrivals?.watch(w);
    this.traffic.reset(w.state.company?.run, w.camera.matrixWorld?.elements);
    const { people, close } = this;
    const limit = w.cpu ? 10 : w.quality === 0 ? 21 : 34;
    const view = w.camera.matrixWorldInverse.elements;
    close.length = 0;
    let count = 0;
    let nearest = w.cpu ? 15 : 35,
      passing = null,
      following = null,
      second = w.quality === 2 ? 31 : 22;
    for (const trail of this.visible) {
      const dem = trail.surface ?? w.dem;
      trail.gather?.(w.state.seconds);
      for (let j = 0; j < trail.count; j++) {
        const p = trail.sampleInto
          ? trail.sampleInto(w.state.seconds, j, this.candidate)
          : trail.sample(w.state.seconds, j);
        if (!p) continue;
        const i = trail.key?.(j) ?? j;
        if (this.traffic.listener) this.traffic.add(p);
        const { x, z } = p;
        const base = dem.get(x, z),
          d = w.distance(x, base + 0.88, z, 2.4, this.far);
        if (d < 0 || d < 0.62) continue;
        if (d > 115 && w.hidden(x, base + 1.4, z)) continue;
        // Sólo se sobrescriben los descartes. Al entrar en escena la muestra
        // pertenece a la persona y puede sobrevivir en su estela.
        if (p === this.candidate) this.candidate = point();
        const person = (people[count] ??= {});
        person.trail = trail;
        person.i = i;
        person.p = p;
        person.d = d;
        person.base = base;
        person.slot = -1;
        person.focus = i === 0 && trail.id === w.state.observer;
        count++;
        if (d >= limit && !person.focus) continue;
        // Tres plazas articuladas. Favorecer a quien ocupa más pantalla
        // y conservar a los que están detrás para la sombra y el sonido.
        const depth = -(view[2] * x + view[6] * (base + 0.88) + view[10] * z + view[14]);
        person.score = person.focus ? -1 : d + (depth < 0.3 ? limit : 0);
        let slot = 0;
        while (slot < close.length && close[slot].score <= person.score) slot++;
        if (slot < 3) {
          if (slot < 2 && close[1]) close[2] = close[1];
          if (slot === 0 && close[0]) close[1] = close[0];
          close[slot] = person;
        }
      }
    }
    this.assignSlots();
    for (let k = 0; k < count; k++) {
      const person = people[k];
      const { p, d, i, trail, base, focus } = person;
      const { x, z, yaw } = p;
      const dem = trail.surface ?? w.dem;
      const sn = Math.sin(yaw),
        cs = Math.cos(yaw),
        r = 0.73;
      const front = dem.get(x + sn * r, z - cs * r),
        back = dem.get(x - sn * r, z + cs * r);
      const slope = clamp((front - back) / (2 * r), -1, 1);
      if (p.speed > 0.72 && (d < nearest || d < second)) {
        if (d < nearest) {
          if (passing && nearest < second) {
            second = nearest;
            following = passing;
          }
          nearest = d;
          passing = person;
        } else {
          second = d;
          following = person;
        }
      }
      const y = Math.max(base, (front + back) * 0.5) + p.height;
      const color = trail.coat?.(i) ?? (i * 5 + trail.id) % jackets.length;
      const slot = person.slot;
      if (slot !== -1) {
        const g = w.batches.use('esquiando' + slot, () => new MovingAthlete(), 1, true, true);
        p.y = y;
        p.pitch = Math.atan(slope);
        p.airborne = p.height > 0.025;
        p.roll = Math.atan(
          (dem.get(x + cs * 0.5, z + sn * 0.5) - dem.get(x - cs * 0.5, z - sn * 0.5)) * Math.cos(p.pitch)
        );
        g.model.compact = !focus;
        if (w.renderer?.lighting) g.model.lighting = w.renderer.lighting;
        if (w.cpu && w.renderer?.api) g.model.exposure = w.renderer.api.visibility(x, z);
        g.model.dress(
          p,
          color,
          w.camera,
          w.state.seconds,
          (trail.id % 113) + 7 * i,
          trail.run,
          !trail.bare
        );
        g.add(0, 0, 0);
        if (g.mesh) {
          if (focus) {
            w.batches.hero = g.model;
            g.mesh.layers.disable(2);
          } else g.mesh.layers.enable(2);
        }
      } else {
        const angle = yaw + p.skiAngle;
        const detail = d < (w.cpu ? 43 : 91);
        const lean = w.cpu ? (p.bank > 0.15 ? 1 : p.bank < -0.15 ? -1 : 0) : 0;
        const group = w.batches.use(
          'viraje' + color + '-' + lean + detail + (trail.bare ? 'silla' : ''),
          () => (w.cpu ? distant(color, lean, detail, trail.bare) : sliding(color, detail, trail.bare)),
          4,
          detail,
          true
        );
        if (!w.cpu && group.skier) {
          // Mismos apoyos y carga que Athlete.pose. El peralte se atenúa
          // a distancia para no consultar más terreno en los lotes lejanos.
          const cross =
            d < 72 && p.height <= 0.025
              ? (dem.get(x + cs * 0.5, z + sn * 0.5) - dem.get(x - cs * 0.5, z - sn * 0.5)) *
                smooth((72 - d) / 24)
              : 0;
          const pressure = p.pressure - 0.5;
          const rest = 1 - smooth(p.speed / 4.1);
          const phase = ((trail.id % 113) + 7 * i) * 2.39996323;
          const weight = 0.042 * rest * Math.sin(w.state.seconds * 1.21 + phase * 1.31);
          const turn = clamp(0.593 * Math.sin(p.bank) + 0.21 * pressure + weight, -0.56, 0.56);
          const load = Math.min(1, Math.abs(p.bank) * 1.31 + Math.abs(pressure));
          const glide = smooth((p.speed - 3) / 17) * (1 - p.crouch);
          const lower = clamp(
            p.crouch +
              (0.368 - 0.183 * load) * glide +
              3.45 * p.flex +
              0.1 * p.impact +
              0.3 * Math.abs(p.bank) +
              (p.height > 0.025 ? 0.81 : 0),
            0,
            1.22
          );
          group.skier(x, y + 0.017, z, angle, 1, slope, d, turn, lower, p, cross, 1 - rest);
        } else {
          const size = 0.89 + 0.016 * color;
          group.add(x, y + 0.017, z, angle, size, size, size, slope * size, 1, d);
        }
      }
    }
    w.stats.skiers = count;
    people.length = count;
    this.traffic.finish();
    w.state.crossing = null;
    if (passing && w.renderer && !w.state.wake && (w.quality > 0 || w.state.photo)) {
      // Al adelantar a alguien, conservar su historia de huellas aunque
      // el vecino más cercano pase a ser el segundo. Dos estelas como máximo.
      if (w.cpu || w.renderer.slow > 0) following = null;
      const { wakes } = this;
      if (wakes[1] && (this.matches(wakes[1], passing) || this.matches(wakes[0], following))) {
        const first = wakes[0];
        wakes[0] = wakes[1];
        wakes[1] = first;
      }
      this.trace(w, passing, 0);
      if (following) this.trace(w, following, 1);
      if (wakes[1]) wakes[1].scene.visible = !!following;
      w.state.crossing = this.crossing;
    }
  }
  matches(wake, skier) {
    return skier && wake.route === skier.trail && wake.index === skier.i;
  }
  trace(w, { trail, i, p }, slot) {
    const { gpu, u, lighting } = w.renderer;
    let wake = this.wakes[slot];
    if (!wake) {
      wake = this.wakes[slot] = new Wake(w.dem, gpu, u);
      this.crossing ??= { scene: new Group(), bodies: wake.bodies };
      this.crossing.scene.add(wake.scene);
    }
    wake.scene.visible = true;
    wake.nearby(trail, i, p, w.state, w.camera, lighting);
  }
}
