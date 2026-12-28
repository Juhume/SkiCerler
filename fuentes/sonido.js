import { clamp, smooth } from './dem.js';

// Ruido filtrado generado localmente. La suela, los dos cantos, el viento y
// la nieve removida son capas independientes y se mezclan en tiempo real.
export class MountainAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }
  init() {
    if (this.ctx) {
      this.ctx.resume().catch(() => {});
      return;
    }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    const c = (this.ctx = new Audio());
    this.master = c.createGain();
    this.master.gain.value = 0.56;
    this.master.connect(c.destination);
    const b = c.createBuffer(1, Math.floor(c.sampleRate * 3.4), c.sampleRate),
      data = b.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.buffer = b;
    const loop = (type, hz, q, pan = 0) => {
      const s = c.createBufferSource(),
        f = c.createBiquadFilter(),
        v = c.createGain();
      s.buffer = b;
      s.loop = true;
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      v.gain.value = 0;
      s.connect(f);
      f.connect(v);
      if (c.createStereoPanner && pan) {
        const stereo = c.createStereoPanner();
        stereo.pan.value = pan;
        v.connect(stereo);
        stereo.connect(this.master);
      } else v.connect(this.master);
      s.start(0, Math.random() * 3);
      return { v, f };
    };
    this.wind = loop('lowpass', 400, 0.58);
    this.glide = loop('bandpass', 1180, 0.89);
    this.left = loop('bandpass', 3370, 0.78, -0.68);
    this.right = loop('bandpass', 3370, 0.78, 0.68);
    this.powder = loop('lowpass', 950, 0.82);
    this.layers = [this.wind, this.glide, this.left, this.right, this.powder];
  }
  set(on) {
    if (on)
      try {
        this.init();
      } catch {
        on = false;
      }
    this.enabled = !!(this.ctx && this.layers && on);
    if (!this.enabled) this.update(null);
    return this.enabled;
  }
  hit(type, ok, impact = 1) {
    if (!this.enabled) return;
    const c = this.ctx,
      t = c.currentTime;
    const burst = (length, hz, gain, kind = 'lowpass', pan = 0) => {
      const s = c.createBufferSource(),
        v = c.createGain(),
        f = c.createBiquadFilter();
      s.buffer = this.buffer;
      f.type = kind;
      f.frequency.value = hz;
      v.gain.value = 0;
      v.gain.linearRampToValueAtTime(gain, t + 0.009);
      v.gain.exponentialRampToValueAtTime(0.0001, t + length);
      s.connect(f);
      f.connect(v);
      if (pan && c.createStereoPanner) {
        const p = c.createStereoPanner();
        p.pan.value = pan;
        v.connect(p);
        p.connect(this.master);
      } else v.connect(this.master);
      s.start(t, Math.random() * 2, length + 0.025);
    };
    if (type === 'land') {
      burst(0.38, 300 + impact * 325, 0.55 + impact * 0.77);
      burst(0.29, 1990, 0.11 + impact * 0.15, 'bandpass');
    } else if (type === 'pole') {
      burst(0.087, 2800, 0.24, 'bandpass', -0.52);
      burst(0.123, 1940, 0.22, 'bandpass', 0.52);
    } else burst(0.105, ok ? 2150 : 340, 0.24);
  }
  update(s) {
    if (!this.layers) return;
    const t = this.ctx.currentTime;
    if (!this.enabled || !s) {
      if (this.silent) return;
      for (const l of this.layers) l.v.gain.setTargetAtTime(0, t, 0.029);
      this.silent = true;
      return;
    }
    this.silent = false;
    const layer = (l, amp, hz, ramp) => {
      l.v.gain.setTargetAtTime(amp, t, ramp);
      l.f.frequency.setTargetAtTime(hz, t, ramp * 1.35);
    };
    const flow = clamp(s.speed / 31, 0, 1.35),
      tone = s.condition.tone;
    const touch = s.airborne ? 0 : smooth(s.speed / 6);
    const load = touch * clamp(s.load, 0, 1.62);
    layer(this.wind, 0.53 * flow ** 1.48 * (1 - 0.19 * s.tuck), 178 + flow * 643, 0.105);
    layer(this.glide, load * (0.049 + 0.051 * flow), tone * (660 + 730 * flow), 0.045);
    const edge = (channel, k) => {
      const bite = Math.min(1, Math.abs(k.edge)),
        slip = smooth(Math.abs(k.slip) / 5.5);
      const pulse = clamp(1 + 7 * k.bump, 0.7, 1.28);
      const hiss = (0.015 + 0.092 * bite + 0.184 * slip + 0.09 * s.brake) * (0.46 + 0.62 * flow);
      layer(
        channel,
        hiss * load * k.weight * pulse,
        tone * (2180 + 920 * bite + 785 * slip + 480 * flow),
        0.021
      );
    };
    edge(this.left, s.left);
    edge(this.right, s.right);
    layer(this.powder, 0.28 * load * s.skid * Math.sqrt(s.condition.spray), 510 + 780 * s.skid, 0.063);
  }
}
