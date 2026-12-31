import model from './laminas.js';
import { clamp, ease, lens, mix, still, travel, unpack } from './maqueta.js';
import { touchControls } from './tactil.js';
import { homeEyebrow, homeIcon, homeSteps, homeTitle, installed, needsHomeScreen } from './pantalla_inicio.js';
import { t, translate } from './idioma.js';
import { heightParts, heightUnit } from './unidades.js';

// Cerler se levanta en papel mientras carga. Cada imagen recibida coloca una
// lámina recortada por su curva de nivel, del valle a la cumbre. Al terminar,
// la cámara de la maqueta viaja hasta la del juego y el papel se funde con la
// montaña, que ocupa exactamente el mismo sitio de la pantalla.
const get = (id) => document.getElementById(id);
const root = get('splash'),
  table = get('modelTable'),
  spin = get('modelSpin'),
  word = get('modelWord'),
  drum = get('modelDrum');
// Lo primero, el idioma: el texto de la carga espera oculto hasta aquí.
translate(root);
root.dataset.translated = '';
const demo = !!get('demoButton');
const compact = !demo && (touchControls() || !!get('dataset')?.boot?.limit);
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const { radius, unit, floor, step, cuts } = model;
const total = cuts.length;
// Cada lámina representa sesenta metros y se apoya a mitad de su franja, que es
// donde menos se aparta de la ladera real.
const level = (i) => (floor + (i + 0.5) * step) / unit;

// Tres láminas forman la base. En la web, las siguientes hasta la duodécima
// suben con la descarga de la estación y las demás con las imágenes.
const ground = 3;
const middle = 12;
// Altura desde la que cae una hoja, en unidades, y espera hasta la siguiente.
const drop = 150;
const gap = 75;
// Segundos del vuelo final y radianes por segundo del giro.
const dive = 2.1;
const pace = (2 * Math.PI) / 105;

// Del azul del valle en sombra al blanco de las cumbres.
const inks = [
  [13, 40, 64],
  [44, 95, 134],
  [122, 169, 201],
  [193, 219, 235],
  [235, 244, 250],
  [255, 255, 255],
];
function ink(i, light = 0) {
  const f = (i / (total - 1)) * (inks.length - 1),
    k = Math.min(inks.length - 2, f | 0);
  return 'rgb(' + inks[k].map((c, j) => Math.round(mix(mix(c, inks[k + 1][j], f - k), 255, light))) + ')';
}

// Redondea los vértices pasando por el punto medio de cada lado.
function cut(loops) {
  const path = new Path2D();
  for (const loop of loops) {
    const at = (i) => loop[i % loop.length];
    const mid = (i) => [(at(i)[0] + at(i + 1)[0]) / 2, (at(i)[1] + at(i + 1)[1]) / 2];
    path.moveTo(...mid(loop.length - 1));
    loop.forEach((p, i) => path.quadraticCurveTo(...p, ...mid(i)));
    path.closePath();
  }
  return path;
}
function print(text, project) {
  const path = new Path2D();
  for (const run of text.split(' '))
    unpack(run).forEach((point, i) => {
      const p = project ? project(point) : point;
      if (i) path.lineTo(...p);
      else path.moveTo(...p);
    });
  return path;
}

