// Solo en el perfil de pruebas. Cinco pasos de dibujo a tiempos fijos
// separan el coste de presentar un cuadro del contenido que se compara.
// Se lee WebGL directamente, sin incluir dígitos u otros elementos del DOM.
([label, id, d, follow, light, free, quality, surface]) => {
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
  if (a.course.def.id !== id) a.selectCourse(id);
  a.setLight(light);
  a.setQuality(quality);
  r.tune = () => {};
  a.play(true);
  // Mantener en las dos versiones el perfil que usó Auto en estas bajadas.
  // El piloto separado verifica cuándo se selecciona y cuándo se abandona.
  if (quality === 'auto') {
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
    blits = 0;
    g.info.reset();
    a.tick(1000 + (i * 1000) / 60);
  }
  gl.blitFramebuffer = blit;
  const pos = a.sports.run;
  return {
    label,
    blits,
    calls: g.info.render.calls,
    tris: g.info.render.triangles,
    err: gl.getError(),
    size: [r.canvas.width, r.canvas.height],
    pose: [pos.x, pos.y, pos.z, pos.clock],
    contact: r.contact.active,
    samples: r.contact.buffer?.samples ?? 0,
    level: r.u.detailLevel.value,
    blocks: r.stats.blocks,
    trees: a.resort.stats.trees,
    image: r.canvas.toDataURL('image/png').split(',')[1],
  };
};
