import { bootLift } from './cuerpo.js';
import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, mix, smooth, wrap } from './dem.js';
import { gateJolt } from './palos.js';
import { t } from './idioma.js';

export const SPOTS = [
  { name: t('lugar.estacion'), x: -560, z: 170, eye: [-4150, 4860, -5510], offset: 20 },
  { name: 'Cogulla', x: -2241, z: 852, eye: [-2950, 2630, -583], offset: -145 },
  { name: 'Pico Gallinero', lift: 'Gallinero', x: -1236, z: 2467, eye: [-1950, 3040, 1255], offset: -45 },
  { name: 'Cota 2000', x: -2090, z: -306, eye: [-2530, 2370, -985], offset: 0 },
  { name: 'Ampriu', x: -92, z: 360, eye: [610, 2410, -611], offset: 66 },
  { name: 'Castanesa', x: 2969, z: 1377, eye: [3580, 2510, 554], offset: 52 },
  { name: 'El Molino', x: -2333, z: -2635, eye: [-2902, 1950, -3274], offset: 54 },
  { name: 'Rincón del Cielo', x: -2850, z: 486, eye: [-3558, 2735, -445], offset: 0 },
  { name: 'Basibé', x: 1613, z: 1586, eye: [740, 2695, 772], offset: 0 },
  {
    name: t('lugar.labert'),
    x: -2484,
    z: -504,
    eye: [-2524, 2046, -449],
    offset: 8,
    near: true,
    foot: [-2471, -486],
  },
  {
    name: t('lugar.cogulla'),
    lift: 'Cogulla',
    x: -2092.19,
    z: -65.09,
    eye: [-2109, 2091, -45],
    offset: 10,
    near: true,
    foot: [-2099, -64],
  },
  {
    name: t('lugar.molino'),
    lift: 'El Molino',
    x: -2335,
    z: -2640,
    eye: [-2357, 1512, -2658],
    offset: 2.55,
    near: true,
    foot: [-2341, -2643],
  },
  {
    name: t('lugar.basibe'),
    lift: 'Basibé',
    x: -10,
    z: 521,
    eye: [-34, 1918, 528],
    offset: 2.71,
    near: true,
    foot: [-19, 524],
  },
  {
    name: t('lugar.terraza'),
    x: -2116,
    z: -322,
    eye: [-2137, 2010, -285],
    offset: 3.64,
    near: true,
    foot: [-2117, -303],
  },
  {
    name: t('lugar.cintas'),
    x: -4,
    z: 482,
    eye: [-34, 1914.6, 491],
    offset: 1.4,
    near: true,
    foot: [-32, 487],
  },
  {
    name: t('lugar.sarrau'),
    lift: 'Sarrau',
    x: -2026.08,
    z: -254.6,
    eye: [-2049, 2003, -255],
    offset: 4.08,
    near: true,
    foot: [-2035, -251],
  },
  {
    name: t('lugar.castanesa'),
    lift: 'Castanesa',
    x: 2970.53,
    z: 1380.77,
    eye: [2985, 2045, 1363],
    offset: 5.37,
    near: true,
    foot: [2974, 1372],
  },
];