// En un teléfono las veinte hojas y sus sombras sumaban hasta 104 MiB
// antes de abrir WebGL. Proyectar los contornos con la misma cámara sobre
// un único lienzo. Cada nueva cota se imprime sobre las anteriores una vez.
let board;
function compactBoard() {
  const canvas = document.createElement('canvas');
  canvas.id = 'modelRelief';
  canvas.setAttribute('aria-hidden', 'true');
  table.hidden = true;
  table.before(canvas);
  const c = canvas.getContext('2d');
  if (!c) {
    canvas.remove();
    return null;
  }
  let m, scale;
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2.5, Math.sqrt(750000 / (w * h)));
    canvas.width = Math.max(1, Math.floor(w * ratio));
    canvas.height = Math.max(1, Math.floor(h * ratio));
    c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    c.lineJoin = c.lineCap = 'round';
    const camera = still(model, w, h, yaw);
    m = lens(model, camera);
    scale = (camera.focal * unit) / camera.r;
    const r = (radius / unit) * scale;
    c.save();
    c.translate(camera.cx, camera.cy + r * 0.19);
    c.scale(1, 0.58);
    const shade = c.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.28);
    shade.addColorStop(0, '#0d2f4ab8');
    shade.addColorStop(1, '#0d2f4a00');
    c.fillStyle = shade;
    c.fillRect(-r * 1.3, -r * 1.3, r * 2.6, r * 2.6);
    c.restore();
  }
  function add(i) {
    const y = level(i);
    const project = ([x, z]) => {
      const d = m[3] * x + m[7] * z + m[11] * y + m[15];
      return [
        (m[0] * x + m[4] * z + m[8] * y + m[12]) / d,
        (m[1] * x + m[5] * z + m[9] * y + m[13]) / d,
      ];
    };
    const outline = cut(cuts[i].split(' ').map((run) => unpack(run).map(project)));
    c.save();
    c.translate(5 * scale, 9 * scale);
    c.fillStyle = '#081f3459';
    c.fill(outline, 'evenodd');
    c.restore();
    c.save();
    c.clip(outline, 'evenodd');
    const wash = c.createLinearGradient(w * 0.2, h * 0.25, w * 0.8, h * 0.75);
    wash.addColorStop(0, ink(i, 0.16));
    wash.addColorStop(1, ink(i));
    c.fillStyle = wash;
    c.fillRect(0, 0, w, h);
    const line = (path, width, color) => {
      c.lineWidth = Math.max(0.55, width * scale);
      c.strokeStyle = color;
      c.stroke(path);
    };
    line(print(model.pistes, project), 1.7, i < 9 ? '#ffffff3d' : '#2a5f8a4d');
    c.setLineDash([5 * scale, 4 * scale]);
    line(print(model.lifts, project), 1.3, i < 9 ? '#ffffff70' : '#12324b80');
    c.setLineDash([]);
    for (const [color, text] of model.courses) {
      const path = print(text, project);
      line(path, 10, 'white');
      line(path, 6, color);
    }
    line(outline, 2.4, ink(i, 0.62));
    c.restore();
  }
  return { canvas, resize, add };
}

// Cada hoja se pinta una sola vez. Después solo la mueve el compositor del
// navegador, que no se detiene aunque WebGL ocupe el hilo principal.
function leaf(points, scale, paint) {
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const x = Math.min(...xs) - 1,
    z = Math.min(...zs) - 1,
    w = Math.max(...xs) + 1 - x,
    h = Math.max(...zs) + 1 - z;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  canvas.style.cssText = 'left:' + x + 'px;top:' + z + 'px;width:' + w + 'px;height:' + h + 'px';
  const c = canvas.getContext('2d');
  c.scale(canvas.width / w, canvas.height / h);
  c.translate(-x, -z);
  c.lineJoin = c.lineCap = 'round';
  paint(c);
  spin.append(canvas);
  return canvas;
}
function build(scale) {
  const loops = cuts.map((text) => text.split(' ').map(unpack)),
    points = loops.map((l) => l.flat()),
    outlines = loops.map(cut);
  const pistes = print(model.pistes),
    lifts = print(model.lifts),
    courses = model.courses.map(([color, text]) => [color, print(text)]);
  const edge = radius / unit;
  const stroke = (c, path, width, color) => {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke(path);
  };
  return outlines.map((outline, i) => {
    // La sombra sobre la lámina de abajo está desenfocada: le basta con una
    // cuarta parte de la resolución.
    const shade = i
      ? leaf(points[i - 1], scale / 4, (c) => {
          const k = scale / 4,
            away = 4 * edge;
          c.save();
          c.shadowColor = '#0a2238';
          c.shadowBlur = 15 * k;
          c.shadowOffsetX = (away + 13) * k;
          c.shadowOffsetY = 13 * k;
          c.translate(-away, 0);
          c.fill(outline, 'evenodd');
          c.restore();
          c.globalCompositeOperation = 'destination-in';
          c.fill(outlines[i - 1], 'evenodd');
        })
      : get('modelFloor');
    const paper = leaf(points[i], scale, (c) => {
      const wash = c.createLinearGradient(-edge, -edge, edge, edge);
      wash.addColorStop(0, ink(i, 0.16));
      wash.addColorStop(1, ink(i));
      c.fillStyle = wash;
      c.fill(outline, 'evenodd');
      // Las pistas y los remontes van impresos en el papel. Pintar solo sobre
      // lo que ya hay cuesta mucho menos que recortar con el contorno.
      c.globalCompositeOperation = 'source-atop';
      const dark = i < 9;
      stroke(c, pistes, 2.2, dark ? '#ffffff3d' : '#2a5f8a4d');
      c.setLineDash([5, 4]);
      stroke(c, lifts, 1.3, dark ? '#ffffff70' : '#12324b80');
      c.setLineDash([]);
      for (const [color, path] of courses) {
        stroke(c, path, 11, '#fff');
        stroke(c, path, 7, color);
      }
      // El canto recibe la luz del noroeste.
      stroke(c, outline, 2.4, ink(i, 0.62));
    });
    return { paper, shade };
  });
}

