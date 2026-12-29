import assert from 'node:assert/strict';
import { passengerPose, platform, fall } from '../fuentes/salida_remonte.js';

// Los extremos corresponden al móvil más estrecho y a una pantalla panorámica.
for (const travel of [443.25, 610, 800]) {
  const seat = [0, 1].map((i) => passengerPose(i, 0, travel));
  let last = seat;
  for (let sample = 0; sample <= 300; sample++) {
    const t = sample / 300;
    const riders = [0, 1].map((i) => passengerPose(i, t, travel));
    for (const [i, rider] of riders.entries()) {
      const { x, y, knee, hip, feet } = rider;
      const distance = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);
      assert.ok(Math.abs(distance(hip, knee) - 89) < 1e-8);
      assert.ok(Math.abs(distance(knee, feet) - 92) < 1e-8);
      assert.ok(x >= last[i].x);
      assert.equal(y, platform + fall(x));
      // Nadie abandona el asiento hasta que se ha levantado la protección.
      if (t <= 0.27) {
        assert.deepEqual(hip, seat[i].hip);
        assert.equal(x, seat[i].x);
      }
      if (t >= 0.61) assert.ok(hip[1] - y < -164);
    }
    assert.ok(riders[0].x - riders[1].x > 100);
    if (t === 1) assert.ok(riders[1].x > 390);
    last = riders;
  }
}
console.log('Remonte · apertura, incorporación, contacto de los esquís y separación en tres formatos');
