# Formatos de los activos de Cerler

**Para las mallas conviene guardar las diferencias de posiciones e índices y separar bytes bajos y altos antes de DEFLATE.** El paquete completo pasa de 1.680.272 a 935.925 bytes con el mismo código de pasajeros. Se ahorran 744.347 bytes (44,3 %) y se conservan los 643.944 índices en el mismo orden. Las 49 piezas retienen 1.901.634 bytes menos al devolver los índices en su propio búfer.

**Para las cinco texturas PBR móviles conviene mantener WebP.** El KTX2 más pequeño del ensayo reduce la memoria teórica de textura, pero requiere más descarga en frío y modifica los tres canales del material. A resolución completa, sólo ETC1S q128 ahorra descarga en frío y su PSNR es de 25,63 dB.

[Resultados y entorno de la medición](resultados.json) · [Medición principal](medir.mjs) · [Pruebas de mallas](mallas.mjs) · [GLB](glb.mjs) · [Texturas](texturas.mjs)

## Repetir el ensayo

Desde la raíz, con las dependencias habituales del proyecto y un directorio de recursos de `npm run build:web`. El ensayo usa Linux x64 y Node 24. Las herramientas de prueba se instalan en un directorio temporal independiente.

```sh
lab=$(mktemp -d)
npm install --prefix "$lab" --ignore-scripts --no-audit --no-fund --save-exact \
  meshoptimizer@1.3.0 draco3dgltf@1.5.9 basisu@1.16.3 texture2ddecoder-wasm@1.3.0

cpu=$(taskset -cp $$ | awk '{print $NF}' | cut -d, -f1 | cut -d- -f1)
nice -n 16 taskset -c "$cpu" node pruebas/experimentos/formatos/medir.mjs \
  "$lab" dist/recursos > "$lab/resultados.json"
cat "$lab/resultados.json"
```

El segundo argumento puede señalar a otra compilación. Se necesitan `modelos.bin`, los cinco WebP de materiales y sus cuatro previsualizaciones. El conjunto medido figura en `models.input` y `textures.*.inputs` con sus SHA-256. Si la web ya lleva diferencias, se verifica igualmente contra `datos/` y se reconstruye la referencia anterior con los JSON originales y el mismo código de pasajeros. Cambiar ese código puede cambiar el tamaño de todas las variantes. Se puede fijar la ruta absoluta de otro ejecutable mediante `BASISU`. El incluido en el paquete npm 1.16.3 se identifica como v1.15.

## Mallas

El catálogo procede de los JSON de sillas, terminales, accesos, cañones y pinos. Reúne 135.831 vértices, 214.648 triángulos y 2.713 ejes de rama. Las comparaciones conservan el código del `worker` de pasajeros, que en las variantes GLB viaja aparte y ocupa 98.684 bytes con DEFLATE.

| Variante                            | Datos (B) | En frío (B) | Búferes retenidos (B) | Mediana (ms) |
| ----------------------------------- | --------: | ----------: | --------------------: | -----------: |
| Paquete original                    | 1.680.272 |   1.680.272 |             8.698.726 |        85,77 |
| Diferencias de índices              | 1.078.740 |   1.078.740 |             8.698.726 |        50,54 |
| Diferencias de posiciones e índices |   994.101 |     994.101 |             8.698.726 |        65,98 |
| Diferencias con bytes separados     |   935.925 |     935.925 |             6.797.092 |        51,23 |
| GLB                                 | 2.111.801 |   2.126.120 |             6.797.092 |        64,30 |
| GLB con Meshopt EXT                 |   983.515 |   1.005.585 |             6.797.092 |        38,99 |
| GLB con Meshopt KHR                 |   966.222 |     988.292 |             6.797.092 |        38,18 |
| GLB con Draco secuencial            | 1.977.167 |   2.069.143 |             6.797.092 |       110,11 |

Con el decodificador ya inicializado, Meshopt KHR tardó unos 13 ms menos que las diferencias con bytes separados. Su coste en frío fue 52.367 bytes mayor. En este catálogo el filtro local evita añadir un cargador y un decodificador para obtener el mismo resultado final.

- Los dos filtros intermedios guardan diferencias con signo en palabras de 16 bits mediante ZigZag. El filtro final separa los dos bytes de cada palabra. Se mantiene la compresión por pieza, Base64 y el contenedor JSON comprimido. Se cronometra la expansión exterior con zlib de Node, la lectura JSON y la construcción de todas las piezas con el lector Base64 y fflate del juego. Para la referencia y el filtro final se usa directamente [Part](../../../fuentes/taller.js).
- Todos los GLB usan `KHR_mesh_quantization` con las posiciones en milímetros, normales enteras con signo, color, los dos bytes de `_MATERIAL` y los ejes de ramas en `extras`. Se mide la expansión DEFLATE de nivel 9, la carga con `GLTFLoader`, la adaptación a los mismos arrays y la lectura del `worker` de pasajeros. El adaptador de Draco ejecuta el WASM de Three en el mismo hilo. Se desactiva la deduplicación y se usa codificación secuencial. Meshopt usa `INDICES` porque la prueba con `TRIANGLES` cambió el primer índice de 73.753 triángulos.
- El ensayo compara los bytes enteros recuperados, los arrays finales de posiciones, color y material, las normales, cada índice, la corrección del tronco y los ejes contra los originales. Se rechazan índices fuera de rango. El validador de glTF indicó cero errores y avisos. También informó de extensiones sin soporte y objetos sin uso en los GLB comprimidos. La comprobación de su contenido depende de la lectura real y de la comparación posterior.
- Las columnas de descarga cuentan los archivos y, en frío, los decodificadores y cargadores adicionales. Se midieron los módulos aislados de Three con esbuild y gzip de nivel 9, dando por disponible el núcleo de Three. Meshopt suma 7.751 bytes de decodificador y 14.319 de cargador. Draco suma 75.062 y 16.914 respectivamente. El JSON distingue el GLB bruto, el comprimido, el tamaño sin caché de código y los bytes de los `ArrayBuffer` retenidos por las piezas. Se excluyen el código común del juego, el pequeño adaptador de cada variante, las cabeceras HTTP, los temporales y la memoria del WASM.

