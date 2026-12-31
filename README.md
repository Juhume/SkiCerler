# Cerler en pista

Juego de esquí para navegador. Elige una ladera en **Montaña libre**, baja desde Gallinero hasta El Molino o explora Cerler, Ampriu y Castanesa a tu ritmo. En **Jornada** puedes encadenar 76 itinerarios y nueve telesillas. Para competir, elige Ampriu, Labert, Cogulla o Marmotas.

[Jugar en el navegador](https://skicerler.vercel.app/) · [Abrir en modo compatible](https://skicerler.vercel.app/?seguro=1)

Si Safari se cierra durante la carga, prueba el enlace de modo compatible. Arranca sin WebGL y conserva tus marcas y tu equipo. Para volver a los gráficos habituales, abre el enlace normal.

## Probar la pendiente de una pista

El plano de **Montaña libre** se abre en **Panorámica**. Elige una parada y pulsa la lupa para ver las pistas cercanas. Para medir distancias cambia a **Norte arriba**. La montaña y la brújula de la cabecera alternan las vistas en móvil. Ambas conservan la misma salida.

Pulsa **B** y elige una pista de Montaña libre. En **Perfil** puedes tocar el dibujo o mover el control para medir un tramo de 10 o 50 m. Pulsa **Ver tramo en el mapa** para preparar la salida. El juego espera tu confirmación.

Abre el juego local, pulsa **B** y elige **Quebrantahuesos → Probar el tramo más inclinado → Esquiar el tramo**. Aparecerás 25 m antes de la pala. Con **I** puedes comparar la inclinación en el sentido de los esquís con la de la ladera. Prueba a cruzar la pendiente y luego a encarar la bajada.

Tanto el juego local como la compilación web incluyen `Pendientes-Cerler.html` junto a `index.html`. Abre ese informe para comparar el terreno y la nieve en las [75 bajadas](PISTAS.md) y probar el tramo elegido. También puedes [consultar el perfil en la web](https://skicerler.vercel.app/Pendientes-Cerler.html).

## Novedades de la 1.8

- En **Montaña libre**, toca **Ampriu** y pulsa la lupa. Las pistas cercanas aparecen por nombre. La brújula cambia la panorámica del valle por un plano a escala sin perder la salida ni la huella.
- Elige **Quebrantahuesos → Perfil** para medir una pala y probarla. En la bajada, las balizas siguen el color de la pista. Con **I** puedes comparar la pendiente según la dirección de los esquís con la de la ladera.
- Prueba **Marmotas** para ver la postura de descenso, los bastones y la nieve que levantan los cantos. En Cota 2000 hay esquiadores que desembarcan y grupos que conversan en la terraza.
- En el móvil, **Salida rápida** permite entrar directamente en la nieve. Al terminar una de las cuatro contrarrelojes, **Ver bajada** permite recorrer los últimos tres minutos desde cinco cámaras.

[Plano e informe de pendientes](https://skicerler.vercel.app/Pendientes-Cerler.html) · [Qué cambia en la 1.8](VERSIONES.md#v180) · [Decisiones y alternativas](DECISIONES.md#plano-de-montaña-libre)

## Equipo y temporada

Abre **index.html** con la carpeta de terreno al lado o **Cerler-ligero.html** para jugar en un solo archivo. También puedes [jugar en el navegador](https://skicerler.vercel.app/).

- En **Montaña libre**, abre el selector de salidas para esquiar las [74 pistas y el itinerario Cibollés](PISTAS.md). Desde Cogulla, sigue Barranco hacia Colladeta. Para llegar a la base de Batisielles, continúa hacia Ampriu.
- En **Vestuario**, elige una pieza o un conjunto. Prueba **Botas → Cierres** y compara los esquís en los tres tipos de nieve. Guarda para usarlos en pista.
- Abre **Mi temporada** desde la portada, las marcas o la pausa. El mapa permite buscar por nombre y ver la salida. Los objetivos y recorridos se guardan en este navegador si admite almacenamiento local.
- Al acabar una contrarreloj, repite un parcial y compara el tiempo con otro par de esquís. La práctica conserva la marca de carrera.

[Decisiones de diseño y alternativas](DECISIONES.md) · [Referencias del equipo](REFERENCIAS_EQUIPO.md)

[Jugar en el navegador](https://skicerler.vercel.app/) · [Montaña libre](https://skicerler.vercel.app/#montana) · [Jornada](https://skicerler.vercel.app/#jornada) · [Travesía](https://skicerler.vercel.app/#travesia) · [Notas de la 1.8](VERSIONES.md#v180) · [Comparar las dos cámaras en Labert a 70 km/h](Velocidad-Cerler.html) · [Historial y recuperación](VERSIONES.md)

Para jugar sin conexión, compila el proyecto o descomprime el paquete y abre `index.html` con doble clic. [Estado de las cinco fases del proyecto](AVANCE.md).

## Probar la versión móvil de esta copia

En el ordenador, con Node.js 24 y npm, ejecuta desde la raíz del proyecto

```sh
npm ci
npm run build:web
npm run serve:web -- --lan
```

Conecta el móvil a la misma wifi y abre la dirección de la red local que imprime el servidor. Sólo se comparte la carpeta de juego compilada. El enlace de producción de arriba apunta a la última versión publicada mediante el despliegue manual.

Mientras se levanta la maqueta puedes tocar **Salida rápida · Esquí libre**. Para competir, espera a la portada y pulsa **Esquiar** con la contrarreloj seleccionada. Puedes girar deslizando un dedo por la nieve y mirar alrededor con otro. Ajusta la sensibilidad del giro, la posición de las flechas y la cadencia en pausa. En la meta, **Ver bajada** abre cinco cámaras. Con **Cine** los planos se encadenan solos. La estrella recorre los mejores momentos, incluidos los cruces con otros esquiadores. En contrarreloj, elige una puerta y pulsa **Ver puerta** para analizar el cruce a cámara lenta y volver a practicarlo.

La [guía de medición móvil](RENDIMIENTO_MOVIL.md) explica cómo repetir una pista en el teléfono con las mismas condiciones.

## Observar una partida

Pulsa **O** en cualquier momento o abre **Sobre Cerler → Diagnóstico de esta sesión**. El registro local empieza en la cabecera de la página. Incluye la carga, los tiempos de dibujo y de control, el terreno, los recursos, los fallos y su recuperación. **Marcar** señala el instante que te interesa. Con **JSON ↓** puedes llevarte el informe sin enviar datos a un servicio.

Tras compilar, abre `Observatorio-Cerler.html` para comparar informes sin conexión. Para seguir el juego en otra ventana, ejecuta `npm run observar` tras `npm run build:web` y abre la dirección del observatorio que aparece en la consola. La [guía de observabilidad](OBSERVABILIDAD.md) explica los avisos, las trazas, las métricas del servidor y los límites de regresión.

## Audiencia y difusión

En la web, **Compartir Cerler** permite copiar el enlace o abrir el menú del dispositivo, WhatsApp, Telegram o correo. La versión normal comparte la dirección limpia y funciona sin un servicio de estadísticas.

Para probar las estadísticas opcionales, ejecuta `npm run negocio` y abre **Audiencia y difusión** desde el observatorio local. Con permiso, el panel muestra visitas por dispositivo, hora y origen, qué canales se usan y cuántas visitas desde enlaces empiezan una bajada, llegan a meta o vuelven a compartir. El público del enlace es un grupo opcional que elige quien comparte. La [guía de audiencia](NEGOCIO.md) explica los límites, la protección de la partida y la preparación del despliegue.

## Jugar

En la portada, pulsa **Esquiar** para salir directamente o **Ver trazados** para situar las pistas en el paisaje. En **Esquí libre** comprueba si pone **Con guía** o **Sin ayudas**. En contrarreloj, una bajada limpia puede mejorar uno de tus tres parciales aunque tardes más en llegar. Desde la meta puedes practicar el giro que te haya costado más.

**Montaña libre** se abre con **B** o desde [el mapa de la estación](https://skicerler.vercel.app/#montana). Elige una de las 74 pistas, el itinerario Cibollés o una de las 15 paradas. También puedes tocar directamente la ladera. Puedes cambiar de pista, salir a la nieve suelta y volver a tomar un telesilla. Frena al llegar al embarque y pulsa **E** o toca **Subir**. El giro y la frenada son manuales.

**Pendientes.** En la edición local, elige **Tempestades → Perfil → 10 m**. Mueve la selección al metro 155, pulsa **Ver tramo en el mapa** y confirma con **Esquiar el tramo**. Al bajar, **I** distingue la pendiente según la dirección de los esquís de la máxima inclinación de la ladera. El archivo `Pendientes-Cerler.html` permite contrastar los [75 descensos y sus balizas](PISTAS.md) con las mediciones del terreno.

**De la cima al valle.** En Montaña libre selecciona **Gallinero → Marcar ruta a El Molino → Bajar al valle**. Sigue los cinco puntos amarillos. La flecha indica el camino y tú eliges la trazada. El itinerario reconstruido mide unos 7,4 km. [Alcance de la reconstrucción y pruebas](AVANCE.md).

**Travesía** recorre Cerler de la mañana al atardecer. Pulsa **G** en la portada o abre `Travesia-Cerler.html` para entrar directamente. Enlaza doce bajadas y los nueve telesillas. Puedes dejar que el guía esquíe, tomar los mandos con las flechas o elegir otra pista con **L**. [Controles y cámaras](LEEME.md#travesía) · [Cómo se hizo](TRAVESIA.md).

Abre **Jornada** o pulsa **J**. Sube en El Molino y baja por Mirador hasta Cota 2000. Elige Fontanals y, al aparecer el cruce, prueba el desvío de Robellons. Para regresar a El Molino sigue **Camino Les Pllanes → Les Pllanes**. El juego guarda cada llegada en este navegador. En **Mapa → Vuelta a El Molino** puedes ver el regreso y pedir que se marque la salida de cada parada.

**Primer reto.** Entra en Mirador desde Jornada o pulsa **L** en la portada y elige Debutante Ampriu en Esquí libre. Deja que los esquís cojan velocidad. Mantén ← medio segundo, suelta y repite hacia →. Enlaza tres virajes y prueba a superar tu mejor serie. Puedes ocultar el reto en las preferencias. En Esquí libre, termina la bajada para que se guarde tu mejor serie.

**Cómo mantener velocidad.** Toca la flecha para corregir y mantenla para cargar el esquí exterior. En una curva amplia añade **Mayús** sin soltar la flecha. Al suavizar el giro puedes volver a apoyar el canto. Para frenar en cuña pulsa ↓. Si ya llevas velocidad, combina ↓ con un giro decidido para derrapar en paralelo.

**Cómo probar el salto.** En Cogulla, pulsa **C** para ver al esquiador desde atrás. Toca y suelta **Espacio** para dar un salto corto. En la siguiente recta, mantén la tecla medio segundo y suelta. Mira cómo se estiran las piernas, se recogen las tablas y las rodillas absorben la caída. En el aire suelta el giro y mantén **↑** para preparar la recepción. En pantalla táctil usa **Salto** e **Impulso** y en mando, **A** y **RT**.

**Recuerdo de la jornada.** Tras tu primera bajada abre **Mi jornada → Postal → Descargar PNG**. El navegador dibuja tu mapa y tus cifras. En la portada de **Descenso** prueba también a recorrer el perfil de las cuatro pistas para localizar sus tramos más empinados.

Los itinerarios comparten tramos cartografiados. Algunos combinan varias pistas. Los enlaces a pie se resuelven al salir de cada zona. El mapa y las indicaciones son para el juego. Consulta la señalización y el parte de la estación cuando estés en la montaña.

Si tienes el paquete distribuible, descomprímelo y abre `index.html`. La carpeta `terreno` conserva la resolución de 50 cm en las zonas de detalle. Los archivos `Cerler-ligero.html` y `Travesia-Cerler.html` funcionan por separado. El segundo conserva la malla general de 4 m y se abre en modo cine.

## Preparar una copia del repositorio

Con Node.js 24 y npm, ejecuta en esta carpeta

```sh
npm ci
npm run build
npm test
```

Después abre `index.html` directamente en el navegador. Para servir la versión ligera de la web, ejecuta `npm run build:web` y publica el contenido de `dist/`. Con `node pruebas/integridad_web.mjs` puedes comparar los datos de las dos ediciones. Los archivos generados se pueden volver a crear para cualquier versión. Si cambias de versión con Git, repite estos pasos antes de abrir el juego.

Para comprobar los cambios de apoyo y repetir los 360 saltos en las cuatro pistas, ejecuta `npm run test:gesto`. Para comprobar los encuadres de Travesía en horizontal y vertical usa `npm run test:travesia`. Para recorrer los 41 itinerarios con tráfico en nieve pisada, dura y suelta ejecuta `npm run test:jornada`. El ensayo `npm run test:valle` recorre la ruta a El Molino con las tres nieves. La [guía de pruebas](LEEME.md#pruebas-y-distribución) explica cómo verificar una jornada completa y medir la cadencia con el navegador.

El repositorio incluye los 224 mosaicos, los datos preparados, los modelos, el motor WebAssembly y el código editable. La compilación normal funciona sin los vuelos originales, Blender, Python ni un servidor web. El cuaderno de decisiones y la comparación de velocidad conservan los originales de sus imágenes y vídeos.

En la entrega descargable, abre `Mediciones-Cerler.html` para comparar los FPS, las pausas, la velocidad y la pendiente de las cuatro contrarrelojes hasta la versión 1.3. Si has clonado el repositorio, genera ese informe con `python3 herramientas/mediciones.py`. Los datos medidos están incluidos y se pueden consultar sin conexión.

Desde una versión etiquetada en Git, `npm run historial` genera una copia portátil con todas las ramas locales y sus etiquetas. Consulta [Versiones](VERSIONES.md) para restaurarla.

## Documentación

- [Estado frente al plan original](AVANCE.md)
- [Experiencia de esquí y decisiones pendientes de probar](EXPERIENCIA.md)
- [Guía de juego y herramientas](LEEME.md)
- [Diagnóstico en vivo y análisis de sesiones](OBSERVABILIDAD.md)
- [Diseño y física](DISENO.md)
- [Estudio de la interfaz y el acceso al juego](UX.md)
- [Fluidez de las bajadas de la jornada](VERSIONES.md#fluidez-de-jornada)
- [Elección de tecnología para la web](DISENO.md#elección-de-tecnología-para-la-web)
- [Decisiones y alternativas](DECISIONES.md)
- [Fuentes y licencias](LICENCIAS.txt)

