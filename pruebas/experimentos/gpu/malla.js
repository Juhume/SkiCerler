// Un bloque ocupa n + 3 filas de ancho n + 2. La primera contiene
// x, z y paso. Siguen las alturas de Ground.buffer con su halo de un nodo.
const vertex = (n) => `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D dem;
out vec3 position;
out vec4 relief;
const int n = ${n};

float at(ivec2 p) { return texelFetch(dem, p, 0).r; }
void main() {
  int slot = gl_VertexID / (n*n);
  int row = slot * (n+3);
  int i = gl_VertexID % n, j = gl_VertexID / n % n;
  float x = at(ivec2(0,row)), z = at(ivec2(1,row)), stepM = at(ivec2(2,row));
  ivec2 a = ivec2(i+1, row+j+2), dx = ivec2(1,0), dz = ivec2(0,1);
  ivec2 s = ivec2((j & 1) == 1 ? -(i & 1) : i & 1, j & 1);
  float h = at(a);
  position = vec3(x + float(i) * stepM + 0.25, h, z + float(j) * stepM + 0.25);
  relief = vec4((at(a-dx) - at(a+dx)) / (2.0 * stepM),
                (at(a-dz) - at(a+dz)) / (2.0 * stepM),
                0.5 * (at(a-s) + at(a+s)) - h, stepM);
  gl_Position = vec4(0.,0.,0.,1.);
  gl_PointSize = 1.;
}`;

const compute = (n) => `
@group(0) @binding(0) var dem: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> mesh: array<f32>;
const n = ${n}i;
fn at(p: vec2i) -> f32 { return textureLoad(dem, p, 0).r; }

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = 7u * id.x;
  if (k >= arrayLength(&mesh)) { return; }
  let v = i32(id.x);
  let row = v / (n*n) * (n+3);
  let i = v % n;
  let j = v / n % n;
  let x = at(vec2i(0,row));
  let z = at(vec2i(1,row));
  let stepM = at(vec2i(2,row));
  let a = vec2i(i+1, row+j+2);
  let dx = vec2i(1,0);
  let dz = vec2i(0,1);
  let s = vec2i(select(i & 1, -(i & 1), (j & 1) == 1), j & 1);
  let h = at(a);
  mesh[k] = x + f32(i) * stepM + 0.25;
  mesh[k+1] = h;
  mesh[k+2] = z + f32(j) * stepM + 0.25;
  mesh[k+3] = (at(a-dx) - at(a+dx)) / (2.0 * stepM);
  mesh[k+4] = (at(a-dz) - at(a+dz)) / (2.0 * stepM);
  mesh[k+5] = 0.5 * (at(a-s) + at(a+s)) - h;
  mesh[k+6] = stepM;
}`;

const now = () => performance.now();

// clientWaitSync(0) necesita ceder el control al navegador. No añadir el
// retardo mínimo de setTimeout a cada consulta, ni leer datos como barrera.
const channel = new MessageChannel();
function yieldTask() {
  return new Promise((resolve) => {
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(null);
  });
}

export function webgl() {
  const t = now();
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) throw Error('Sin contexto WebGL 2');
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const info = {
    renderer: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    maxComponents: gl.getParameter(gl.MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS),
    timer: !!timer,
  };
  if (info.maxComponents < 7 || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1)
    throw Error('Capacidad insuficiente para transform feedback');
  const contextMs = now() - t;

  function check() {
    const err = gl.getError();
    if (err || gl.isContextLost()) throw Error('Error WebGL 2 ' + err);
  }
  async function wait() {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const start = now();
    for (;;) {
      await yieldTask();
      const state = gl.clientWaitSync(fence, 0, 0);
      if (state === gl.WAIT_FAILED || now() - start > 10000) throw Error('Falló la barrera WebGL 2');
      if (state !== gl.TIMEOUT_EXPIRED) break;
    }
    gl.deleteSync(fence);
  }

  function setup({ width, height, output }) {
    if (Math.max(width, height) > info.maxTexture) throw Error('Textura demasiado grande para WebGL 2');
    const start = now();
    const program = gl.createProgram();
    function attach(type, code) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER, vertex(width - 2));
    attach(gl.FRAGMENT_SHADER, '#version 300 es\nvoid main(){}');
    gl.transformFeedbackVaryings(program, ['position', 'relief'], gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(
        [
          gl.getProgramInfoLog(program),
          ...gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)),
        ].join('\n')
      );
    gl.useProgram(program);
    const pipelineMs = now() - start;

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.enable(gl.RASTERIZER_DISCARD);
    const target = gl.TRANSFORM_FEEDBACK_BUFFER;
    const mesh = gl.createBuffer();
    gl.bindBufferBase(target, 0, mesh);
    gl.bufferData(target, output.byteLength, gl.DYNAMIC_COPY);
    // Mismo destino WebGL para la vía usada por la CPU y la vía híbrida.
    const stream = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, stream);
    gl.bufferData(gl.ARRAY_BUFFER, output.byteLength, gl.DYNAMIC_DRAW);
    check();
    return {
      pipelineMs,
      wait,
      check,
      upload(data) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.FLOAT, data);
      },
      dispatch(count) {
        for (let i = 0; i < count; i++) {
          gl.beginTransformFeedback(gl.POINTS);
          gl.drawArrays(gl.POINTS, 0, output.length / 7);
          gl.endTransformFeedback();
        }
      },
      async gpuTime(count) {
        if (!timer) return null;
        const query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        this.dispatch(count);
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        await wait();
        const t = now();
        while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          if (now() - t > 10000) throw Error('Consulta de tiempo WebGL 2 bloqueada');
          await yieldTask();
        }
        const valid = !gl.getParameter(timer.GPU_DISJOINT_EXT);
        const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
        gl.deleteQuery(query);
        check();
        return valid ? ns / (1e6 * count) : null;
      },
      read(dest) {
        gl.getBufferSubData(target, 0, dest);
      },
      stream(data) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      },
      readStream(dest) {
        gl.getBufferSubData(gl.ARRAY_BUFFER, 0, dest);
      },
      close() {
        gl.bindBufferBase(target, 0, null);
        gl.deleteBuffer(mesh);
        gl.deleteBuffer(stream);
        gl.deleteTexture(texture);
        gl.useProgram(null);
        gl.deleteProgram(program);
      },
    };
  }
  return { api: 'webgl2', info, contextMs, setup };
}

