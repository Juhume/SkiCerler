// Estos mapas tienen una sola fuente y una sola configuración por imagen.
// Variar el ángulo de filtrado no modifica los texeles ni los mipmaps.
export class SurfaceFilter {
  constructor(gpu, snow, rock) {
    this.gpu = gpu;
    this.maps = [snow, rock];
    this.full = snow.anisotropy;
    this.current = this.full;
  }
  apply(quick, balanced = false) {
    const level = quick ? 1 : balanced ? Math.min(this.full, 4) : this.full;
    if (level === this.current || this.full <= 1) return;
    this.current = level;
    const gpu = this.gpu;
    const ext = gpu.extensions.get('EXT_texture_filter_anisotropic');
    const gl = gpu.getContext();
    for (const texture of this.maps) {
      // La propiedad pública también se usa tras restaurar el contexto.
      texture.anisotropy = level;
      const handle = gpu.properties?.get?.(texture)?.__webglTexture;
      if (!handle || !ext || !gpu.state?.activeTexture || !gpu.state?.bindTexture) {
        // Primera subida o renderizador que no expone el recurso de WebGL.
        texture.needsUpdate = true;
        continue;
      }
      // Pasar por el estado de Three conserva la coherencia de las unidades
      // de textura entre el suelo, el material del equipo y la fotografía.
      gpu.state.activeTexture(gl.TEXTURE0);
      gpu.state.bindTexture(gl.TEXTURE_2D, handle, gl.TEXTURE0);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, level);
    }
  }
}
