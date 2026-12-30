# Dibujo de Labert con WebGL 2 y WebGPU

Prueba independiente de rasterización de una cámara real de Cerler. **La verificación disponible es por software.** SwiftShader permitió comprobar la imagen y las dos API en Chrome. Queda pendiente medir en una GPU física. La prueba de [cómputo](../gpu/README.md) evalúa otro trabajo, la creación de malla.

## Qué se dibuja

[escena.js](escena.js) prepara una vez la pista Labert a 968 m de la salida, con `SkiRun` a 70 km/h y `Rig` en primera persona. Usa las alturas del relieve ligero, la nieve preparada de la pista y el perfil de 16 celdas y alcance 96. `Ground` selecciona los bloques y `TerrainBatches` suministra los índices y atributos visibles. `Forest.instances` aporta posiciones, alturas, anchuras y especies. Se representan con una silueta por árbol en un radio de 565 m y la mitad superior del atlas `coniferas.webp`.

| Componente | Dato compartido |
| --- | ---: |
| Destino por API | 960 × 540 píxeles |
| Páginas de terreno / bosque | 3 / 1 |
| Bloques de relieve / árboles | 456 / 3779 |
| Vértices / triángulos | 146 900 / 241 030 |
| Posiciones y atributos | 4 113 200 B |
| Índices de 16 bits | 1 446 180 B |
| Textura y uniformes | 4 194 304 B + 80 B |
| Subida por API | 9 753 764 B |
| Lectura de comprobación por API | 2 073 600 B |

Los dos [renderizadores](apis.js) reciben los mismos arreglos de JS y la misma matriz relativa al ojo. [GLSL y WGSL](material.js) aplican el ajuste de altura de las aristas, luz direccional sobre la nieve, niebla por distancia y recorte alfa de las coníferas. Ambos envían cuatro llamadas indexadas con la misma orientación de caras, sin descarte por cara, mezcla ni MSAA. Color RGBA8 lineal y profundidad flotante de 32 bits con comparación estricta de menor. WebGPU adapta el intervalo de profundidad de la matriz de Three a [0, 1]. Se invierte el orden de filas de la lectura de WebGL 2.

## Equivalencia

[Resultados de SwiftShader](equivalencia.json) en dos procesos independientes de Chrome 158. Cada API reprodujo su propio PNG byte a byte. Entre las dos API coincidieron exactamente 518 314 de 518 400 píxeles RGB. La media del error absoluto fue de 0,000346 niveles por canal en escala de 0 a 255, con máximo 142. Cuatro píxeles superaron tres niveles en algún canal. En una posición difirió la cobertura de copa y terreno. Los dos cielos ocuparon 99 425 píxeles.

[ensayo.js](ensayo.js) compara todos los píxeles antes de codificar. El alfa del destino identifica cielo, terreno y árbol. El PNG se guarda opaco. La prueba exige al menos un 5 % de terreno y un 0,1 % de copas, error medio de hasta 0,5 niveles, como máximo un 0,5 % de píxeles con error mayor que 3 y un 0,3 % de cambios de cobertura. Los límites admiten diferencias de precisión en profundidad, interpolación y bordes de la textura. Se conservan las capturas aunque la comparación falle.

## Repetición

Desde la raíz con las dependencias de npm instaladas, Python 3.11 o posterior, Playwright y Chrome local. El programa empaqueta la escena en memoria con esbuild. Playwright proporciona un documento local sin iniciar servidor ni escribir en `dist`. En el modo predeterminado se fuerzan y comprueban ambos adaptadores de software. La salida contiene `webgl2.png`, `webgpu.png` y `resultados.json`, con las huellas SHA-256 de los PNG.

```sh
python3 pruebas/experimentos/raster/medir.py --salida /tmp/cerler-raster-software
```

El modo de hardware requiere NVIDIA PRIME y Vulkan en Linux. Rechaza adaptadores de respaldo y exige NVIDIA en ambas API. Los indicadores y el entorno se aplican al proceso temporal de Chrome. El comando siguiente se reserva para un ensayo con alimentación y recursos disponibles.

```sh
python3 pruebas/experimentos/raster/medir.py --nvidia --rondas 6 --lote 24 --salida /tmp/cerler-raster-nvidia
```

- `firstMs` recoge una observación de contexto o dispositivo, programa y destinos, subida, primer dibujo y lectura. El arranque sigue el orden WebGL 2 y WebGPU. Los controladores pueden diferir trabajo de compilación hasta el primer dibujo.
- Tras validar las imágenes se calientan ocho dibujos por API. `roundsMs` alterna qué API empieza cada ronda. Cada lote reutiliza los datos residentes y envía dibujos completos, con borrado de color y profundidad, sin lecturas de imagen. `submit` mide el envío desde JS y `total` incluye una espera al final del lote. Son milisegundos por dibujo. Las rutas de envío y sincronización propias de cada API forman parte de esta medida.
- `gpu` usa un lote independiente con consultas disjuntas de WebGL 2 o marcas de tiempo de WebGPU. Si falta una consulta válida se deja la mediana de ese reloj en `null`. `medianMs` resume las rondas del mismo proceso. La lectura y la codificación de las capturas están fuera del coste sostenido.

## Alcance

La cámara es fija. El coste de generar la malla, mover al jugador y actualizar visibilidad queda fuera del bucle. La escena usa un material reducido, un cielo plano y siluetas expandidas una vez en JS. Omite las ramas volumétricas, sombras, texturas completas del terreno, profundidad logarítmica, otros objetos, posproceso y presentación. Los resultados no estiman los FPS del juego ni el rendimiento de un móvil. Mantendría WebGL 2 mientras falte una comparación de la escena completa, incluida la adaptación de materiales y pases de Three, la gestión de pérdida del dispositivo y la ruta para equipos sin WebGPU.