// k va de la hoja en el aire a la hoja apoyada.
const flying = (i, k) => ({
  transform: 'translateZ(' + (level(i) + drop * (1 - k)).toFixed(2) + 'px)',
  opacity: clamp(k * 3, 0, 1),
});
const cast = (i, k) => ({
  transform: 'translateZ(' + (level(i - 1) + 0.4).toFixed(2) + 'px)',
  opacity: 0.62 * k * k,
});
function put(i, k) {
  const { paper, shade } = sheets[i];
  Object.assign(paper.style, flying(i, k));
  Object.assign(shade.style, cast(i, k));
}
function land(i, delay) {
  const { paper, shade } = sheets[i];
  const timing = { duration: 1150, delay, fill: 'both', easing: 'cubic-bezier(.17,.74,.22,1)' };
  paper.animate([flying(i, 0), { ...flying(i, 0.34), offset: 0.34 }, flying(i, 1)], timing);
  shade.animate([cast(i, 0), { ...cast(i, 0.5), offset: 0.5 }, cast(i, 1)], timing);
}

let w = 0,
  h = 0,
  sheets = [],
  view = null;
let placed = 0,
  free = 0;
let orbit = null,
  yaw = 1.52;
let done = false,
  landing = null,
  handle = 0;

function aim(next) {
  view = next;
  table.style.transform = 'matrix3d(' + lens(model, view).map((n) => +n.toFixed(9)) + ')';
}
// La cota gira como el tambor de un altímetro. También la mueve el compositor,
// así que no se queda atrás mientras se prepara la montaña.
let roll = null;
const rolled = (i) => ({ transform: 'translateY(' + -i + 'em)' });
drum.append(
  ...cuts.map((_, i) => {
    const row = document.createElement('span');
    row.textContent = heightParts(floor + i * step, 0, true)[0];
    return row;
  })
);
get('modelUnit').textContent = heightUnit();
function wind(to, duration) {
  const from = roll ? mix(roll.from, roll.to, roll.effect.effect.getComputedTiming().progress) : 0;
  const effect = drum.animate([rolled(from), rolled(to)], { duration, fill: 'both' });
  roll?.effect.cancel();
  roll = { from, to, effect };
}
// El giro es una sola traslación del compositor. Se recupera el ángulo
// exacto al terminar, sin saltos.
function turn() {
  if (compact || orbit || done || demo || preference.matches) return;
  const degrees = (a) => 'rotateZ(' + a + 'deg)';
  orbit = spin.animate([{ transform: degrees(0) }, { transform: degrees(-360) }], {
    duration: (2000 * Math.PI) / pace,
    iterations: Infinity,
  });
}
function halt() {
  if (!orbit) return;
  yaw += 2 * Math.PI * (orbit.effect.getComputedTiming().progress ?? 0);
  orbit.cancel();
  orbit = null;
  aim(still(model, w, h, yaw));
}
function raise(count) {
  count = Math.min(total, count);
  if (count <= placed) return;
  if (compact) {
    while (placed < count) {
      board?.add(placed);
      placed++;
    }
    if (preference.matches || document.hidden) Object.assign(drum.style, rolled(placed - 1));
    else wind(placed - 1, 260);
    return;
  }
  const now = performance.now();
  while (placed < count) {
    const i = placed++;
    if (preference.matches || document.hidden) {
      put(i, 1);
      Object.assign(drum.style, rolled(i));
      continue;
    }
    free = Math.max(now, free) + gap;
    land(i, free - now);
  }
  // Una sola animación hasta la última lámina: con varias superpuestas el
  // navegador volvería a moverla desde el hilo principal.
  if (!preference.matches && !document.hidden) wind(placed - 1, free - now + 850);
}
function fit() {
  if (!root.clientWidth || !root.clientHeight) return;
  if (done || (w === root.clientWidth && h === root.clientHeight)) return;
  w = root.clientWidth;
  h = root.clientHeight;
  if (compact) {
    if (board === undefined) board = compactBoard();
    board?.resize();
    for (let i = 0; i < placed; i++) board?.add(i);
    return;
  }
  if (!sheets.length) {
    // Algo más de detalle que en reposo, porque la cámara termina muy cerca.
    const { focal, r } = still(model, w, h, yaw);
    sheets = build(clamp((focal / r) * unit * 1.2 * Math.min(2, devicePixelRatio), 0.4, 0.95));
    sheets.forEach((_, i) => put(i, 0));
  }
  if (!landing) aim(still(model, w, h, yaw));
}