const lerp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));
// Lleva un punto pensado para Cogulla a otra ladera: se traslada al punto
// medio entre salida y meta, se gira con el rumbo del descenso y se escala
// con la distancia en planta. Lo usan la portada y el vuelo de entrada.
export function alongSlope(c, [x, y, z]) {
  const a = c.nodes[0],
    b = c.finish;
  const bearing = Math.atan2(b.x - a.x, a.z - b.z) - 0.13007;
  const scale = Math.hypot(b.x - a.x, b.z - a.z) / 1156;
  const dx = (x + 2165.58) * scale,
    dz = (z - 278.79) * scale;
  const cs = Math.cos(bearing),
    sn = Math.sin(bearing);
  return [
    (a.x + b.x) * 0.5 + cs * dx - sn * dz,
    (a.y + b.y) * 0.5 + (y - 2181.65) * scale,
    (a.z + b.z) * 0.5 + sn * dx + cs * dz,
  ];
}
export class Rig {
  constructor(survey) {
    this.survey = survey;
    this.cam = new PerspectiveCamera(50, 1, 0.16, 52000);
    this.p = this.cam.position;
    this.pivot = new Vector3();
    this.dir = new Vector3();
    this.ray = new Vector3();
    this.projected = new Vector3();
    this.yaw = 0;
    this.pitch = -0.5;
    this.r = 2250;
    this.mode = 'orbit';
    this.roll = 0;
    this.walkSpeed = 3.1;
    this.speed = 1;
    this.motion = null;
    this.skiReady = false;
    this.jolt = this.lastHit = 0;
  }
  // Golpe de la recepción. Tres ondas de periodo inconmensurable que se apagan
  // en medio segundo, función del reloj de la bajada: una pausa o una
  // repetición encuentran siempre el mismo gesto. Los ojos compensan más que
  // la cámara que persigue. En recta el horizonte no tiembla nunca.
  knock(s, dt, chase, stable, reset) {
    if (stable || reset) this.jolt = this.lastHit = 0;
    if (stable) return null;
    const hit = s.airborne ? 0 : clamp(s.impact || 0, 0, 1.3);
    this.jolt = Math.max(hit > this.lastHit + 0.04 ? hit : 0, this.jolt * Math.exp(-4.6 * dt));
    this.lastHit = hit;
    // Un golpe contra una puerta se suma al de la recepción.
    const gate = gateJolt(s, chase);
    // Mientras se recupera el equilibrio la mirada se mece con los brazos.
    const sway = Math.max(0, (s.spread ?? 0) - 1) * (chase ? 0.005 : 0.013);
    if (this.jolt < 0.02 && !sway) return gate;
    const force = (chase ? 0.0135 : 0.0084) * this.jolt ** 1.5;
    const t = s.clock || 0;
    return {
      pitch: force * (Math.sin(t * 57.3) + 0.6 * Math.sin(t * 91.7 + 1.3)) +
        0.6 * sway * Math.sin(7.5 * t + 1) +
        (gate?.pitch ?? 0),
      yaw: force * 0.62 * (Math.sin(t * 49.1 + 2.1) + 0.5 * Math.sin(t * 83.9)) + (gate?.yaw ?? 0),
      roll: force * 0.9 * Math.sin(t * 41.7 + 0.7) + sway * Math.sin(7.5 * t) + (gate?.roll ?? 0),
    };
  }
  resize(w, h) {
    this.w = w;
    this.h = h;
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld(true);
  }
  orient(fov = 54, roll = 0) {
    const c = this.cam;
    c.rotation.set(this.pitch, -this.yaw, roll, 'YXZ');
    if (Math.abs(fov - c.fov) > 0.0001) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld(true);
    this.dir.set(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
  }
  orbitPos() {
    this.pitch = clamp(this.pitch, -1.548, -0.035);
    this.r = clamp(this.r, 3, 12100);
    const dist = this.r * Math.cos(this.pitch);
    this.p.set(
      this.pivot.x - dist * Math.sin(this.yaw),
      this.pivot.y - this.r * Math.sin(this.pitch),
      this.pivot.z + dist * Math.cos(this.yaw)
    );
    const minY =
      (this.walkways?.floor(this.p.x, this.p.z) ?? this.survey.get(this.p.x, this.p.z)) +
      Math.max(1.7, this.r * 0.00085);
    if (this.p.y < minY) {
      this.p.y = minY;
      this.pitch = Math.atan2(this.pivot.y - this.p.y, dist);
      this.r = Math.hypot(dist, this.p.y - this.pivot.y);
    }
  }
  look(eye, target) {
    this.pivot.copy(target);
    this.p.copy(eye);
    const v = target.clone().sub(eye);
    this.r = v.length();
    this.yaw = Math.atan2(v.x, -v.z);
    this.pitch = Math.asin(v.y / this.r);
    this.orbitPos();
  }
  home() {
    this.foot = null;
    this.mode = 'orbit';
    this.motion = null;
    const narrow = this.w / this.h < 0.94 || this.w < 445;
    const compact = clamp((778 - this.h) / 180, 0, 1.25);
    const shortView = this.w < 445 ? clamp(65 + (470 - this.h) * 0.23, 65, 90) : 65;
    const look = narrow ? [-1970, 1990 - 260 * compact, 260] : [-1300, 2110, 355];
    const eye = narrow ? [-3330, 2940, -1710] : [-3110, 2855, -1440];
    const scene = (v) => {
      const c = this.course;
      if (!c || c.def.slug === 'cogulla') return new Vector3(...v);
      // Enmarca cada ladera respecto de la dirección real de su descenso.
      const [x, y, z] = alongSlope(c, v);
      return new Vector3(x, y + (c.def.slug === 'ampriu' ? 18 : 0), z);
    };
    this.look(scene(eye), scene(look));
    this.homeFov = narrow
      ? Math.max(clamp(65 + (0.47 - this.w / this.h) * 53, 65, 83), shortView)
      : clamp(54 - (this.w / this.h - 1) * 8, 38, 53);
    this.orient(this.homeFov);
  }
  bookmark(i, animate = true) {
    const b = SPOTS[i];
    this.foot = b.foot;
    const target = new Vector3(b.x, this.survey.base(b.x, b.z) + b.offset, b.z);
    const eye = new Vector3(...b.eye);
    if (this.w / this.h < 1) eye.sub(target).multiplyScalar(1.23).add(target);
    this.move(eye, target, animate);
  }
  move(eye, target, animate = true, duration = 1.1) {
    this.mode = 'orbit';
    this.motion = null;
    const origin = this.p.clone(),
      a0 = this.yaw,
      p0 = this.pitch;
    this.look(eye, target);
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.motion = {
        origin,
        a0,
        p0,
        eye: this.p.clone(),
        target: target.clone(),
        angle: wrap(this.yaw - a0),
        pitch: this.pitch,
        elapsed: 0,
        duration,
        extra: Math.min(1300, 0.19 * origin.distanceTo(eye)),
      };
      this.p.copy(origin);
      this.yaw = a0;
      this.pitch = p0;
    } else this.orient(55);
  }
  interrupt() {
    if (!this.motion) return;
    this.motion = null;
    this.anchor();
  }
  anchor() {
    const hit = this.pick(this.w / 2, this.h / 2);
    if (hit && hit.d < 10000 && hit.d > 3 && this.survey.inCore(hit.x, hit.z)) {
      this.r = hit.d;
      this.pivot.set(hit.x, hit.y, hit.z);
    } else {
      const x = clamp(this.p.x + this.dir.x * 440, -3970, 3970),
        z = clamp(this.p.z + this.dir.z * 440, -3220, 3220);
      this.look(this.p.clone(), new Vector3(x, this.survey.get(x, z), z));
    }
  }
  focus(x, z, r) {
    x = clamp(x, -3998, 3998);
    z = clamp(z, -3248, 3248);
    const y = this.survey.get(x, z);
    if (this.mode === 'orbit') {
      const to = new Vector3(x, y, z),
        dist = r || clamp(this.r * 0.42, 80, 2650);
      const a = clamp(-this.pitch, 0.38, 1.4);
      this.move(
        new Vector3(
          x - Math.sin(this.yaw) * dist * Math.cos(a),
          y + dist * Math.sin(a),
          z + Math.cos(this.yaw) * dist * Math.cos(a)
        ),
        to,
        true,
        0.68
      );
    } else {
      this.p.set(x, y + (this.mode === 'walk' ? 1.68 : 105), z);
      if (this.mode === 'walk') this.walkways?.enter(this.p);
    }
  }
  setMode(next) {
    if (next === this.mode) return;
    this.interrupt();
    const old = this.mode;
    if (next === 'orbit') this.anchor();
    if (next === 'walk') {
      if (old === 'orbit') {
        this.p.copy(this.pivot);
        if (this.foot && Math.hypot(this.p.x - this.foot[0], this.p.z - this.foot[1]) < 35) {
          this.p.x = this.foot[0];
          this.p.z = this.foot[1];
        }
        this.pitch = -0.17;
        if (Math.hypot(this.p.x + 2241, this.p.z - 852) < 65) this.yaw = 1.664;
      }
      this.p.x = clamp(this.p.x, -3999, 3999);
      this.p.z = clamp(this.p.z, -3249, 3249);
      this.p.y = this.survey.get(this.p.x, this.p.z) + 1.68;
      this.walkways?.enter(this.p);
      if (old === 'fly') this.pitch = clamp(this.pitch, -0.28, 0.25);
    }
    if (next === 'fly' && old === 'walk') this.p.y += 12;
    this.mode = next;
  }
  pick(x, y) {
    this.ray
      .set((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0.1)
      .unproject(this.cam)
      .sub(this.p)
      .normalize();
    return this.survey.hit(this.p, this.ray);
  }
  rotate(dx, dy, pan = false) {
    this.interrupt();
    if (this.mode === 'orbit') {
      if (pan) this.pan(-dx, dy);
      else {
        this.yaw = wrap(this.yaw + dx * 0.0046);
        this.pitch = clamp(this.pitch + dy * 0.004, -1.548, -0.045);
      }
    } else {
      this.yaw = wrap(this.yaw - dx * 0.0032);
      this.pitch = clamp(this.pitch + dy * 0.0032, -1.48, 1.48);
    }
  }
  pan(dx, dz) {
    const factor = (this.r * 1.03) / this.h;
    const sx = (dx * Math.cos(this.yaw) + dz * Math.sin(this.yaw)) * factor;
    const sz = (dx * Math.sin(this.yaw) - dz * Math.cos(this.yaw)) * factor;
    this.pivot.x = clamp(this.pivot.x + sx, -3999, 3999);
    this.pivot.z = clamp(this.pivot.z + sz, -3249, 3249);
    this.pivot.y = this.survey.get(this.pivot.x, this.pivot.z);
  }
  wheel(delta, x, y) {
    this.interrupt();
    const factor = Math.exp(clamp(delta, -320, 320) * 0.00138);
    if (this.mode === 'orbit') {
      if (factor < 1 && x != null && this.r > 30) {
        const hit = this.pick(x, y);
        if (hit && this.survey.inCore(hit.x, hit.z)) {
          this.pivot.lerp(new Vector3(hit.x, hit.y, hit.z), 1 - factor);
          this.pivot.y = this.survey.get(this.pivot.x, this.pivot.z);
        }
      }
      this.r = clamp(this.r * factor, 3, 12000);
    } else if (this.mode === 'fly') {
      const h = Math.max(15, this.p.y - this.survey.get(this.p.x, this.p.z));
      this.p.addScaledVector(this.dir, (1 - factor) * h);
    } else this.walkSpeed = clamp(this.walkSpeed / factor, 1, 14);
  }
  update(dt, keys, joy, home = false) {
    const right = +keys.has('KeyD') - keys.has('KeyA') + joy.x;
    const forward = +keys.has('KeyW') - keys.has('KeyS') + joy.z;
    const vert = +keys.has('KeyE') - keys.has('KeyQ');
    const horiz = +keys.has('ArrowRight') - keys.has('ArrowLeft');
    const up = +keys.has('ArrowUp') - keys.has('ArrowDown');
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const moved = right || forward || vert || horiz || up;
    if (moved) this.interrupt();
    if (this.motion) {
      const m = this.motion;
      const t = smooth((m.elapsed += dt) / m.duration);
      this.p.lerpVectors(m.origin, m.eye, t);
      this.p.y += Math.sin(t * Math.PI) * m.extra;
      this.yaw = m.a0 + t * m.angle;
      this.pitch = m.p0 + t * (m.pitch - m.p0);
      this.p.y = Math.max(this.p.y, this.survey.get(this.p.x, this.p.z) + 2);
      if (t >= 1) {
        this.motion = null;
        this.look(m.eye, m.target);
      }
      this.orient(55);
      return true;
    }
    if (horiz || up) {
      this.yaw += horiz * dt * 1.23;
      this.pitch = clamp(this.pitch + up * dt * 0.93, -1.48, this.mode === 'orbit' ? -0.06 : 1.48);
    }
    let fov = home ? this.homeFov : 55;
    if (this.mode === 'orbit') {
      if (right || forward) this.pan(right * this.h * dt * 0.47, forward * this.h * dt * 0.47);
      if (vert) this.r *= Math.exp(-vert * dt * 1.45);
      this.orbitPos();
    } else {
      const walk = this.mode === 'walk';
      const alt = this.p.y - this.survey.get(this.p.x, this.p.z);
      const speed = (walk ? this.walkSpeed : clamp(24 + alt * 0.42, 17, 370)) * (fast ? 3.7 : 1) * dt;
      const amount = speed / Math.max(1, Math.hypot(right, forward));
      const d = forward * (walk ? 1 : Math.cos(this.pitch));
      const nextX = clamp(
        this.p.x + (right * Math.cos(this.yaw) + d * Math.sin(this.yaw)) * amount,
        walk ? -3999 : -12700,
        walk ? 3999 : 12700
      );
      const nextZ = clamp(
        this.p.z + (right * Math.sin(this.yaw) - d * Math.cos(this.yaw)) * amount,
        walk ? -3249 : -12700,
        walk ? 3249 : 12700
      );
      if (walk && this.walkways) this.walkways.move(this.p, nextX, nextZ);
      else {
        const floor = this.walkways?.floor(nextX, nextZ) ?? this.survey.get(nextX, nextZ);
        this.p.x = nextX;
        this.p.z = nextZ;
        this.p.y = walk
          ? floor + 1.68
          : clamp(this.p.y + (forward * Math.sin(this.pitch) + vert) * speed, floor + 1.65, 12800);
      }
      fov = walk ? 72 : 62;
    }
    this.orient(fov);
    return !!moved;
  }
  ski(s, dt, chase, reset = false, stable = false) {
    // Separar la mirada de la orientación de los esquís. En un derrape se
    // sigue viendo la salida de la curva y en el aire se mantiene el horizonte.
    const blend = (a, b, k) => (reset || a === undefined ? b : lerp(a, b, k, dt));
    const follow = (a, b, k) => (reset || a === undefined ? b : a + wrap(b - a) * (1 - Math.exp(-k * dt)));
    const intensity = stable ? 0 : 1;
    // Los ojos buscan la salida mientras se aligera el esquí de fuera.
    // En derrape manda la trayectoria, no la orientación de las espátulas.
    const moving = stable || s.airborne ? 0 : smooth((s.speed - 2) / 10);
    const slip = moving * smooth(((s.skid || 0) - 0.12) / 0.7);
    const entry = clamp((s.steer || 0) - 0.56 * (s.edge || 0), -1, 1);
    const lead = moving * entry * (1 - (s.brake || 0)) * (1 - slip);
    const anticipate = clamp(
      0.112 * s.turn +
        (0.129 - 0.097 * slip) * (s.skiAngle + s.airTurn) +
        0.084 * lead +
        0.145 * (s.gaze ?? 0),
      -0.28,
      0.28
    );
    this.turnLook = blend(this.turnLook, anticipate, 8);
    const angle = s.yaw + this.turnLook * (stable ? 0.38 : 1);
    const far = s.snow.grade(s.x, s.z, angle, clamp(5 + s.speed * 0.24, 5, 12));
    const descent = Math.atan(far);
    const face = mix(s.pitch, descent, s.airborne ? 0.83 : stable ? 0.78 : 0.54);
    // Al mirar paralelos a la nieve, una pista de 35° y una de 10° acaban
    // con la misma fuga en pantalla. El cuello compensa parte de la caída
    // a partir de cuatro grados. No se toca la escala del terreno ni el
    // ángulo físico de los esquís. En el aire manda la ladera de aterrizaje.
    const fall = Math.max(0, -face - 0.07);
    // Mantener el valle como referencia en las palas fuertes. El ajuste
    // depende del desnivel sostenido en el sentido de marcha. Así no se
    // activa con cada bache, ni al cruzar la ladera horizontalmente.
    const wall = intensity * smooth((-descent - 0.20) / 0.48);
    // La velocidad va en m/s. La postura deja de cambiar a 86,4 km/h.
    // La posición estable conserva la distancia y la óptica anteriores.
    const pace = intensity * smooth((s.speed - 3) / 21);
    const narrow = this.w / this.h < 0.87;
    const bump = clamp(0.67 * s.flex + 0.019 * s.flexRate, -0.085, 0.144);
    // El visor sigue el trabajo de piernas y pecho una sola vez. La cámara
    // estable mantiene su encuadre y los visitantes no tienen estos canales.
    const body = !stable && Number.isFinite(s.seat);
    const bend = body ? s.seat - 0.1 : s.crouch;
    const support = body ? s.balance : 0.43 * Math.sin(s.bank) + 0.17 * (s.pressure - 0.5);
    if (chase) {
      // Amortiguar el ángulo y la altura relativa, sin retrasar la traslación
      // según los FPS ni alejar el personaje del jugador al ganar velocidad.
      this.followYaw = follow(
        this.followYaw,
        s.yaw + 0.07 * (s.airTurn + s.skiAngle) + 0.074 * lead,
        stable ? 9 : 5.7
      );
      const r = 4.6 + (stable ? Math.min(s.speed, 26) * 0.052 : -0.98 * pace) + (narrow ? 0.62 : 0);
      const x = s.x - Math.sin(this.followYaw) * r,
        z = s.z + Math.cos(this.followYaw) * r;
      const floor = s.snow.height(x, z);
      // En un salto corto el encuadre sigue la nieve. En rasantes grandes
      // se limita la separación para no sacar al jugador por arriba.
      const airborne = Math.min(0.82, s.height * 0.88);
      this.airLift = blend(this.airLift, airborne, 29);
      const pivot = s.y - this.airLift;
      const rise =
        2.49 -
        0.365 * wall -
        0.74 * pace -
        clamp(Math.tan(face), -1.08, 0.82) * r -
        0.18 * bend -
        (body ? 0 : 0.61 * moving * bump);
      this.boom = blend(this.boom, Math.max(floor - pivot + 1.96 - 0.42 * pace - 0.20 * wall, rise), 6.8);
      this.p.set(x, Math.max(pivot + this.boom, floor + 1.48 - 0.18 * pace), z);
      this.yaw = this.followYaw + clamp(0.19 * wrap(angle - this.followYaw), -0.12, 0.12);
      this.liftLook = blend(this.liftLook, Math.min(0.226, 0.389 * fall + 0.012 * wall), 7.6);
      const gaze = Math.atan2(pivot + 1.6 - 0.42 * pace - this.p.y, r) + 0.029 + this.liftLook;
      // Reservar sitio para las colas incluso al cambiar de rasante.
      const boots = Math.atan2(pivot - this.p.y, r);
      this.pitch = Math.min(gaze, boots + (narrow ? 0.447 : 0.394));
      const shake = this.knock(s, dt, true, stable, reset);
      if (shake) {
        this.pitch += shake.pitch;
        this.yaw += shake.yaw;
      }
      // Abrir el campo por encima de la velocidad de crucero. Los bordes de
      // la pista pasan más deprisa sin alejar al esquiador.
      const rush = intensity * smooth((s.speed - 15) / 21);
      this.surge = blend(this.surge, pace * 8 + rush * (narrow ? 2.5 : 4.5), 3.6);
      this.orient((narrow ? 68 : 61) + this.surge, -intensity * s.bank * 0.062 + (shake?.roll ?? 0));
    } else {
      const lean = clamp((body ? 0.78 : 1) * support + 0.065 * lead, -0.48, 0.48);
      const lift = body
        ? 1.447 +
          0.8 * bootLift(s) -
          0.307 * bend -
          0.132 * (s.fold - 0.34) -
          0.064 * Math.abs(s.bank) -
          0.067 * pace
        : 1.425 -
          0.322 * s.crouch -
          0.115 * Math.abs(s.bank) -
          0.09 * s.push -
          intensity * bump -
          pace * (0.082 + 0.12 * s.crouch);
      this.eyeHeight = blend(this.eyeHeight, lift - 0.162 * wall, 17);
      this.eyeLean = blend(this.eyeLean, lean * (stable ? 0.23 : 1), 13);
      const x = s.x + Math.cos(s.yaw) * this.eyeLean,
        z = s.z + Math.sin(s.yaw) * this.eyeLean;
      this.p.set(x, Math.max(s.snow.height(x, z) + 0.89, s.y + this.eyeHeight), z);
      this.yaw = angle;
      const target =
        face +
        Math.min(0.398, 0.59 * fall) +
        0.055 * wall -
        0.248 -
        0.036 * bend -
        (narrow ? 0.038 : 0) -
        intensity * (body ? 0.016 * (s.fold - 0.34) : 0.15 * bump);
      this.pitch = blend(this.pitch, target, stable ? 5.8 : 9.8);
      this.headRoll = blend(this.headRoll, clamp(-s.bank * 0.164 + 0.038 * s.roll, -0.136, 0.136), 8);
      const shake = this.knock(s, dt, false, stable, reset);
      if (shake) this.yaw += shake.yaw;
      const lookPitch = this.pitch;
      if (shake) this.pitch += shake.pitch;
      this.orient(
        (narrow ? 85 : 81) - intensity * 2 + pace * 8.5,
        this.headRoll * intensity + (shake?.roll ?? 0)
      );
      // El golpe no entra en el filtro de la mirada.
      this.pitch = lookPitch;
    }
  }
  project(x, y, z) {
    const point = this.projected.set(x, y, z).project(this.cam);
    if (point.z > 1 || point.z < -1 || Math.abs(point.x) > 1.3 || Math.abs(point.y) > 1.3) return null;
    return { x: (point.x + 1) * this.w * 0.5, y: (1 - point.y) * this.h * 0.5 };
  }
}
