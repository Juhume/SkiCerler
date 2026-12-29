// Ensayo sintético. Se fuerza un cambio de calidad mientras el jugador
// está en movimiento. Los datos se separan de los FPS de juego normal.
() =>
  new Promise((resolve, reject) => {
    const app = window.cerler;
    const renderer = app.render;
    const budget = renderer.budget;
    const tick = app.tick,
      tune = renderer.tune;
    const rows = [];
    let previous;
    renderer.tune = () => {};
    app.tick = function (now) {
      try {
        const i = rows.length;
        const start = performance.now();
        if (i === 3 || i === 120) {
          budget.level = i === 3 ? 3 : 2;
          renderer.quality = budget.active.quality;
          renderer.resize(renderer.w, renderer.h);
        }
        tick.call(app, now);
        rows.push({
          i,
          d: app.run.d,
          cell: renderer.batches.cells,
          quality: renderer.quality,
          dt: now - (previous ?? now),
          js: performance.now() - start,
          generated: renderer.stats.generated,
          changed: renderer.stats.changed,
        });
        previous = now;
        if (rows.length >= 234) resolve(rows);
        else return;
      } catch (e) {
        reject(e);
      }
      app.tick = tick;
      renderer.tune = tune;
    };
  });
