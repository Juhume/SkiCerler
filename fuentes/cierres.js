// Herrajes de la bota en el probador. Cada rango corresponde a una pieza
// rígida del mecanismo, en el sistema local de la bota derecha.
import { Vector3, Quaternion } from 'three';
import { smooth } from './dem.js';

export function bisagra(part, first, center, axis, degrees, travel = 0) {
  if (!part.studio) return;
  const joints = part.fasteners ??= [];
  joints.push({
    first, end: part.count,
    pivot: new Vector3(...center).multiplyScalar(.001),
    axis: new Vector3(...axis).normalize(),
    angle: degrees * Math.PI / 180,
    travel: travel * .001,
  });
}

// El original de la percha se comparte con el esquiador y las miniaturas.
// Arrancar siempre de esa posición elimina la deriva al accionar varias veces.
export class Cierre {
  constructor() {
    this.q=new Quaternion();
    this.p=new Vector3();
  }
  open(part, amount) {
    if (!amount || !part.fasteners?.length) return part;
    if (this.source !== part) {
      this.source = part;
      this.moving = Object.create(part);
      this.moving.vertices = part.vertices.slice();
      this.amount=-1;
    }
    const {q,p,moving}=this;
    if (this.amount === amount) return moving;
    this.amount=amount;
    const src=part.vertices, dest=moving.vertices;
    const joints=part.fasteners;
    for(const {first,end,pivot,axis,angle,travel} of joints){
      // La mano afloja primero la caña. En la vuelta, el empeine cierra
      // antes que los dos ganchos superiores. El dial sale de su alojamiento
      // en dirección axial y queda libre para girar.
      const delay=Math.max(0,Math.min(.33,(.23-pivot.y)*2.65));
      const f=Math.max(0,Math.min(1,(amount-delay)/.67));
      const lift=travel ? smooth(f/.27)*travel : 0;
      const rotation=angle*(travel ? smooth((f-.18)/.82) : smooth(f));
      q.setFromAxisAngle(axis,rotation);
      for (let k=first*10;k<end*10;k+=10) {
        p.fromArray(src,k).sub(pivot).applyQuaternion(q).add(pivot).addScaledVector(axis,lift).toArray(dest,k);
        p.fromArray(src,k+3).applyQuaternion(q).toArray(dest,k+3);
      }
    }
    return moving;
  }
}
