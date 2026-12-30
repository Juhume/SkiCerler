import { lightSnow } from './sombras.js';
import { Scene, Vector3, Euler } from 'three';
import { Tracks, Powder } from './esquiador.js';
import { SNOWS } from './dinamica.js';
import { SnowSpray } from './polvo.js';
import { clamp } from './dem.js';

const hz = 30;
const contact = () => ({ side: 0, yaw: 0, edge: 0, slip: 0, weight: 0, force: 0 });
// Reconstruir sólo los 2,7 s de huellas visibles al desplazar la barra.
// Durante la reproducción basta incorporar el nuevo tramo a la misma malla.
export class Wake {
  constructor(terrain, gpu, uniforms) {
    this.terrain = terrain;
    this.gpu = gpu;
    this.snow = { height: (x, z) => terrain.get(x, z) };
    this.scene = new Scene();
    this.tracks = new Tracks(this.snow);
    this.powder = new Powder();
    this.bodies = [this.tracks, this.powder];
    if (uniforms) for (const obj of this.bodies) lightSnow(obj, uniforms);
    this.scene.add(this.tracks.mesh, this.powder.mesh);
    this.body = { tails: [new Vector3(), new Vector3()] };
    this.rotation = new Euler(0, 0, 0, 'YXZ');
  }
  supports(p, condition = SNOWS.pista) {
    const h = this.snow.height,
      x = p.x,
      z = p.z,
      dy = h(x, z);
    const sin = Math.sin(p.yaw),
      cos = Math.cos(p.yaw);
    const slope = (h(x + sin * 0.73, z - cos * 0.73) - h(x - sin * 0.73, z + cos * 0.73)) / 1.46;
    p.grade = clamp(slope, -1, 1);
    p.cross = h(x + 0.5 * cos, z + 0.5 * sin) - h(x - 0.5 * cos, z - 0.5 * sin);
    const pitch = Math.atan(p.grade),
      roll = Math.atan(p.cross * Math.cos(pitch));
    this.rotation.set(pitch, -p.yaw, roll);
    p.condition = condition;
    p.airborne = p.height > 0.025;
    const c = Math.cos(p.skiAngle),
      s = Math.sin(p.skiAngle);
    for (let side = -1; side <= 1; side += 2) {
      const left = side === -1;
      const a = p.skiAngle - side * p.wedge,
        edge = p.edge - side * p.wedge * 1.65;
      const t = this.body.tails[left ? 0 : 1];
      const u = 0.0192 * Math.sin(edge);
      t.set(
        side * (p.lead * s + p.stance * c) + u * Math.cos(a) - 0.8 * Math.sin(a),
        0.017,
        side * (p.stance * s - p.lead * c) + u * Math.sin(a) + 0.8 * Math.cos(a)
      );
      t.applyEuler(this.rotation);
      t.x += x;
      t.y += dy;
      t.z += z;
      t.y = Math.max(t.y, h(t.x, t.z) + 0.012);
      const key = left ? 'left' : 'right';
      const ski = p === this.intermediate ? p[key] : (p[key] = contact());
      ski.side = side;
      ski.yaw = p.yaw + a;
      ski.edge = edge;
      ski.slip = left ? p.slipL : p.slipR;
      ski.weight = left ? p.pressure : 1 - p.pressure;
      ski.force = left ? p.forceL : p.forceR;
    }
  }
  // Para alguien que se aparta de su línea, guardar la trayectoria que
  // acaba de recorrer, sin reconstruir el pasado a partir del jugador.
  nearby(person, index, point, state, cam, lighting) {
    const time = state.seconds;
    const change = this.route !== person || this.index !== index || this.revision !== this.terrain.revision;
    const elapsed = time - this.clock;
    if (change || elapsed < 0 || elapsed > 0.229) {
      this.route = person;
      this.index = index;
      this.revision = this.terrain.revision;
      this.tracks.clear();
      if (this.spray) this.spray.reset(this.snow, person.id + index);
      else this.spray = new SnowSpray(this.snow, this.gpu, person.id + index);
    }
    if (change || this.clock !== time) {
      point.clock = time;
      this.supports(point, SNOWS[state.surface]);
      this.tracks.update(point, this.body, false);
      this.spray.step(point, change || elapsed > 0.229 || elapsed < 0 ? 1 / hz : elapsed, this.body.tails);
      this.lastPoint = point;
      this.clock = time;
    }
    if (this.lastPoint !== this.painted || lighting !== this.tracks.lighting) {
      this.tracks.lighting = lighting;
      this.tracks.paint(this.lastPoint, this.body);
      this.painted = this.lastPoint;
    }
    this.powder.update(this.spray.flakes, cam);
  }
  update(route, t, cam, lighting = this.tracks.lighting) {
    const tick = Math.floor(t * hz);
    const revision = this.terrain.revision;
    if (this.route !== route || this.revision !== revision || tick < this.frame || tick > this.frame + 6) {
      this.route = route;
      this.revision = revision;
      this.tracks.clear();
      if (this.spray) this.spray.reset(this.snow, route.id);
      else this.spray = new SnowSpray(this.snow, this.gpu, route.id);
      this.frame = Math.max(-1, tick - 82);
    }
    if (this.frame !== tick) {
      let p;
      while (this.frame < tick) {
        const time = ++this.frame / hz;
        const seconds = route.period + Math.max(time, 0.0001) - route.delay;
        // Los pasos intermedios ya dejan sus propios surcos en Tracks. El
        // último necesita identidad propia para poder repintarlo al pausar.
        p =
          this.frame < tick && route.sampleInto
            ? route.sampleInto(seconds, 0, (this.intermediate ??= { left: contact(), right: contact() }))
            : route.sample(seconds, 0);
        p.clock = time;
        this.supports(p);
        this.tracks.update(p, this.body, false);
        if (tick - this.frame < 19) this.spray.step(p, 1 / hz, this.body.tails);
      }
      this.lastPoint = p;
    }
    if (this.lastPoint !== this.painted || lighting !== this.tracks.lighting) {
      this.tracks.lighting = lighting;
      this.tracks.paint(this.lastPoint, this.body);
      this.painted = this.lastPoint;
    }
    this.powder.update(this.spray.flakes, cam);
  }
}
