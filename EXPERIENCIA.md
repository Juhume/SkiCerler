# Cerler · Experiencia de esquí

**Revisión local del 29 de diciembre de 2026.** La prioridad que más cambia la experiencia es poder escoger una ladera, abandonarla, reencontrar una pista y subir de nuevo. El primer recorrido propuesto enlaza Gallinero, Colladeta, Cota 2000, Robellons, Les Pllanes y El Molino. [Cómo jugar](LEEME.md#montaña-libre) · [Qué cubre el modelo](AVANCE.md) · [Decisiones y alternativas](DECISIONES.md#montaña-libre-y-portada).

## Prueba de juego

| En el juego | Qué observar |
|---|---|
| Abre [el juego](https://skicerler.vercel.app/), cambia de pista y recorre el perfil. | La cresta tapa parte del rótulo y el marcador del perfil localiza la pendiente en el terreno. El primer toque interrumpe el vuelo y la salida está disponible enseguida. |
| Pulsa **B**, selecciona **Gallinero**, marca la ruta a El Molino y sal. | Los puntos amarillos orientan. El esquiador responde a tus mandos. Puedes consultar la huella o quitar la ruta sin cambiar de posición. |
| Alterna giros, sal de la franja pisada y vuelve. | Los cantos, el apoyo exterior y la resistencia responden a la nieve. Los virajes enlazados dan un objetivo para el siguiente tramo. |
| Elige **Ampriu** en el mapa y frena en la explanada. | Puedes elegir dos telesillas, cambiar de cámara y acelerar la subida. Cancelar permite volver al sitio de embarque. |
| En contrarreloj, baja Marmotas y cambia de cámara con **C**. | Deben conservarse la postura del cuerpo en la sombra, los bastones y los esquís. La vista en primera persona mantiene las manos estabilizadas. |
| Falla una puerta en Ampriu y elige **Practicar**. Después intenta una carrera limpia. | El entrenamiento reproduce el estado de entrada. Una carrera completa sin penalizaciones puede dejar un nuevo parcial aunque el total sea peor. |

## Qué se corrigió

**La sombra del esquiador.** En `cbbe66c` la primera persona pintaba una silueta de trazos. Ahora [el modelo articulado](fuentes/articulacion.js) sirve a la cámara de seguimiento, la primera persona y la foto. La validación WebGL coincidió píxel a píxel al comparar sombras de las dos cámaras con la misma resolución en 20 combinaciones de postura y luz. En 42 imágenes consecutivas se comprobó una pasada de sombra y otra de color, con 804 vértices deformables de 11.061. [La prueba de articulación](pruebas/articulacion.mjs) compara también las máscaras de CPU de JavaScript y WebAssembly.

**La sensación de ir guiado.** En un ensayo de 350 ms a 72 km/h, una entrada suave hacia un lado producía un cambio de rumbo de −2,35° por la corrección opuesta. Con el ajuste produjo +2,38°. Al soltar, la asistencia recupera el control progresivamente. [Prueba de autonomía](pruebas/autonomia.mjs). En Cogulla, con las entradas del ensayo, a los cinco segundos se registraron 95,9 km/h en manual y 83,1 km/h con guía. La ayuda también frena. La [física y el velocímetro](DISENO.md#qué-mide-el-velocímetro) se evalúan por separado.

**Los mandos.** El juego detecta qué mando se está usando y pausa al perderlo. En táctil se puede pasar de una flecha a otra sin levantar el dedo. Un toque cancelado deja de provocar un salto. Las opciones de ayuda se leen en la portada, se explica el impulso al quedarse parado y consultar otra categoría en Mis marcas conserva los ajustes de bajada. [Pruebas de entrada](pruebas/mandos.mjs) y [recorrido de aprendizaje](pruebas/inicio_web.py).

**Repetir con un objetivo.** Hay tres parciales por cada una de las 24 combinaciones de pista, nieve y asistencia. Se guarda la mejor bajada completa y se conserva la mejor duración de cada tramo válido. El siguiente objetivo propone igualar un tramo, recuperar hasta medio segundo o practicar una puerta. Los intentos de práctica, rescates y penalizaciones quedan fuera de las mejores secciones. [Pruebas de parciales](pruebas/parciales.mjs).

## Qué se ha comprobado

- **Portada.** Se comprobaron los cinco modos, las cuatro pistas, el perfil, los extremos de pista, las entradas por teclado y táctil y la preferencia de movimiento reducido. La revisión de la composición incluyó 1.268 comprobaciones de geometría. [Prueba visual](pruebas/portada_visual.py).
- **Montaña libre.** Se contrastaron 96.000 cotas, 6.720 apoyos, 1.472 bordes con el relieve general y 58.800 vértices. La prueba incluye quince salidas, nueve embarques y entradas a diferentes frecuencias, de 20 a 144 Hz. [Ensayo del terreno y los mandos](pruebas/montana.mjs).
- **Valle.** La prueba de Gallinero a El Molino alcanzó los cinco pasos sin rescates con las tres nieves. El piloto emitió órdenes de giro, impulso y frenada con tráfico y colisiones. [Resultados y diferencias con el recorrido de la estación](AVANCE.md#4--cuánto-mide-la-ruta-al-valle).
- **Jornada y Travesía.** Se comprobaron 41 itinerarios con tráfico en cada una de las tres nieves, 37 cambios de ramal por modo y 35 desvíos por trazada. El barrido de cámaras verificó 107.122 encuadres por orientación, a 1.536 × 960 y 390 × 844.
- **Navegadores.** Chromium, Firefox y WebKit completaron el flujo de mapa, nieve suelta, pausa, foto, serie de virajes, dos opciones de remonte y vuelta a la pista original. Chromium también recuperó una descarga interrumpida con el Worker desactivado y el almacenamiento bloqueado. Las pruebas táctiles se hicieron mediante emulación en el portátil.
- **Memoria y red.** El juego abre la portada sin la capa de nieve de la estación. La matriz de alturas ocupa 30,47 MiB y se comparte mientras se prepara la primera salida. Se corrigió una referencia que retenía la matriz al volver al inicio. En dos vueltas con recogida de memoria forzada, las referencias débiles se liberaron tanto en WebGL como en CPU. El navegador decide cuándo se produce la liberación real.

## Trabajo de cálculo

En la comparación de señalización con 400 vistas, las pruebas de distancia bajaron de 302.400 a 70.679 y las consultas de cota de 30.612 a 755. En 800 vistas de sillas lejanas se pasó de 118.128 búsquedas de lote a 2.291. La revisión de equivalencia de estos cambios mantuvo las posiciones en 2.400 vistas y 2.074.523 transformaciones. [Verificación de las instalaciones](pruebas/instalaciones.mjs).

Para la nieve se reutilizan las muestras contiguas de las teselas interiores. Para el tráfico se calcula primero qué recorridos pueden estar a menos de 450 m. Las pruebas aisladas comprobaron la igualdad de las cotas y las posiciones antes de comparar el tiempo. En el mapa se prepara la salida elegida, sin crear una partida. En una prueba de entrada rápida en Gallinero quedaron 13 bloques por generar al iniciar la escena frente a 477 al preparar otra pista.

Los recuentos anteriores miden trabajo evitado. La cadencia depende también de la GPU, del navegador y del perfil de energía.

## Fluidez en el portátil

Las mediciones proceden de Chrome 158.0.8127.107 con Playwright, WebGL 2 y una GeForce RTX 4060 Laptop GPU en Linux. La ventana de prueba es de 2.560 × 1.600 píxeles, con escala de pantalla 1, nieve pisada y calidad Auto. El navegador automatizado suministró unos 60 pulsos por segundo. Se midieron los cuadros enviados durante el movimiento, dejando la cuenta atrás en su propio registro. El percentil 95 indica el tiempo que no se supera en el 95 % de los intervalos.

| Prueba | Duración en movimiento | Imágenes | FPS medios | P95 | Intervalos de más de 25 ms |
|---|---:|---:|---:|---:|---:|
| Cogulla completa · 14 puertas | 75,76 s | 4.547 | 60,00 | 16,7 ms | 0 |
| Labert completa · 13 puertas | 100,36 s | 6.023 | 60,00 | 16,7 ms | 0 |
| Gallinero · antes de preparar la salida | 39,98 s | 2.397 | 59,93 | 16,8 ms | 3 |
| Gallinero · salida preparada y GPU compartida | 40,00 s | 2.362 | 59,03 | 16,8 ms | 38 |
| Gallinero · repetición tras quedar libre la GPU | 40,00 s | 2.397 | 59,90 | 16,8 ms | 4 |
| Cogulla completa · repetición final | 75,95 s | 4.554 | 59,95 | 16,7 ms | 3 |
| Labert completa · limitación durante la bajada | 100,65 s | 5.608 | 55,71 | 16,8 ms | 183 |
| Labert completa · repetición final | 100,40 s | 6.022 | 59,97 | 16,8 ms | 3 |

Las tres primeras filas preceden al ajuste de la precarga del mapa y de la selección de calidad en parado. Las cinco siguientes comparten el código de la entrega. En el ensayo de Gallinero con carga simultánea la GPU llegó al 97 % de uso y la resolución bajó a 1.920 × 1.200 y 1.517 × 948 durante una parte del descenso. Las capturas de telemetría son observaciones de la carga total del equipo.

Las repeticiones finales de Cogulla y Labert conservaron la resolución de 2.560 × 1.600 y la calidad alta durante todo el descenso. El desfase máximo de la cifra de velocidad respecto a la velocidad de la postura dibujada fue de 0,5 km/h, dentro del redondeo del indicador. En otra pasada de Labert, en torno al metro 1.283, la CPU bajó a unos 400 MHz y la GPU a 210 MHz durante unos nueve segundos. Auto redujo la resolución y se registró un intervalo de 433,3 ms. El piloto terminó sin rescates. La última repetición se realizó sin esa caída de frecuencias.

En la repetición de Gallinero se dibujaron las 2.397 imágenes de la bajada en calidad alta a 2.560 × 1.600. La distancia fue de 587,75 m, con un máximo de tres esquiadores cercanos visibles. Los cuatro intervalos largos estuvieron entre 33,3 y 33,4 ms a 81, 98, 106 y 583 m. El mayor intervalo de la preparación previa fue de 183,3 ms. El navegador recorrió solo el comienzo de la ruta. Los 7,4 km completos se validaron por simulación física.

**Cuando el portátil estaba limitado.** En otra serie de Cogulla, con las frecuencias medianas en 400 MHz de CPU y 210 MHz de GPU, Auto acabó en 626 × 391 en calidad baja. El juego anterior dio 24,92 FPS y la revisión con sombra completa 23,40 FPS. Ambas pasadas tuvieron un percentil 95 de 50,1 ms. El registro del recorrido anterior terminó antes de un fallo posterior de la prueba al buscar las nuevas opciones del panel de marcas en el código antiguo. Una segunda prueba de poses fijas alternó ambas versiones en el bosque de Labert, a 903 × 564. La mediana de GPU pasó de 15,23 a 16,07 ms. Estos datos incluyen todos los cambios de la revisión. El salto a 60 FPS al recuperar las frecuencias depende del estado del portátil.

**Cómo repetirlo.** Tras `npm run build:web`, ejecuta los siguientes ensayos de uno en uno. El primero y el segundo usan controles simulados con guía en las contrarrelojes. El tercero usa un mando analógico simulado en el banco de pruebas, con la guía y la frenada automática desactivadas.

```sh
python pruebas/navegador.py --nvidia --pista cogulla --completa --pantalla 2560 1600 --calidad auto --frecuencias --medir /tmp/cerler-cogulla
python pruebas/navegador.py --nvidia --pista labert --completa --pantalla 2560 1600 --calidad auto --frecuencias --medir /tmp/cerler-labert
python pruebas/navegador.py --nvidia --montana --pantalla 2560 1600 --calidad auto --frecuencias --medir /tmp/cerler-gallinero
```

## Qué queda por probar con personas

1. **Primera salida.** Observar si un principiante localiza la configuración de ayuda y consigue impulsarse después de pararse en Ampriu.
2. **Recorrido libre.** Comprobar si alguien que conoce Cerler reconoce el desvío de Robellons sin leer las etiquetas, entiende la flecha de embarque y encuentra una silla sin abrir el menú principal.
3. **Ganas de repetir.** Registrar cuántas personas eligen voluntariamente repetir o practicar, si vuelven a pasar la puerta que fallaron y si mejoran el parcial. Entrevistarlas sobre los motivos.
4. **Fluidez y comodidad.** Repetir el recorrido largo en un teléfono físico y un portátil sin otras pruebas de GPU. Comprobar la respuesta al frenar, los giros rápidos, los saltos, la vibración y la comodidad de ambas cámaras tras varios minutos.
