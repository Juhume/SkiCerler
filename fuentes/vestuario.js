// Una identidad por pasajero. La chaqueta y el equipo se conservan al
// alejar la cámara, aunque la silueta distante use muy pocas caras.
const sets = [
  // anorak, canesú, vivo, pantalón, casco, esquí, plumón, mochila durante el
  // descenso y corte de la colección que lleva en ordenador
  [0x107679, 0x164550, 0x95d3c7, 0x213449, 0xe9efe9, 0x72d1ac, false, false, 'bruma'],
  [0xde4938, 0xd04332, 0xf39145, 0x343b43, 0x252f39, 0xe9a42e, true, false, 'duna'],
  [0x3565b7, 0x203965, 0xeaf0e8, 0xbf7a31, 0x293d53, 0xf85929, false, true, 'arista'],
  [0xe8a02c, 0x2d3e48, 0x2d3e48, 0x29343e, 0xd5d9d4, 0x68b6c4, false, false, 'ritmo'],
  [0x7d5197, 0x654b84, 0xba89b0, 0x415061, 0x353047, 0xc36c9f, true, false, 'duna'],
  [0x268fb9, 0x1d6d94, 0x82c0dc, 0x1e375c, 0xe6edf2, 0x86c93b, false, true, 'orbita'],
  [0xb2c946, 0x456553, 0x466653, 0x38443e, 0x273337, 0xb8cd51, false, false, 'bruma'],
  [0xe9eeeb, 0x97b1bf, 0x325c76, 0x995046, 0x688195, 0xe16642, true, false, 'duna'],
];
const wardrobes = sets.map(([coat, shoulder, trim, pants, helmet, ski, quilt, pack, cut]) => ({
  coat,
  shoulder,
  trim,
  pants,
  helmet,
  ski,
  quilt,
  pack,
  cut,
}));
export const jackets = wardrobes.map((item) => item.coat);
export const clothes = (id) => wardrobes[id % wardrobes.length];
