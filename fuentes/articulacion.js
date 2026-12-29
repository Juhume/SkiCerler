import { BufferAttribute, Vector3 } from 'three';

// Las piezas del equipo se mueven de forma rígida alrededor de las
// articulaciones ya resueltas por la física. Los esquís sí se deforman.
// Conservarlos al principio del búfer permite actualizar sólo ese tramo.
const slots = 21;
export const poseShader = `
attribute float segment;
uniform mat4 joints[${slots}];
uniform vec3 rigOrigin;
vec3 articulated(){
    if(segment<.5)return position;
    return rigOrigin+(joints[int(segment)]*vec4(position,1.)).xyz;
}
`;

export class RiderRig {
  constructor(body) {
    this.origin = new Vector3();
    this.matrices = new Float32Array(slots * 16);
    this.uniforms = { rigOrigin: { value: this.origin }, joints: { value: this.matrices } };
    this.segment = new BufferAttribute(new Uint8Array(body.data.length / 7), 1);
    body.geo.setAttribute('segment', this.segment);
    this.parts = [];
    this.count = 0;
    this.resetBody = true;
  }
  begin() {
    this.count = 0;
  }
  place(body, part, p, right, up, back, sign, scale) {
    const i = ++this.count;
    if (i >= slots) throw Error('Capacidad de articulaciones excedida');
    const m = body.transform.elements;
    if (i === 1) this.origin.set(Math.floor(m[12]), Math.floor(m[13]), Math.floor(m[14]));
    if (this.parts[i - 1] !== part) {
      this.resetBody = true;
      this.parts[i - 1] = part;
    }
    const a = this.matrices;
    const k = 16 * i;
    // Trasladar a un origen entero cercano antes de redondear a float32.
    // Así se preserva el ajuste milimétrico de hebillas y costuras.
    for (let j = 0; j < 3; j++) {
      const x = m[j],
        y = m[j + 4],
        z = m[j + 8];
      a[k + j] = (x * right.x + y * right.y + z * right.z) * sign;
      a[k + j + 4] = (x * up.x + y * up.y + z * up.z) * scale;
      a[k + j + 8] = x * back.x + y * back.y + z * back.z;
      a[k + j + 12] = x * p.x + y * p.y + z * p.z + (m[j + 12] - Math.floor(m[j + 12]));
    }
    // La última fila no participa en las tres coordenadas de posición.
    a[k + 3] = part.pole ? 1 : 0;
    a[k + 15] = 1 / scale;
  }
  finish(body) {
    const compact = !!(body.ghost || body.compact);
    if (
      this.compact !== compact ||
      this.count !== this.parts.length ||
      this.base !== body.n ||
      this.start !== body.j ||
      this.filter !== body.filter
    )
      this.resetBody = true;
    this.base = body.n;
    this.start = body.j;
    this.parts.length = this.count;
    this.filter = body.filter;
    this.compact = compact;
    if (this.resetBody) {
      this.resetBody = false;
      this.segment.array.fill(0, 0, this.base);
      const positions = body.data,
        detail = body.appearance;
      for (let i = 0; i < this.parts.length; i++) {
        const part = this.parts[i];
        const { vertices: v, index } = part;
        const count = compact ? part.coarse[0] : part.count;
        const faces = compact ? part.coarse[1] : index.length;
        const first = body.n;
        this.segment.array.fill(i + 1, first, first + count);
        for (let j = 0, k = 7 * first; j < count * 10; j += 10, k += 7) {
          positions[k] = detail[k + 4] = v[j];
          positions[k + 1] = detail[k + 5] = v[j + 1];
          positions[k + 2] = detail[k + 6] = v[j + 2];
          positions[k + 3] = v[j + 6];
          positions[k + 4] = v[j + 7];
          positions[k + 5] = v[j + 8];
          positions[k + 6] = 1;
          detail[k] = v[j + 3];
          detail[k + 1] = v[j + 4];
          detail[k + 2] = v[j + 5];
          detail[k + 3] = v[j + 9] < 0 ? -1 + 0.259 * (this.filter || 0) : v[j + 9];
        }
        for (let j = 0; j < faces; j++) body.index[body.j++] = first + index[j];
        body.n += count;
      }
      this.segment.needsUpdate = true;
      this.total = body.n;
      this.indices = body.j;
      this.upload = body.n;
      this.faces = body.j;
    } else {
      this.upload = this.base;
      this.faces = this.start;
      body.n = this.total;
      body.j = this.indices;
    }
  }
}
