# Ski Cerler · Dónde estamos respecto al plan original

**Revisión del 30 de diciembre de 2026.** Ya se puede recorrer la estación en el navegador y bajar sin interrupciones desde Gallinero hasta El Molino. La mayor incertidumbre está en la correspondencia entre la nieve del juego y las pistas de invierno. El siguiente paso que más aportaría sería contrastar una bajada completa con referencias de campo.

**Para probarlo en dos minutos**, abre [el mapa de Montaña libre](https://skicerler.vercel.app/#montana), elige **Gallinero → Marcar ruta a El Molino → Bajar al valle**. **B** muestra dónde has pasado. **C** cambia la cámara para comparar el cuerpo y su sombra. Si quieres probar enseguida el viaje de vuelta, elige **Ampriu** en el mapa y frena junto al embarque. Allí hay dos telesillas.

### Qué está disponible

- La [versión 1.8.0](VERSIONES.md#v180) reúne las mejoras de móvil, el nuevo esquiador, los visitantes y la representación de la nieve con el [plano desde el valle](https://skicerler.vercel.app/#montana). Conserva las cuatro contrarrelojes, Esquí libre por pista, Jornada y Exploración.
- El [informe de pendientes](https://skicerler.vercel.app/Pendientes-Cerler.html) abre tramos de 10 o 50 m en el juego. La revisión de los ejes mantiene [siete casos con incertidumbre](PISTAS.md). La panorámica redistribuye el relieve en el plano y la simulación mantiene la escala real.
- En [Travesía](https://skicerler.vercel.app/#travesia) puedes seguir doce bajadas y nueve subidas y tomar el control cuando quieras.
- La versión 1.6.0 añade [Montaña libre](https://skicerler.vercel.app/#montana), la ruta opcional al valle, la nueva portada, la sombra articulada en primera persona y las mejoras de control, marcas y rendimiento descritas en [Experiencia de esquí](EXPERIENCIA.md). Los enlaces relativos a archivos jugables se abren tras compilar o descomprimir el paquete.

## Las cinco fases

| Fase del plan de diciembre | Qué funciona hoy | Qué falta para darla por terminada |
|---|---|---|
| 1 · Cartografía de alta resolución | Recorte completo de 52 km² a 50 cm, cortado en teselas y contrastado con el original. Nube LiDAR en 20 km². | Medir los cambios de obra posteriores al vuelo y la superficie con nieve. |
| 2 · Una pista jugable | Cogulla y tres alternativas, 49 puertas, derrape, saltos, práctica y repetición. Se pueden completar con dirección manual. | Observar a principiantes y habituales sin explicarles la trazada. El prototipo técnico ya cumple el objetivo. |
| 3 · Nieve, físicas, telesilla y acabado | Tres tipos de nieve, seis pares personalizables, nueve telesillas utilizables, bosque, edificios, sonido, luz y sombra del cuerpo entero. | Contrastar frenadas y fotografías reales, y sostener la cadencia objetivo en los equipos de referencia. |
| 4 · Gallinero a Cerler 1.500 | Un descenso continuo de unos 7,4 km sobre el eje del juego. Se puede abandonar la ruta o volver a ella sin cambiar de modo. | Contrastar el enlace de Colladeta y el recorrido completo con la referencia de la estación. |
| 5 · Cerler, Ampriu y Castanesa | Se esquía por los tres sectores, con 75 descensos, 15 paradas, puntos libres y acceso a los nueve telesillas. | Confirmar los nombres dudosos, completar los accesos y contrastar todos los itinerarios y remontes. |

Las fases se solapan. Una pista clasificada en el mapa puede carecer de un itinerario en Jornada y una bajada jugable puede tener elementos situados de manera aproximada.

## 1 · Qué precisión tiene el relieve

El [contraste de los 75 descensos](PISTAS.md) compara las cotas del terreno con la malla de nieve y los esquís. Usa también dos hojas adicionales de retornos de suelo. En los 59.379 tramos de 50 m el error absoluto de inclinación es inferior a 0,15° en el 95 % de los casos frente al MDT tratado. Los cruces y el relieve del invierno requieren comprobación sobre el terreno.

El recorte procede de 15 hojas del [MDT de la tercera cobertura PNOA](https://pnoa.ign.es/pnoa-lidar/productos-a-descarga) de 2023, en ETRS89 / UTM 31N, EPSG:25831. Mide 8 × 6,5 km y tiene 16.000 × 13.000 celdas. La [comprobación de alturas](pruebas/comprobar_alturas.py) de los 208 millones de valores del recorte obtuvo 418 bordes coincidentes entre teselas, una diferencia media absoluta de 7,8 mm y un máximo de 15,625 mm respecto al GeoTIFF. Es el error de codificar las alturas para el juego. La exactitud del levantamiento sobre el terreno es una cuestión distinta.

El [contraste de los cuatro perfiles](pruebas/contraste_mdt.py) volvió a leer el GeoTIFF en los 4.468 puntos de los archivos CSV. La diferencia máxima de 0,785 mm mide la consistencia del muestreo y del redondeo de coordenadas. Las dos pruebas usan la misma fuente geográfica. Siguen haciendo falta referencias independientes para saber cuánto se desvía el modelo de la estación real.

La [nube de puntos inicial](datos/vuelo.json) suma 200.471.116 puntos en 20 hojas LAZ de 1 km². Cubre los cuatro circuitos y los ejes de los nueve telesillas. La [ortofoto y las coberturas](datos/origen_coberturas.json) ayudan a reconocer arbolado, agua y roca. El horizonte combina [16 recortes de MDT05](datos/origen_sierra.json) y Copernicus GLO-30.

En **Explorar** se carga localmente el detalle de 50 cm. En **Montaña libre** la capa de nieve preparada tiene paso de 1 m en 960 teselas. En los bordes se mezcla gradualmente con la malla base de 4 m. La edición autónoma ligera usa una base general de 16 m con recortes locales más finos. La escala vertical se mantiene. El relieve, el espesor de la nieve y el ancho esquiable requieren comprobaciones independientes.

## 2 y 3 · Del piloto al juego

El plan proponía empezar por Cogulla y volver a subir en su telesilla. El [perfil actual](datos/Tramos_3D.csv) mide 1.282,93 m en planta y 1.340,73 m sobre el relieve. Baja de 2.367,80 m a 1.995,51 m. En la ventana más inclinada de 50 m alcanza 22,3°. Las pequeñas diferencias con el primer cálculo, que redondeaba el desnivel a 373 m, proceden del muestreo y las cotas de los extremos.

El requisito de abrir un enlace llevó a elegir **Three.js y WebGL 2** con una alternativa de dibujo mediante WebAssembly. Se preparan los modelos en Blender y los datos en Python. La simulación avanza a **120 Hz** y calcula el apoyo de cada esquí. [El diseño y la física](DISENO.md) explican el efecto de los cantos, el viento, los saltos y la asistencia. La guía puede frenar en recta desde unos 79 km/h. En Montaña libre el jugador dirige y frena, incluso con una ruta marcada.

En Chrome con una RTX 4060 Laptop GPU, las pruebas anteriores a esta entrega dieron **59,95 FPS en Cogulla y 59,97 en Labert**, de salida a meta. Los primeros 40 segundos de Montaña libre en Gallinero con tráfico dieron 59,90 FPS. En los tres casos se mantuvo la calidad alta a 2.560 × 1.600. Otra pasada de Labert con las frecuencias del portátil limitadas durante la bajada dio 55,71 FPS. [Condiciones, intervalos y limitaciones](EXPERIENCIA.md#fluidez-en-el-portátil).

- **Medido o derivado del vuelo.** Se han estimado 89.064 copas con LiDAR y otras 42.844 con el modelo complementario. Hay 55 contornos de edificios, 36 con alturas derivadas. Se conservan 79 observaciones de apoyos y 676 muestras de cable en 72 vanos de ocho telesillas. [Datos del ajuste](datos/estructuras.json).
- **Interpretado para el juego.** Los 38 carteles, 3.133 balizas y 128 equipos de nieve usan posiciones propuestas. Hay 138 ejes con [márgenes variables](PISTAS.md) en función de las áreas cartografiadas, el arbolado y los taludes identificados. Sarrau es posterior al vuelo y requiere una revisión propia. El sonido de los esquís, el viento y la maquinaria se sintetiza. Las tres horas de sol y el cielo cubierto se basan en una fecha de referencia. [Detalle del paisaje y los remontes](DISENO.md#la-estación-vista-desde-los-esquís).

## 4 · Cuánto mide la ruta al valle

Aramón presenta su recorrido de [9 km y 1.130 m de desnivel](https://www.aramon.com/cerler/pistas-especiales.html) entre las cotas 2.630 y 1.500. En la copia local se reconocen la salida alta, el paso por Colladeta, el Camino del Sarrau, Cota 2000, Robellons y el acceso a Les Pllanes.

El [recorrido reconstruido](fuentes/valle.js) une 15 ejes de OpenStreetMap con 290 vértices. Mide **7.434 m sobre la nieve del juego**, entre las cotas aproximadas 2.618 y 1.503. Incluye los dos ramales de Colladeta [1255309881](https://www.openstreetmap.org/way/1255309881) y [488043631](https://www.openstreetmap.org/way/488043631). Quedan por cotejar los extremos exactos y el criterio de medición del recorrido promocionado.

El [piloto de prueba](pruebas/valle.mjs) completó los cinco pasos en cada nieve con tráfico y colisiones, sin rescates. La distancia realmente esquiada estuvo entre 7,26 y 7,28 km, al recortar curvas dentro del margen admitido para cada paso. Es una prueba de continuidad en el juego. Para verificar fidelidad hace falta una traza independiente de la misma bajada.

## 5 · Qué cubre cada sector

La [ficha de Cerler](https://www.aramon.com/cerler/conoce-la-estacion-cerler.html) indica 81 km, 74 pistas y 19 remontes. El [parte de la estación](https://www.aramon.com/cerler/partes/parteNieve) distingue además el itinerario Cibollés. El [inventario completo](PISTAS.md) documenta cada salida, sus ejes y qué partes recorre Jornada.

| Sector | Pistas | Itinerarios | Salidas de descenso en Montaña libre |
|---|---:|---:|---:|
| Cerler | 39 | 0 | 39 |
| Ampriu | 31 | 1 | 32 |
| Castanesa | 4 | 0 | 4 |
| **Total** | **74** | **1** | **75** |

La red de origen incluye 131 ejes de pista y 19 de remonte. Se han añadido 26 enlaces y tres trazados estimados. Las 75 fichas suman 65,41 km sobre el modelo de terreno, con tramos compartidos y variantes excluidas. Esta medida depende del eje escogido para cada salida.

En Jornada puedes combinar 76 recorridos y viajar en nueve telesillas. Las cuatro perchas y seis cintas están representadas. Comprueba los perfiles y el mapa con `npm run test:temporada`, las salidas con `npm run test:esquiabilidad` y la guía con `npm run test:patines`.

## El siguiente ciclo

1. **Contrastar Gallinero–El Molino.** Comparar la traza de invierno con los quince ejes, empezando por el enlace de Colladeta. Contrastar también las plataformas de Sarrau, los accesos de Ampriu y las variantes de Castanesa.
2. **Validar Cogulla sobre el terreno.** Usar cinco vistas emparejadas y puntos independientes. Mantener como metas iniciales del plan errores inferiores a 1 m en planta y 0,5 m en cota sobre puntos fijos medidos. Comparar dos registros de velocidad, virajes y frenada con nieve y material conocidos.
3. **Probar con personas y dispositivos reales.** Observar si un habitual reconoce la pista sin rótulos y si una persona nueva llega al primer telesilla sin instrucciones. Repetir una sesión larga en teléfono y una bajada de escritorio con telemetría y resolución interna registradas. [Pruebas, límites y resultados](EXPERIENCIA.md).
4. **Cerrar el inventario antes de añadir más carreras.** Contrastar los tres ejes estimados, las dos correspondencias de nombre dudosas y las dos pistas con cobertura parcial. Una vez contrastados, elegir qué nuevos descensos merecen puertas, parciales y tiempos de referencia.

La guía y el mapa sirven para jugar. Para planificar una salida real se debe consultar a la estación.
