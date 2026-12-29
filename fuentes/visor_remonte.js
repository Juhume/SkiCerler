// Vista reproducible para revisar la subida sin volver a iniciar el juego.
const q = (id) => document.getElementById(id);
const splash = q('splash'),
  button = q('demoButton'),
  range = q('demoScrub');
const bar = q('bootMeter'),
  reduce = matchMedia('(prefers-reduced-motion: reduce)');
const top = 6900,
  gliding = 2770,
  duration = top + gliding;
const total = Number(range.dataset.count);
range.max = duration;
let playing = !reduce.matches;
let time = playing ? 0 : 3400,
  handle = 0,
  last = 0;
function paint() {
  const p = Math.min(1, time / top);
  const t = Math.max(0, (time - top) / gliding);
  const progress = p * (1.12 - 0.12 * p);
  splash.lift.seek(progress, t, time * 0.001);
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
  range.setAttribute(
    'aria-valuetext',
    t > 0 ? (t < 0.3 ? 'Levantando la barra' : t < 0.62 ? 'Bajando del telesilla' : 'En pista') : text
  );
}
function label() {
  const complete = time >= duration;
  const title = complete ? 'Repetir' : reduce.matches ? 'Avanzar' : playing ? 'Pausa' : 'Seguir';
  splash.classList.toggle('liftStill', !playing);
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
    time = [800, 2500, 4300, 5600, 6270, 6900, 7580, 8000, 8430, 9000, duration].find((x) => x > time) ?? 0;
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
change();
