import assert from 'node:assert/strict';
import { deflateSync, inflateSync } from 'node:zlib';
import { BufferAttribute, BufferGeometry } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { validateBytes } from 'gltf-validator';
import { bytes } from '../../../fuentes/codec.js';
import { assemble, axes, models, pack, passengers, unpack, verify } from './mallas.mjs';
import { benchmark, decoderSize, loaderSize, round, tools, wasm } from './comun.mjs';

const meshopt = 'EXT_meshopt_compression';
const khr = 'KHR_meshopt_compression';
const draco = 'KHR_draco_mesh_compression';
const fields = [
  // semántica glTF, nombre Three.js, componentes, componente glTF, constructor, canal, clase Draco
  ['POSITION', 'position', 3, 5122, Int16Array, 0, 'POSITION'],
  ['COLOR_0', 'color', 3, 5121, Uint8Array, 6, 'COLOR'],
  ['_MATERIAL', '_material', 2, 5121, Uint8Array, 9, 'GENERIC'],
  ['NORMAL', 'normal', 3, 5120, Int8Array, 11, 'NORMAL'],
];
const align = (n) => (n + 3) & ~3;
const asBytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

function interleave(raw, n, field) {
  const [, , size, , Type, offset] = field;
  const src = new Type(raw.buffer, raw.byteOffset + offset * n, size * n);
  const out = new Type(n * size);
  for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = src[i + c * n];
  return out;
}

function encodeDraco(e, n, index, channels) {
  const mesh = new e.Mesh();
  const builder = new e.MeshBuilder();
  const encoder = new e.ExpertEncoder(mesh);
  const output = new e.DracoInt8Array();
  try {
    assert.ok(builder.AddFacesToMesh(mesh, index.length / 3, Uint32Array.from(index)));
    const attributes = {};
    for (const [id, , size, , Type, , kind] of fields) {
      const add =
        Type === Int16Array
          ? 'AddInt16Attribute'
          : Type === Uint8Array
            ? 'AddUInt8Attribute'
            : 'AddInt8Attribute';
      attributes[id] = builder[add](mesh, e[kind], n, size, channels[id]);
      assert.ok(attributes[id] >= 0);
    }
    // El modo secuencial y la desactivación de deduplicación preservan cada índice.
    encoder.SetEncodingMethod(e.MESH_SEQUENTIAL_ENCODING);
    encoder.SetSpeedOptions(5, 5);
    const length = encoder.EncodeToDracoBuffer(false, output);
    assert.ok(length > 0);
    return { attributes, data: Uint8Array.from({ length }, (_, i) => output.GetValue(i)) };
  } finally {
    for (const obj of [output, encoder, builder, mesh]) e.destroy(obj);
  }
}

// Adaptador en el mismo hilo. GLTFLoader interpreta el GLB y llama al decodificador
// WASM que trae Three, sin instalar un Worker de navegador en Node.
function dracoAdapter(d) {
  return {
    preload() {},
    decodeDracoFile(buffer, done, ids) {
      const decoder = new d.Decoder();
      const mesh = new d.Mesh();
      let ptr;
      try {
        const status = decoder.DecodeArrayToMesh(new Int8Array(buffer), buffer.byteLength, mesh);
        assert.ok(status.ok(), status.error_msg());
        const n = mesh.num_points();
        const j = mesh.num_faces() * 3;
        const geometry = new BufferGeometry();
        ptr = d._malloc(Math.max(n * 6, j * 2));
        for (const [, name, size, , Type] of fields) {
          const attr = decoder.GetAttributeByUniqueId(mesh, ids[name]);
          const count = n * size;
          const dt = Type === Int16Array ? d.DT_INT16 : Type === Uint8Array ? d.DT_UINT8 : d.DT_INT8;
          assert.ok(
            decoder.GetAttributeDataArrayForAllPoints(mesh, attr, dt, count * Type.BYTES_PER_ELEMENT, ptr)
          );
          const array = new Type(d.HEAPU8.buffer, ptr, count).slice();
          geometry.setAttribute(name, new BufferAttribute(array, size));
        }
        assert.ok(decoder.GetTrianglesUInt16Array(mesh, 2 * j, ptr));
        geometry.setIndex(new BufferAttribute(new Uint16Array(d.HEAPU8.buffer, ptr, j).slice(), 1));
        done(geometry);
      } finally {
        if (ptr) d._free(ptr);
        d.destroy(mesh);
        d.destroy(decoder);
      }
    },
  };
}

