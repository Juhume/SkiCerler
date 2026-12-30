# Travesía por Cerler

La vuelta sale del Gallinero, baja por Perdiz Blanca y enlaza las quince zonas del mapa. Pulsa **G** en la portada o abre `Travesia-Cerler.html`. La [guía de juego](LEEME.md#travesía) recoge los mandos. Para ver la luz rasante en la nieve, abre **L**, salta a Les Pllanes y elige primera persona con **C**.

## De la referencia a las pistas

La referencia de cámara y luz fue [Longway](https://github.com/handcraftedsoft/longway), versión [14fc78a](https://github.com/handcraftedsoft/longway/commit/14fc78a). Su [galería técnica](https://github.com/handcraftedsoft/longway/blob/main/REVIEW.md) permite estudiar los encuadres con luz y vegetación distintas. El [director](https://github.com/handcraftedsoft/longway/blob/main/src/director.js) relaciona cada toma con el avance por la carretera. El [procesado temporal](https://github.com/handcraftedsoft/longway/blob/main/src/temporal.js) y el [revelado](https://github.com/handcraftedsoft/longway/blob/main/src/develop.js) ayudan a mantener legible el paisaje en movimiento.

En Cerler hemos aplicado esos principios al motor local de Three.js y WebGL 2. La implementación, las cámaras y la banda sonora son propias de este proyecto. El terreno, las máscaras de luz, las texturas y los modelos proceden de Cerler y de las fuentes indicadas en los [créditos](LEEME.md#créditos).

## Cómo seguir una bajada

- `fuentes/itinerario.js` construye la vuelta desde las líneas de la estación. Sus 32,03 km suman 18,94 km de bajadas y los tramos útiles del cable entre embarque y desembarque. El desnivel es la suma de las doce bajadas, unos 3.488 m. La longitud exacta recorrida sobre los cantos depende de los virajes.
- El guía lee la pendiente y el ancho, se recoge en rectas y enlaza giros donde hay espacio. El mismo integrador de 120 Hz calcula la trayectoria, la velocidad y los contactos del esquí manual. Para saltar a un punto, `fuentes/travesia.js` simula la bajada desde su salida hasta esa distancia. Un segundo salto cancela el primero.
- `fuentes/realizacion.js` determina los cortes por metros recorridos. Al frenar, el plano se alarga. Se comprueba el espacio entre el objetivo y el cuerpo para elevar la cámara si la tapa la ladera. La primera persona usa la cabeza del esquiador y las cuatro vistas del remonte siguen el mismo vehículo sobre el cable.
- Hay cortes entre las llegadas y los embarques cercanos. Las remontadas resumidas conservan 33 segundos de cada subida. En continuo se observan también los vanos intermedios. El mapa de pistas y el forfait de Jornada siguen disponibles al salir.

## Qué introduce el motor gráfico

**Cielo y terreno.** En `fuentes/nubes.glsl`, cada rayo atraviesa una capa de vapor tridimensional. La densidad y la distancia al sol dan relieve a las nubes. Un campo de humedad compartido aproxima sus sombras sobre la nieve, las rocas y los árboles. La posición del sol y las máscaras de sombra de las montañas proceden de las horas solares existentes. La atmósfera y la nubosidad son simuladas.

**Detalle cercano.** `herramientas/canchales.py` busca zonas de exposición mineral en las coberturas y reserva espacio para las pistas e instalaciones. `fuentes/canchales.js` instancia fragmentos sobre esas zonas según la pendiente. Son piedras decorativas estimadas. Las colisiones y las cotas continúan dependiendo de la cartografía y de las superficies de esquí. Los surcos, las huellas y el brillo del hielo emplean coordenadas en metros. Las fibras de la ropa se calculan antes de articular cada prenda para que acompañen el movimiento.

**Objetivo.** `fuentes/optica.js`, `fuentes/temporal.glsl` y `fuentes/contacto.glsl` ajustan exposición y contraste y estiman el movimiento a partir de la profundidad y de la cámara anterior. En Alta de escritorio, el color del paisaje se estabiliza entre imágenes. Se descartan las muestras al cambiar de plano, hora o profundidad. El desenfoque se atenúa junto al esquiador y se desactiva con movimiento reducido. Las capturas WebGL de escritorio en calidad media o alta promedian cuatro proyecciones subpíxel antes de añadir los créditos. El modo CPU mantiene la vuelta y las cámaras con un sombreado más sencillo.

**Fluidez.** El objetivo de Automática es de 60 FPS en las bajadas guiadas, los remontes y el control manual. Los perfiles se eligen según el ritmo de dibujo y el refresco observado en portada. Al girar o frenar se conserva la frecuencia de simulación de 120 Hz. El indicador que se activa con **I** o en **Ajustes → Rendimiento** cuenta imágenes dibujadas por el juego. La pantalla o el compositor del navegador pueden mostrar menos.

En marcha se reutilizan los bloques de relieve y los objetos estáticos mientras la cámara se mantenga dentro de un margen comprobado. El viento y la cámara permiten reproyectar el vapor entre imágenes. En el perfil ligero se suavizan los bordes al final y se estima la cobertura de cables y bastones finos. Se mantienen los apoyos, la flexión de los esquís, las huellas y la sombra en movimiento. Una foto vuelve a calcular el encuadre completo.

## Reproducir y comprobar

Tras `npm ci` y `npm run build`, abre `index.html#travesia` o el archivo autónomo. Los datos procesados se incluyen en el repositorio. Sólo hace falta ejecutar `python herramientas/canchales.py` si cambian las coberturas, las pistas o los edificios.

- `npm test` comprueba la simulación habitual y una muestra de los encuadres de Travesía.
- `npm run test:travesia` recorre las doce bajadas sobre tres nieves con tráfico y los nueve remontes en dos proporciones de pantalla. Comprueba el encuadre y los obstáculos a 24 muestras por segundo. Es una prueba geométrica, independiente de la frecuencia de dibujo.
- `python pruebas/travesia.py --nvidia --vuelta` comprueba WebGL 2 en Chromium con NVIDIA PRIME. Incluye la búsqueda, los mandos, la foto, el sonido, cada tramo y la conservación de una jornada previa.
- `python pruebas/travesia.py --archivo Cerler-ligero.html --movil --reducido` comprueba la edición autónoma con renderizado por CPU y emulación táctil. Ambas pruebas de navegador requieren Playwright.

Para medir la fluidez en vez de simular un recorrido, Playwright puede enviar teclas y gestos de verdad a Chromium. Cada orden deja un JSON con los tiempos de cada dibujo, la resolución interna, las recuperaciones en pista y el tiempo desde el evento hasta el paso de física y la entrega al navegador.

```sh
python pruebas/fluidez.py --salida pc.json
python pruebas/fluidez.py --movil --salida vertical.json
python pruebas/fluidez.py --movil --pantalla 844 390 --salida horizontal.json
```

Por defecto se miden 18 segundos de Perdiz Blanca, Cogulla, Les Pllanes y el telesilla de Basibé. El campo `prepareMs` indica cuánto tarda el salto al punto elegido, incluida la vista de entrada en WebGL. Después se miden los intervalos desde el primer dibujo en marcha. La media principal usa las marcas de refresco de los dibujos y cuenta los cambios de calidad durante la bajada. El campo `submitted` usa el reloj justo al terminar cada envío a WebGL. Ambas medidas se toman antes de la presentación en la pantalla física. El cálculo `after3_5s` parte del segundo 3,5 para identificar tirones de arranque. `--control guia` deja la bajada al asistente. `--nvidia` permite elegir NVIDIA PRIME en Linux. Para comparar, hay que mantener el equipo, la alimentación y el tamaño de pantalla. La emulación comprueba los eventos y el diseño de móvil con la GPU del ordenador. En un teléfono real, activa **Ajustes → Rendimiento** y repite el tramo tras varios minutos de uso para detectar si el calor reduce la cadencia.

La música opcional **Aire de altura** está en `datos/altura.mp3`. La edición web la solicita al activarla. Las dos ediciones autónomas la incorporan directamente. El viento, las rodaduras y el contacto de los esquís con la nieve los sintetiza el propio juego.