## Texturas

Se probaron la nieve original y las versiones móviles de roca, madera, corteza y muro. En la segunda serie se sustituyeron estas cuatro por las de resolución completa. La nieve es la misma en ambas. Cada fila representa un conjunto de cinco texturas y una sola descarga del código. Las dos series se leen por separado.

| Serie    | Formato y destino | Archivos (B) | En frío (B) | Con mipmaps (B) | Mediana (ms) |  PSNR (dB) |
| -------- | ----------------- | -----------: | ----------: | --------------: | -----------: | ---------: |
| Móvil    | WebP → RGBA8      |      370.086 |     370.086 |     ≈ 4.019.516 |        71,92 | Referencia |
| Móvil    | ETC1S q128 → ETC  |      172.000 |     474.480 |         502.560 |         6,02 |      25,29 |
| Móvil    | ETC1S q255 → ETC  |      317.268 |     619.748 |         502.560 |        11,76 |      27,57 |
| Móvil    | UASTC → ASTC      |      973.675 |   1.276.155 |       1.005.120 |        20,45 |      33,66 |
| Móvil    | UASTC → ETC       |      973.675 |   1.276.155 |         502.560 |        28,75 |      29,83 |
| Completa | WebP → RGBA8      |      810.246 |     810.246 |     ≈ 9.524.540 |       136,43 | Referencia |
| Completa | ETC1S q128 → ETC  |      364.411 |     666.891 |       1.190.688 |        12,27 |      25,63 |
| Completa | ETC1S q255 → ETC  |      674.932 |     977.412 |       1.190.688 |        25,13 |      27,33 |
| Completa | UASTC → ASTC      |    2.278.939 |   2.581.419 |       2.381.376 |        51,59 |      34,50 |
| Completa | UASTC → ETC       |    2.278.939 |   2.581.419 |       1.190.688 |        72,73 |      29,91 |

ETC1S q128 cuesta 104.394 bytes más en el arranque móvil. A resolución completa ahorra 143.355 bytes en frío, con 25,63 dB y cambios en normales y reflectancia. UASTC hacia ASTC conserva mejor los canales, con una descarga de más del triple de WebP en ambas series. Estos datos no justifican reemplazar el material actual si se quiere conservar el arte.

- [El empaquetador de materiales](../../../herramientas/materiales.mjs) guarda componentes de normal en R y G, y variación de reflectancia en B. Se partió del WebP servido por el juego, decodificado a PNG temporal sin pérdida adicional. Basis Universal generó mipmaps hasta 1 × 1 con filtro de caja en espacio lineal y un solo hilo. UASTC usa nivel 2 y Zstandard. El transcodificador de Three ocupa 584.862 bytes de JS y WASM, 262.678 con gzip. `KTX2Loader` añade 39.802 con gzip.
- Se midieron los bloques de **todos** los niveles producidos por el transcodificador. Se verifican dimensiones, ausencia de alfa, transferencia lineal y tamaño de cada nivel. ETC usa los bloques ETC1 RGB que el cargador elige para ETC2 sin alfa. En ASTC se usaron bloques 4 × 4. La columna de memoria WebP estima RGBA8 con todos los mipmaps, a cuatro bytes por texel. La memoria real del controlador y las copias de CPU pueden diferir.
- Para cuantificar la pérdida se descomprimieron los bloques del nivel superior en CPU, fuera del cronómetro. El PSNR RGB agrega todos los píxeles de los cinco mapas. El JSON incluye la raíz del error cuadrático medio por canal y por textura, sobre 255. Se mide el cambio adicional respecto al WebP actual. La métrica no acredita equivalencia visual del sombreado.
- El tiempo de WebP mide la decodificación con sharp y libwebp a RGBA del nivel superior. Para KTX2 mide el transcodificado de todos los niveles a bloques. Son tareas distintas. Quedan fuera la generación de mipmaps en GPU, las transferencias, la detección de extensiones, la inicialización de trabajadores y los costes de red.

## Alcance

Se usó un núcleo de CPU con prioridad baja, tres vueltas de calentamiento y quince muestras alternando el orden dentro de cada grupo. Las tablas dan medianas y el JSON añade el percentil 90. El tiempo de inicialización de cada decodificador se registró una sola vez por separado. Estas medidas de Node sirven para comparar este equipo y estos activos. No se usó la GPU ni se midieron fotogramas, consumo energético o tiempos de un teléfono. Tampoco se modificaron el terreno, las colisiones ni el modelo físico.
