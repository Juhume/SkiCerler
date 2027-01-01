import { circuitById } from './circuitos.js';
import { Vector3 } from 'three';
import { clamp, mix } from './dem.js';
import { catalogo, grados, precision, sectores } from './catalogo.js';
import { degrees, distance, height, roughLength, span } from './unidades.js';
import { t } from './idioma.js';

const $ = (s) => document.querySelector(s);

export class Profiles {
  constructor(app) {
    this.app = app;
    this.all = app.data.profiles;
    this.select = $('#trackSelect');
    this.panel = $('#profPanel');
    this.pin = $('#profPin');
    this.slider = $('#profileRange');
    const paths = app.data.paths;
    this.current = null;
    const routes = catalogo(paths);
    this.items = new Map([...routes,...paths].map(p=>[String(p.id),p]));
    for (const sector of sectores) {
      const group=document.createElement('optgroup');
      const part=routes.filter(p=>p.sector===sector).sort((a,b)=>a.name.localeCompare(b.name,'es'));
      group.label=sector+' · '+part.length;
      for (const p of part) group.append(new Option(p.name+' · '+grados[p.level],p.id));
      this.select.append(group);
    }
    for (const kind of [false, true]) {
      const group = document.createElement('optgroup');
      const part = paths
        .filter((p) => p.lift === kind)
        .sort((a, b) => {
          if (a.name === '-' || b.name === '-') return (a.name === '-') - (b.name === '-');
          return a.name.localeCompare(b.name, 'es');
        });
      group.label = t(kind ? 'comun.remontes' : 'perfiles.tramos') + ' · ' + part.length;
      for (const path of part) {
        const twins = part.filter((p) => p.name === path.name);
        const label =
          path.name === '-'
            ? t('perfiles.sinNombre') + ' · ' + path.id
            : path.name + (twins.length > 1 ? ' · ' + (twins.indexOf(path) + 1) + '/' + twins.length : '');
        const opt = document.createElement('option');
        opt.value = path.id;
        opt.textContent = label;
        group.appendChild(opt);
      }
      this.select.appendChild(group);
    }
    this.select.value = app.course.def.id;
    this.select.onchange = () => this.show(this.select.value);
    this.slider.oninput = () => this.update(+this.slider.value / 1000);
  }
  hide() {
    this.current = null;
    this.panel.hidden = true;
    this.pin.hidden = true;
    this.app.stage.classList.remove('profile');
    $('#profBtn').setAttribute('aria-expanded', 'false');
    this.app.syncLayer();
  }
  show(id) {
    const app = this.app,
      p = this.items.get(String(id));
    if (!p) return;
    app.hidePop();
    this.current = p;
    const data = (this.data = p.profile ?? this.all[p.id]);
    app.stage.classList.add('profile');
    this.panel.hidden = false;
    this.select.value = id;
    $('#skiFromMap').hidden = !p.key && !circuitById(p.id);
    $('#profBtn').setAttribute('aria-expanded', 'true');
    const source = p.key ? precision(p) || p.sector : t(p.interpolated ? 'precision.estimado' : 'perfiles.eje');
    $('#trackKind').textContent = (p.lift ? t('explorar.remonte') : grados[p.level] || t(p.type==='connection'?'perfiles.enlace':'perfiles.sinClasificar')) + ' · ' + source;
    $('#trackLength').textContent = distance(data.distance);
    const v = data.points;
    $('#trackDrop').textContent = height(Math.abs(v[0] - v.at(-1)) * 0.1);
    $('#trackMax').textContent = data.peak === null ? '—' : degrees(data.peak);
    $('#steepest small').textContent = t('perfiles.maxima', { tramo: roughLength(50, ' ') });
    $('#steepest').disabled = data.peak === null;
    $('#steepest').title =
      t(data.peak === null ? 'perfiles.corto' : 'perfiles.localizar', { tramo: roughLength(50, ' ') });
    const high = Math.max(...v),
      low = Math.min(...v);
    const profile = (this.values = v.map((value, i) => [
      (i / (v.length - 1)) * 260,
      6 + ((high - value) * 56) / Math.max(1, high - low),
    ]));
    const polyline = profile.map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ');
    $('#profileFill').setAttribute('points', '0,68 ' + polyline + ' 260,68');
    $('#profileLine').setAttribute('points', polyline);
    this.line = data.reverse ? p.line.slice().reverse() : p.line.slice();
    this.dist = [0];
    for (let i = 1; i < this.line.length; i++) {
      const [x, z] = this.line[i],
        [u, b] = this.line[i - 1];
      this.dist.push(this.dist[i - 1] + Math.hypot(x - u, z - b));
    }
    const first = this.line[0],
      last = this.line.at(-1);
    const x = this.line.map((p) => p[0]),
      z = this.line.map((p) => p[1]);
    const cx = (Math.min(...x) + Math.max(...x)) * 0.5,
      cz = (Math.min(...z) + Math.max(...z)) * 0.5;
    const cy = (high + low) * 0.05;
    const span = Math.hypot(
      Math.max(...x) - Math.min(...x),
      Math.max(...z) - Math.min(...z),
      (high - low) * 0.1
    );
    const scale = clamp(span * (app.w / app.h < 0.87 ? 2.45 : 1.55), 310, 6900);
    const bearing = Math.atan2(first[0] - last[0], last[1] - first[1]) + 0.57;
    const offset = app.w >= 660 ? -0.155 * scale : 0;
    const target = new Vector3(cx + offset * Math.cos(bearing), cy, cz + offset * Math.sin(bearing));
    if (app.w <= 655 && app.h > 515) {
      target.x -= Math.sin(bearing) * scale * 0.095;
      target.z += Math.cos(bearing) * scale * 0.095;
      target.y -= scale * 0.105;
    }
    const eye = new Vector3(
      target.x - 0.72 * scale * Math.sin(bearing),
      cy + 0.73 * scale,
      target.z + 0.72 * scale * Math.cos(bearing)
    );
    app.rig.move(eye, target, true, 0.95);
    app.stage.dataset.mode = 'orbit';
    app.placeName(t('lugar.tramo'));
    this.update(0.5);
    app.syncLayer();
  }
  update(f) {
    const d = this.data.run * f,
      v = this.data.points;
    const k = f * (v.length - 1),
      idx = Math.min(v.length - 2, k | 0);
    const y = mix(v[idx], v[idx + 1], k - idx) / 10;
    let i = 1;
    while (i < this.dist.length - 1 && d > this.dist[i]) i++;
    const [ax, az] = this.line[i - 1],
      [bx, bz] = this.line[i];
    const u = clamp((d - this.dist[i - 1]) / (this.dist[i] - this.dist[i - 1] || 1), 0, 1);
    const x = mix(ax, bx, u),
      z = mix(az, bz, u);
    this.point = { x, z };
    const dy = mix(this.values[idx][1], this.values[idx + 1][1], k - idx);
    this.slider.value = String(Math.round(f * 1000));
    $('#profileStation').textContent = t('perfiles.lectura', { distancia: distance(d) });
    $('#profileAltitude').textContent = height(y);
    $('#profileDot').setAttribute('cx', f * 260);
    $('#profileDot').setAttribute('cy', dy);
    $('#profileCursor').setAttribute('x1', f * 260);
    $('#profileCursor').setAttribute('x2', f * 260);
    this.slider.setAttribute(
      'aria-valuetext',
      t('perfiles.lecturaVoz', { distancia: span(d), cota: height(y) })
    );
    this.project();
  }
  project() {
    if (!this.current) return;
    const { x, z } = this.point,
      app = this.app;
    let q = app.rig.project(x, app.dem.get(x, z) + 1, z);
    this.pin.hidden = !q || q.x < 4 || q.x > app.w - 4 || q.y < 6 || q.y > app.h - 6;
    if (!this.pin.hidden) {
      this.pin.style.left = q.x + 'px';
      this.pin.style.top = q.y + 'px';
    }
  }
  peak() {
    if (this.current && this.data.peak !== null) this.update((this.data.where + 25) / this.data.run);
  }
  nearby(p) {
    if (!this.app.state.paths) return;
    const rig = this.app.rig,
      hit = rig.pick(p.x, p.y);
    if (!hit) return;
    let r = clamp((hit.d * 12) / rig.h, 6, 74),
      id = null;
    for (const track of this.app.data.paths)
      for (let k = 1; k < track.line.length; k++) {
        const [x, z] = track.line[k - 1],
          [xx, zz] = track.line[k];
        const dx = xx - x,
          dz = zz - z;
        const along = clamp(((hit.x - x) * dx + (hit.z - z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = Math.hypot(hit.x - x - dx * along, hit.z - z - dz * along);
        if (d < r) {
          r = d;
          id = track.id;
        }
      }
    if (id) {
      const raw=this.items.get(String(id));
      // Si una pista se compone de varios ejes, un toque abre el
      // descenso íntegro. Sus tramos siguen disponibles en el selector.
      const candidates=this.app.mountain.trails.filter(t=>t.sections.some(([part])=>part===id));
      const route=candidates.find(t=>t.name===raw.name)??candidates.find(t=>t.sections.length===1)??candidates[0];
      this.show(route?.id??id);
    }
  }
}
