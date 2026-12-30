// Solo en el perfil de pruebas. Cinco pasos de dibujo a tiempos fijos
// separan el coste de presentar un cuadro del contenido que se compara.
// Se lee WebGL directamente, sin incluir dígitos u otros elementos del DOM.
async ([label, id, d, follow, light, free, quality, surface]) => {
  const a = window.cerler,
    r = a.render,
    g = r.gpu,
    gl = g.getContext();
  a.mode = 'libre';
  a.freeSki = !!free;
  a.chase = !!follow;
  a.company = true;
  a.stable = false;
  a.surface = surface;
  a.guide = !free;
  a.ghostEnabled = false;
  if (a.course.def.id !== id) await a.selectCourse(id);
  a.setLight(light);
  a.setQuality(quality);
  // En móvil el cambio de calidad puede sustituir mapas y luz en paralelo.
  // Iniciar el reloj sólo al terminar el cambio, incluso con una red lenta.
  if ((quality === 'alta' || quality === 'ultra') && a.details) {
    await a.requestTerrain();
    if (a.mobileLight || Object.keys(a.details).some((k) => k !== 'light'))
      throw new Error('Quedan mapas de la calidad anterior');
  }
  r.tune = () => {};
  a.play(true);
  // Mantener en las dos versiones el perfil que usó Auto en estas bajadas.
  // El piloto separado verifica cuándo se selecciona y cuándo se abandona.
  if (quality === 'auto') {
    r.budget.begin?.();
    r.budget.level = 6;
    const profile = r.budget.active;
    r.quality = profile.quality;
    r.slow = profile.slow;
    r.constrained = profile.constrained;
    r.resize(a.w, a.h);
  }
  a.count = -1;
  a.resetCamera = true;
  a.lastFrame = 1000;
  let blits = 0;
  const blit = gl.blitFramebuffer.bind(gl);
  gl.blitFramebuffer = (...args) => {
    blits++;
    return blit(...args);
  };
  // Medir por separado la geometría que solo escribe profundidad.
  // g.info sigue incluyendo TODAS las llamadas y los triángulos.
  let depthTris = 0,
    depthCalls = 0;
  const draw = g.renderBufferDirect;
  g.renderBufferDirect = function (camera, scene, geometry, material, mesh, group) {
    const depth = r.depth && mesh.parent === r.depth && !material.colorWrite;
    const { triangles, calls } = g.info.render;
    draw.call(this, camera, scene, geometry, material, mesh, group);
    if (depth) {
      depthTris += g.info.render.triangles - triangles;
      depthCalls += g.info.render.calls - calls;
    }
  };
  g.info.autoReset = false;
  const s = a.run;
  s.place(d, 70 / 3.6);
  s.tuck = 1;
  s.crouch = 0.66;
  s.clock = 20;
  s.ticks = 2400;
  s.next = s.course.gates.filter((b) => b.d < d).length;
  a.input.advance = (s, dt) => s.advance(dt, { steer: 0.21, brake: 0, tuck: 1, jump: false });
  for (let i = 0; i < 5; i++) {
    blits = depthTris = depthCalls = 0;
    g.info.reset();
    a.tick(1000 + (i * 1000) / 60);
  }
  gl.blitFramebuffer = blit;
  g.renderBufferDirect = draw;
  const pos = a.sports.run;
  return {
    label,
    blits,
    depthTris,
    depthCalls,
    calls: g.info.render.calls,
    tris: g.info.render.triangles,
    err: gl.getError(),
    size: [r.canvas.width, r.canvas.height],
    pose: [pos.x, pos.y, pos.z, pos.clock],
    contact: r.contact.active,
    samples: r.contact.buffer?.samples ?? 0,
    level: r.u.detailLevel.value,
    lightSize: r.u.lightSize?.value,
    blocks: r.stats.blocks,
    trees: a.resort.stats.trees,
    treeInstances: a.resort.stats.forestBatch,
    closeTrees: a.resort.stats.closeTrees,
    canopies: a.resort.stats.canopies,
    image: r.canvas.toDataURL('image/png').split(',')[1],
  };
};