let base = ground;
function advance(v) {
  if (!done) raise(Math.round(mix(base, total, Math.min(1, v * 1.1))));
}
// En la web, la estación es casi la mitad de la espera y empieza a bajar desde
// la cabecera. Se cuentan sus bytes en una copia, sin esperar al juego, y cada
// parte levanta su lámina. Una edición local no la descarga.
async function listen(script) {
  const size = Number(script?.dataset.size);
  const body = size && (await script.pending)?.clone().body;
  if (!body) return;
  base = middle;
  const reader = body.getReader();
  for (let seen = 0; ;) {
    const { done: over, value } = await reader.read();
    if (over || done) return reader.cancel();
    seen += value.byteLength;
    raise(ground + Math.floor((middle - ground) * Math.min(1, seen / size)));
  }
}
function stop() {
  halt();
  done = true;
  cancelAnimationFrame(handle);
  watch.disconnect();
  document.removeEventListener('visibilitychange', repaint);
  preference.removeEventListener('change', repaint);
  window.removeEventListener('keydown', shortcut, true);
  root.removeEventListener('click', skip);
  get('bootSkip').hidden = true;
}
function end(action) {
  const { finish, limit } = landing ?? {};
  // Omitir el vuelo deja el rótulo a medio camino: termina el trayecto
  // mientras se funde el papel. Con una acción se sale sin portada.
  if (finish && action === null) requestAnimationFrame(settle);
  clearTimeout(limit);
  landing = null;
  stop();
  finish?.(action);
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
  end(null);
}
function repaint() {
  if (landing && (preference.matches || document.hidden)) return end(null);
  if (preference.matches) halt();
  else turn();
}
const watch = new ResizeObserver(fit);

