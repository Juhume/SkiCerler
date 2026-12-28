import assert from 'node:assert/strict';
import { landing, crossing, occupied, occupancy } from '../fuentes/embarque.js';

export function checkTransfer(line, top, walk) {
  const pass = landing(line, top, walk.dem);
  const { p, when } = pass;
  const n = line.data.seats;
  const name = line.data.name + (top ? ' llegada' : ' embarque');
  const phase = (u) => u - line.travel * Math.floor(u / line.travel);
  // Dos repartos diferentes sobre la bancada, primera y última silla
  // de la vuelta. Una silla vacía no puede generar pasajeros.
  for (const index of [0, 1, 3, line.amount - 1]) {
    const active = occupancy(index),
      seen = new Set();
    const clock = phase(when - index * line.spacing);
    crossing(pass, clock, (o) => assert.notEqual(o.index, index, name + ' duplicado al sentarse'));
    const count = index >= 3 ? 1 : 112;
    for (let j = 0; j < count; j++) {
      const dt = 0.00001 + j * 0.089;
      const t = phase(clock + (top ? 1 : -1) * line.speed * dt);
      const positions = [-1, 0, 1].map((k) => line.position(phase(t + (index + k) * line.spacing)));
      const group = [];
      crossing(pass, t, (o) => {
        if (o.index !== index) return;
        const { x, y, z, footX, footZ, seat, i } = o;
        assert.ok(occupied(active, i, n));
        assert.ok([x, y, z, o.yaw, seat, o.grade].every(Number.isFinite));
        if (!j) {
          // Mismo pasajero, mismo asiento y misma altura en el relevo.
          const u = (i - (n - 1) * 0.5) * 0.535,
            c = Math.cos(p.yaw),
            s = Math.sin(p.yaw);
          const gap = Math.hypot(x - p.x - u * c - s * 0.079, y - p.y + 3.151, z - p.z - u * s + c * 0.079);
          assert.ok(gap < 0.012, name + ' salto de postura ' + gap);
          assert.ok(seat > 0.99999);
          seen.add(i);
        }
        for (const m of positions) {
          const c = Math.cos(m.yaw),
            s = Math.sin(m.yaw);
          const dx = footX - m.x,
            dz = footZ - m.z;
          assert.ok(
            Math.abs(dx * c + dz * s) >= 0.2675 * n + 0.15 || Math.abs(dx * s - dz * c) >= 0.55,
            name + ' cruza un asiento en ' + dt.toFixed(2) + ' s'
          );
        }
        for (const other of group)
          assert.ok(
            Math.hypot(footX - other.footX, footZ - other.footZ) > 0.47,
            name + ' separación lateral'
          );
        group.push(o);
        assert.ok(walk.free(footX, footZ), name + ' obstáculo en ' + [footX, footZ]);
        const floor = walk.floor(footX, footZ);
        assert.ok(y >= floor - 0.075, name + ' por debajo del suelo ' + (y - floor) + ' en ' + o.along);
        assert.ok(y <= floor + 0.285, name + ' sin apoyo ' + (y - floor) + ' en ' + o.along);
      });
    }
    for (let i = 0; i < n; i++) assert.equal(seen.has(i), !!occupied(active, i, n), name);
  }
}
