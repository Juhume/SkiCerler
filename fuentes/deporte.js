import { RiderRig } from './articulacion.js';
import { Athlete, markers, markerShadows, Tracks, Powder } from './esquiador.js';
import { SnowSpray } from './polvo.js';
import { Plume } from './rociada.js';
import { clamp } from './dem.js';
import { lightSkier, lightSnow, revealSubject } from './sombras.js';
import { GateWind } from './lonas.js';
import { GateHits } from './palos.js';
import { ghostLook, veil } from './fantasma.js';
import { length, number } from './unidades.js';
import { t } from './idioma.js';
import { LEGS } from './cuerpo.js';

export class Sports {
  constructor(render, overlay, course, rig) {
    this.rendering = render;
    this.overlay = overlay;
    this.sign = document.getElementById('gateSign');
    this.pad = document.getElementById('steerPad');
    this.course = course;
    this.rig = rig;
    this.ctx = overlay.getContext('2d');
    this.powder = new Powder();
    this.player = new Athlete(false, !!render.gpu);
    this.player.anticipate = true;
    this.player.survey = rig.survey;
    this.player.castShadow = true;
    if (render.gpu) {
      lightSnow(this.powder, render.u);
      if (!render.compact) this.plume = new Plume(render);
      this.player.enableMaterials();
      this.player.rigging = new RiderRig(this.player);
      lightSkier(this.player.mesh, render.u, true, this.player.rigging);
    } else this.player.mask = render.shadow;
    this.ghost = new Athlete(true);
    this.ghost.anticipate = true;
    this.changeCourse(course);
  }
  setLighting(light) {
    this.player.lighting = this.ghost.lighting = light;
    this.tracks.lighting = light;
    markerShadows(this.course, light, this.shadows);
    this.captured = false;
  }
  changeCourse(course) {
    const render = this.rendering;
    if (this.gates) {
      for (const piece of [this.gates, this.tracks, this.shadows]) {
        if (render.objects) render.objects.remove(piece.mesh);
        piece.geo.dispose();
        piece.mesh.material.dispose();
      }
    } else if (render.objects) {
      render.objects.add(this.player.mesh, this.ghost.mesh, this.powder.mesh);
      if (this.plume) render.objects.add(this.plume.mesh);
    }
    this.course = course;
    this.gates = markers(course, !!render.gpu);
    if (render.gpu) {
      const { cards, batches } = render.resort;
      lightSkier(this.gates.mesh, render.u, false, null, {
        texture: batches.material.uniforms.designs,
        tile: cards.tiles.get('meta').map((v) => v / 2048),
      });
    }
    this.player.lighting = this.ghost.lighting = render.lighting;
    this.shadows = markerShadows(course, render.lighting, undefined, !!render.gpu);
    render.gateWind =
      render.gpu && this.gates.panels.length ? new GateWind(this.gates, this.shadows, course.snow) : null;
    this.struck = new GateHits(this.gates, this.shadows, course, !!render.gpu);
    this.tracks = new Tracks(course.snow);
    this.tracks.lighting = render.lighting;
    if (render.gpu) {
      lightSnow(this.shadows, render.u);
      lightSnow(this.tracks, render.u);
    }
    if (render.objects) render.objects.add(this.gates.mesh, this.tracks.mesh, this.shadows.mesh);
    else render.bodies = [this.gates, this.shadows, this.tracks, this.player, this.ghost, this.powder];
    render.raceLine(course);
    this.reset();
  }
  reset() {
    this.tracks.clear();
    this.struck?.reset();
    this.captured = false;
    if (this.spray) this.spray.reset(this.course.snow, this.course.def.id);
    else this.spray = new SnowSpray(this.course.snow, this.rendering.gpu, this.course.def.id);
    this.powder.mesh.visible = false;
    this.plume?.reset(this.course.snow, this.course.def.id);
    this.live = false;
  }
  // El suelo donde cae la nieve levantada, al cambiar de pista sin parar.
  ground(snow) {
    this.spray.snow = snow;
    if (this.plume) this.plume.snow = snow;
  }
  // Nieve en el aire de un instante ya esquiado. La repetición la recompone
  // al saltar de un punto a otro, con el emisor que se esté dibujando.
  dust(run, dt, tails, tips) {
    if (this.plume?.active) this.plume.step(run, dt, tails, tips);
    else this.spray.step(run, dt, tails);
  }
  // Nieve que levanta un palo de puerta, con el mismo emisor que dust().
  puff(x, z, dx, dz, force, seed) {
    if (this.plume?.active) this.plume.spurt(x, z, dx, dz, force, seed);
    else this.spray.spurt(x, z, dx, dz, force, seed);
  }
  // Banderas golpeadas: se dibujan a partir de la lista de golpes y del
  // reloj de quien baja. Suenan y levantan nieve solo al avanzar. Sin
  // lista de golpes también se llama: así vuelven a su sitio las de antes.
  gateHits(run, dt) {
    if (run.freeSki || !this.struck) return;
    const cam = this.rig.cam;
    // El viento ondea la lona tendida solo donde la nube ligera no sustituye
    // a la rociada: en móvil, con calidad baja o por CPU se queda quieta.
    this.struck.ripple = !!(this.rendering.gpu && this.plume?.active);
    for (const e of this.struck.update(run, cam, dt)) {
      const dx = e.x - cam.position.x,
        dz = e.z - cam.position.z;
      const far = Math.hypot(dx, e.y - cam.position.y, dz);
      // Panorámica según el lado de la cámara en que suena.
      const right = cam.matrixWorld.elements;
      const pan = clamp((dx * right[0] + dz * right[2]) / Math.max(1, far), -0.9, 0.9);
      const gain = 1 / (1 + 0.12 * far * far);
      if (e.kind === 'golpe') {
        const h = e.hit;
        this.audio?.gate(h, pan, gain);
        // Un golpe bajo y fuerte hace saltar la nieve junto al muelle.
        if (h.h < 0.7 && h.approach > 5)
          this.puff(e.x, e.z, 0, 0, clamp(h.approach / 22, 0.15, 0.5), (h.tick * 17 + h.key) | 0);
      } else if (e.kind === 'suelta') this.audio?.tear(e.hit, pan, gain);
      else {
        this.audio?.slap(e.speed, pan, gain);
        this.puff(e.x, e.z, e.dx, e.dz, clamp(e.speed / 7, 0.25, 1), e.seed);
      }
    }
  }
  clear() {
    if (!this.live) return;
    this.sign.hidden = true;
    this.overlay.hidden = true;
    this.stick(null);
    this.live = false;
  }
  // reveal aclara las lonas que se interponen entre la cámara exterior y
  // quien baja. La foto y «Ver puerta» enseñan la puerta tal cual.
  render(run, ghost, chase, dt, photo = false, reveal = chase && !photo) {
    this.live = true;
    this.run = run;
    this.gates.mesh.visible = this.shadows.mesh.visible = !run.freeSki;
    const cam = this.rig.cam,
      clearing = reveal && this.gates.mesh.visible;
    // Mirar alrededor gira la cámara sin rehacer sus matrices.
    if (clearing || ghost) cam.updateMatrixWorld();
    revealSubject(this.gates.mesh, cam, run, clearing);
    const wind = this.rendering.gateWind;
    if (wind) {
      wind.focus = run;
      wind.after = run.scene ? run.scene - run.clock : 0;
    }
    this.player.photograph = photo;
    this.gateHits(run, photo ? 0 : dt);
    this.player.compact = !!(chase && !photo && this.rendering.slow === 2 && !this.rendering.gpu);
    if (this.rendering.api) this.player.exposure = this.rendering.api.visibility(run.x, run.z);
    const gpu = !!this.rendering.gpu;
    // En foto sólo el acabado de las gafas en CPU depende de la cámara.
    if (!photo || !this.captured || !gpu) this.player.pose(run, chase || photo, this.rig.cam);
    if (!photo) this.tracks.update(run, this.player, chase);
    this.ghost.mesh.visible = false;
    if (ghost) {
      const look = ghostLook(ghost, run, cam, chase || photo);
      if (look.alpha > 0.02) {
        this.ghost.pose(ghost, true);
        veil(this.ghost, look, cam.position);
      }
    }
    if (photo) {
      if (!this.captured) {
        this.tracks.paint(run, this.player);
        this.rendering.rider(run, this.player);
      }
      if (this.plume?.active) this.plume.draw();
      else this.powder.update(this.spray.flakes, this.rig.cam);
      this.captured = true;
      return;
    }
    this.captured = false;
    this.rendering.rider(run, gpu || chase ? this.player : null);
    // En escritorio la nieve se integra en la GPU como nube y grano. El
    // emisor ligero sigue sirviendo al móvil, a la CPU y a las visitas.
    if (this.plume?.active) {
      if (dt > 0) this.plume.step(run, Math.min(dt, 0.12), this.player.tails, this.player.tips);
      this.plume.draw();
      this.powder.mesh.visible = false;
      return;
    }
    if (this.plume) this.plume.mesh.visible = false;
    if (dt > 0) this.spray.step(run, Math.min(dt, 0.12), this.player.tails, this.player.tips);
    if (chase || this.spray.hasTips) this.powder.update(this.spray.flakes, this.rig.cam, !chase);
    else this.powder.mesh.visible = false;
  }
  gateSign(g) {
    if (this.lastGate === g) return this.sign;
    this.lastGate = g;
    const icon = this.sign;
    const c = icon.getContext('2d');
    c.resetTransform();
    c.clearRect(0, 0, icon.width, icon.height);
    c.setTransform(2, 0, 0, 2, 88, 102);
    const label = g === this.course.finish ? t('comun.meta').toUpperCase() : String(g.i + 1);
    const w = g === this.course.finish ? 34 + 6 * label.length : 32;
    // Lo que ocupa a cada lado, para no salirse por el borde de la pantalla.
    this.signReach = w / 2 + 4;
    const color = g === this.course.finish ? '#142639' : g.i % 2 ? '#1656c7' : '#e83a16';
    c.shadowColor = '#172b4666';
    c.shadowBlur = 12;
    c.shadowOffsetY = 4;
    c.beginPath();
    c.roundRect(-w / 2, -38, w, 27, 9);
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = '#fffffff0';
    c.lineWidth = 1.6;
    c.stroke();
    c.shadowColor = 'transparent';
    c.fillStyle = '#fff';
    c.font = 'bold 14px Inter,Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, 0, -24);
    c.beginPath();
    c.moveTo(-7, -6);
    c.lineTo(0, 0);
    c.lineTo(7, -6);
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke();
    c.lineWidth = 3;
    c.strokeStyle = color;
    c.stroke();

    return icon;
  }
  // El dedo sólo desplaza un círculo. Evitar repintar el tamaño de la
  // pantalla (varios millones de píxeles en un móvil) en cada viraje.
  stick(d) {
    if (this.drag !== d) {
      this.drag = d;
      this.pad.hidden = !d;
      if (d) {
        const radius = d.r * 0.48;
        this.pad.style.width = this.pad.style.height = 2 * radius + 'px';
        this.pad.style.transform = `translate3d(${d.x - radius}px,${d.y - radius}px,0)`;
        this.turn = this.power = null;
      }
    }
    if (!d || (this.turn === d.angle && this.power === d.power)) return;
    this.turn = d.angle;
    this.power = d.power;
    const k = d.r * 0.48;
    this.pad.firstElementChild.style.transform = `translate3d(${k * d.angle}px,${-k * d.power}px,0)`;
  }
  after(input) {
    const c = this.ctx,
      s = this.run,
      r = this.rig;
    // El dorsal se pinta una vez por puerta. Mover su pequeña superficie
    // evita borrar otro lienzo de pantalla completa durante todo el descenso.
    const g = this.course.gates[s.next] || this.course.finish,
      dist = g.d - s.d;
    let visible = false;
    if (!s.freeSki && dist > 5) {
      const p = r.project(g.x, g.y + (g === this.course.finish ? 5.3 : 2.68), g.z);
      if (p && p.x >= 0 && p.x <= r.w) {
        const sign = this.gateSign(g);
        const pad = this.signReach;
        sign.style.transform =
          'translate3d(' + (clamp(p.x, pad, r.w - pad) - 44) + 'px,' + (p.y - 57) + 'px,0)';
        visible = true;
      }
    }
    this.sign.toggleAttribute('hidden', !visible);
    // En libre, dejar las rasantes naturales sin avisos. El jugador que
    // pide un salto sí puede medir la carga y saber cuándo soltar.
    const jumping = s.airborne ? !s.freeSki || s.wasJump : s.charge > 0.05;
    this.stick(input?.drag ?? null);
    this.overlay.toggleAttribute('hidden', !jumping);
    if (jumping) {
      c.setTransform(2, 0, 0, 2, 0, 0);
      c.clearRect(0, 0, 240, 64);
      // Al absorber una rasante la barra se vacía: esa flexión ya se gasta.
      const spare = 1 - Math.min(1, (s.stretch ?? 0) / LEGS);
      const value = Math.min(1, s.charge / 0.5) * spare;
      const x = 120,
        y = 46;
      if (!s.airborne) {
        c.beginPath();
        c.roundRect(x - 48, y, 96, 6, 3);
        c.fillStyle = '#1a2e47a1';
        c.fill();
        c.beginPath();
        c.roundRect(x - 48, y, 96 * value, 6, 3);
        c.fillStyle = '#ff643d';
        c.fill();
      }
      c.textBaseline = 'bottom';
      c.textAlign = 'center';
      c.font = '650 13px Inter,sans-serif';
      c.shadowColor = '#081728';
      c.shadowBlur = 5;
      c.fillStyle = '#fff';
      c.fillText(
        s.airborne
          ? t('salto.vuelo', {
              cuanto: s.airDistance < 1 && s.speed < 4 ? number(s.airTime, 1) + ' s' : length(s.airDistance),
            })
          : value === 1
            ? t('salto.maxima')
            : spare < 0.9
              ? ''
              : t('salto.suelta'),
        x,
        y - 6
      );
      c.shadowColor = 'transparent';
    }
  }
}