function glb(json, chunks) {
  const manifest = Buffer.from(JSON.stringify(json));
  const len = align(manifest.length);
  const bin = Buffer.concat(chunks);
  const output = Buffer.alloc(28 + len + bin.length);
  output.write('glTF', 0);
  output.writeUInt32LE(2, 4);
  output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(len, 12);
  output.write('JSON', 16);
  output.fill(32, 20, 20 + len);
  manifest.copy(output, 20);
  output.writeUInt32LE(bin.length, 20 + len);
  output.write('BIN\0', 24 + len);
  bin.copy(output, 28 + len);
  return output;
}

function encode(extension, encoder) {
  const compressed = extension === meshopt || extension === khr;
  const extensions = ['KHR_mesh_quantization'];
  if (extension) extensions.push(extension);
  const chunks = [];
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [] }],
    extensionsUsed: extensions,
    extensionsRequired: extensions,
    meshes: [],
    nodes: [],
    accessors: [],
    bufferViews: [],
    buffers: [{ byteLength: 0 }],
  };
  if (compressed) doc.buffers.push({ byteLength: 0, extensions: { [extension]: { fallback: true } } });

  function store(data) {
    const byteOffset = doc.buffers[0].byteLength;
    const byteLength = data.byteLength;
    doc.buffers[0].byteLength += align(byteLength);
    chunks.push(data, Buffer.alloc(align(byteLength) - byteLength));
    return { buffer: 0, byteOffset, byteLength };
  }

  function addView(array, count, size, indices) {
    const stride = indices ? 2 : align(size * array.BYTES_PER_ELEMENT);
    const raw = asBytes(array);
    let data = raw;
    if (raw.length !== count * stride) {
      data = new Uint8Array(count * stride);
      const step = size * array.BYTES_PER_ELEMENT;
      for (let i = 0; i < count; i++) data.set(raw.subarray(i * step, (i + 1) * step), i * stride);
    }
    const meta = indices ? { target: 34963 } : { target: 34962, byteStride: stride };
    let view;
    if (compressed) {
      // TRIANGLES puede rotar los tres índices. INDICES conserva incluso el primero.
      const mode = indices ? 'INDICES' : 'ATTRIBUTES';
      const encoded = encoder.encodeGltfBuffer(data, count, stride, mode, extension === khr ? 1 : 0);
      const fallback = doc.buffers[1];
      view = {
        buffer: 1,
        byteOffset: fallback.byteLength,
        byteLength: data.length,
        extensions: { [extension]: { ...store(encoded), mode, count, byteStride: stride } },
      };
      fallback.byteLength += align(data.length);
    } else view = store(data);
    return doc.bufferViews.push({ ...meta, ...view }) - 1;
  }

  for (const [name, { n, j, mesh, foliage }] of Object.entries(models)) {
    const raw = bytes(mesh);
    const index = new Uint16Array(raw.buffer, raw.byteOffset + 14 * n, j);
    const channels = {};
    const primitive = { attributes: {} };
    for (const field of fields) {
      const [id, , size, componentType] = field;
      const data = (channels[id] = interleave(raw, n, field));
      const accessor = { componentType, count: n, type: 'VEC' + size };
      if (id === 'POSITION') {
        accessor.min = [Infinity, Infinity, Infinity];
        accessor.max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < data.length; i++) {
          const d = i % 3;
          accessor.min[d] = Math.min(accessor.min[d], data[i]);
          accessor.max[d] = Math.max(accessor.max[d], data[i]);
        }
      }
      if (id === 'COLOR_0' || id === 'NORMAL') accessor.normalized = true;
      if (extension !== draco) accessor.bufferView = addView(data, n, size, false);
      primitive.attributes[id] = doc.accessors.push(accessor) - 1;
    }
    const accessor = { componentType: 5123, count: j, type: 'SCALAR' };
    if (extension === draco) {
      const { attributes, data } = encodeDraco(encoder, n, index, channels);
      const bufferView = doc.bufferViews.push(store(data)) - 1;
      primitive.extensions = { [draco]: { attributes, bufferView } };
    } else accessor.bufferView = addView(index, j, 1, true);
    primitive.indices = doc.accessors.push(accessor) - 1;
    const node = {
      name,
      mesh: doc.meshes.push({ primitives: [primitive] }) - 1,
      scale: [0.001, 0.001, 0.001],
    };
    if (foliage) node.extras = { foliage };
    doc.scenes[0].nodes.push(doc.nodes.push(node) - 1);
  }
  return glb(doc, chunks);
}

