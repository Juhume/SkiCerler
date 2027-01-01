import { clamp } from './dem.js';
const $ = (q) => document.querySelector(q);
const gap = (a, b) => Math.max(3, Math.hypot(a.x - b.x, a.y - b.y));

// La foto usa la posición congelada del descenso. Las variaciones de cámara
// no pasan por el acumulador de física ni por el registro del fantasma.
export class Photo {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.panel = $('#photo');
    this.drags = new Map();
    this.panel.addEventListener('pointerdown', (e) => {
      if (!this.active || e.target.closest('button,select,.illumination')) return;
      app.stage.focus({ preventScroll: true });
      this.panel.setPointerCapture(e.pointerId);
      this.drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    this.panel.addEventListener('pointermove', (e) => {
      const d = this.drags.get(e.pointerId);
      if (!d) return;
      const p = { x: e.clientX, y: e.clientY };
      if (this.drags.size === 1) {
        this.azimuth -= ((p.x - d.x) * 4.8) / Math.max(500, app.w);
        this.elevation = clamp(this.elevation + ((p.y - d.y) * 2.5) / Math.max(375, app.h), -0.74, 1.52);
      } else {
        const o = [...this.drags.values()].find((k) => k !== d);
        this.zoom(gap(o, d) / gap(o, p));
      }
      Object.assign(d, p);
      app.dirty = true;
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
      this.panel.addEventListener(name, (e) => this.drags.delete(e.pointerId));
    this.panel.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 0.036 : 0.00125), -0.32, 0.32)));
      },
      { passive: false }
    );
    $('#photoSave').hidden = !!app.data.frame;
  }
  zoom(f) {
    this.factor = clamp(this.factor * f, 0.29, 5);
    this.app.dirty = true;
  }
  preset(name) {
    this.azimuth = { front: 2.48, side: 1.55, back: 0.43 }[name];
    this.elevation = name === 'back' ? 0.214 : 0.104;
    this.factor = 1;
    this.app.dirty = true;
  }
  enter() {
    const a = this.app;
    if (this.active || a.view !== 'race' || a.run.completed) return;
    if (!a.dialog.opened) a.action('pause');
    if (a.dialog.opened !== 'pause') return;
    a.dialog.hide();
    a.message('');
    this.active = true;
    this.panel.hidden = false;
    a.sports.captured = false;
    this.preset('front');
    a.stage.classList.add('photograph');
    $('#photoClose').focus({ preventScroll: true });
  }
  leave() {
    if (!this.active) return;
    const a = this.app;
    this.active = false;
    this.panel.hidden = true;
    this.drags.clear();
    a.stage.classList.remove('photograph');
    a.resetCamera = true;
    a.dialog.show('pause');
    a.dirty = true;
  }
  key(e) {
    const code = e.code;
    if ((code === 'Space' || code === 'Enter') && e.target.tagName === 'BUTTON') return;
    if (['Escape', 'KeyV', 'KeyP'].includes(code)) {
      if (!e.repeat) this.leave();
    } else if (code === 'ArrowLeft') this.azimuth -= 0.11;
    else if (code === 'ArrowRight') this.azimuth += 0.11;
    else if (code === 'ArrowUp') this.elevation = Math.min(1.52, this.elevation + 0.069);
    else if (code === 'ArrowDown') this.elevation = Math.max(-0.74, this.elevation - 0.069);
    else if (code === 'Equal' || code === 'NumpadAdd') this.zoom(0.89);
    else if (code === 'Minus' || code === 'NumpadSubtract') this.zoom(1 / 0.89);
    else if (code === 'Digit1') this.preset('front');
    else if (code === 'Digit2') this.preset('side');
    else if (code === 'Digit3') this.preset('back');
    else return;
    this.app.dirty = true;
    e.preventDefault();
  }
  compose() {
    const a = this.app,
      rig = a.rig,
      actor = a.sports.player;
    const t = a.run.yaw + this.azimuth,
      st = Math.sin(t),
      ct = Math.cos(t);
    const points = actor.joints.map((p) => p.clone().applyMatrix4(actor.transform));
    const origin = points[0],
      near = clamp((1 - this.factor) / 0.67, 0, 1);
    // Limitar los dos lados de cada eje del cono de visión. A diferencia
    // de una caja plana el patín adelantado se amplía con la perspectiva.
    const k = Math.tan((22 * Math.PI) / 180);
    const kw = (k * 0.873 * a.w) / a.h,
      kh = k * clamp(1 - 198 / a.h, 0.54, 0.79);
    let elevation = this.elevation;
    for (let j = 0; j < 3; j++) {
      const se = Math.sin(elevation),
        ce = Math.cos(elevation);
      let l = Infinity,
        r = -Infinity,
        b = Infinity,
        h = -Infinity;
      for (let i = 0; i < points.length; i++) {
        const p = points[i],
          x = p.x - origin.x,
          y = p.y - origin.y,
          z = p.z - origin.z;
        const u = x * ct + z * st,
          v = x * st - z * ct;
        const dz = v * ce - y * se,
          dy = y * ce + v * se;
        const pad = i < 2 ? 0.25 : i === 2 ? 0.18 : i === 9 || i === 16 ? 0.126 : 0.106;
        l = Math.min(l, u - pad + kw * dz);
        r = Math.max(r, u + pad - kw * dz);
        b = Math.min(b, dy - pad + kh * dz);
        h = Math.max(h, dy + pad - kh * dz);
      }
      const length = clamp(this.factor * Math.max((r - l) / (2 * kw), (h - b) / (2 * kh), 3.12), 1.27, 23);
      const u = (l + r) / 2,
        v = (b + h) / 2;
      const target = origin.clone();
      target.x += u * ct + v * se * st;
      target.y += v * ce;
      target.z += u * st - v * se * ct;
      target.lerp(points[1], near);
      const x = target.x - length * st * ce,
        z = target.z + length * ct * ce;
      const y = Math.max(a.dem.get(x, z) + 0.23, target.y + length * se);
      rig.p.set(x, y, z);
      rig.yaw = t;
      rig.pitch = Math.atan2(target.y - y, length * ce);
      if (-rig.pitch <= elevation + 0.0001) break;
      elevation = -rig.pitch;
    }
    rig.orient(44);
  }
  draw() {
    const a = this.app,
      s = a.run,
      rig = a.rig;
    // La tecla V puede llegar antes del primer fotograma de la cuenta atrás.
    if (!a.sports.live || a.sports.run !== s) a.sports.player.pose(s, true);
    this.compose();
    a.sports.render(s, null, true, 0, true);
    const state = { ...a.state, photo: true, guide: 0 };
    a.resort.prepare(rig.cam, state);
    a.render.render(rig.cam, state);
    a.dirty = false;
  }
  save() {
    if (!this.active || this.app.data.frame) return;
    const { photo, slug } = this.app.course.def;
    saveScene(this.app, photo ?? slug, () => this.draw());
  }
}

