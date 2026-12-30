// Vista reproducible para revisar la carga sin volver a iniciar el juego.
const q = (id) => document.getElementById(id);
const splash = q('splash'),
  button = q('demoButton'),
  range = q('demoScrub');
const bar = q('bootMeter'),
  reduce = matchMedia('(prefers-reduced-motion: reduce)');
const top = 6900,
  diving = 2100,
  duration = top + diving;
// Llegada a Cogulla en una pantalla de 1600 × 900.
const cogulla = {
  pivot: { x: -1798.8, y: 2309.7, z: -156.4 },
  yaw: 2.1436,
  pitch: -0.1106,
  r: 2108.5,
  cam: { fov: 46 },
};
const total = Number(range.dataset.count);
range.max = duration;
let playing = !reduce.matches;
let time = playing ? 0 : 3400,
  handle = 0,
  last = 0;
function paint() {
  const t = Math.max(0, (time - top) / diving);
  const sheets = splash.model.total + 4;
  splash.model.seek(
    Math.min(sheets, 2 + (time / 5900) * (sheets - 2)),
    Math.min(time, top) / 1000,
    t,
    cogulla
  );
  const n = Math.max(0, Math.min(total, Math.floor(((time - 800) * (total + 1)) / 4690)));
  const [key, text, val] =
    time < 800
      ? ['terrain', 'Preparando el relieve', 0]
      : time < 5490
        ? ['textures', 'Cargando texturas', n + 1]
        : time < 6270
          ? ['station', 'Preparando pistas y remontes', total + 1]
          : time < top
            ? ['render', 'Dibujando la montaña', total + 2]
            : ['ready', 'Pistas listas', total + 3];
  if (splash.dataset.phase !== key || !q('boot').textContent) {
    q('boot').textContent = text;
    splash.dataset.phase = key;
  }
  const count = key === 'textures' ? n + ' / ' + total : '';
  if (q('bootCount').textContent !== count) q('bootCount').textContent = count;
  bar.setAttribute('aria-valuemax', total + 3);
  if (val) bar.setAttribute('aria-valuenow', val);
  else bar.removeAttribute('aria-valuenow');
  range.value = time;
  range.setAttribute('aria-valuetext', t > 0 ? (t < 1 ? 'Volando hacia la pista' : 'Ante la pista') : text);
}
function label() {
  const complete = time >= duration;
  const title = complete ? 'Repetir' : reduce.matches ? 'Avanzar' : playing ? 'Pausa' : 'Seguir';
  button.setAttribute('aria-label', title + ' · Demostración');
  button.querySelector('span').textContent = title;
  button
    .querySelector('path')
    .setAttribute(
      'd',
      complete
        ? 'M4 5v5h5M4 10a8.3 8.3 0 1 1 1 7'
        : reduce.matches
          ? 'M6 4l8 8-8 8M18 5v14'
          : playing
            ? 'M8 5v14m8-14v14'
            : 'M6 4l13 8L6 20z'
    );
}
function tick(now) {
  if (!playing) return;
  if (last) time = Math.min(duration, time + Math.min(now - last, 100));
  last = now;
  paint();
  if (time < duration) handle = requestAnimationFrame(tick);
  else {
    playing = false;
    label();
  }
}
function change() {
  last = 0;
  cancelAnimationFrame(handle);
  paint();
  label();
  if (playing) handle = requestAnimationFrame(tick);
}
button.addEventListener('click', () => {
  if (reduce.matches) {
    time = [800, 2500, 4300, 5600, 6270, 6900, 7600, 8300, duration].find((x) => x > time) ?? 0;
    playing = false;
  } else {
    if (time >= duration) time = 0;
    playing = !playing;
  }
  change();
});
range.addEventListener('input', () => {
  time = Number(range.value);
  playing = false;
  change();
});
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target !== button) {
    e.preventDefault();
    button.click();
  }
});
reduce.addEventListener('change', () => {
  playing = false;
  change();
});
document.addEventListener('visibilitychange', () => {
  last = 0;
});
new ResizeObserver(paint).observe(splash);
change();
