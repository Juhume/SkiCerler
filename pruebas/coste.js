// Cronometrar la misma secuencia con el perfil fijado en labert-bosque.
// Los instantes son deliberadamente fijos. Para medir FPS se usa medicion.js.
async ({ warmup, count }) => {
  const app = window.cerler,
    renderer = app.render,
    gl = renderer.gpu.getContext(),
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) throw new Error('El navegador no expone tiempos de GPU para WebGL 2');
  const next = () => new Promise((resolve) => window.originalFrame(resolve));
  const start = app.lastFrame;
  const queries = [],
    frames = [];
  gl.getParameter(ext.GPU_DISJOINT_EXT);
  try {
    for (let i = 1; i <= warmup + count; i++) {
      await next();
      const stamp = start + (1000 * i) / 60;
      if (i <= warmup) {
        app.tick(stamp);
        continue;
      }
      const query = gl.createQuery();
      queries.push(query);
      renderer.gpu.info.reset();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      const t = performance.now();
      app.tick(stamp);
      const elapsed = performance.now() - t;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      const { x, y, z, clock } = app.sports.run;
      frames.push({
        pose: [x, y, z, clock],
        trees: app.resort.stats.trees,
        blocks: renderer.stats.blocks,
        hidden: renderer.stats.hidden || 0,
        calls: renderer.gpu.info.render.calls,
        tris: renderer.gpu.info.render.triangles,
        tickMs: +elapsed.toFixed(3),
      });
    }
    // Leer al terminar. Esperar una consulta dentro del bucle de dibujo
    // introduciría una barrera entre la CPU y la GPU en cada imagen.
    const deadline = performance.now() + 15000;
    for (const [i, query] of queries.entries()) {
      while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        if (performance.now() > deadline) throw new Error('Consulta de GPU sin respuesta');
        await next();
      }
      frames[i].gpuMs = +(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6).toFixed(3);
    }
    if (gl.getParameter(ext.GPU_DISJOINT_EXT) || gl.getError())
      throw new Error('La GPU invalidó la medición');
    return {
      frames,
      size: [renderer.canvas.width, renderer.canvas.height],
      level: renderer.u.detailLevel.value,
      contact: renderer.contact.active,
      samples: renderer.contact.buffer?.samples ?? 0,
    };
  } finally {
    for (const query of queries) gl.deleteQuery(query);
  }
};
