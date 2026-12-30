// Menús con flechas y con mando. El foco salta al control más cercano en la
// dirección pedida, con la misma regla para el teclado, la cruceta y la palanca.
const CONTROLS = 'button,a[href],input,select,summary,[tabindex="0"]';
const STEP = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

// Distancia entre dos intervalos. Vale cero cuando se solapan.
const apart = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1);

// Índice del mejor vecino, o -1 si no hay nada en esa dirección. Alinearse
// pesa más que la cercanía, para no saltar de columna al bajar por una lista.
export function neighbour(boxes, from, [dx, dy]) {
  const a = boxes[from];
  let best = -1,
    least = Infinity;
  boxes.forEach((b, i) => {
    if (i === from) return;
    const ahead = dx
      ? dx * (b.left + b.right - a.left - a.right)
      : dy * (b.top + b.bottom - a.top - a.bottom);
    const gap = dx
      ? dx > 0
        ? b.left - a.right
        : a.left - b.right
      : dy > 0
        ? b.top - a.bottom
        : a.top - b.bottom;
    // Los controles de una misma fila comparten altura: no están arriba ni abajo.
    if (ahead <= 0 || gap < -6) return;
    const aside = dx ? apart(a.top, a.bottom, b.top, b.bottom) : apart(a.left, a.right, b.left, b.right);
    const score = Math.max(0, gap) + 4 * aside;
    if (score < least) {
      least = score;
      best = i;
    }
  });
  return best;
}

export function moveFocus(panel, code) {
  const step = STEP[code];
  if (!step) return false;
  const items = [...panel.querySelectorAll(CONTROLS)].filter(
    (el) => !el.disabled && el.getClientRects().length
  );
  const from = items.indexOf(document.activeElement);
  const to =
    from < 0
      ? 0
      : neighbour(
          items.map((el) => el.getBoundingClientRect()),
          from,
          step
        );
  if (to < 0) return false;
  items[to]?.focus({ preventScroll: true });
  items[to]?.scrollIntoView({ block: 'nearest' });
  return true;
}

const REPEAT = 170;
const buttons = { A: 0, B: 1, LB: 4, RB: 5, Up: 12, Down: 13, Left: 14, Right: 15 };

// El navegador no despliega una lista desde el mando: se pasa a la siguiente.
function press(el) {
  if (el.tagName !== 'SELECT') return el.click();
  el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// El mando conduce la bajada desde `mando.js`. Aquí mueve los menús y la
// portada. Aceptar y volver actúan al soltar: así, el botón que cierra la
// pausa no llega a la nieve como un salto a medio cargar.
export class MenuPad {
  constructor(app) {
    this.app = app;
    this.held = null;
    this.next = 0;
    this.frame = 0;
    const wake = () => (this.frame ||= requestAnimationFrame(this.poll));
    window.addEventListener('gamepadconnected', wake);
  }
  poll = (now) => {
    let pads;
    try {
      pads = [...(navigator.getGamepads?.() ?? [])].filter(
        (p) => p?.mapping === 'standard' && p.connected !== false
      );
    } catch {
      pads = [];
    }
    this.frame = pads.length ? requestAnimationFrame(this.poll) : 0;
    const a = this.app;
    const menu = a.dialog.opened && !a.photo.active;
    const home = !menu && a.view === 'home' && !a.journey.active && !a.watch.active;
    if (!menu && !home) {
      this.held = null;
      return;
    }
    const on = {};
    for (const [name, i] of Object.entries(buttons)) on[name] = pads.some((p) => p.buttons[i]?.pressed);
    const axis = (i, sign) => pads.some((p) => sign * (p.axes[i] || 0) > 0.55);
    on.Up ||= axis(1, -1);
    on.Down ||= axis(1, 1);
    on.Left ||= axis(0, -1);
    on.Right ||= axis(0, 1);
    // Al abrirse un menú, lo que ya estaba pulsado pertenece a la bajada.
    const before = this.held;
    this.held = on;
    if (!before) {
      this.stale = { ...on };
      return;
    }
    for (const name in on) if (!on[name] && !before[name]) this.stale[name] = false;
    const released = (name) => {
      if (on[name] || !before[name]) return false;
      const old = this.stale[name];
      this.stale[name] = false;
      return !old;
    };
    const way = ['Up', 'Down', 'Left', 'Right'].find((name) => on[name] && !this.stale[name]);
    if (Object.values(on).some(Boolean)) a.stage.classList.add('con-mando');
    if (menu) {
      if (!way) this.next = 0;
      else if (now >= this.next) {
        moveFocus(a.dialog.panel, 'Arrow' + way);
        this.next = now + (this.next ? REPEAT : 2 * REPEAT);
      }
      if (released('A')) {
        const el = document.activeElement;
        if (a.dialog.panel.contains(el)) press(el);
      } else if (released('B')) a.action('dismiss');
    } else if (released('A')) a.action('play');
    else if (released('LB')) a.action('prevCourse');
    else if (released('RB')) a.action('nextCourse');
  };
}