// La cámara del juego, medida igual que la de la maqueta.
const shot = ({ pivot, yaw, pitch, r, cam }) => ({
  x: pivot.x,
  y: pivot.y,
  z: pivot.z,
  yaw,
  pitch,
  r,
  focal: h / 2 / Math.tan((cam.fov * Math.PI) / 360),
  cx: w / 2,
  cy: h / 2,
});
// En una pista corta el juego mira casi a ras de nieve, donde el papel no tiene
// detalle. La maqueta se queda a distancia, en la misma dirección.
function framed(goal, push = 0) {
  if (goal.r > 900) return goal;
  return { ...goal, r: 1750 - 500 * push, pitch: Math.min(goal.pitch, -0.44) };
}
// El rótulo y el símbolo viajan hasta los de la portada, que los relevan en el
// mismo sitio. Si allí no caben, se apagan por el camino.
function relay(el, goal, shape = '') {
  const [from, to] = [el, goal].map((node) => node?.getBoundingClientRect());
  if (!to?.width) return (k) => (el.style.opacity = 1 - k);
  const center = (box) => [box.left + box.width / 2, box.top + box.height / 2];
  const [a, b] = [center(from), center(to)];
  const sy = to.height / from.height,
    // El ancho visible incluye la inclinación, que depende de la altura.
    lean = shape && Math.tan((7 * Math.PI) / 180),
    sx = (to.width - lean * to.height) / (from.width - lean * from.height);
  return (k) =>
    (el.style.transform =
      'translate(' +
      (b[0] - a[0]) * k +
      'px,' +
      (b[1] - a[1]) * k +
      'px) ' +
      shape +
      ' scale(' +
      mix(1, sx, k) +
      ',' +
      mix(1, sy, k) +
      ')');
}
const tilt = Math.tan((7 * Math.PI) / 180);
// Lleva un rótulo inclinado de la caja «from» a la «to», las dos medidas en
// pantalla. El ancho visible incluye la inclinación, que depende de la altura.
function onto(from, to) {
  const sx = (to.width - tilt * to.height) / (from.width - tilt * from.height),
    sy = to.height / from.height,
    dx = to.left + to.width / 2 - from.left - from.width / 2,
    dy = to.top + to.height / 2 - from.top - from.height / 2;
  return 'translate(' + dx + 'px,' + dy + 'px) skewX(-7deg) scale(' + sx + ',' + sy + ')';
}
// Sin vuelo, el papel se funde sobre la portada. Los dos rótulos bajan juntos
// hasta el de la portada con la misma curva: donde se solapan coinciden y se
// lee un solo nombre que se asienta detrás de la cresta, sin salto ni copia.
function settle() {
  const goal = get('summitName');
  if (!goal || preference.matches || document.hidden) return;
  calm(goal);
  const to = goal.getBoundingClientRect(),
    shown = word.getBoundingClientRect();
  if (!to.width || !shown.width) return;
  const moving = word.style.transform;
  word.style.transform = '';
  const base = word.getBoundingClientRect();
  word.style.transform = moving;
  const timing = { duration: 700, easing: 'cubic-bezier(0.16, 0.71, 0.24, 1)' };
  word.animate([{ transform: onto(base, to) }], { ...timing, fill: 'forwards' });
  goal.animate([{ transform: onto(to, shown) }, { transform: 'skewX(-7deg)' }], timing);
}
// El rótulo de la portada sube al aparecer. Si llega relevado desde la carga
// ya está en su sitio: la subida sólo dibujaría un segundo nombre debajo.
function calm(goal) {
  for (const a of goal.getAnimations()) if (a.animationName === 'alpineRise') a.cancel();
}
function arrive(immediate = false, rig) {
  if (compact || immediate || done || !rig || preference.matches || document.hidden) {
    if (compact && !immediate && !done && rig) requestAnimationFrame(settle);
    end(null);
    return null;
  }
  raise(total);
  halt();
  const from = view,
    goal = framed(shot(rig)),
    carry = [
      relay(word, get('summitName'), 'skewX(-7deg)'),
      relay(get('modelMark'), document.querySelector('#brand .mark')),
    ];
  // Vistas casi de canto, las láminas a la altura de la cámara serían rayas en
  // el horizonte. Se retiran antes de llegar.
  const eye = goal.y - goal.r * Math.sin(goal.pitch);
  const thin = sheets.filter((_, i) => level(i) * unit > eye - 90);
  let trimmed = false;
  return new Promise((finish) => {
    // Un compositor muy lento puede tardar segundos entre fotogramas.
    // El juego ya está listo. Si el vuelo no termina, usar el mismo
    // fundido breve que al omitirlo a mano.
    landing = { finish, limit: setTimeout(skip, (dive + 1) * 1000) };
    get('bootSkip').hidden = false;
    root.addEventListener('click', skip);
    window.addEventListener('keydown', shortcut, true);
    // El primer fotograma tras preparar WebGL puede traer una hora atrasada.
    // Se suman intervalos acotados para que el vuelo no empiece a la mitad.
    let last = 0,
      time = 0;
    const run = (now) => {
      if (!landing) return;
      if (last) time += clamp(now - last, 0, 50) / 1000;
      last = now;
      const t = time / dive;
      aim(travel(from, framed(shot(rig)), t));
      if (t > 0.6 && !trimmed) {
        trimmed = true;
        for (const { paper, shade } of thin) for (const el of [paper, shade]) fade(el, 520);
      }
      for (const move of carry) move(ease(clamp(t, 0, 1)));
      if (t >= 1) end();
      else handle = requestAnimationFrame(run);
    };
    handle = requestAnimationFrame(run);
  });
}
const fade = (el, duration, delay = 0) =>
  el.animate({ opacity: 0 }, { duration, delay, fill: 'forwards', easing: 'ease-in-out' });
