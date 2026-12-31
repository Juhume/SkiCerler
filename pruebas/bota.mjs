// Inclinación de cada tibia respecto a su tabla, en grados: hacia la espátula
// y hacia el lado. Una bota sale de fábrica con 11 a 18° y cede unos 15 más
// hacia delante. De lado casi no cede.
const deg = 180 / Math.PI;
export function shins(rider) {
  return [3, 10].map((k, i) => {
    const j = rider.joints,
      sole = rider.feet[i];
    const axis = j[k + 6]
      .clone()
      .sub(j[k + 5])
      .normalize();
    const up = sole(0, 1, 0)
      .sub(sole(0, 0, 0))
      .normalize();
    const shin = j[k + 1].clone().sub(j[k]).normalize();
    return {
      forward: Math.atan2(shin.dot(axis), shin.dot(up)) * deg,
      side: Math.atan2(shin.dot(axis.clone().cross(up)), shin.dot(up)) * deg,
      knee: j[k + 1].y,
    };
  });
}
