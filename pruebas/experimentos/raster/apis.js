import { width, height, atlasWidth, atlasHeight } from './escena.js';
import { sky, vertex, fragment, wgsl } from './material.js';

function yieldTask() {
  const ch = new MessageChannel();
  return new Promise((resolve) => {
    ch.port1.onmessage = () => {
      ch.port1.close();
      ch.port2.close();
      resolve();
    };
    ch.port2.postMessage(null);
  });
}

export function webgl(hardware) {
  const gl = document.createElement('canvas').getContext('webgl2', { antialias: false });
  if (!gl) throw Error('Sin contexto WebGL 2');
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  if (!(hardware ? /NVIDIA/i : /swiftshader/i).test(renderer)) throw Error('Adaptador WebGL 2 inesperado');
  const timer = hardware && gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pages = [];
  let program;
  function buffer(kind, data) {
    const buf = gl.createBuffer();
    gl.bindBuffer(kind, buf);
    gl.bufferData(kind, data, gl.STATIC_DRAW);
    return buf;
  }
  function check() {
    const err = gl.getError();
    if (err || gl.isContextLost()) throw Error('Error WebGL 2 ' + err);
  }
  async function wait() {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let state;
    do {
      await yieldTask();
      state = gl.clientWaitSync(sync, 0, 0);
      if (state === gl.WAIT_FAILED) throw Error('Falló la valla WebGL 2');
    } while (state === gl.TIMEOUT_EXPIRED);
    gl.deleteSync(sync);
  }
  function draw(query) {
    if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const { vao, count } of pages) {
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    }
    if (query) gl.endQuery(timer.TIME_ELAPSED_EXT);
    gl.flush();
  }

  return {
    api: 'webgl2',
    info: { renderer, timer: !!timer },
    wait,
    check,
    draw,
    setup() {
      program = gl.createProgram();
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, 'View'), 0);
      gl.uniform1i(gl.getUniformLocation(program, 'atlas'), 0);
      gl.disable(gl.DITHER);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.clearColor(...sky);
      gl.viewport(0, 0, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      for (const [attachment, format] of [
        [gl.COLOR_ATTACHMENT0, gl.RGBA8],
        [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT32F],
      ]) {
        const target = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, target);
        gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, target);
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Destino WebGL incompleto');
    },
    upload(scene) {
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer(gl.UNIFORM_BUFFER, scene.uniforms));
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        atlasWidth,
        atlasHeight,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        scene.texture
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      for (const { vertices, indices } of scene.pages) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        buffer(gl.ARRAY_BUFFER, vertices);
        buffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
        gl.enableVertexAttribArray(0);
        gl.enableVertexAttribArray(1);
        pages.push({ vao, count: indices.length });
      }
    },
    read() {
      const out = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return out;
    },
    async gpuTime(n) {
      if (!timer) return null;
      const queries = Array.from({ length: n }, () => gl.createQuery());
      gl.getParameter(timer.GPU_DISJOINT_EXT);
      for (const q of queries) draw(q);
      await wait();
      while (!gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE)) {
        check();
        await yieldTask();
      }
      const elapsed = queries.reduce((a, q) => a + gl.getQueryParameter(q, gl.QUERY_RESULT), 0);
      for (const q of queries) gl.deleteQuery(q);
      return !elapsed || gl.getParameter(timer.GPU_DISJOINT_EXT) ? null : elapsed / (n * 1e6);
    },
  };
}

