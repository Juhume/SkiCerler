import { Quaternion, Vector3 } from 'three';

// El conjunto de objetos candidatos se reutiliza sólo durante movimientos
// pequeños. El recorte de cada triángulo sigue usando la cámara de este
// instante, también al girar, frenar o cambiar de campo de visión.
const travel = 1.6;
const turn = 0.027;

export class ViewEnvelope {
  constructor() {
    this.origin = new Vector3();
    this.rotation = new Quaternion();
    this.forward = new Vector3();
    this.active = false;
  }
  contains(camera, height = 0) {
    if (!this.active || this.near !== camera.near || this.far !== camera.far) return false;
    const p = camera.projectionMatrix.elements;
    if (p[8] || p[9]) return false;
    const vertical = height - this.height;
    if (camera.position.distanceToSquared(this.origin) + vertical * vertical > travel * travel)
      return false;
    // La longitud de la cuerda angular acota el desplazamiento de un
    // rayo unitario. Un cambio de focal consume el mismo margen.
    const delta = Math.abs(1 / p[0] - this.x) + Math.abs(1 / p[5] - this.y);
    return delta < turn && 1 - Math.abs(camera.quaternion.dot(this.rotation)) <= (turn - delta) ** 2 / 8;
  }
  capture(camera, enabled, height = 0) {
    const p = camera.projectionMatrix.elements;
    this.active = !!enabled && !p[8] && !p[9];
    if (!this.active) return;
    this.height = height;
    this.origin.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    this.forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.x = 1 / p[0];
    this.y = 1 / p[5];
    this.near = camera.near;
    this.far = camera.far;
    this.diagonal = Math.hypot(1, this.x, this.y) + turn;
    if (!(this.diagonal * turn < 0.9)) this.active = false;
  }
  // Para cada plano, incluso en las esquinas de una pantalla panorámica,
  // D <= diagonal * profundidad. Se añade el desplazamiento máximo del
  // ojo y del rayo, con la cota corregida por la propia rotación.
  expand(frustum) {
    if (!this.active) return;
    const slope = (turn * this.diagonal) / (1 - turn * this.diagonal);
    const offset = travel * (1 + slope) - slope * this.origin.dot(this.forward);
    for (const plane of frustum.planes) {
      plane.normal.addScaledVector(this.forward, slope);
      plane.constant += offset;
      plane.normalize();
    }
  }
  padding(distance) {
    return this.active ? travel + turn * (distance + travel) : 0;
  }
  get travel() {
    return this.active ? travel : 0;
  }
}
