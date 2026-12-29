// Solo se instala en el navegador de pruebas. El esquiador se controla
// a través de la API de mandos. El reloj corre en tiempo real.
() => {
  const a = window.cerler;
  const Course = a.course.constructor;
  const line = a.mountain.route.line;
  const reference = new Course([{ id: 1, line }], a.mountain.course.snow, { id: 1, gates: [], splits: [] });
  const pad = { mapping: 'standard', connected: true, axes: [0, 0], buttons: [] };
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  const angle = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  // Inversa de la zona muerta y de la respuesta gradual de la palanca.
  const axis = (v, dead) =>
    Math.sign(v) * (dead + ((1 - dead) * (Math.sqrt(0.36 + 1.6 * Math.abs(v)) - 0.6)) / 0.8);
  let d = 0;
  window.skiersSeen = 0;
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    value() {
      if (!a.mountain.active || a.view !== 'race') return [];
      window.skiersSeen = Math.max(window.skiersSeen, a.resort.stats.skiers || 0);
      const s = a.run;
      const v = s.speed;
      const p = reference.locate(s.x, s.z, d);
      d = p.d;
      const q = reference.at(d + clamp(6 + v * 1.1, 10, 26));
      const heading = angle(Math.atan2(q.x - s.x, s.z - q.z) - s.yaw);
      const steer = (1.95 * heading - 0.22 * s.turn) / clamp(11.6 / Math.max(3, v), 0.36, 1.3);
      const brake = (Math.abs(angle(q.yaw - p.yaw)) * v - 5.8) * 0.16 + (v - 16.5) * 0.24;
      pad.axes[0] = axis(clamp(steer, -1, 1), 0.115);
      pad.buttons[6] = { value: axis(clamp(brake, 0, 0.94), 0.04) };
      pad.buttons[7] = { value: v < 4 ? 1 : 0 };
      return [pad];
    },
  });
};
