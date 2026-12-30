// Piloto de pruebas para una página ya cargada. El botón de bajar y el
// contacto inicial con la nieve los pulsa Playwright. Cada movimiento de
// ese dedo entre dos pulsaciones es un PointerEvent sintético.
async (postcard) => {
  const a = window.cerler;
  const $ = (selector) => document.querySelector(selector);
  const canvas = $('#vista');
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  check(!a.render.gpu && a.touch && navigator.maxTouchPoints > 0, 'Se requiere CPU y pantalla táctil');
  check(a.response === 'normal', 'La inversa del mando requiere la respuesta táctil normal');
  const original = {
    course: a.course,
    free: a.freeSki,
    surface: a.surface,
    mode: a.mode,
    records: JSON.stringify(a.records),
    log: JSON.stringify(a.day.log.entries),
  };
  // Parar sólo el bucle animado del juego. Continúan los RAF del navegador,
  // el procesamiento de eventos, las promesas de carga y los trabajadores.
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => (fn === a.nextFrame ? 0 : raf(fn));
  await new Promise((resolve) => raf(() => raf(resolve)));
  const touches = [],
    reached = [];
  let cueChecks = 0;
  let samples = 0,
    distance = 0,
    deviation = 0,
    reference,
    run;
  const dt = 1 / 120;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const smooth = (t) => {
    const r = clamp(t, 0, 1);
    return r * r * (3 - 2 * r);
  };
  const wrap = (t) => Math.atan2(Math.sin(t), Math.cos(t));
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isTrusted || event.pointerType !== 'touch') return;
      const target = event.target.closest('button,canvas') ?? event.target;
      touches.push(target.id || target.dataset.action || target.tagName);
    },
    true
  );

  // La notificación y el texto siempre los produce la aplicación.
  const notify = a.mountain.reached;
  let arrival;
  a.mountain.reached = function (name) {
    notify.call(this, name);
    const s = a.run,
      index = s.itinerary.count - 1,
      p = s.itinerary.route.stops[index];
    const gap = Math.hypot(s.x - p.x, s.z - p.z);
    check(!s.airborne && gap <= p.radius && name === p.name, 'Paso fuera de su radio');
    reached.push({ name, tick: s.ticks, meters: s.meters, gap, feedback: $('#feedback').textContent });
    if (!s.itinerary.next) {
      // Congelar la huella de la aplicación en el paso de llegada, antes
      // de que la frenada y la subida al remonte cambien el estado.
      const { itinerary, x, y, z, yaw, meters, clock, ticks, recovered, speed, maxSpeed, surface } = s;
      arrival = structuredClone({
        s: {
          itinerary,
          x,
          y,
          z,
          yaw,
          meters,
          clock,
          ticks,
          recovered,
          speed,
          maxSpeed,
          surface,
          turns: { current: s.turns.current, best: s.turns.best },
        },
        trace: this.trace,
        start: s.course.spawn,
        reached,
      });
    }
  };
  function draw() {
    // Sin adelantar el reloj, pasar por la cámara, la estación y el
    // renderizador reales antes de las capturas y al cambiar de vista.
    a.dirty = true;
    a.tick(a.lastFrame, false);
  }
  function state() {
    const s = a.run,
      m = a.mountain;
    return {
      view: a.view,
      dialog: a.dialog.opened || null,
      active: m.active,
      surface: a.surface,
      run: s && {
        ticks: s.ticks,
        clock: s.clock,
        meters: s.meters,
        speed: s.speed,
        x: s.x,
        y: s.y,
        z: s.z,
        completed: s.completed,
        free: s.freeSki,
        mode: s.mode,
        recovered: s.recovered,
        obstacle: s.obstacle,
        history: s.history.length,
        count: s.itinerary?.count,
        next: s.itinerary?.next?.name || null,
      },
      seen: reached,
      samples,
      deviation,
      distance,
      referenceLength: reference?.length,
      bearing: m.bearing.hidden ? null : m.liftText.textContent,
      cueChecks,
      hint: $('#atlasHint span')?.textContent,
      trace: m.trace?.length,
      lifts: m.liftIds,
      liftPanel: !m.lifts.hidden,
      pace: $('#openAtlas small').textContent,
      feedback: $('#feedback').hidden ? null : $('#feedback').textContent,
      stamps: [...m.stamps],
      traffic: a.party?.count,
      company: a.company,
      touches,
      paused: a.day.paused,
      chair: a.day.ride ? a.day.selected.name : null,
    };
  }
  function begin() {
    const m = a.mountain;
    run = a.run;
    check(m.active && run?.itinerary && a.view === 'race' && !a.dialog.opened, 'Falta la bajada al valle');
    check(a.dem.detailed && a.dem.grids[0].step === 4, 'Núcleo de terreno sin preparar');
    check(
      run.ticks === 0 && run.recovered === 0 && run.freeSki && run.mode === 'libre',
      'Salida inesperada'
    );
    check(a.dem.snow === run.snow && a.company && a.party?.count > 0, 'Faltan nieve o tráfico');
    const line = m.route.line;
    // Sólo como referencia de navegación. La pista actual sigue siendo MountainCourse.
    reference = new original.course.constructor([{ id: 1, line }], m.course.snow, {
      id: 1,
      gates: [],
      splits: [],
    });
    // Dejar medio paso en el acumulador para evitar que el redondeo del
    // reloj en milisegundos agrupe dos pasos físicos consecutivos.
    while (a.count > 0) {
      const span = Math.min(0.25, a.count + dt / 2);
      a.lastFrame += span * 1000;
      a.updateRide(span);
    }
    check(run.ticks === 0, 'Se adelantó la salida');
    draw();
    return state();
  }
  // Inversa de los dos ejes de RideInput.move en respuesta normal.
  const axis = (v, dead) =>
    Math.sign(v) * (dead + ((1 - dead) * (Math.sqrt(0.36 + 1.6 * Math.abs(v)) - 0.6)) / 0.8);
  function steer() {
    const s = run,
      v = s.speed,
      drag = a.input.drag;
    check(drag && drag.response === 'normal', 'Se perdió el contacto del piloto');
    const pos = reference.locate(s.x, s.z, distance);
    distance = pos.d;
    deviation = Math.max(deviation, pos.error);
    // Mismo piloto que pruebas/valle.mjs. En los dos cambios de dirección
    // cerrados adelantar el giro para dejar margen a las redes. Allí se corre
    // sin equipo. Arista, el par de serie, abre más la curva y pide 6 m.
    const d = distance + clamp(6 + v * 1.1, 10, 26);
    const offset =
      d >= reference.length - 290
        ? -5 * smooth(1 - Math.abs(d - (reference.length - 248)) / 57)
        : -6 * smooth(1 - Math.abs(d - 2503) / 48);
    const q = reference.at(d, offset);
    const aim = wrap(Math.atan2(q.x - s.x, s.z - q.z) - s.yaw);
    const turn = clamp((1.95 * aim - 0.22 * s.turn) / clamp(11.6 / Math.max(3, v), 0.36, 1.3), -1, 1);
    const brake = clamp((Math.abs(wrap(q.yaw - pos.yaw)) * v - 5.8) * 0.16 + (v - 16.5) * 0.24, 0, 0.94);
    // El último hito deja al jugador esquiando. Frenar para poder embarcar.
    const power = s.itinerary.next ? (v < 4 ? 1 : -brake) : -1;
    const rect = a.stage.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        cancelable: true,
        pointerType: 'touch',
        pointerId: drag.id,
        isPrimary: true,
        buttons: 1,
        pressure: 0.5,
        clientX: rect.left + drag.x + drag.r * axis(turn, 0.04),
        clientY: rect.top + drag.y - drag.r * axis(power, 0.23),
      })
    );
    check(Math.abs(drag.angle - turn) < 1e-5 && Math.abs(drag.power - power) < 1e-5, 'Entrada no aplicada');
    samples++;
  }
  function drive(seconds) {
    check(
      run === a.run && a.view === 'race' && !a.dialog.opened && a.mountain.active,
      'Bajada interrumpida'
    );
    const initial = reached.length,
      endTick = run.ticks + Math.round(120 * seconds);
    const input = a.input,
      advance = input.advance;
    // updateRide conserva la actualización del HUD, sonido, cámara, rastro y
    // esquiador. Dividir únicamente la lectura del mando para renovar el
    // movimiento antes de cada paso del integrador original SkiRun.advance.
    input.advance = function (s, span, end) {
      const n = Math.round(span / dt);
      check(Math.abs(n * dt - span) < 1e-8, 'Intervalo de control no entero');
      for (let j = 0; j < n; j++) {
        const tick = s.ticks;
        steer();
        // El evento se produjo en tiempo de pared. Estar siempre un paso
        // por delante evita partir el primer intervalo al procesar la cola.
        advance.call(this, s, dt, Math.max(end - (n - j - 1) * 1000 * dt, performance.now() + 20));
        check(s.ticks === tick + 1 && s.ticks === samples, 'Salto en el integrador de 120 Hz');
        if (s.recovered || s.completed || !Number.isFinite(s.meters))
          throw Error('Incidencia física en ' + distance.toFixed(2) + ' m: ' + s.obstacle);
      }
    };
    try {
      while (run.ticks < endTick) {
        const span = Math.min(15, endTick - run.ticks) * dt;
        a.lastFrame += span * 1000;
        input.poll();
        a.updateRide(span);
        if (postcard && run.itinerary.count === 2 && run.speed > 4) {
          const m = a.mountain,
            p = m.route.stops[1];
          if (Math.hypot(run.x - p.x, run.z - p.z) <= p.radius) {
            check(
              !m.bearing.hidden &&
                m.bearing.classList.contains('valleyCue') &&
                m.liftText.textContent === '3/5 · Robellons',
              'Se perdió la flecha en Cota 2000: ' + m.liftText.textContent
            );
            cueChecks++;
          }
        }
        if (reached.length !== initial || (!run.itinerary.next && !a.mountain.lifts.hidden)) break;
      }
    } finally {
      delete input.advance;
    }
    check(Math.abs(run.clock - run.ticks / 120) < 1e-8, 'Reloj físico incoherente');
    check(advance === input.advance && a.input.events.length === 0, 'Quedan movimientos pendientes');
    if (reached.length !== initial || (!run.itinerary.next && !a.mountain.lifts.hidden)) draw();
    return state();
  }
  function finish() {
    const m = a.mountain;
    check(a.view === 'home' && !m.active && !m.course && !m.traffic && !a.dem.snow, 'Montaña sigue activa');
    check(
      !a.run && !a.party && !$('#atlas') && a.course === original.course && a.sports.course === a.course,
      'No se restauró el circuito'
    );
    check(
      a.mode === original.mode && a.freeSki === original.free && a.surface === original.surface,
      'Se cambiaron las preferencias de carrera'
    );
    check(
      JSON.stringify(a.records) === original.records && JSON.stringify(a.day.log.entries) === original.log,
      'Se modificaron los registros de carrera o Jornada'
    );
    return state();
  }
  async function pixels(selector) {
    const canvas = $(selector);
    const { width, height } = canvas;
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
    const bytes = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('');
  }
  function layout() {
    const result = {};
    for (const [name, selector] of Object.entries({
      canvas: '#valleyCard',
      save: '#dialog [data-action="mountainSave"]',
      back: '#dialog > button[data-action="dismiss"]',
      close: '#dialog header [data-action="dismiss"]',
    })) {
      const e = $(selector);
      const { x, y, width, height, bottom, right } = e.getBoundingClientRect();
      const target = document.elementFromPoint(x + width / 2, y + height / 2);
      result[name] = {
        x,
        y,
        width,
        height,
        visible:
          width > 0 && height > 0 && x >= 0 && y >= 0 && right <= innerWidth && bottom <= innerHeight,
        available: e.contains(target) && !e.disabled,
      };
    }
    return result;
  }
  window.valleyTest = { state, begin, drive, draw, finish, arrival: () => arrival, pixels, layout };
  return {
    gpu: !!a.render.gpu,
    touch: a.touch,
    surface: a.surface,
    quality: a.quality,
    full: !!a.full,
    detailed: a.dem.detailed,
    steps: a.dem.grids.map((g) => g.step),
    viewport: [innerWidth, innerHeight, devicePixelRatio],
  };
};
