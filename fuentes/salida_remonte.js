// Coordenadas del perfil, en unidades de la silla. El contacto con la nieve
// fija las botas mientras el esquiador se incorpora sobre ellas.
export const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rad = Math.PI / 180;
function above([x, y], length, angle) {
  return [x - length * Math.sin(angle * rad), y - length * Math.cos(angle * rad)];
}

export const platform = 508;
export const fall = (x) => Math.max(0, x - 188) * 0.087;
export function slide(k) {
  return k * k * (1.68 - 0.68 * k);
}
export function passengerPose(i, t, travel) {
  const rear = i === 1;
  const start = rear ? 0.33 : 0.275;
  const stand = smooth(start, start + 0.26, t);
  const reach = smooth(0.14, start + 0.08, t);
  const glide = smooth(0.55, 0.82, t);
  const k = Math.max(0, (t - start - 0.09) / (1 - start - 0.09));
  // Una salida ligeramente escalonada permite leer ambas siluetas de perfil.
  const x = (rear ? 25 : 127) + travel * (rear ? 0.84 : 1) * slide(k);
  const y = platform + fall(x);
  const feet = [x, y - 30];
  const knee = above(feet, 92, -7 - 12 * stand + 3 * glide);
  const hip = above(knee, 89, 95 - 70 * stand + 11 * glide);
  const lean = (rear ? -5 : 1) + 28 * reach + 5 * stand - 17 * smooth(0.5, 0.71, t) + 4 * glide;
  const shoulder = above(hip, 103, -lean);
  const elbow = [shoulder[0] + 13 - 17 * reach, shoulder[1] + 52];
  const wrist = [elbow[0] + 51, elbow[1] + 6 + 17 * stand];
  const pitch = (rear ? -5 : -9) * (1 - smooth(0.05, 0.29, t)) + 4.97 * smooth(155, 225, x);
  const grip = 0.09 + 0.59 * stand - 0.13 * glide;
  return { grip, x, y, knee, hip, feet, lean, shoulder, elbow, wrist, pitch };
}
