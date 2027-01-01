// Playwright ejecuta esta función en la ventana del visor. Sólo el ensayo
// fuerza el cálculo de las cajas tras cada cambio para contar también el
// trabajo de estilo y disposición. No mide la presentación física.
() => {
  const game = window.testGame;
  const log = game.cerlerObserva;
  const doc = game.document;
  const original = log.now;
  let t = original();
  log.now = () => t;
  log.move('bajada');
  log.context.target = 60;
  const next = () => {
    for (let j = 0; j < 60; j++) {
      t += 1000 / 60;
      log.frame(t, 4 + (j % 3), 2, 60, t);
    }
    log.sample(t);
  };
  const gate = (i) =>
    log.event('bajada.gate', {
      gate: i,
      passed: true,
      clock: Math.round(t) / 1000,
      meters: i * 3,
      kmh: 46,
    });
  const event = (i) => {
    next();
    gate(i);
  };
  for (let i = 0; i < 180; i++) {
    for (let j = 0; j < 3; j++) gate(i);
    log.resource({ name: 'estacion.bin', start: t, duration: 20, transfer: 1024, status: 200 });
    next();
  }
  function measure(call, target, prepare = next) {
    const times = [],
      script = [],
      nodes = [];
    const observer = new MutationObserver(() => {});
    observer.observe(target, { childList: true, subtree: true });
    for (let i = 0; i < 15; i++) {
      prepare(i);
      const start = performance.now();
      call();
      const computed = performance.now();
      target.getBoundingClientRect();
      const end = performance.now();
      const changes = observer.takeRecords();
      if (i < 4) continue;
      script.push(computed - start);
      times.push(end - start);
      nodes.push(changes.reduce((n, r) => n + r.addedNodes.length + r.removedNodes.length, 0));
    }
    observer.disconnect();
    const median = (a) => Math.round(a.sort((x, y) => x - y)[5] * 1000) / 1000;
    return { js: median(script), ms: median(times), nodes: median(nodes) };
  }
  const result = { build: log.identity.build };
  const session = document.querySelector('#session');
  const live = window.testUpdate;
  result.view = measure(() => log.view(), session);
  result.snapshot = measure(() => log.snapshot(), session);
  result.live = measure(live, session);
  const first = document.querySelector('#entries tbody tr');
  result.liveEvent = measure(live, session, event);
  result.events = document.querySelectorAll('#entries tbody tr').length;
  result.reused = first?.isConnected && first !== document.querySelector('#entries tbody tr');
  // La versión de referencia actualizaba el panel con un segundo reloj.
  const timer = game.setInterval;
  let previous;
  game.setInterval = (fn, delay, ...args) => {
    if (delay !== 1000) return timer(fn, delay, ...args);
    previous = fn;
    return 0;
  };
  log.open();
  game.setInterval = timer;
  const content = doc.querySelector('#obsCuerpo');
  const tabs = doc.querySelectorAll('#obsContenido nav button');
  const draw = () => (log.onPulse ?? previous)();
  result.overview = measure(draw, content);
  tabs[1].click();
  result.activity = measure(draw, content);
  result.activityEvent = measure(draw, content, event);
  tabs[2].click();
  result.network = measure(draw, content);
  tabs[3].click();
  result.issues = measure(draw, content);
  log.now = original;
  return result;
};
