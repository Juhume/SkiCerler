import { Frustum, Matrix4, Scene, Sphere } from 'three';
import { Rig } from '../../../fuentes/camara.js';
import { CIRCUITS } from '../../../fuentes/circuitos.js';
import { Survey } from '../../../fuentes/dem.js';
import { SkiRun } from '../../../fuentes/esqui.js';
import { Course, PreparedSnow } from '../../../fuentes/pista.js';
import { Ground } from '../../../fuentes/relieve.js';
import { TerrainBatches } from '../../../fuentes/lotes.js';
import { Forest } from '../../../fuentes/bosque.js';
import layers from '../../../datos/ligero.json';
import snow from '../../../datos/circuitos.json';
import tracks from '../../../datos/referencias.json';
import trees from '../../../datos/copas.json';
import pines from '../../../datos/coniferas.webp';

export const width = 960,
  height = 540;
export const atlasWidth = 2048,
  atlasHeight = 512;
const radius = 565;

async function atlas() {
  const img = new Image();
  img.src = pines;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = atlasWidth;
  c.height = atlasHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  // Las ocho siluetas de Rotulos ocupan la mitad superior de coniferas.
  ctx.drawImage(img, 0, 0, atlasWidth, atlasHeight * 2);
  return new Uint8Array(ctx.getImageData(0, 0, c.width, c.height).data.buffer);
}

function terrain(ground, cam) {
  const batches = new TerrainBatches(new Scene(), null);
  const c = ground.cells;
  const { draws } = batches.update(c, ground.update(cam, true));
  const eye = cam.position;
  return batches.pages.slice(0, draws).map(({ stream, mesh }) => {
    const count = mesh.geometry.drawRange.count;
    const blocks = count / (6 * c * c);
    const vertices = stream.array.slice(0, blocks * (c + 1) ** 2 * 7);
    // Mismo origen de cámara para ambos lenguajes y para las siluetas.
    for (let j = 0; j < vertices.length; j += 7) {
      vertices[j] -= eye.x;
      vertices[j + 1] -= eye.y;
      vertices[j + 2] -= eye.z;
    }
    return { vertices, indices: mesh.geometry.index.array.slice(0, count) };
  });
}

// Usar los centros, alturas, anchuras y especies del juego. En este recorte
// se representa cada árbol con la misma silueta, orientada hacia la cámara.
function forest(dem, cam) {
  const woods = new Forest(trees);
  const eye = cam.position;
  const vp = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const frustum = new Frustum().setFromProjectionMatrix(vp);
  const sphere = new Sphere();
  const view = cam.matrixWorldInverse.elements;
  const scale = 1 / Math.hypot(view[0], view[8]);
  const world = { dem, revision: 1 };
  const pages = [];
  const cap = 16383;
  let v = new Float32Array(28 * cap),
    ix = new Uint16Array(6 * cap),
    n = 0;
  function flush() {
    if (n) pages.push({ vertices: v.slice(0, n * 28), indices: ix.slice(0, n * 6) });
    n = 0;
  }
  for (const cell of woods.cells) {
    if ((eye.x - cell.x - 64) ** 2 + (eye.z - cell.z - 64) ** 2 > (radius + 100) ** 2) continue;
    const data = woods.instances(cell, world);
    if (!frustum.intersectsBox(cell.bounds)) continue;
    for (let k = 0; k < data.length; k += 8) {
      const x = data[k],
        y = data[k + 1],
        z = data[k + 2],
        h = data[k + 3];
      sphere.center.set(x, y + h * 0.5, z);
      sphere.radius = 0.7 * h;
      if (eye.distanceToSquared(sphere.center) > radius ** 2 || !frustum.intersectsSphere(sphere)) continue;
      const half = h * 0.256 * Math.hypot(data[k + 4], data[k + 5]);
      for (let q = 0; q < 4; q++) {
        const side = q === 0 || q === 3 ? -1 : 1;
        const top = q < 2 ? 1 : 0;
        const j = (n * 4 + q) * 7;
        v[j] = x - eye.x + side * half * scale * view[0];
        v[j + 1] = y - eye.y - 0.52 + (h + 0.52) * (top * 1.028 - 0.017);
        v[j + 2] = z - eye.z + side * half * scale * view[8];
        v[j + 3] = data[k + 7] * 256 + 128 + side * 126;
        v[j + 4] = 508 - top * 506;
        v[j + 5] = 1.019 + 0.326 * data[k + 6];
        v[j + 6] = -1;
      }
      const a = n * 4;
      ix.set([a, a + 1, a + 2, a + 2, a + 3, a], n * 6);
      if (++n === cap) flush();
    }
  }
  flush();
  return pages;
}

export async function scene() {
  const dem = new Survey(layers, () => {});
  const track = CIRCUITS.find((c) => c.slug === 'labert');
  dem.snow = new PreparedSnow(snow[track.id]);
  const course = new Course(tracks.paths, dem.snow, track);
  const ride = new SkiRun(course, 'guia');
  ride.place(968, 70 / 3.6);
  const rig = new Rig(dem);
  rig.resize(width, height);
  rig.ski(ride, 0, false, true);
  const cam = rig.cam;
  const ground = new Ground(dem, 16, 96, 18);
  const land = terrain(ground, cam);
  const pine = forest(dem, cam);
  const pages = [...land, ...pine];
  const texture = await atlas();
  const vp = new Matrix4().multiplyMatrices(
    cam.projectionMatrix,
    cam.matrixWorldInverse.clone().setPosition(0, 0, 0)
  );
  const uniforms = new Float32Array([...vp.elements, ground.range, ground.vertical, 0, 0]);
  const vertexBytes = pages.reduce((s, p) => s + p.vertices.byteLength, 0);
  const indexBytes = pages.reduce((s, p) => s + p.indices.byteLength, 0);
  const info = {
    circuit: 'Labert',
    meters: 968,
    width,
    height,
    radius,
    camera: cam.position.toArray(),
    fov: cam.fov,
    matrix: [...uniforms.slice(0, 16)],
    blocks: ground.stats.blocks,
    terrainPages: land.length,
    treePages: pine.length,
    trees: pine.reduce((s, p) => s + p.indices.length / 6, 0),
    triangles: indexBytes / 6,
    vertices: vertexBytes / 28,
    draws: pages.length,
    bytes: {
      vertices: vertexBytes,
      indices: indexBytes,
      texture: texture.byteLength,
      uniform: uniforms.byteLength,
      total: vertexBytes + indexBytes + texture.byteLength + uniforms.byteLength,
      readback: width * height * 4,
    },
  };
  if (!info.trees || !info.blocks) throw Error('Se esperaba terreno y bosque en la cámara');
  return { pages, texture, uniforms, info };
}
