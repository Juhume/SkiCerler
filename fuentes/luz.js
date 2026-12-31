// Radiancia relativa de la luz directa y del cielo para una escena nevada.
// La dirección está en metros locales X este, Y cenit, Z sur. La posición
// solar y las tres componentes de las máscaras nacen del mismo cálculo.
import { Vector3 } from 'three';
import { t } from './idioma.js';
import positions from '../datos/sol.json' with { type: 'json' };

const scenes = [
  {
    label: t('luz.manana'),
    icon: 'Sunrise',
    map: 'manana',
    channel: 0,
    sky: [0.196, 0.292, 0.452],
    key: [1.53, 1.074, 0.71],
    haze: [0.56, 0.686, 0.846],
    glow: [1, 0.801, 0.582],
    mist: 1.04,
  },
  {
    label: t('luz.dia'),
    icon: 'Sun',
    map: 'dia',
    channel: 1,
    sky: [0.192, 0.276, 0.434],
    key: [1.2, 1.045, 0.82],
    haze: [0.382, 0.562, 0.793],
    glow: [1, 0.903, 0.765],
    mist: 0.82,
  },
  {
    label: t('luz.tarde'),
    icon: 'Sunset',
    map: 'tarde',
    channel: 2,
    sky: [0.194, 0.262, 0.402],
    key: [1.88, 1.004, 0.496],
    haze: [0.576, 0.593, 0.766],
    glow: [1, 0.658, 0.384],
    mist: 1.18,
  },
  {
    label: t('luz.cubierto'),
    icon: 'Cloudy',
    map: 'nublado',
    channel: 1,
    sky: [0.632, 0.695, 0.792],
    key: [0.112, 0.105, 0.093],
    haze: [0.677, 0.755, 0.821],
    glow: [0.864, 0.893, 0.911],
    mist: 1.85,
  },
];
export const LIGHTS = scenes.map((config, id) => {
  const p = positions[config.channel];
  const sun = new Vector3(...p.sun).normalize();
  const dx = -sun.x / sun.y,
    dz = -sun.z / sun.y;
  const span = Math.max(Math.abs(dx), Math.abs(dz)) > 2.7 ? 10 : 8;
  const time = id === 3 ? config.label : p.hour;
  // Desgaste visual respecto al mediodía. No interviene en la simulación.
  const passages = [0.41, 1, 1.49][config.channel];
  return {
    ...config,
    ...p,
    id,
    sun,
    time,
    passages,
    title: config.label + ' · ' + (id === 3 ? '14:00' : time),
    cloudy: id === 3 ? 1 : 0,
    channelMask: new Vector3().setComponent(config.channel, 1),
    projection: new Vector3(dx, dz, 1 / span),
  };
});
export const DEFAULT_LIGHT = LIGHTS[1];
export function lightOptions(light) {
  return LIGHTS.map(
    (entry) =>
      '<option value="' +
      entry.id +
      '"' +
      (light === entry ? ' selected' : '') +
      '>' +
      entry.title +
      '</option>'
  ).join('');
}

export function syncLighting(light, icons) {
  for (const item of document.querySelectorAll('#stage .illumination')) {
    const field = item.querySelector('select');
    if (!field.options.length) field.innerHTML = lightOptions(light);
    field.value = light.id;
    item.querySelector('span').innerHTML =
      icons[light.icon] + '<b>' + light.time + '</b>' + icons.ChevronDown;
    item.title = t('luz.boton', { luz: light.title });
  }
  for (const item of document.querySelectorAll('#stage .lightChoice')) item.value = light.id;
}