async function webgpu(gpu) {
  const t = now();
  if (!gpu) throw Error('Falta navigator.gpu');
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw Error('No hay adaptador WebGPU');
  if (adapter.info?.isFallbackAdapter) throw Error('WebGPU solo ofrece un adaptador de respaldo');
  const timer = !!adapter.features?.has('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: timer ? ['timestamp-query'] : [] });
  const contextMs = now() - t;
  const { vendor, architecture, description, isFallbackAdapter } = adapter.info;
  const info = {
    vendor,
    architecture,
    description,
    isFallbackAdapter,
    timer,
    maxTexture: device.limits.maxTextureDimension2D,
  };
  let error;
  device.addEventListener('uncapturederror', (event) => {
    error = event.error;
  });
  device.lost.then((lost) => {
    error = Error(lost.message || 'Pérdida de dispositivo WebGPU');
  });
  function check() {
    if (error) throw error;
  }
  const queue = device.queue;
  async function setup({ width, height, output }) {
    if (
      Math.max(width, height) > info.maxTexture ||
      output.byteLength > device.limits.maxStorageBufferBindingSize
    )
      throw Error('Malla demasiado grande para WebGPU');
    const start = now();
    const module = device.createShaderModule({ code: compute(width - 2) });
    const pipeline = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module, entryPoint: 'main' },
    });
    const pipelineMs = now() - start;
    const size = [width, height];
    const texture = device.createTexture({
      size,
      format: 'r32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    const mesh = device.createBuffer({
      size: output.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_SRC,
    });
    const staging = device.createBuffer({
      size: output.byteLength,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const inputs = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: texture.createView() },
        { binding: 1, resource: { buffer: mesh } },
      ],
    });
    return {
      pipelineMs,
      check,
      wait: () => queue.onSubmittedWorkDone(),
      upload(data) {
        queue.writeTexture({ texture }, data, { bytesPerRow: width * 4 }, size);
      },
      dispatch(count, querySet, resolve) {
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass(
          querySet
            ? {
                timestampWrites: { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
              }
            : {}
        );
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, inputs);
        for (let i = 0; i < count; i++) pass.dispatchWorkgroups(Math.ceil(output.length / (7 * 64)));
        pass.end();
        if (querySet) {
          encoder.resolveQuerySet(querySet, 0, 2, resolve, 0);
          encoder.copyBufferToBuffer(resolve, 0, staging, 0, 16);
        }
        queue.submit([encoder.finish()]);
      },
      async gpuTime(count) {
        if (!timer) return null;
        const querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
        const resolve = device.createBuffer({
          size: 16,
          usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
        });
        this.dispatch(count, querySet, resolve);
        await staging.mapAsync(GPUMapMode.READ, 0, 16);
        const [start, end] = new BigUint64Array(staging.getMappedRange(0, 16));
        staging.unmap();
        resolve.destroy();
        querySet.destroy();
        check();
        return end >= start ? Number(end - start) / (1e6 * count) : null;
      },
      async read(dest) {
        const encoder = device.createCommandEncoder();
        encoder.copyBufferToBuffer(mesh, 0, staging, 0, output.byteLength);
        queue.submit([encoder.finish()]);
        await staging.mapAsync(GPUMapMode.READ);
        dest.set(new Float32Array(staging.getMappedRange()));
        staging.unmap();
      },
      close() {
        texture.destroy();
        mesh.destroy();
        staging.destroy();
      },
    };
  }
  return { api: 'webgpu', info, contextMs, setup, close: () => device.destroy() };
}

// El segundo argumento permite inyectar una avería sin tocar navigator.
export async function select(gl, gpu) {
  try {
    return await webgpu(gpu);
  } catch (e) {
    return { ...gl, reason: e.message };
  }
}