const settled = (x) =>
  Promise.allSettled((x.getAnimations?.() ?? [x]).map((animation) => animation.finished));
// El juego ya se mueve debajo. El papel sigue a su cámara mientras se funde.
async function melt(rig) {
  root.classList.add('melting');
  calm(get('summitName'));
  let live = true;
  let push = 0;
  const track = () => {
    if (!live) return;
    aim(framed(shot(rig), push));
    push = Math.min(1, push + 1 / 90);
    requestAnimationFrame(track);
  };
  track();
  // Los primeros fotogramas del juego terminan de preparar la tarjeta gráfica.
  // Con el papel quieto esa espera pasa inadvertida.
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  sheets.forEach(({ paper, shade }, i) => {
    fade(shade, 320, i * 22);
    fade(paper, 620, 60 + i * 26);
  });
  fade(get('modelSky'), 520);
  fade(get('modelMark'), 200, 420);
  await Promise.allSettled([fade(word, 300, 420), ...sheets.map((s) => s.paper)].map(settled));
  live = false;
}

// Consejos para jugar mejor en el teléfono, de uno en uno y cada uno una
// sola vez: el ordenador, girar el móvil si está en vertical y, en el
// iPhone, instalarlo para quitar las barras de Safari. Girarlo con el
// consejo a la vista ya lo cumple y pasa al siguiente. La tableta no se
// manda girar: en vertical se juega bien. Abierta desde la pantalla de
// inicio no se aconseja nada: ya se eligió el teléfono. Sin almacenamiento
// tampoco, porque se repetirían en cada visita.
//
// Un consejo cuenta como visto al responderlo o tras SEEN ms a la vista.
// Con buena conexión la carga dura un suspiro: si acaba antes, la tarjeta
// pasa a la portada y espera allí. Esquiar o cambiar de modo la retira sin
// darla por vista, y saldrá en la siguiente visita.
const TIP = 'cerler.v1.';
const SEEN = 6000;
const TURN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="turn"><rect x="7.25" y="2.75" width="9.5" height="18.5" rx="2.25"/><path d="M11 5.6h2"/></g></svg>';

