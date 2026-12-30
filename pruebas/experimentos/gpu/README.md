# Malla de Cerler en WebGPU y WebGL 2

**Mantener el renderizador actual.** WebGPU gana al repetir el cálculo con los datos en la GPU. Al leer el resultado y reenviarlo al contexto WebGL 2 del juego, las cuatro medianas superan las de la CPU y las de WebGL 2 directo. La prueba es independiente del juego.

## Qué se midió

[Ground.create](../../../fuentes/relieve.js) da la referencia y el anillo de alturas de [una tesela real](../../../terreno/-1_1.js) de 0,5 m. [Los dos programas](malla.js) leen la misma textura R32F. WebGL 2 usa *transform feedback* sin rasterizar y WebGPU usa cómputo WGSL. Se comparan todos los valores de posición, pendientes, corrección al triángulo padre y paso de [cada vértice](../../../fuentes/vert.glsl). El error absoluto máximo fue cero, también al cambiar de zona. Las cotas mínima y máxima se siguen calculando en CPU y se verifican por bloque.

Medianas en milisegundos por lote de [ocho procesos de Chrome](resultados.json) sin interfaz sobre una RTX 4060 Laptop. Las dos primeras columnas de tiempo repiten 128 veces el cálculo por envío sin lecturas. Las tres últimas miden una actualización desde la tesela hasta un búfer WebGL 2, con sincronización y sin dibujar.

| Celdas por lado × bloques | Vértices | GL residente | WebGPU residente | CPU → GL | GL directo | WebGPU → CPU → GL |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 64 × 1 | 4.225 | 0,074 | 0,025 | 1,50 | 1,10 | 4,83 |
| 64 × 15 | 63.375 | 0,325 | 0,045 | 3,86 | 2,04 | 7,69 |
| 32 × 60 | 65.340 | 0,324 | 0,036 | 3,48 | 2,42 | 6,79 |
| 16 × 226 | 65.314 | 0,330 | 0,048 | 6,01 | 6,46 | 6,82 |

Para 64 × 15, el reloj de la GPU en una serie aparte dio 0,151 ms en WebGL 2 y 0,021 ms en WebGPU. Solo la lectura de 1.774.500 bytes de WebGPU tardó 3,42 ms. Con [ANGLE sobre Vulkan](resultados-angle-vulkan.json) en vez de OpenGL, el recorrido híbrido tardó 5,72 ms y el directo 3,62 ms. El juego conserva [los bloques ya visibles](../../../fuentes/lotes.js) y actualiza huecos. El ensayo usa páginas completas o un bloque interior, sin nieve acondicionada, cambios de tesela, dibujo ni simulación. Hubo otra prueba concurrente en la GPU integrada. Los tiempos dependen del equipo y de la sincronización. No permiten estimar FPS ni rendimiento móvil.

## Repetición

Desde este directorio, con las dependencias de npm del proyecto, Python 3.11 o posterior, Playwright 1.66.1 y Chrome local. Las opciones de NVIDIA PRIME y Vulkan son para este portátil Linux. Solo se aplican al proceso temporal. En otros equipos se puede empezar con `python3 medir.py --sonda`.

```sh
python3 medir.py --nvidia --vulkan --salida resultados.json
python3 medir.py --nvidia --vulkan --angle-vulkan --salida resultados-angle-vulkan.json
python3 medir.py --nvidia --veces 4 --salida resultados-sin-vulkan.json
node comprobar.mjs
```

[El ensayo](ensayo.js) alterna el orden de las API. Cada tiempo del JSON contiene mínimo, mediana y máximo. Se separan contexto y dispositivo, creación del programa, primer uso, preparación de alturas y cotas, subida, barrera vacía, cálculo, lectura y transferencia final. `submit` mide el envío desde JS y `total` incluye la espera de la cola o la valla. `gpuResident` usa consultas de tiempo opcionales. Las comprobaciones de salida quedan fuera de los tiempos. [Sin Vulkan](resultados-sin-vulkan.json) Chrome no ofreció adaptador. También se ensayan API ausente, adaptador nulo, adaptador de respaldo y rechazo de `requestDevice`. Cada caso ejecuta WebGL 2 real y verifica 2.023 valores.

## Coste de migrar

`comprobar.mjs` verifica que la biblioteca de nodos de Three r188 convierte un material básico y devuelve `null` para `ShaderMaterial`. Hay 16 puntos de creación de esos materiales, siete ficheros GLSL y nueve puntos de creación de `WebGLRenderTarget`. Mantener la malla en WebGPU exigiría adaptar terreno, cielo, objetos y sombras, además de volver a validar profundidad y MSAA en [contacto](../../../fuentes/contacto.js), exposición e historial temporal en [óptica](../../../fuentes/optica.js), pérdida del dispositivo y las vías WebGL 2 y WebAssembly. El ahorro aislado no justifica ese trabajo.
