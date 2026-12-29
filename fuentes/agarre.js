// Perfil de la goma que comparte el mango con los dedos. Altura de la
// sección, semiancho y fondo de la cara de los nudillos, en milímetros.
export const empunadura = [
  [-74,17,18],[-62,16,15],[-49,16,16],[-41,17,21],[-37,17,21],
  [-29,16,16],[-20,16,15],[-12,17,20],[-8,17,21],[1,16,16],[11,16,15],
  [20,17,21],[25,17,22],[34,16,17],[46,16,16],[55,17,18],[62,18,22],[69,19,25],
];

export const apoyo = (y, classic) => classic ? 0 : 3.4*Math.cos(y*.024);

function section(y,grip){
  if (grip==='original')return [22,21.5 + .003*y,0];
  const j=Math.max(1,empunadura.findIndex(row=>row[0]>=y));
  const [a,u,s]=empunadura[j-1], [b,v,t]=empunadura[j];
  const f=Math.min(1,Math.max(0,(y-a)/(b-a)));
  return [u+(v-u)*f,s+(t-s)*f,apoyo(y,grip==='vintage')];
}

export function padDepth(y,grip){
  const [,r,z]=section(y,grip);
  return r-z;
}

// Al apretar la empuñadura se comprime el relleno, sobre todo entre
// falanges. La estructura de la palma permanece intacta por fuera.
export function press(p,grip,studio){
  if (p.y < -62 || p.y>61 || p.z>7 || p.z< -26 || Math.abs(p.x)>26)return p;
  const [w,r,z]=section(p.y,grip);
  const x=p.x/w,d=(p.z-z)/r;
  const radius=Math.hypot(x,d);
  const allowance = studio ? .061 : .094;
  // El cierre de las caras menos densas se aproxima por dentro de la goma.
  // El pequeño margen evita que sus cuerdas corten una muesca convexa.
  const pad=grip==='original'?1.037+.054*Math.min(1,Math.abs(x)):1+allowance;
  if(radius>.01 && radius<pad){
    p.x*=pad/radius;
    p.z=z+(p.z-z)*pad/radius;
  }
  return p;
}
