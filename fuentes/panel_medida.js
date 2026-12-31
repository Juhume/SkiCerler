// Sólo al añadir ?medir=1 o ?medir=ampriu|bosque|cogulla|sesion a la URL.
// En los ensayos reproducibles se aíslan las preferencias y las marcas.
(() => {
  const meter = window.cerlerProbe;
  const search = new URLSearchParams(location.search);
  const scene = search.get('medir');
  const ids = [1290234898, 27153891, 27160513];
  const track = { ampriu: ids[0], bosque: ids[1], cogulla: ids[2], sesion: ids[0] }[scene];
  const quality = search.get('calidad');
  const minutes = Math.max(1, Math.min(30, Number.parseInt(search.get('minutos'), 10) || 30));
  if (Number.isInteger(track))
    meter.preset = {
      track,
      quality: ['alta', 'ultra', 'media', 'baja'].includes(quality) ? quality : 'auto',
    };
  meter.show = (app) => {
    const panel = document.createElement('aside');
    panel.id = 'medidas';
    panel.setAttribute('aria-label', 'Diagnóstico de rendimiento');
    const sheet = document.createElement('style');
    sheet.textContent = `
      #medidas{position:fixed;z-index:20;right:max(6px, env(safe-area-inset-right));top:48%;
        transform:translateY(-50%);font:500 14px/1.35 Inter,system-ui,sans-serif;
        max-width:min(290px,88vw);max-height:77vh;overflow:auto;overscroll-behavior:contain;
        background:#0a2335f2;color:#fff;border-radius:16px;box-shadow:0 2px 8px #08182a22}
      #medidas button,#medidas a{background:transparent;color:inherit;cursor:pointer;min-height:44px;
        border:0;font:inherit;font-weight:650;padding:0 12px;touch-action:manipulation}
      #medidas a{display:inline-flex;align-items:center;text-decoration:underline}
      #medidas section{padding:0 14px 14px}
      #medidas pre{margin:0 0 8px;font:13px/1.5 Mono,monospace;white-space:pre-wrap}
      #medidas section button{border-radius:11px;width:100%;margin-bottom:6px;background:#1f506a}
      #medidas .start{background:#ff6036;color:#102637}
      #medidas p{margin:6px 0}
    `;
    document.head.append(sheet);
    panel.innerHTML = `<button id="medirAbrir" aria-expanded="false" aria-controls="medirInfo">FPS</button>
       <section id="medirInfo" hidden><pre></pre>
       <p id="medirEstado" role="status" hidden></p>
       <button class="start" hidden>Iniciar prueba</button>
       <button id="medirDetener" hidden>Terminar y ver datos</button>
       <button id="medirGuardar">Descargar JSON</button>
       <p>Pruebas con guía y sin guardar marcas</p>
       <a href="?medir=ampriu">Ampriu</a><a href="?medir=bosque">Bosque</a><a href="?medir=cogulla">Cogulla</a>
       <a href="?medir=sesion">Sesión de 30 min</a>
       </section>`;
    document.body.append(panel);
    const toggle = panel.querySelector('#medirAbrir');
    const info = panel.querySelector('section');
    const output = info.querySelector('pre');
    const start = info.querySelector('.start');
    const status = info.querySelector('#medirEstado');
    const stop = info.querySelector('#medirDetener');
    const session = scene === 'sesion' ? { minutes, runs: [], reason: null } : null;
    const press = (down) =>
      app.stage.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', { code: 'ArrowUp', key: 'ArrowUp', bubbles: true })
      );
    function display(show) {
      info.hidden = !show;
      toggle.setAttribute('aria-expanded', String(show));
      if (!show) return;
      // La vista rápida usa sólo los datos del banco. Reservar la copia
      // de la observación continua para la descarga y la API de informes.
      const r = meter.report(false);
      const p = r.phases.find((p) => p.key === 'pista') ?? r.phases.at(-1);
      const n = (value) => (value == null ? '—' : Math.round(value * 10) / 10);
      const size = r.changes.at(-1);
      output.textContent = [
        r.scene + ' · ' + r.quality + ' · ' + r.renderer,
        (size ? size.width + ' × ' + size.height + ' · ' : '') + n(p?.fps) + ' FPS',
        'P50 / P95 / P99 en ms',
        [p?.interval?.p50, p?.interval?.p95, p?.interval?.p99].map(n).join(' / '),
        'CPU ' + n(p?.cpu?.p50) + ' · GPU ' + n(p?.gpu?.p50) + ' ms',
        'Control ' + n(r.marks.control) + ' ms',
        'Transferencia ' + n(r.bytes.total / 1e6) + ' MB',
        'Memoria JS ' + n(r.memory.at(-1)?.heap / 1e6 || null) + ' MB',
      ].join('\n');
    }
    toggle.onclick = () => display(info.hidden);
    setInterval(() => {
      if (!document.hidden && info.hidden) {
        const fps = meter.fps();
        const left =
          session?.start && !session.reason
            ? Math.max(0, Math.ceil((session.start + minutes * 60000 - performance.now()) / 1000))
            : 0;
        const clock = left ? ' · ' + Math.floor(left / 60) + '∶' + String(left % 60).padStart(2, '0') : '';
        toggle.textContent = (fps ? Math.round(fps) + ' FPS' : 'FPS') + clock;
      }
    }, 1000);
    info.querySelector('#medirGuardar').onclick = () => {
      const snapshot = meter.report();
      snapshot.trial = meter.preset ? scene : 'manual';
      snapshot.automaticInput = !!meter.started;
      if (session) snapshot.session = session;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
      );
      const link = document.createElement('a');
      link.download = 'cerler-' + snapshot.trial + '-' + Date.now() + '.json';
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    };
    if (!meter.preset) return;
    start.hidden = false;
    start.textContent = session
      ? 'Iniciar ' + minutes + ' min'
      : 'Probar ' + (scene === 'bosque' ? 'bosque de Labert' : app.course.def.name);
    if (session) {
      status.hidden = false;
      status.textContent =
        'Alterna tres bajadas automáticamente. Mantén esta pestaña visible. Toca la pista para detener.';
    }
    display(true);
    start.onclick = async () => {
      if (app.view !== 'home' || app.dialog.opened || app.contextLost) return;
      start.disabled = true;
      meter.started = true;
      if (scene === 'bosque') {
        start.textContent = 'Cargando el valle…';
        await app.requestTerrain();
        if (!app.full) {
          start.textContent = 'Reintentar';
          start.disabled = false;
          return;
        }
        app.setLight(1);
      }
      display(false);
      start.hidden = true;
      if (session) {
        session.start = performance.now();
        stop.hidden = false;
        status.textContent = 'Sesión en curso';
        let current;
        const cancel = () => end('Interrumpida');
        function end(reason) {
          if (session.reason) return;
          session.reason = reason;
          session.end = performance.now();
          press(false);
          if (app.view === 'race' && !app.dialog.opened && !app.run.completed) app.action('pause');
          app.stage.removeEventListener('pointerdown', cancel, true);
          document.removeEventListener('visibilitychange', cancel);
          window.removeEventListener('blur', cancel);
          stop.hidden = true;
          status.textContent = reason + ' · ' + session.runs.length + ' bajadas completas';
          display(true);
        }
        stop.onclick = cancel;
        app.stage.addEventListener('pointerdown', cancel, true);
        document.addEventListener('visibilitychange', cancel);
        window.addEventListener('blur', cancel);
        function begin() {
          if (session.reason) return;
          app.play(false);
          current = app.run;
          press(true);
          requestAnimationFrame(check);
        }
        async function check() {
          if (session.reason) return;
          const now = performance.now();
          if (now - session.start >= minutes * 60000) return end('Completada');
          if (
            app.contextLost ||
            app.run !== current ||
            (app.dialog.opened && app.dialog.opened !== 'finish')
          )
            return cancel();
          if (!current.completed || app.dialog.opened !== 'finish') return requestAnimationFrame(check);
          press(false);
          session.runs.push({
            at: now,
            track: app.course.def.id,
            clock: current.clock,
            distance: current.d,
            ticks: current.ticks,
            passed: current.pass,
            recovered: current.recovered,
          });
          app.home();
          const next = ids[session.runs.length % ids.length];
          await app.selectCourse(next);
          if (session.reason) return;
          if (app.course.def.id !== next) return end('Descarga interrumpida');
          if (performance.now() - session.start >= minutes * 60000) return end('Completada');
          begin();
        }
        begin();
        return;
      }
      app.play(scene === 'bosque');
      const run = app.run;
      if (scene === 'bosque') {
        run.place(968, 70 / 3.6);
        run.clock = 20;
        run.ticks = 2400;
        run.next = run.course.gates.filter((b) => b.d < 968).length;
        run.splitTimes = [18];
        run.splitSpeeds = [run.speed];
        app.resetCamera = true;
      } else press(true);
      function finish() {
        if (
          app.run === run &&
          !run.completed &&
          !app.dialog.opened &&
          (scene !== 'bosque' || run.clock < 30)
        )
          return requestAnimationFrame(finish);
        if (scene !== 'bosque') press(false);
        if (app.run === run && !run.completed && !app.dialog.opened) app.action('pause');
        display(true);
      }
      requestAnimationFrame(finish);
    };
  };
})();