export async function webgpu(hardware) {
  const adapter = await navigator.gpu?.requestAdapter(
    hardware ? { powerPreference: 'high-performance' } : { forceFallbackAdapter: true }
  );
  if (!adapter) throw Error('Sin adaptador WebGPU');
  const { vendor, architecture, description, isFallbackAdapter } = adapter.info;
  const valid = hardware
    ? vendor === 'nvidia' && !isFallbackAdapter
    : isFallbackAdapter && architecture === 'swiftshader';
  if (!valid) throw Error('Adaptador WebGPU inesperado');
  const timer = hardware && adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: timer ? ['timestamp-query'] : [] });
  const queue = device.queue;
  const pages = [];
  let error, pipeline, inputs, color, depth;
  device.onuncapturederror = (e) => {
    error = e.error;
  };
  device.lost.then((e) => {
    error = Error(e.message || 'Pérdida de dispositivo WebGPU');
  });
  const createBuffer = (size, usage) => device.createBuffer({ size, usage });
  function uploadBuffer(data, usage) {
    const buf = createBuffer(data.byteLength, usage | GPUBufferUsage.COPY_DST);
    queue.writeBuffer(buf, 0, data);
    return buf;
  }

  function draw(querySet, offset) {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: color.view, loadOp: 'clear', clearValue: sky, storeOp: 'store' }],
      depthStencilAttachment: {
        view: depth,
        depthLoadOp: 'clear',
        depthClearValue: 1,
        depthStoreOp: 'store',
      },
      timestampWrites: querySet
        ? { querySet, beginningOfPassWriteIndex: offset, endOfPassWriteIndex: offset + 1 }
        : undefined,
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, inputs);
    for (const { v, i, count } of pages) {
      pass.setVertexBuffer(0, v);
      pass.setIndexBuffer(i, 'uint16');
      pass.drawIndexed(count);
    }
    pass.end();
    queue.submit([encoder.finish()]);
  }
  return {
    api: 'webgpu',
    info: { vendor, architecture, description, isFallbackAdapter, timer },
    draw,
    wait: () => queue.onSubmittedWorkDone(),
    check() {
      if (error) throw error;
    },
    async setup() {
      const module = device.createShaderModule({ code: wgsl });
      pipeline = await device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: {
          module,
          entryPoint: 'vertex',
          buffers: [
            {
              arrayStride: 28,
              attributes: [
                { shaderLocation: 0, format: 'float32x3', offset: 0 },
                { shaderLocation: 1, format: 'float32x4', offset: 12 },
              ],
            },
          ],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
        fragment: { module, entryPoint: 'fragment', targets: [{ format: 'rgba8unorm' }] },
      });
      const tex = device.createTexture({
        size: [width, height],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      color = { tex, view: tex.createView() };
      depth = device
        .createTexture({
          size: [width, height],
          format: 'depth32float',
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        })
        .createView();
    },
    upload(scene) {
      const texture = device.createTexture({
        size: [atlasWidth, atlasHeight],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      queue.writeTexture({ texture }, scene.texture, { bytesPerRow: atlasWidth * 4 }, [
        atlasWidth,
        atlasHeight,
      ]);
      const uniform = uploadBuffer(scene.uniforms, GPUBufferUsage.UNIFORM);
      inputs = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          { binding: 1, resource: texture.createView() },
        ],
      });
      for (const { vertices, indices } of scene.pages) {
        const v = uploadBuffer(vertices, GPUBufferUsage.VERTEX);
        const i = uploadBuffer(indices, GPUBufferUsage.INDEX);
        pages.push({ v, i, count: indices.length });
      }
    },
    async read() {
      const out = createBuffer(width * height * 4, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture: color.tex }, { buffer: out, bytesPerRow: width * 4 }, [
        width,
        height,
      ]);
      queue.submit([encoder.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const pixels = new Uint8Array(out.getMappedRange()).slice();
      out.unmap();
      out.destroy();
      return pixels;
    },
    async gpuTime(n) {
      if (!timer) return null;
      const querySet = device.createQuerySet({ type: 'timestamp', count: n * 2 });
      const result = createBuffer(n * 16, GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC);
      const stage = createBuffer(n * 16, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
      for (let j = 0; j < n; j++) draw(querySet, 2 * j);
      const encoder = device.createCommandEncoder();
      encoder.resolveQuerySet(querySet, 0, n * 2, result, 0);
      encoder.copyBufferToBuffer(result, 0, stage, 0, n * 16);
      queue.submit([encoder.finish()]);
      await stage.mapAsync(GPUMapMode.READ);
      const ticks = new BigUint64Array(stage.getMappedRange());
      let elapsed = 0;
      for (let j = 0; j < ticks.length; j += 2) elapsed += Number(ticks[j + 1] - ticks[j]);
      stage.unmap();
      result.destroy();
      stage.destroy();
      querySet.destroy();
      return elapsed > 0 ? elapsed / (n * 1e6) : null;
    },
  };
}
