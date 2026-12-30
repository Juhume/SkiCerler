# Cotas de Cerler en JavaScript y Rust/WASM

Este ensayo mide el tiempo que tarda el navegador en convertir las tres cadenas de
`datos/niveles.json` en cotas `Float32`. Cada rejilla de 2049 × 2049 tiene 4.198.401
puntos. La referencia es `inflate` de `fuentes/codec.js` y la entrega al hilo
principal usa el manejador real de `fuentes/decoder.js`.

## Resultado y decisión

**Probar primero la descompresión nativa en el worker y conservar la transferencia
del resultado.** En Chrome 158 sobre un i7-13700H, esta ruta con JS redujo el
tiempo mediano de 392,92 a 201,67 ms para las tres capas. Añadir SIMD lo bajó a
147,72 ms y ganó las siete vueltas frente a la misma descompresión con JS.
Hubo **cero diferencias de bits** en los 12.595.203 puntos, con 152 comparaciones
completas de cada rejilla contando los calentamientos.

| Variante                                    | Local p50 (ms) | Worker p50 (ms) | Worker p95 (ms) |
| ------------------------------------------- | -------------: | --------------: | --------------: |
| Lector actual, transferencia                |         336,42 |          392,92 |          444,07 |
| Lector actual, copia                        |              — |          484,73 |          526,42 |
| fflate con destino reservado y JS           |         292,27 |          345,41 |          559,29 |
| fflate con destino reservado y Rust escalar |         280,97 |          314,65 |          370,62 |
| fflate con destino reservado y Rust SIMD    |         265,68 |          276,34 |          336,65 |
| Descompresión nativa y JS                   |         182,93 |          201,67 |          225,18 |
| Descompresión nativa y Rust escalar         |         169,96 |          177,82 |          210,23 |
| Descompresión nativa y Rust SIMD            |         140,88 |          147,72 |          186,75 |

La fase más costosa del lector actual es la descompresión. Las medianas de
las tres capas fueron 265,81 ms con fflate, 232,23 ms al reservar el destino y
97,56 ms con descompresión nativa. El cálculo aislado necesitó 44,84 ms en JS,
27,56 ms en Rust escalar y 7,87 ms en SIMD. La conversión de base64 llevó
10,05 ms. Copiar la entrada costó 2,96 ms y copiar la salida, 27,74 ms.

| Módulo  | Bytes | Bytes Brotli | HTTP local p50 (ms) | HTTP con Brotli p50 (ms) | Compilar p50 (ms) | Instanciar p50 (ms) |
| ------- | ----: | -----------: | ------------------: | -----------------------: | ----------------: | ------------------: |
| Escalar |   352 |          268 |               2,190 |                    1,395 |             0,125 |               0,065 |
| SIMD    |   651 |          454 |               1,185 |                    1,215 |             0,095 |               0,040 |

La memoria lineal de una instancia ocupa 25,06 MiB y hay que devolver otros
16,02 MiB por capa al consumidor. La siguiente prueba útil sería medir memoria
y latencia de carga en un móvil ARM antes de integrar SIMD. Conservaría el
lector actual como respaldo. Si se usan canales compartidos con la ruta
asíncrona, el worker debe serializar las peticiones que `Survey.upgrade` envía
en paralelo o dar a cada una su propio destino.

El alcance se limita a estas rejillas en Chrome de escritorio. Los tiempos
excluyen la descarga del terreno, el análisis del JSON y el renderizado. Las
descargas de módulos se hicieron por la interfaz local. La carga del equipo
puede variar entre muestras. Para valorar la jugabilidad hacen falta medidas
de fotogramas y respuesta a los controles en el dispositivo.

## Reproducción

Hace falta un entorno de desarrollo del proyecto con sus dependencias de npm,
Python 3.11 o posterior, Chrome o Chromium y Rust estable con rustup. En un
entorno virtual de Python, desde la raíz del proyecto, ejecutar

```sh
python -m pip install playwright==1.66.1 brotli==1.2.1
rustup target add wasm32-unknown-unknown
python pruebas/experimentos/relieve/medir.py --veces 7
```

`CERLER_BROWSER` permite seleccionar el ejecutable. El navegador debe admitir
`Uint8Array.fromBase64`, `DecompressionStream` y SIMD de WebAssembly. El servidor
de la prueba escucha únicamente en la interfaz local. El script compila con
`rustc` sin crates externos, empaqueta con esbuild, lanza Chrome sin GPU y
reemplaza `resultados.json` al terminar las comprobaciones. Los binarios y el
perfil temporal se eliminan al salir. El juego no importa este directorio.

El ensayo importa las fuentes locales, por lo que un cambio en el lector del
juego también cambiará la referencia de una nueva ejecución. Los prefijos
SHA-256 de esta medición fueron `5ddc979580508531` para `fuentes/codec.js` y
`4e2ac85f9dfb3c86` para `fuentes/decoder.js`. El JSON conserva las versiones,
las huellas de los datos y módulos y las series completas de los agregados.

## Qué se cronometra

- **Cálculo sostenido.** Una llamada por rejilla completa. Cada muestra es la
  media de cinco ejecuciones consecutivas con entrada y salida ya reservadas.
  Los bytes bajos y altos están en dos canales contiguos. El acumulador vertical
  se reinicia en cada rejilla. Las tres escalas son potencias de dos, de modo que
  los tres cálculos aislados pueden multiplicar por el inverso exacto. La versión
  SIMD suma ocho deltas ZigZag por bloque y resuelve por separado la última
  columna de cada fila.
- **Fases.** Se miden por separado base64, zlib con fflate, zlib con fflate y
  destino reservado, `DecompressionStream('deflate')`, la copia de entrada de
  8.396.802 bytes y la de salida de 16.793.604 bytes. Las dos rutas optimizadas
  escriben directamente en los canales, incluso en memoria WASM. La copia de
  entrada es un control de coste. La copia de salida sí se incluye en los
  totales de WASM para devolver un búfer independiente y transferible.
- **Totales.** Se parte del texto base64 ya disponible y se termina con el
  `Float32Array` listo para el consumidor. Se mide tanto la ejecución local
  como el viaje completo por un worker ya creado, con un mensaje en vuelo.
  `actual` usa el lector del juego y transfiere el resultado. `actualCopia`
  clona el mismo resultado. `postMessage` registra el tiempo síncrono de envío
  desde el hilo principal, que ya forma parte del viaje completo.
- **Arranque.** La descarga HTTP de cada módulo usa `no-store`, con y sin
  Brotli. Se verifica el contenido descomprimido y se miden por separado
  `WebAssembly.compile` y la instanciación. Se conserva la primera medición
  porque las siguientes pueden beneficiarse de la caché del motor. El arranque
  del worker de pruebas incluye ambas instancias y queda fuera de los totales.

En las pruebas de cálculo, fases y totales, las variantes rotan de orden en
cada vuelta. Tras un calentamiento descartado, se guardan siete muestras por
variante. Para los agregados se suman los tiempos
de las tres capas de la misma vuelta y se calcula la mediana de esas sumas.
El p95 por rango más próximo equivale al máximo con siete muestras. Los totales
se miden directamente y no se deducen de sumar las fases aisladas. La igualdad
se comprueba fuera del cronómetro mediante las palabras de 32 bits de cada
cota, incluida la última columna. También se comprueban los bytes de las fases
intermedias. Cualquier diferencia interrumpe el ensayo.