async function decode(loader, packed, worker, check) {
  const decoded = inflateSync(packed);
  const gltf = await loader.parseAsync(
    decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.length),
    ''
  );
  const parts = {};
  for (const node of gltf.scene.children) {
    const { name, geometry, userData } = node;
    const n = geometry.attributes.position.count;
    const index = geometry.index.array;
    const attrs = new Uint8Array(14 * n);
    for (const [, key, components, , Type, offset] of fields) {
      const src = geometry.attributes[key];
      const out = new Type(attrs.buffer, offset * n, components * n);
      const stride = src.isInterleavedBufferAttribute ? src.data.stride : components;
      for (let i = 0; i < n; i++)
        for (let c = 0; c < components; c++) out[c * n + i] = src.array[i * stride + c];
    }
    if (check) {
      assert.deepEqual(node.scale.toArray(), [0.001, 0.001, 0.001]);
      assert.deepEqual(attrs, bytes(models[name].mesh).subarray(0, 14 * n), name + ' · canales GLB');
    }
    parts[name] = assemble(
      n,
      index,
      new Int16Array(attrs.buffer, 0, 3 * n),
      attrs.subarray(6 * n, 11 * n),
      new Int8Array(attrs.buffer, 11 * n, 3 * n),
      axes(userData.foliage)
    );
  }
  return { models: parts, passengers: unpack(worker).passengers };
}

export async function measureGlb() {
  const { MeshoptEncoder } = await import(tools.resolve('meshoptimizer/encoder'));
  await MeshoptEncoder.ready;
  const dracoEncoder = await tools('draco3dgltf').createEncoderModule({});
  const js = 'draco/gltf/draco_wasm_wrapper.js',
    binary = 'draco/gltf/draco_decoder.wasm';
  const d = await wasm(js, binary);
  const start = performance.now();
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  await MeshoptDecoder.ready;
  const meshInit = round(performance.now() - start);
  const decoders = {
    meshopt: { ...decoderSize('meshopt_decoder.module.js'), initMs: meshInit },
    draco: { ...decoderSize(js, binary), initMs: d.initMs },
  };
  // Un códec de triángulos puede mantener el área y la orientación cambiando
  // el primer índice. Contabilizar ese cambio para justificar el modo INDICES.
  let rotatedTriangles = 0;
  for (const { n, j, mesh } of Object.values(models)) {
    const src = bytes(mesh).subarray(14 * n);
    const raw = new Uint16Array(src.buffer, src.byteOffset, j);
    const enc = MeshoptEncoder.encodeGltfBuffer(src, j, 2, 'TRIANGLES');
    const out = new Uint16Array(j);
    MeshoptDecoder.decodeGltfBuffer(asBytes(out), j, 2, enc, 'TRIANGLES');
    for (let i = 0; i < j; i += 3)
      if (raw[i] !== out[i] || raw[i + 1] !== out[i + 1] || raw[i + 2] !== out[i + 2]) rotatedTriangles++;
  }
  const worker = pack({ passengers });
  const loaders = { gltf: loaderSize('GLTFLoader'), draco: loaderSize('GLTFLoader', 'DRACOLoader') };
  const cases = {},
    variants = {};
  for (const [id, ext, encoder] of [
    ['plain', null, null],
    ['meshopt', meshopt, MeshoptEncoder],
    ['meshoptKhr', khr, MeshoptEncoder],
    ['draco', draco, dracoEncoder],
  ]) {
    const buffer = encode(ext, encoder);
    const packed = deflateSync(buffer, { level: 9 });
    const loader = new GLTFLoader();
    if (ext === meshopt || ext === khr) loader.setMeshoptDecoder(MeshoptDecoder);
    if (ext === draco) loader.setDRACOLoader(dracoAdapter(d.decoder));
    const validation = await validateBytes(new Uint8Array(buffer), { maxIssues: 1000 });
    const { numErrors, numWarnings, messages } = validation.issues;
    const issues = [...new Set(messages.map((m) => m.code))];
    assert.equal(numErrors + numWarnings, 0, id + ' · ' + issues.join(', '));
    const decoder = ext === draco ? decoders.draco : ext ? decoders.meshopt : null;
    const loaderBytes = ext === draco ? loaders.draco.gzip : loaders.gltf.gzip;
    const bytesPlusDecoder = packed.length + worker.length + (decoder?.gzip ?? 0);
    const part = await decode(loader, packed, worker, true);
    cases[id] = () => decode(loader, packed, worker, false);
    variants[id] = {
      rawGlb: buffer.length,
      deflatedGlb: packed.length,
      packedBytes: packed.length + worker.length,
      bytesPlusDecoder,
      bytesPlusLoader: bytesPlusDecoder + loaderBytes,
      validation: { numErrors, numWarnings, issues },
      ...verify(part),
    };
  }
  const times = await benchmark(cases);
  for (const id of Object.keys(variants)) variants[id].decodeMs = times[id];
  return { decoders, loaders, rotatedTriangles, passengerBytes: worker.length, variants };
}
