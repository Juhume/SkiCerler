import { smooth, slide, fall, platform, passengerPose } from './salida_remonte.js';
import { touchControls } from './tactil.js';

const get = (id) => document.getElementById(id);
const root = get('splash'),
  view = get('liftView'),
  demo = !!get('demoButton');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const fmt = (x) => Number(x.toFixed(2));
const move = (el, x, y, extra = '') =>
  el.setAttribute('transform', 'translate(' + fmt(x) + ' ' + fmt(y) + ')' + extra);
const turn = (el, angle, center = '') =>
  el.setAttribute('transform', 'rotate(' + fmt(angle) + center + ')');
const path = (el, points) => el.setAttribute('d', 'M' + points.flat().map(fmt).join(' '));
const car = get('liftCar'),
  seat = get('liftSeat'),
  guard = get('liftGuard'),
  grip = get('liftGrip');
const cable = get('liftCable'),
  snow = get('liftSnow'),
  ridge = get('liftRidge'),
  range = get('liftRange');
const passengers = get('liftPassengers');
function part(parent, tag, attributes) {
  const node = document.createElementNS(parent.namespaceURI, tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  parent.append(node);
  return node;
}
function passenger(color) {
  const group = part(passengers, 'g', { color });
  const limb = (width) => part(group, 'path', { stroke: 'currentColor', 'stroke-width': width });
  const shadow = part(group, 'g', {});
  part(shadow, 'use', { href: '#liftSki', transform: 'translate(-21 -8) rotate(3)' });
  const leg = limb(29),
    thigh = limb(38);
  const ski = part(group, 'use', { href: '#liftSki' });
  const torso = part(group, 'use', { href: '#liftBody', 'data-bone': 'torso' });
  const pole = limb(4),
    basket = limb(5);
  const arm = limb(24),
    glove = limb(25);
  return ({ x, y, knee, hip, feet, lean, shoulder, elbow, wrist, pitch, grip }) => {
    path(leg, [hip, knee, feet]);
    path(thigh, [hip, knee]);
    move(torso, ...hip, ' rotate(' + fmt(lean) + ')');
    const [a, b] = wrist;
    const u = Math.cos(grip),
      v = Math.sin(grip);
    const tip = [a - u * 193, b + v * 193];
    path(pole, [[a + u * 18, b - v * 18], tip]);
    path(basket, [
      [tip[0] + u * 19 - v * 8, tip[1] - v * 19 - u * 8],
      [tip[0] + u * 19 + v * 8, tip[1] - v * 19 + u * 8],
    ]);
    path(arm, [shoulder, elbow, wrist]);
    path(glove, [wrist, [wrist[0] + 4, wrist[1]]]);
    move(ski, x, y, ' rotate(' + fmt(pitch) + ')');
    move(shadow, x, y, ' rotate(' + fmt(pitch) + ')');
  };
}
const drawPeople = [passenger('#496782'), passenger('#172e45')];
const hills = get('liftHills'),
  groundLayer = get('liftGround'),
  ride = get('liftRide');
let w,
  layout,
  previousT = -1;
function geometry(w) {
  const s = Math.min(0.62, w / 985);
  const size = w / s;
  const travel = Math.min(800, size * 0.45);
  const xStart = w * 0.24;
  const xEnd = w * 0.65;
  const length = Math.max((xEnd - xStart) * 1.5, 1400 * s);
  const top = 225 + (0.62 - s) * 230;
  const rise = Math.min(160, length * 0.255);
  const bend = 185 * s;
  const slope = rise / (length - bend / 2);
  return { s, travel, xStart, xEnd, length, top, rise, bend, slope };
}
function draw(p, t, clock) {
  const { s, travel, xStart, xEnd, length, top, rise, bend, slope } = layout;
  const approach = 140 * s * (1 - smooth(0.015, 0.265, t));
  // El punto de anclaje recorre la misma recta y parábola que el cable.
  const pan = (xEnd + (travel + 127) * s - w * 0.79) * slide(Math.max(0, (t - 0.365) / 0.635));
  const x = xStart + (xEnd - xStart) * p - pan;
  const dx = length * (1 - p) + approach;
  const y = top + slope * (dx < bend ? (dx * dx) / (2 * bend) : dx - bend / 2);
  const ground = top + platform * s;
  const angle = (-Math.atan(slope * Math.min(1, dx / bend)) * 180) / Math.PI;
  const end = x + dx;
  move(car, x, y, ' scale(' + s.toFixed(5) + ')');
  turn(grip, angle);
  const sway = demo ? 0.8 * Math.sin(clock * 1.76) * (1 - smooth(0.8, 1, p)) : 0;
  turn(seat, sway, ' 0 9');
  move(snow, end, ground);
  move(cable, end, top);
  const shift = length + xStart + 140 * s - end;
  const scale = Math.max(0.65, w / 1390);
  move(range, -71 * scale - shift * 0.13, ground - 166, ' scale(' + scale + ' 1)');
  move(ridge, -15 * scale - shift * 0.13, ground - 18, ' scale(' + scale + ' .91)');
  if (previousT < 0) {
    // La rampa y el cable permanecen solidarios. Sus trazos no se reconstruyen en cada cuadro.
    const left = length + w;
    cable.setAttribute(
      'd',
      'M' +
        fmt(-left) +
        ' ' +
        fmt((left - bend / 2) * slope) +
        'L' +
        fmt(-bend) +
        ' ' +
        fmt((bend * slope) / 2) +
        'Q' +
        fmt(-bend / 2) +
        ' 0 0 0H' +
        fmt(w)
    );
    path(snow, [
      [-left, 325],
      [-length, rise + 155 * s],
      [-413 * s, 218 * s],
      [-196 * s, 147 * s],
      [0, 0],
      [188 * s, 0],
      [w, fall(w / s) * s],
      [w, 905],
      [-left, 905],
    ]);
    snow.setAttribute('d', snow.getAttribute('d') + 'Z');
  }
  if (t === previousT) return;
  turn(guard, -80 * smooth(0, 0.27, t), ' -119 302');
  for (const [i, paint] of drawPeople.entries()) paint(passengerPose(i, t, travel));
  previousT = t;
}

let p = 0,
  t = 0,
  clock = 0,
  progress = 0,
  handle = 0,
  last = 0;
let done = false,
  landing = null;
function refresh() {
  if (!done && layout) draw(p, t, clock);
}
function fit() {
  if (done || !root.clientHeight || !root.clientWidth) return;
  freeze();
  w = (900 * root.clientWidth) / root.clientHeight;
  layout = geometry(w);
  for (const svg of view.querySelectorAll('svg')) svg.setAttribute('viewBox', '0 0 ' + fmt(w) + ' 900');
  previousT = -1;
  refresh();
  climb();
}
const watch = new ResizeObserver(fit);
// Durante la parte recta son solo tres traslaciones. El compositor del
// navegador puede continuarlas mientras WebGL prepara el primer fotograma.
// Retomamos la posición visual exacta al cambiar de fase, tamaño o pestaña.
let ascent = null;
function freeze() {
  if (!ascent) return;
  const { start, goal, animations } = ascent;
  const u = animations[0].effect.getComputedTiming().progress ?? 0;
  p = start + (goal - start) * u;
  for (const effect of animations) effect.cancel();
  ascent = null;
}
function climb() {
  if (done || demo || landing || preference.matches || document.hidden || !layout) return;
  const goal = progress > 0.9 ? 0.955 : 0.24 + 0.57 * progress;
  if (goal <= p) return;
  if (!ride.animate) {
    p = goal;
    refresh();
    return;
  }
  const { xStart, xEnd, length, slope } = layout;
  const step = goal - p;
  const dx = (xEnd - xStart) * step,
    travel = -length * step;
  const duration = Math.min(11000, Math.max(2600, step * 24000));
  const animate = (node, x, y) =>
    node.animate(
      [
        { transform: 'translate3d(0,0,0)' },
        { transform: 'translate3d(' + (x * 100) / w + '%,' + y / 9 + '%,0)' },
      ],
      { duration, fill: 'forwards', easing: 'cubic-bezier(.22,.55,.49,1)' }
    );
  ascent = {
    start: p,
    goal,
    animations: [
      animate(ride, dx, travel * slope),
      animate(groundLayer, dx + travel, 0),
      animate(hills, (dx + travel) * 0.13, 0),
    ],
  };
}
function advance(v) {
  progress = v;
  if (done || v >= 1 || preference.matches || document.hidden) return;
  freeze();
  refresh();
  climb();
}
function next() {
  if (!done && !handle && landing && !document.hidden) handle = requestAnimationFrame(run);
}
function run(now) {
  handle = 0;
  if (done || !landing) return;
  const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
  last = now;
  const sec = (landing.time += dt);
  const r = Math.min(1, sec / landing.ramp);
  p = landing.start + (1 - landing.start) * r * (2 - r);
  t = Math.min(1, Math.max(0, (sec - landing.ramp) / 1.78));
  refresh();
  if (t === 1) end();
  else next();
}
function repaint() {
  if (done) return;
  freeze();
  cancelAnimationFrame(handle);
  handle = 0;
  last = 0;
  if (landing && (preference.matches || document.hidden)) {
    end();
    return;
  }
  if (preference.matches) {
    p = 0.53;
    t = 0;
    clock = 0;
  }
  refresh();
  climb();
}
function stop() {
  freeze();
  refresh();
  done = true;
  cancelAnimationFrame(handle);
  handle = 0;
  watch.disconnect();
  document.removeEventListener('visibilitychange', repaint);
  preference.removeEventListener('change', repaint);
  window.removeEventListener('keydown', shortcut, true);
  root.removeEventListener('click', skip);
  get('bootSkip').hidden = true;
}
function end(action) {
  stop();
  landing?.finish(action);
  landing = null;
}
function shortcut(e) {
  if (e.ctrlKey || e.altKey || e.metaKey || !landing) return;
  if (!['Enter', 'NumpadEnter', 'KeyJ', 'Escape', 'Space'].includes(e.code)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat) return;
  const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
  if (e.target === get('bootPlay') && (enter || e.code === 'Space')) return end('quickSki');
  end(e.code === 'KeyJ' ? 'day' : enter && e.target !== get('bootSkip') ? 'play' : null);
}
function skip() {
  end();
}
function arrive(immediate = false) {
  if (immediate || done || preference.matches || document.hidden) {
    end();
    return;
  }
  freeze();
  refresh();
  return new Promise((finish) => {
    landing = { start: p, time: 0, ramp: Math.max(0.13, 1.05 * (1 - p)), finish };
    last = 0;
    get('bootSkip').hidden = false;
    root.addEventListener('click', skip);
    window.addEventListener('keydown', shortcut, true);
    next();
  });
}

fit();
watch.observe(root);
if (demo) {
  // El visor aislado comparte la misma pose. Su reloj puede pararse y
  // rebobinarse sin cargar el terreno, crear una partida ni guardar marcas.
  root.lift = {
    seek(a, b, c) {
      p = a;
      t = b;
      clock = c;
      refresh();
    },
  };
} else {
  root.lift = { advance, arrive, stop };
  const quick =
    !location.hash &&
    get('dataset')?.dataset.src &&
    touchControls() &&
    !new URLSearchParams(location.search).has('medir');
  if (quick || location.hash === '#libre') {
    const play = get('bootPlay');
    if (quick) play.textContent = 'Salida rápida · Esquí libre';
    play.hidden = false;
    play.addEventListener('click', (e) => {
      e.stopPropagation();
      play.disabled = true;
      play.textContent = 'Salida preparada';
      root.dataset.play = 'free';
      if (landing) end('quickSki');
    });
  }
  document.addEventListener('visibilitychange', repaint);
  preference.addEventListener('change', repaint);
  repaint();
}