function suggest() {
  if (installed()) return;
  const portrait = matchMedia('(orientation: portrait)'),
    calm = matchMedia('(prefers-reduced-motion: reduce)');
  const tips = [
    ['ordenador', () => true],
    ['girar', () => portrait.matches && innerWidth < 600, TURN, t('consejo.experiencia'), t('consejo.girar'), t('consejo.vale')],
    ['inicio', () => needsHomeScreen(), homeIcon(46), homeEyebrow(), homeTitle(), t('consejo.entendido')],
  ];
  const fresh = (key) => {
    try {
      return !localStorage.getItem(TIP + key);
    } catch {
      return false;
    }
  };
  const keep = (key) => {
    try {
      localStorage.setItem(TIP + key, 'true');
    } catch {
      // Sin guardar, volverá a salir.
    }
  };
  const card = get('bootDesk'),
    icon = get('bootDeskIcon'),
    send = get('bootDeskSend'),
    stay = get('bootDeskStay'),
    note = get('bootDeskText');
  let at = -1;
  // Instalar se aprieta donde no cabe (carga.css): en la carga, en una
  // pantalla baja; en la portada, si tapa algún mando de la pista.
  const low = () => {
    const [w, h] = [root.clientWidth, root.clientHeight];
    return h < 330 || (w < 1.1 * h && h < 600);
  };
  let hung = false;
  // Sin las transformaciones: la tarjeta puede ir aún de camino.
  const covers = () => {
    const [left, top] = [card.offsetLeft, card.offsetTop];
    const [right, bottom] = [left + card.offsetWidth, top + card.offsetHeight];
    return [...document.querySelectorAll('#landing button')].some((b) => {
      const q = b.getBoundingClientRect();
      return q.width && left < q.right && right > q.left && top < q.bottom && bottom > q.top;
    });
  };
  const squeeze = () => {
    card.removeAttribute('data-tight');
    if (hung ? covers() : low()) card.setAttribute('data-tight', '');
  };
  new ResizeObserver(() => hung || squeeze()).observe(root);
  // El reloj de lectura sólo corre con la tarjeta y la pestaña a la vista.
  let left = 0,
    since = 0,
    timer = 0;
  const pause = () => {
    if (timer) left -= performance.now() - since;
    clearTimeout(timer);
    timer = 0;
  };
  const resume = () => {
    if (timer || left <= 0 || card.hidden || document.hidden) return;
    since = performance.now();
    timer = setTimeout(() => {
      timer = left = 0;
      if (card.checkVisibility?.() !== false) keep(tips[at][0]);
    }, left);
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
  let unhang = null;
  // El juego guarda para entonces el aviso que saldría en su sitio.
  const hide = () => {
    card.hidden = true;
    card.dispatchEvent(new Event('close'));
  };
  const close = () => {
    pause();
    unhang?.();
    portrait.removeEventListener('change', turned);
    if (card.hidden) return;
    if (calm.matches) return hide();
    card.inert = true;
    const out = card.animate([{}, { opacity: 0, transform: 'translateY(8px)' }], { duration: 180, easing: 'ease-in' });
    out.onfinish = out.oncancel = hide;
  };
  const next = () => {
    pause();
    const found = tips.findIndex(([key, wanted], i) => i > at && wanted() && fresh(key));
    if (found < 0) return close();
    at = found;
    left = SEEN;
    const [key, , art, line, title, done] = tips[at];
    card.dataset.step = key;
    if (art) {
      icon.innerHTML = art;
      icon.classList.toggle('app', key === 'inicio');
      get('bootDeskEyebrow').textContent = line;
      get('bootDeskTitle').textContent = title;
      // En una pantalla baja el botón se queda en una X: el texto sigue
      // ahí para quien no ve la pantalla.
      stay.querySelector('span').textContent = done;
      note.hidden = send.hidden = true;
      card.querySelector('.homeSteps')?.remove();
      if (key === 'inicio') card.querySelector('.tipHead').insertAdjacentHTML('afterend', homeSteps());
    }
    const first = card.hidden;
    card.hidden = false;
    squeeze();
    // El cambio de consejo entra escalonado, sin mover la tarjeta.
    if (!first && !calm.matches)
      [...card.children].forEach((part, i) =>
        part.animate([{ opacity: 0, transform: 'translateY(6px)' }, {}], {
          duration: 420,
          delay: i * 60,
          easing: 'cubic-bezier(0.16, 0.84, 0.3, 1)',
          fill: 'backwards',
        })
      );
    resume();
  };
  // Responder lo da por visto y pasa al siguiente.
  const answer = () => {
    keep(tips[at][0]);
    next();
  };
  const turned = () => card.dataset.step === 'girar' && !portrait.matches && answer();
  portrait.addEventListener('change', turned);
  card.addEventListener('click', (e) => e.stopPropagation());
  stay.addEventListener('click', answer);

  const url = location.origin + location.pathname + location.search;
  const share = typeof navigator.share === 'function';
  if (share) send.textContent = t('consejo.enviar');
  else if (!navigator.clipboard?.writeText) send.hidden = true;
  send.addEventListener('click', async () => {
    try {
      if (share) await navigator.share({ title: document.title, url });
      else await navigator.clipboard.writeText(url);
    } catch (e) {
      // Cerrar el menú de compartir no es un fallo. Si el sistema lo rechaza,
      // queda la dirección a la vista para copiarla a mano.
      if (e?.name !== 'AbortError') {
        note.textContent = url;
        note.hidden = false;
        send.hidden = true;
      }
      return;
    }
    if (share) return answer();
    keep('ordenador');
    send.textContent = t('consejo.copiado');
    send.disabled = true;
    setTimeout(() => card.dataset.step === 'ordenador' && next(), 1400);
  });
  next();
  // La estación está lista y la carga se va a fundir. Sobre la portada, un
  // consejo sin responder sale de ella y se cuelga de la barra (carga.css)
  // hasta que se responda. Si el juego sale directo a otra parte, se retira.
  return (stage, home) => {
    if (card.hidden || card.inert) return;
    if (!home) return close();
    const bar = document.getElementById('bar');
    const from = card.getBoundingClientRect();
    const hang = () => {
      card.style.setProperty('--barra', bar.getBoundingClientRect().bottom + 'px');
      squeeze();
    };
    stage.append(card);
    hung = true;
    hang();
    const sizes = new ResizeObserver(hang),
      view = new MutationObserver(() => stage.dataset.view !== 'home' && close());
    sizes.observe(bar);
    sizes.observe(stage);
    view.observe(stage, { attributeFilter: ['data-view'] });
    unhang = () => (sizes.disconnect(), view.disconnect());
    const to = card.getBoundingClientRect();
    if (!calm.matches)
      card.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, {}], {
        duration: 560,
        easing: 'cubic-bezier(0.16, 0.84, 0.3, 1)',
      });
  };
}

