// El logo del juego: dos cumbres separadas, en un cuadro de 65 × 43 con la y
// hacia abajo. De aquí salen la portada, la carga, la pestaña, los iconos de la
// pantalla de inicio, la postal, los carteles, las puertas y la ropa.
export const SUMMITS = [
  [[0.8, 38], [32, 2], [37.2, 16.6], [28.6, 26.4], [27, 21.1], [12.4, 38]],
  [[22, 38], [47.4, 8.6], [61.5, 38], [48.4, 38], [43.3, 26.8], [33.6, 38]],
];
// Lo que ocupa el dibujo dentro del cuadro: ancho y centro.
export const SPAN = 60.7,
  MIDDLE = [31.15, 20];

// Como trazado de SVG o de Path2D.
export const PEAKS = SUMMITS.map((summit) => 'M' + summit.map(([x, y]) => x + ' ' + y).join('L') + 'Z').join('');

// Para bordarlo o estamparlo: cuatro cuadriláteros convexos de ancho uno, con
// la y hacia arriba y en sentido antihorario. Cada ladera larga se alarga hasta
// la otra cara y pisa a su vecina: si sólo compartieran un canto, la nitidez
// del sombreador lo dibujaría como una raya.
export const PATCHES = SUMMITS.flatMap(([foot, top, far, tip, notch, heel]) => {
  const [dx, dy] = [notch[0] - heel[0], notch[1] - heel[1]],
    [ex, ey] = [far[0] - top[0], far[1] - top[1]];
  const s = ((top[1] - heel[1]) * dx - (top[0] - heel[0]) * dy) / (ex * dy - ey * dx);
  const across = [top[0] + s * ex, top[1] + s * ey];
  return [
    [foot, heel, across, top],
    [top, notch, tip, far],
  ];
}).map((patch) => patch.map(([x, y]) => [(x - MIDDLE[0]) / SPAN, (MIDDLE[1] - y) / SPAN]));
