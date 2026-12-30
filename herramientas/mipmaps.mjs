// Sólo se ejecuta al construir dist/. Ningún códec adicional en el navegador.
import sharp from 'sharp';

// Los atlas solares tienen tres horas independientes. El WebP con pérdida
// mezclaría horas por el submuestreo de color. Reducir cada canal por separado
// y volver a cuantizar en cuatro bits antes de la compresión sin pérdida.
const masks = { cover: 768, sol: 1025, sol_lejano: 513, arboleda: 512 };
const photos = {
  horizon: [705, 90],
  light: [1025, 91],
  pines: [1536, 86],
  dia: [2304, 86],
  roca: [512, 85],
  madera: [256, 84],
  muro: [256, 84],
  corteza: [256, 84],
};
// Misma rejilla de cuatro metros que compactLight. Evita decodificar en
// el teléfono una imagen de 4097² para volver a reducirla a 2049².
export async function makeValleyLight(source) {
  return sharp(Buffer.from(source.split(',')[1], 'base64'))
    .resize(2049)
    .webp({ quality: 94, effort: 5 })
    .toBuffer();
}
export async function makePreviews(startup, put) {
  const sources = { ...startup.materials, ...startup };
  const previews = {};
  for (const [name, width] of Object.entries(masks)) {
    const source = Buffer.from(sources[name].split(',')[1], 'base64');
    const { data, info } = await sharp(source).resize(width).raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i++) data[i] = Math.round(data[i] / 17) * 17;
    previews[name] = put(
      'recursos/m_' + name + '.webp',
      await sharp(data, { raw: info }).webp({ lossless: true, effort: 5 }).toBuffer()
    );
  }
  for (const [name, [width, quality]] of Object.entries(photos)) {
    const source = Buffer.from(sources[name].split(',')[1], 'base64');
    previews[name] = put(
      'recursos/m_' + name + '.webp',
      await sharp(source).resize(width).webp({ quality, alphaQuality: 96, effort: 5 }).toBuffer()
    );
  }
  return previews;
}
