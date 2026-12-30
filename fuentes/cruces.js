import { clamp, smooth } from './dem.js';

// Sumar potencias y no amplitudes. Dos corredores que se adelantan a la
// vez no tienen que disputarse un único emisor, ni saltar de oído cuando
// se intercambia el orden. La dirección del oyente sigue la mirada.
export class PassingSound {
  constructor() {
    this.reset();
  }
  reset(listener, right) {
    this.left = this.right = this.rate = 0;
    this.listener = listener;
    if (!listener) return;
    this.dx = right?.[0] ?? Math.cos(listener.yaw);
    this.dz = right?.[2] ?? Math.sin(listener.yaw);
    this.vx = listener.speed * Math.sin(listener.yaw);
    this.vz = -listener.speed * Math.cos(listener.yaw);
  }
  add(p) {
    const s = this.listener;
    if (!s || p.speed < 0.4) return;
    const x = p.x - s.x,
      z = p.z - s.z;
    const d2 = x * x + z * z + (s.height - p.height) ** 2;
    if (d2 >= 26 * 26) return;
    const distance = Math.sqrt(1 + d2);
    const pan = clamp((x * this.dx + z * this.dz) / distance, -1, 1);
    const approaching =
      ((this.vx - p.speed * Math.sin(p.yaw)) * x + (this.vz + p.speed * Math.cos(p.yaw)) * z) / distance;
    const speed = smooth(p.speed / 17);
    const skid = smooth((Math.abs(p.slipL) + Math.abs(p.slipR)) / 9);
    const snow = 1 - smooth(p.height / 0.24);
    const source = smooth(p.speed / 3) * (0.12 + 0.42 * speed + 0.41 * skid + 0.17 * Math.abs(p.edge));
    const energy = (source * (0.09 + 0.91 * snow) * smooth((26 - distance) / 18)) / (1 + d2 * 0.051);
    this.left += energy * (1 - pan) * 0.5;
    this.right += energy * (1 + pan) * 0.5;
    this.rate += energy * (970 + 890 * speed + 1280 * skid) * (1 + clamp(approaching / 343, -0.12, 0.12));
  }
  finish() {
    const sum = this.left + this.right;
    if (sum) this.rate /= sum;
    this.left = Math.min(this.left, 1);
    this.right = Math.min(this.right, 1);
  }
}