// Ocultar un canvas o retirarlo del DOM no libera necesariamente su búfer.
function dispose() {
  roll?.effect.cancel();
  for (const canvas of root.querySelectorAll('canvas')) {
    for (const effect of canvas.getAnimations()) effect.cancel();
    canvas.width = canvas.height = 0;
    canvas.remove();
  }
  board = null;
  sheets.length = 0;
  spin.replaceChildren();
}

document.fonts.load('italic 800 36px Barlow', '0').finally(() => root.classList.add('lettered'));
fit();
watch.observe(root);
if (demo) {
  // El visor aislado recorre los mismos gestos con su propio reloj, que puede
  // pararse y rebobinarse sin cargar el terreno.
  root.model = {
    total,
    seek(count, seconds, t, rig) {
      sheets.forEach((_, i) => put(i, 1 - (1 - clamp((count - i) / 4, 0, 1)) ** 3));
      Object.assign(drum.style, rolled(clamp(count - 4, 0, total - 1)));
      const from = still(model, w, h, yaw + seconds * pace);
      aim(t > 0 ? travel(from, framed(shot(rig)), t) : from);
    },
  };
} else {
  root.model = { advance, arrive, melt, stop, dispose };
  // En el móvil se puede pedir la bajada mientras se levanta la maqueta. El
  // juego arranca ya esquiando, sin pasar por la portada. Con un reto no
  // hace falta: el juego sale directamente en esa pista.
  // Con el manifiesto, Chrome para Android ofrecería instalar la web con su
  // propia barra al pie, encima de los mandos. Allí ya hay pantalla
  // completa, así que se calla. Desde su menú se puede instalar igual.
  addEventListener('beforeinstallprompt', (e) => e.preventDefault());
  const search = new URLSearchParams(location.search);
  const web = !!get('dataset')?.dataset.src && touchControls() && !search.has('medir');
  const quick = web && !location.hash && !search.has('reto');
  if (web) root.model.tip = suggest();
  if (quick || location.hash === '#libre') {
    const play = get('bootPlay');
    if (quick) play.textContent = t('carga.salidaRapida');
    play.hidden = false;
    play.addEventListener('click', (e) => {
      e.stopPropagation();
      play.disabled = true;
      play.textContent = t('carga.salidaPreparada');
      root.dataset.play = 'free';
      if (landing) end('quickSki');
    });
  }
  document.addEventListener('visibilitychange', repaint);
  preference.addEventListener('change', repaint);
  raise(ground);
  repaint();
  // Si la descarga falla, el aviso y el reintento son cosa del juego.
  listen(get('dataset')).catch(() => {});
}