export function saveScene(app, slug, draw) {
  // Leer el buffer antes de ceder el fotograma. WebGL puede descartarlo
  // después de la composición. Se exporta sólo la escena y sus créditos.
  const { render, w, h } = app,
    canvas = render.canvas;
  const pixels = Math.max(canvas.width * canvas.height, 2250000);
  const file = document.createElement('canvas');
  let c;
  // Volver a rasterizar a tamaño de impresión. Un escalado de la imagen
  // de juego perdería las ramas, los cantos y la rotulación de los carteles.
  try {
    render.exportScale = Math.min(Math.sqrt(pixels / (w * h)), 4096 / Math.max(w, h));
    render.resize(w, h);
    file.width = canvas.width;
    file.height = canvas.height;
    c = file.getContext('2d');
    // Rejilla rotada al guardar en WebGL. El promedio mantiene los cables
    // y las copas finas sin reservar un búfer cuatro veces más grande.
    const samples =
      render.gpu && !render.compact && (render.budget || render.quality !== 'baja')
        ? [
            [-0.125, -0.375],
            [0.375, -0.125],
            [-0.375, 0.125],
            [0.125, 0.375],
          ]
        : [null];
    for (const [i, offset] of samples.entries()) {
      render.exportOffset = offset;
      draw();
      c.globalAlpha = 1 / (i + 1);
      c.drawImage(canvas, 0, 0);
    }
    c.globalAlpha = 1;
  } finally {
    render.exportOffset = null;
    render.exportScale = 0;
    render.resize(w, h);
    draw();
  }
  const size = Math.max(9, Math.round(Math.min(file.height * 0.014, file.width * 0.019)));
  c.font = '500 ' + size + 'px Inter, sans-serif';
  c.fillStyle = 'rgba(255,255,255,.92)';
  c.shadowColor = '#061726';
  c.shadowBlur = size * 0.42;
  c.textAlign = 'right';
  const credit = [
    ['Cerler · IGN/PNOA · Copernicus GLO-30', '© OpenStreetMap · CHMv2 Meta/WRI'],
    [
      '© ESA WorldCover project 2021 / Contains modified',
      'Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
    ],
  ];
  const lines = [];
  for (const [a, b] of credit) {
    const full = a + (a.startsWith('Cerler') ? ' · ' : ' ') + b;
    if (c.measureText(full).width < file.width - 24) lines.push(full);
    else lines.push(a, b);
  }
  for (const [i, line] of lines.entries())
    c.fillText(
      line,
      file.width - 12,
      file.height - 10 - (lines.length - 1 - i) * 1.23 * size,
      file.width - 24
    );
  file.toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'Cerler-' + slug + '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }, 'image/png');
}
