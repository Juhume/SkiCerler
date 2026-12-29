// Instrumentación para un perfil de pruebas. El navegador conserva su rAF,
// la simulación sus entradas, y el motor su control de resolución.
() => {
  const app = window.cerler,
    tour = app.journey,
    scene = app.render;
  let sample = null,
    turn = null;
  function steer(direction, event) {
    if (!sample || !direction) return;
    if (turn && turn.sign === direction) return;
    turn = { sign: direction, event: event.timeStamp };
    sample.inputs.push(turn);
  }
  window.addEventListener(
    'keydown',
    (event) => {
      if (!event.repeat && ['ArrowLeft', 'ArrowRight'].includes(event.code))
        steer(event.code === 'ArrowLeft' ? -1 : 1, event);
    },
    true
  );
  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' && app.input.drag) steer(Math.sign(app.input.drag.angle), event);
  });

  const draw = scene.render;
  scene.render = function (...args) {
    const result = draw.apply(this, args);
    if (!sample || tour.paused || tour.pending || tour.leg.index !== sample.index) return result;
    const submitted = performance.now();
    if (turn?.step !== undefined) {
      turn.sent = submitted - turn.event;
      turn = null;
    }
    const last = sample.sizes.at(-1);
    const { width, height } = this.canvas;
    if (!last || last.width !== width || last.height !== height || last.quality !== this.quality)
      sample.sizes.push({ at: sample.frames.length, width, height, quality: this.quality });
    sample.frames.push(app.lastFrame);
    sample.submissions.push(submitted);
    return result;
  };
  window.startSkiSample = () => {
    const run = tour.run;
    if (run) {
      const advance = run.step;
      run.step = function (input) {
        const value = advance.call(this, input);
        if (turn && turn.step === undefined && input?.steer * turn.sign > 0)
          turn.step = performance.now() - turn.event;
        return value;
      };
    }
    tour.pause(false);
    sample = {
      name: tour.leg.route.name,
      index: tour.leg.index,
      start: performance.now(),
      distance: tour.position,
      frames: [],
      submissions: [],
      inputs: [],
      sizes: [],
    };
  };
  window.endSkiSample = () => {
    const data = sample;
    sample = turn = null;
    data.distance = tour.position - data.distance;
    data.recoveries = tour.run?.recovered ?? 0;
    data.error = scene.gpu?.getContext().getError() ?? 0;
    if (tour.leg.index !== data.index || tour.paused || document.hidden)
      throw Error('Se interrumpió la prueba o terminó el tramo');
    tour.pause(true);
    return data;
  };
};
