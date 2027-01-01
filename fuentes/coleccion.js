import { gafas } from './gafas.js';
import { t } from './idioma.js';

// Las piezas de un conjunto comparten tejidos y familia gráfica. Los códigos
// son estables para que una combinación guardada sobreviva al orden del catálogo.
export const coleccion = [
  {
    design: 'arista', brand: 'Tórvel', name: 'Arista', retro: false,
    coat: 0xf14420, shoulder: 0xeff4f1, trim: 0x163148, pants: 0x183048, helmet: 0xe9eff0,
    ski: 0xf34a22, boot: 0xe94320, pole: 0x243b53, lens: 0xe55621, filter: 0,
    accent: 0xff6136, dark: 0x10243a, light: 0xfff9ef, quilt: false, pack: true,
  },
  {
    design: 'bruma', brand: 'Nérua', name: 'Bruma', retro: false,
    coat: 0x84b9a7, shoulder: 0x244d4e, trim: 0xbbf041, pants: 0x202f36, helmet: 0x233d40,
    ski: 0x73c2a8, boot: 0x274946, pole: 0x99ccaf, lens: 0x61d8e6, filter: 0,
    accent: 0xc3ee3b, dark: 0x1b2d32, light: 0xf2f9ed, quilt: false, pack: false,
  },
  {
    design: 'umbra', brand: 'Zérkan', name: 'Umbra', retro: false,
    coat: 0x303743, shoulder: 0x161b26, trim: 0xd89562, pants: 0x212734, helmet: 0x192331,
    ski: 0x252b37, boot: 0x2858ed, pole: 0x292f3a, lens: 0xef9259, filter: -1,
    accent: 0x2969ff, dark: 0x121722, light: 0xeee9e2, quilt: false, pack: false,
  },
  {
    design: 'ritmo', brand: 'Zérkan', name: 'Ritmo', retro: true, year: 1992,
    coat: 0x00c5bf, shoulder: 0x6424b6, trim: 0xffde30, pants: 0x581b9a, helmet: 0xff296b,
    ski: 0x6823bd, boot: 0xff2378, pole: 0x04cdbb, lens: 0xe935bb, filter: 1,
    accent: 0xff1a78, dark: 0x241949, light: 0xfff6df, quilt: false, pack: false,
  },
  {
    design: 'duna', brand: 'Tórvel', name: 'Duna', retro: true, year: 1977,
    coat: 0xf68b26, shoulder: 0xc04623, trim: 0xffe6ad, pants: 0x5b382e, helmet: 0xffebc3,
    ski: 0xe36d22, boot: 0xce4b20, pole: 0xe9b061, lens: 0xe09423, filter: -1,
    accent: 0xf4af2c, dark: 0x4e2c29, light: 0xfff2d4, quilt: true, pack: false,
  },
  {
    design: 'orbita', brand: 'Nérua', name: 'Órbita', retro: true, year: 1986,
    coat: 0xfff7ea, shoulder: 0x2250c3, trim: 0xf24138, pants: 0x1b43a2, helmet: 0xfef5e5,
    ski: 0xfff3d9, boot: 0xfcf1dc, pole: 0xe93831, lens: 0x224cbc, filter: 0,
    accent: 0xf4403b, dark: 0x142960, light: 0xfffaf0, quilt: false, pack: false,
  },
];

const byId = new Map(coleccion.map((style) => [style.design, style]));
// Mantener identidad estable permite que la caché de geometrías distinga
// los acabados de cerca sin tocar la selección que se guarda en el navegador.
const detailed = new Map(coleccion.map((style) => [style.design, {...style, detail:true}]));
const studio = new Map(coleccion.map(style=>[style.design, {...style,detail:true,studio:true}]));
const levels = [byId,detailed,studio];
const isolated = levels.map(styles =>
 new Map([...styles].map(([key,style]) => [key, {...style, display:true}]))
);
export const modelo = (id, detail = false, display = false, close = false) =>
 (display ? isolated : levels)[detail ? close ? 2 : 1 : 0].get(id);

// Coordenadas locales de los parches. V positiva hacia arriba. Los mismos
// polígonos definen los recortes de tejido, la serigrafía y cada muestra en 2D.
const marcas = {
  Tórvel: [
    [[-0.49, 0.06], [0.03, 0.28], [0.03, 0.48], [-0.49, 0.29]],
    [[0.08, 0.27], [0.49, 0.06], [0.49, 0.29], [0.08, 0.47]],
    [[-0.17, -0.5], [0.06, -0.32], [0.07, 0.2], [-0.14, 0.1]],
    [[0.14, -0.23], [0.35, -0.07], [0.14, 0.11]],
  ],
  Nérua: [
    [[-0.47, -0.3], [-0.28, -0.42], [-0.28, 0.09], [-0.47, 0.28]],
    [[-0.46, 0.38], [0.13, -0.26], [0.13, 0.05], [-0.25, 0.47]],
    [[0.21, -0.45], [0.43, -0.31], [0.43, 0.13], [0.21, 0.01]],
    [[0.2, 0.11], [0.45, 0.24], [0.45, 0.46], [0.2, 0.33]],
  ],
  Zérkan: [
    [[-0.46, 0.24], [0.03, 0.24], [0.25, 0.45], [-0.26, 0.45]],
    [[-0.48, -0.22], [-0.16, -0.22], [0.48, 0.45], [0.33, 0.45]],
    [[-0.48, -0.44], [0.23, -0.44], [0.45, -0.24], [-0.17, -0.24]],
    [[0.21, -0.04], [0.33, -0.15], [0.47, -0.01], [0.35, 0.1]],
  ],
};

export function emblema(design) {
  return marcas[modelo(design)?.brand] ?? [];
}

// El conjunto completo es un atajo para elegir siete piezas. Sólo el par
// de esquís determina la respuesta en nieve. La ropa es puramente visual.
export const piezas = {
  jacket: t('pieza.jacket'),
  pants: t('pieza.pants'),
  helmet: t('pieza.helmet'),
  gloves: t('pieza.gloves'),
  skis: t('pieza.skis'),
  boots: t('pieza.boots'),
  poles: t('pieza.poles'),
};
const campos = Object.keys(piezas);
const variantes = new Map(gafas.map(m=>[m.id,m]));
export const pantalla = (id) => variantes.get(id);

export function conjunto(id = '') {
  const item = modelo(id);
  const choice = { pack: item?.pack ?? true, bib: false, glasses: '' };
  for (const piece of campos) choice[piece] = item?.design ?? '';
  return choice;
}

export function seleccion(raw) {
  const choice = conjunto();
  for (const piece of campos) choice[piece] = modelo(raw?.[piece])?.design ?? '';
  choice.bib = raw?.bib === true;
  choice.glasses = pantalla(raw?.glasses)?.id ?? '';
  choice.pack = !choice.bib && (typeof raw?.pack === 'boolean' ? raw.pack : (modelo(choice.jacket)?.pack ?? true));
  return choice;
}

export function elegido(choice) {
  return campos.every((part) => choice[part] === choice.jacket) ? choice.jacket : null;
}

export function coincide(a, b) {
  return a.pack === b.pack && a.bib === b.bib && a.glasses === b.glasses && campos.every((part) => a[part] === b[part]);
}
