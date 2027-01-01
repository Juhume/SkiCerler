# Ski Cerler · Descenso, montaña libre, jornada, exploración y travesía

Este juego independiente recrea el entorno de Cerler a escala real. Puedes encadenar 76 itinerarios y nueve telesillas, esquiar seis pistas en contrarreloj o en esquí libre y explorar la montaña. Todo se ejecuta en el navegador. Para orientarse en la montaña hay que consultar la información oficial de la estación.

## Arranque en iPhone y iPad

Si se interrumpe el arranque en Safari, al abrir de nuevo la pestaña en los dos minutos siguientes se puede activar el modo compatible. También puedes [abrirlo directamente](https://skicerler.vercel.app/?seguro=1), incluso con el almacenamiento bloqueado. Usa el procesador para dibujar la estación. El [enlace habitual](https://skicerler.vercel.app/) permite volver a la aceleración gráfica. El modo compatible conserva tus marcas, tu equipo y tus preferencias.

**Sin las barras de Safari.** En el iPhone, Safari no deja poner la página a pantalla completa y en horizontal sus barras se comen parte del juego. Desde Safari, toca **Compartir** y elige **Añadir a pantalla de inicio**: se abrirá como una app, sin barras. En Safari 26, Compartir está dentro de **···**. En la primera visita lo explica la carga, y el botón de pantalla completa de la portada lo recuerda. La copia de la pantalla de inicio guarda sus marcas y su equipo aparte de los de Safari.

## Novedades de la 1.8

- En **Montaña libre**, toca **Ampriu** y pulsa la lupa. Las pistas cercanas aparecen por nombre. La brújula cambia la panorámica del valle por un plano a escala sin perder la salida ni la huella.
- Elige **Quebrantahuesos → Perfil** para medir una pala y probarla. En la bajada, las balizas siguen el color de la pista. Con **I** puedes comparar la pendiente según la dirección de los esquís con la de la ladera.
- Prueba **Marmotas** para ver la postura de descenso, los bastones y la nieve que levantan los cantos. En Cota 2000 hay esquiadores que desembarcan y grupos que conversan en la terraza.
- En el móvil, **Salida rápida** permite entrar directamente en la nieve. Al terminar una de las seis contrarrelojes, **Ver bajada** permite recorrer los últimos tres minutos desde cinco cámaras.

[Plano e informe de pendientes](https://skicerler.vercel.app/Pendientes-Cerler.html) · [Qué cambia en la 1.9](VERSIONES.md#v190) · [Decisiones y alternativas](DECISIONES.md#plano-de-montaña-libre)

## Equipo y temporada

Abre **index.html** con la carpeta de terreno al lado o **Cerler-ligero.html** para jugar en un solo archivo. También puedes [jugar en el navegador](https://skicerler.vercel.app/).

- En **Montaña libre**, abre el selector de salidas para esquiar las [74 pistas y el itinerario Cibollés](PISTAS.md). Desde Cogulla, sigue Barranco hacia Colladeta. Para llegar a la base de Batisielles, continúa hacia Ampriu.
- En **Vestuario**, elige una pieza o un conjunto. Prueba **Botas → Cierres** y compara los esquís en los tres tipos de nieve. Guarda para usarlos en pista.
- Abre **Mi temporada** desde la portada, las marcas o la pausa. El mapa permite buscar por nombre y ver la salida. Los objetivos y recorridos se guardan en este navegador si admite almacenamiento local.
- Al acabar una contrarreloj, repite un parcial y compara el tiempo con otro par de esquís. La práctica conserva la marca de carrera.

[Decisiones de diseño y alternativas](DECISIONES.md) · [Referencias del equipo](REFERENCIAS_EQUIPO.md)

## Abrir el juego

[Jugar en la web](https://skicerler.vercel.app/) · [Montaña libre](https://skicerler.vercel.app/#montana) · [Jornada](https://skicerler.vercel.app/#jornada) · [Travesía](https://skicerler.vercel.app/#travesia)

1. Si has recibido el ZIP, extrae su contenido. Abre [index.html](index.html) con un navegador moderno y conserva a su lado la carpeta `terreno`. Al acercarte al suelo, el visor carga el detalle de 50 cm alrededor de la cámara.
2. Para enviar un único archivo o empezar con menos memoria, abre [Cerler-ligero.html](Cerler-ligero.html). Incluye la jornada, las seis contrarrelojes, la práctica, la estación animada, el modo foto, el mapa y los perfiles. En exploración usa trece recortes a 1 m para las bases y terminales, con una vista general central a 16 m.
3. Para iniciar la vuelta panorámica sin conexión abre [Travesia-Cerler.html](Travesia-Cerler.html). Incluye los datos generales a 4, 8 y 32 m, la nieve preparada de las pistas, la iluminación de detalle y la música. Las teselas locales de 50 cm se reservan para la edición con carpeta `terreno`.
4. En **Cambiar pista** elige una de las seis: Debutante Ampriu, Labert, Cogulla, Tempestades, Marmotas o Quebrantahuesos. El botón junto a **Esquiar** abre la configuración de bajada. Elige contrarreloj o esquí libre, conducción, nieve y cámara. **Esquiar** inicia la bajada. El altavoz activa el viento y el roce de los dos esquís.

En escritorio se pueden abrir los HTML directamente desde disco. Si el dispositivo abre una previsualización que impide ejecutar JavaScript, utiliza un navegador con JavaScript y WebGL 2 o WebAssembly. Para alojar el juego en una web estática basta copiar `index.html` y `terreno/` manteniendo sus nombres y rutas. La edición ligera se puede alojar sola. No se necesita un servicio de juego, una cuenta, un CDN ni un proceso de compilación para jugar.

La silla sube durante la preparación de la estación. Cuando aparece **Pistas listas**, los dos esquiadores se bajan. Para omitir la llegada puedes tocar la pantalla. **Intro** abre la bajada y **J** abre Jornada. Con movimiento reducido o un enlace directo el juego entra sin esperar al desembarque.

Al abrir `index.html` desde el disco, la vista de inicio carga a continuación el detalle general de 4 m. En la web, la nieve de cada pista se descarga al elegirla. El primer descenso tiene sus propias cotas de contacto desde el principio. En móvil se cargan después el catálogo de la estación y el terreno central de 4 m. Para explorar el valle o elegir Alta o Ultra se añaden las mallas exteriores. Las teselas de 50 cm se piden según la posición. Jornada y Travesía cargan su propia nieve al entrar. Las dos ediciones de un solo archivo ya la llevan dentro. La edición con carpeta y la web cargan `terreno/altura.mp3` al activar la música de Travesía.

Si se mueve solo el `index.html` de la edición local, seguirá funcionando con el relieve de inicio y avisará de que falta la carpeta. Si WebGL 2 no está disponible, se usa un renderizador 3D local por CPU con gráficos simplificados. Se puede forzar añadiendo `#cpu` al final de la dirección.

**Portátiles Linux con NVIDIA PRIME.** Desde la carpeta descomprimida, `sh Jugar-con-NVIDIA.sh` abre el mismo juego web con Chrome o Chromium y solicita la tarjeta dedicada. El lanzador utiliza Python 3 para resolver la dirección local. Las marcas y preferencias se guardan en un perfil propio. Pulsa **I** durante una bajada para comprobar la gráfica detectada. El navegador y el sistema tienen la última palabra sobre la GPU disponible.

**Calidad.** En ajustes o en pausa, **Automática** usa el vuelo de portada y los primeros giros para adaptar la escena. Elige el detalle y la resolución por ventanas de rendimiento. Conserva el último ajuste útil al pasar de pista a remonte. Si esquía por debajo de Alta, el selector lo dice: **Automática · Equilibrada** o **Automática · Fluida**. Con buen margen en pantalla táctil prueba la malla de Alta en una salida posterior. Si pierde fluidez, desiste durante el resto de la sesión. Puedes fijar **Fluida**, **Equilibrada**, **Alta** o **Ultra** en WebGL 2. Ultra eleva la distancia de detalle y el tope de resolución. El tamaño y la frecuencia de la pantalla condicionan lo que se aprecia. El paso de la simulación sigue siendo de 1/120 s.

**Cadencia.** Automática busca un divisor estable del refresco del navegador. En un ordenador con GPU elige la cadencia entera más baja que no baje de 60, como 90 FPS en una pantalla de 90 Hz o 72 en una de 144, mientras la calidad se mantenga en Alta. En el móvil y en calidad Baja se queda en 60 como mucho. Si la carga persiste tras reducir detalle, prueba un tope de 30. Para alargar la batería puedes fijar **30 FPS · Ahorro**. Con **Nativa** el juego puede superar los 60 FPS si el navegador lo permite. Si se pierden demasiados fotogramas, baja el objetivo. La interfaz mantiene la resolución de la pantalla.

En [Labert a 70 km/h](Velocidad-Cerler.html) puedes comparar la misma bajada antes y después de los cambios de cámara, nieve y sonido. El [informe de las cuatro pistas](Mediciones-Cerler.html) detalla cómo se midieron el desnivel, la velocidad y la fluidez. En [Versiones](VERSIONES.md) se explica cómo recuperar cada entrega con Git. Desde una versión etiquetada, `npm run historial` genera una copia portátil con todas las ramas locales y sus etiquetas.

Para ver el trabajo de modelado, entra en **Explorar**. En el menú de lugares, prueba **Embarque Castanesa** y después **Subir en telesilla**. Usa **C** para sentarte y **T** para cambiar la luz. Para ver los pinos próximos a la pista, elige **Bosque de Labert** o baja Labert en **Esquí libre**.

En la portada de **Descenso**, usa las flechas de **Cambiar pista** para pasar de una a otra o abre la lista para comparar las seis. **Trazados** sitúa las pistas en el paisaje y **Perfil** abre la gráfica de la pista. El marcador empieza en el centro de los 50 m horizontales de mayor pendiente media. Recorre el perfil con el dedo, el ratón o el teclado para localizar cada tramo en la montaña. La distancia del gráfico sigue el relieve. El cálculo del ángulo usa el avance horizontal.

## Diagnosticar una incidencia

En la copia descargada, pulsa **O** para abrir o cerrar el diagnóstico. En el teléfono, toca los créditos de la portada y elige **Diagnóstico de esta sesión**. En la web, añade `?observar=mini` a la dirección: así aparecen la tecla y un botón que queda a mano mientras esquías. Si falla el arranque, busca **Diagnóstico** antes de reintentar.

Pulsa **Marcar** cuando detectes el problema. **Fijar** detiene la actualización del panel mientras el juego y el registro siguen en marcha. **JSON ↓** guarda la lectura que ves. Abre [el observatorio](Observatorio-Cerler.html) y arrastra el archivo para recorrer el gráfico y la cronología sin conexión. El informe queda en tu dispositivo. Consulta [qué se registra y cómo desactivarlo](OBSERVABILIDAD.md).

## Montaña libre

Pulsa **B** en la portada, elige **Montaña libre** o abre [el mapa](index.html#montana). La primera vez se preparan las superficies de la estación. Elige una de las 74 pistas, Cibollés o una de las 15 paradas. También puedes tocar una ladera y pulsar **Esquiar aquí**. Si has elegido un obstáculo, el juego busca un claro cercano.

**Orientación.** En **Panorámica** miras desde el valle hacia las cimas. Castanesa queda a la izquierda, Gallinero arriba y El Molino abajo a la derecha. Pulsa **Norte arriba** para ver el terreno desde arriba y consultar la escala en la esquina inferior derecha. En móvil usa los iconos de montaña y brújula. Puedes cambiar de vista durante una pausa sin mover al esquiador, perder la ruta ni cambiar de tramo.

**Ampliar una zona.** Elige una parada como **Ampriu** y pulsa la lupa. El mapa se acerca cinco veces. Puedes tocar **Infantil** o **Turberes** por su nombre. Cada punto de color indica la dificultad. Pulsa **Ver estación** para volver al plano completo. La lupa también funciona sobre una ladera y en tu posición durante la pausa.

**Pendiente.** Al elegir una pista, la franja resaltada señala los 50 m en planta con mayor caída media del terreno. Pulsa **Probar el tramo más inclinado** y después **Esquiar el tramo**. La salida queda 25 m antes. Prueba con **Quebrantahuesos**: cruza primero la pala y después encárala. Si el tramo comienza en los primeros 35 m basta con la salida normal. **Volver al inicio de la pista** deshace la selección.

**Perfil.** Toca la curva o arrastra el control. Las flechas de la pantalla y del teclado permiten afinar la posición de metro en metro. El dibujo mantiene la misma escala en ambos ejes. Elige **10 m** o **50 m** para medir la caída sobre la nieve que pisan los esquís. Pulsa **Ver tramo en el mapa** y confirma con **Esquiar el tramo**. Por ejemplo, en **Tempestades** elige **10 m** y lleva la selección al metro 155. Si faltan 25 m para tomar impulso, sales desde el principio. Cerrar el perfil sin confirmar conserva el punto que tenías.

**Lecturas.** Pulsa **I** o activa el indicador de rendimiento en los ajustes. La flecha indica si bajas o subes en tu dirección de marcha. **Ladera** muestra la máxima inclinación local estimada en grados y porcentaje. Las dos lecturas abarcan diez metros, cinco a cada lado de tu posición. Puedes cruzar una ladera muy empinada con poca pérdida de altura. Para comparar con el terreno abre `Pendientes-Cerler.html`, que acompaña a `index.html` en el juego local y en la compilación web. También puedes [consultarlo en la web](https://skicerler.vercel.app/Pendientes-Cerler.html). Recoge el terreno, la nieve y las balizas de los [75 descensos](PISTAS.md). Elige la pista y el tramo, pulsa **Probar este tramo en el juego** y confirma la salida en el mapa.

**Señales.** Los discos de los márgenes indican el color de la pista. Los amarillos identifican el itinerario Cibollés. En los hitos numerados, la cuenta desciende hacia el final. Las flechas de los cruces indican la dirección de salida.

En este modo eres tú quien gira y frena. Al salir de la franja pisada la nieve se va haciendo más resistente. Si pierdes impulso, mantén **↑**, **Impulso** o **RT** para empujar con los bastones. Pulsa **F** para retroceder unos metros. Los choques y el borde del mapa también te devuelven a un punto anterior. Estos desplazamientos quedan fuera del contador de distancia.

**Reto de virajes.** Enlaza tres curvas cambiando de canto. Si terminas una serie, el objetivo pasa a ser superar tu mejor serie de esta visita. Puedes cambiar de salida o tomar una silla y conservarla hasta salir de Montaña libre.

**Para volver a subir**, sigue la flecha que señala en línea recta el embarque más cercano. Busca un acceso por la pista. Frena junto al telesilla y pulsa **E** o toca su nombre. En Ampriu puedes elegir entre dos. Usa los controles de la silla para mirar desde el asiento, acelerar o ir directamente a la llegada. El mapa registra los remontes utilizados tras llegar arriba. Cancelar el viaje conserva la posición de salida.

**Con mando** pulsa **LB** para subir al primero y **RB** para el segundo. Si solo hay uno, sirven ambos botones. Ya sentado, usa **X** para cambiar la cámara, **Menú** para pausar o seguir, **RB** para la velocidad del remonte, **Y** para llegar arriba y **B** para cancelar. Suelta el botón de embarque antes de cambiar la velocidad. Los nombres de los botones siguen el esquema de un mando Xbox.

**Para bajar hasta el valle**, selecciona **Gallinero** y pulsa **Marcar ruta a El Molino**. El mapa muestra el recorrido en amarillo. En pista, la flecha amarilla señala el próximo tramo. Pasa por Colladeta, Cota 2000, Robellons y Les Pllanes hasta El Molino. Puedes terminar la ruta y seguir esquiando o tomar otra silla. La referencia del juego mide unos 7,4 km. El [estado de la reconstrucción](AVANCE.md) explica la diferencia con el itinerario de la estación.

Pulsa **B** o toca el nombre de la pista durante la bajada para detener el reloj y consultar tu huella. **Seguir esquiando** conserva la posición. Elegir otra salida o tomar un remonte inicia otro tramo. La distancia acumulada dura hasta que salgas de Montaña libre. Los remontes completados se guardan en este navegador si permite almacenamiento local. Las marcas de competición y el diario de Jornada quedan separados.

## Travesía

Pulsa **G** o elige **Travesía** en la portada. También puedes añadir `#travesia` a la dirección de la edición completa o ligera. El guía parte de Gallinero por Perdiz Blanca. La vuelta enlaza doce bajadas, que suman 18,94 km de esquí, y nueve remontes hasta regresar a Gallinero. Puedes dejar que el guía esquíe, tomar los mandos con las flechas o elegir otra pista con **L**. Las tres luces del recorrido cambian al entrar en Barranco inferior y Labert.

**Calidad del viaje.** Automática busca 60 FPS en la visita guiada, los telesillas y el control manual. Pulsa **I** o elige **Ajustes → Rendimiento → FPS y resolución** para consultar la cadencia de dibujo, la resolución interna y la calidad activa. El indicador se reinicia al pausar y al cambiar de tramo. Las fotografías se calculan aparte. En móvil se puede reducir la resolución de la luz precalculada del valle. Alta y las fotos utilizan el mapa completo cuando está disponible.

Al cambiar de aplicación se pausa el viaje. Si el navegador recupera el contexto gráfico después de liberarlo, espera a que aparezca la imagen y pulsa **Reanudar** para seguir en el mismo sitio. Si el sistema cierra la pestaña por completo, tendrás que volver a abrirla.

**Para empezar**, espera a que se oculten los controles. Cuando aparezca el cartel de Perdiz Blanca, arrastra por la mitad superior para mirar hacia las cumbres. Suelta y la cámara recuperará el encuadre. Para esquiar, gira con las flechas o arrastra por la mitad inferior. Al soltar, el guía vuelve a llevarte. Con **R** puedes seguir esquiando hasta que decidas devolverle el control.

| Acción | Control |
|---|---|
| Girar, impulsarse y frenar | ← → ↑ ↓ o deslizar por la parte inferior |
| Preparar y soltar un salto | Espacio durante la bajada |
| Mantener el control manual o volver al guía | R |
| Volver a la pista | F |
| Alternar cine, seguimiento y primera persona | C |
| Mirar alrededor y acercarse | Arrastrar arriba o con el botón derecho y usar la rueda |
| Elegir tramo, retroceder o avanzar | L, Re Pág o Av Pág |
| Ir a un punto | Arrastrar la barra de distancia |
| Pausar o continuar | P |
| Cambiar luz, incluida la opción según el tramo | T |
| Guardar una foto PNG sin menús | V |
| Activar ambiente o música | B o M, por separado |
| Mostrar u ocultar los controles | H |
| Cerrar el panel o volver a la portada | Esc |

Con **Ajustes → Remontes → En cuatro planos**, cada subida muestra el embarque, la vista a bordo, la panorámica y la llegada. El cable conserva su velocidad y se omiten los intervalos entre tomas. Selecciona **Completos** para viajar de principio a fin. Si tienes activada la reducción de movimiento, el viaje empieza en seguimiento, mantiene las subidas completas y conserva los controles visibles.

Puedes saltar a otra pista en pausa sin perder la velocidad que llevaría el guía en ese punto. Los enlaces a pie se resuelven mediante un corte entre tramos. La Travesía se repite y mantiene separadas las marcas y la jornada guardada. Consulta [cómo se preparan el recorrido, las rocas y la luz](TRAVESIA.md).

## Un día en Cerler

Empieza en **Jornada** o pulsa **J**. Si tienes una jornada guardada, vuelves a la última llegada. Para cambiar el punto de partida, abre **Mi jornada → Terminar jornada** y confirma. Tus marcas de contrarreloj se conservan.

**Para conocer la red.** En El Molino pulsa **Subir en telesilla**. Puedes mirar alrededor, sentarte con **A bordo** y saltar a **Ir a la llegada**. Baja por Mirador a Cota 2000. Elige Fontanals, cambia a Robellons al ver el desvío y regresa por Camino Les Pllanes y Les Pllanes. Si prefieres subir más, en Cota 2000 tienes Cogulla y Sarrau.

**Para practicar el giro.** Prueba Mirador con guía y en polvo dura. Deja que los esquís cojan velocidad durante unos tres segundos. Mantén ← medio segundo, suelta otro medio segundo y repite hacia →. En móvil usa las flechas o desliza el dedo. En mando alterna la palanca. Aprovecha los tramos anchos y adapta el ritmo a cada curva.

**Para conducir con el canto.** En cualquier modalidad, con o sin guía, entra en una curva amplia de Labert con la tecla de giro y, al notar el apoyo, añade **Mayús** sin soltar la dirección. Con mando, lleva la palanca suavemente hacia el centro. Al reducir la presión de giro los esquís pueden recuperar agarre y conservar más velocidad. Anticipa el cambio de canto en nieve dura. Para frenar recto y abrir la cuña, pulsa ↓. Para derrapar en paralelo a velocidad, combina la frenada con un giro decidido.

El primer reto es enlazar tres virajes. La primera curva válida inicia la serie. Para seguirla, completa un giro hacia el otro lado en cuatro segundos de simulación. Una corrección breve conserva la serie. Recolocarte o dejar pasar el plazo la termina. La pausa congela el tiempo. Al acercarte a un cruce, las señales de dirección tienen prioridad. Al llegar se guardan el total y la mejor serie. La meta siguiente es mejorarla en un viraje, con un mínimo de tres. En los ajustes o en la pausa puedes desactivar **Mostrar el reto de virajes**. El resumen sigue contando los giros.

**Para cruzar de valle.** Empieza en Ampriu. Sube por Basibé y elige Nou Fonts hasta Castanesa. Allí, sube en el telesilla Castanesa y regresa a Ampriu por Basibé. El plano pequeño encuadra la salida elegida. Ábrelo para ver dónde estás en la estación y qué tramos has recorrido. La lupa acerca el plano a la salida elegida. Arrastra con un dedo o con el ratón, o desplázate con las flechas. Vuelve a pulsar la lupa para recuperar la vista general.

**Para volver a tu acceso.** Abre el mapa con **F** o pulsa **Mapa**. Despliega **Vuelta a El Molino** o **Vuelta a Ampriu**. Verás los tramos, sus llegadas y sus colores. **Seguir esta ruta** marca la salida que te acerca a la base, respetando tu elección de guía y nieve. Empiezas cada tramo cuando quieras. Si eliges otra pista, el juego vuelve a calcular el regreso en la llegada. Puedes desactivar la sugerencia desde el mismo plano. Se guarda junto a la jornada y se desactiva al llegar a la base.

| Acción | Control |
| --- | --- |
| Elegir salida y empezar | Pulsa la opción y el botón naranja o usa ↑, ↓ e Intro |
| Abrir el plano o el resumen desde la parada | F o J |
| Cambiar la cámara de la silla | C o el botón de cámara |
| Escuchar el cable, las terminales y los rodillos o silenciarlos | M o el altavoz de la silla |
| Acelerar el viaje | F o el indicador de velocidad, en ciclos de 1×, 4× y 12× |
| Pausar la silla, llegar o volver al embarque | P, Intro o Esc |
| Elegir el ramal izquierdo o derecho | Q y E, 1 y 2, LB y RB o un toque en el destino |
| Volver a la salida sin sumar la bajada en curso | Pausa → Volver a la salida |

El aviso aparece entre 130 y 230 metros antes del desvío, según tu velocidad. Con guía, el juego prepara la curva entre 40 y 61 metros antes del cruce. También puedes indicar el lado esquiando hacia él. Si pulsas el destino, esa elección tiene prioridad. **Sin ayudas** decides hasta 6 m antes del cruce y tienes que hacer el giro. Si no elegiste un destino, el juego reconoce el otro ramal al entrar en él. La señal con el nombre se proyecta en la dirección elegida cuando el relieve permite verla.

**Mi jornada** suma la distancia tridimensional que recorres sobre los esquís, el desnivel neto de cada bajada y el tiempo en pista. Excluye las subidas, las recolocaciones y los enlaces a pie. El desnivel y la distancia de cada tarjeta son referencias sobre el eje del terreno. Tu trazada y la nieve preparada pueden dar cifras distintas. Se guarda cada llegada de forma local. Salir a mitad de una bajada o de una subida te devuelve a la última parada al reanudar. Las versiones local y web guardan datos por separado.

**Zonas y postal.** Abre **Mi jornada** y despliega la lista de zonas para ver cuáles has visitado. Se marcan el acceso de partida y las llegadas completadas. Desde la primera bajada, **Postal → Descargar PNG** guarda en tu dispositivo una imagen de 1.600 × 1.000 con el relieve, el recorrido y los totales. El plano dibuja los ejes de los itinerarios terminados una sola vez. Las cifras incluyen todas las repeticiones. La imagen se genera en tu navegador. La vista incrustada permite verla y las dos ediciones independientes permiten descargarla. Guarda la postal antes de terminar la jornada.

Los 76 itinerarios de Jornada combinan tramos que pueden solaparse. Hay 15 zonas de conexión. Al elegir la siguiente salida se resuelve el traslado entre puntos de una misma zona. Si la separación alcanza 20 m, se indica la distancia horizontal en línea recta. El camino real puede ser más largo. El mapa, las dificultades, las señales y estos enlaces forman parte de la simulación.

## Esquiar

**Desde el móvil.** En la web, durante la carga puedes elegir **Salida rápida · Esquí libre**. Para competir, espera a la portada y pulsa **Esquiar** con la contrarreloj seleccionada. Desliza un dedo lateralmente para dosificar los cantos. Llévalo hacia arriba para impulsarte o hacia abajo para frenar. Si estás girando con una flecha o con ese dedo, desliza otro dedo sobre la pista para mirar alrededor. Al soltarlo vuelves al frente. Puedes mantener Salto al mismo tiempo. En pausa cambia **Giro al deslizar** y **Flechas a la derecha**. En dispositivos compatibles puedes activar vibración breve en puertas e impactos. Tras cambiar de aplicación, vuelve a pulsar Reanudar.

**Revive la bajada.** La meta de las seis pistas de Descenso permite ver los últimos tres minutos desde cinco cámaras. Alterna entre **Órbita**, **Seguimiento**, **Primera persona**, **Aérea** y **Cine**. Cine monta los planos durante la reproducción. Arrastra la imagen para orbitar o usa el cursor para retroceder. Toca la estrella para ver a cámara lenta un salto, un cruce en Esquí libre, un viraje o el tramo más rápido. Cuando hay varios momentos puedes pasar al siguiente con otro toque. La cámara guarda una foto en PNG. En la contrarreloj, la puerta fallada es el primer momento. Si las pasaste todas, la que elijas en **Parciales** queda al final. La línea discontinua une los banderines y el círculo señala tu paso. La indicación de un fallo muestra la corrección necesaria. **Practicar** retoma la entrada original. La repetición se queda en memoria hasta cambiar de bajada y es independiente del fantasma guardado.

**Ayudas.** En **Descenso**, **Tu bajada** permite elegir entre **Con guía** y **Sin ayudas**, tanto en contrarreloj como en esquí libre. La guía orienta los esquís y frena antes de curvas o a partir de unos 79 km/h en recta. Si inclinas los esquís en el sentido contrario, tu orden tiene prioridad. En contrarreloj sigue la pista, no las puertas: gira tú hacia la siguiente y, cuando sueltes, mantendrá el rumbo hasta cruzarla. En manual mandan tus controles, el terreno y la resistencia de la nieve y del aire. Montaña libre siempre usa el modo manual.

**Parciales.** Una contrarreloj sin puertas perdidas ni rescates puede mejorar cualquiera de los tres tramos, aunque el total sea más lento. Tras la meta, **Repetir bajada** vuelve a la salida. **Practicar** carga la entrada a la puerta recomendada. Los ensayos se quedan fuera de las marcas. En **Mis marcas** cambiar de ayuda o nieve solo filtra los resultados hasta que decidas competir.

**Marcas.** Los cambios de apoyo y de impulso afectan a los tiempos. En **Mis marcas** puedes consultar el crono anterior en la misma pista, ayuda, nieve y navegador. Al competir, el fantasma y los parciales usan la física actual.

Para una primera bajada, elige **Ampriu → Con guía → Polvo dura**. Pulsa brevemente para empezar a girar y suelta antes de llegar al centro de la puerta. Para ver el reparto de apoyo, activa **Mostrar apoyo de cada esquí** en **Más opciones** o en la pausa: en una curva a la derecha, la barra **I** crece al cargar el esquí izquierdo, y las dos se vacían al despegar.

**Corregir la trazada.** Si vas rápido, da un toque corto a la flecha o al botón de giro. Mantén la dirección para llevar el esquí al canto. Con **Mayús**, la palanca o el arrastre eliges la intensidad directamente. Para detenerte en paralelo, combina un giro firme y freno cuando ya lleves velocidad. En contrarreloj, **Conducido** indica que el canto se ha asentado con poco deslizamiento lateral.

**Recibir un salto.** En una recta, mantén **Espacio**, **Salto** o **A** y suelta. La barra se llena en medio segundo. Un toque breve produce un salto pequeño. Si estás frenando o los esquís derrapan, tienes menos apoyo para despegar. El marcador indica la distancia horizontal y, en un salto casi en el sitio, el tiempo de vuelo.

En Cogulla, pulsa **C** para ver al esquiador desde atrás: se estiran las piernas, se recogen las tablas y las rodillas absorben la caída. Al pasar una rasante también puedes perder contacto con la nieve sin pulsar el botón. Si lo mantienes pulsado, las piernas la absorben y sigues en la nieve mientras dé su recorrido. Suelta justo en el borde para volar más alto. En contrarreloj, volar menos suele ser más rápido.

En el aire, suelta la dirección. **↑**, **Impulso** o **RT** adelantan el cuerpo y alinean los esquís. **↓**, **Freno** o **LT** lo echan atrás. Lo mejor es caer con las tablas paralelas a la nieve: con el peso atrás te desequilibras alrededor de un segundo, y de lado pierdes más velocidad. **Con guía** la inclinación se corrige sola. En esquí libre las indicaciones se reservan para tus saltos voluntarios.

Para afinar la técnica, prueba **Cogulla → Sin ayudas**. Entra en una curva con un giro suave y repítela frenando a la vez. Compara los surcos y la velocidad de salida. Con el sonido activado se escucha de qué lado está trabajando el canto. **Cámara estable** reduce el desplazamiento lateral, mantiene fijo el campo de visión y evita el balanceo. Se activa inicialmente si el dispositivo solicita reducir el movimiento.

**Esquí libre.** Pulsa **L** en la portada o abre la configuración de bajada. Se retiran las puertas, el fantasma y el tiempo de competición. Mantienes el control de los giros y los saltos dentro del recorrido elegido. En las preferencias hay una casilla para esquiar a solas. Si chocas con un obstáculo sólido o con otro esquiador, vuelves al centro unos metros atrás sin penalización. El modo se guarda si el navegador permite almacenamiento local.

**Reto en Esquí libre.** La primera meta son tres virajes seguidos. En Debutante Ampriu, prueba a alternar medio segundo de giro y medio segundo sin pulsar. La serie se valida por el cambio de rumbo y el apoyo real sobre la nieve. Al completar la bajada, se guarda la mejor serie de esa pista, tipo de ayuda y nieve. Desde dos virajes, entra en **Mis marcas → Superar mi serie** para volver a intentarlo. Los resultados de Jornada se guardan por separado. Puedes ocultar las indicaciones del reto en las preferencias.

| Acción | Teclado |
| --- | --- |
| Salir desde la portada | Intro |
| Alternar contrarreloj y esquí libre desde la portada | L |
| Cambiar la iluminación de la escena | T |
| Girar | ← y → o A y D |
| Empujar con los bastones a baja velocidad y agacharse al ganar velocidad | ↑ o W |
| Frenar | ↓ o S |
| Girar o frenar con menor intensidad | Mayús y la tecla de giro o freno |
| Cargar y ejecutar un salto | Mantén Espacio y suelta |
| Absorber una rasante y volar menos | Mantén Espacio al pasarla |
| Inclinar el cuerpo en el aire | ↑ adelante y ↓ atrás |
| Alternar primera persona y seguimiento | C |
| Ver u ocultar FPS, gráfica, resolución interna, velocidad precisa y pendiente | I |
| Modo foto durante el descenso | V |
| Recuperar la trayectoria, con 3 s de penalización solo en contrarreloj | F |
| Repetir la bajada o la práctica actual | R |
| Pausar y continuar | Esc o P |
| Cerrar el resultado para ver la montaña y volver a abrirlo | Esc |
| Sonido | M |

**Velocidad.** La cuenta atrás empieza en 0 km/h. Unos impulsos de bastones ayudan a salir de la plataforma. El marcador indica la rapidez del esquiador a lo largo de su trayectoria tridimensional, incluido el movimiento vertical en los saltos. El número grande se redondea al km/h más cercano. **I** añade una cifra decimal y la pendiente media de diez metros horizontales en la dirección del movimiento. Una flecha hacia abajo indica descenso y hacia arriba, subida. Durante un salto aparece «En vuelo». Cruza la misma pala en diagonal para ver cómo disminuye la pendiente que recorres.

**Sensación de velocidad.** En Labert, con polvo dura, activa el sonido con **M** y mantén **↑** en una recta para adoptar la posición baja. Fíjate en las huellas que cruzan tu trayectoria, en el paso de las balizas y en el sonido del viento al salir de la curva. Pulsa **C** para ver al esquiador desde atrás. Si prefieres reducir el movimiento, activa **Cámara estable** en las preferencias. Se conservan el relieve, el reloj y los controles en las dos vistas.

**Modo foto.** Pulsa **V** o elige **Modo foto** en la pausa. El cronómetro y la escena quedan congelados. Arrastra para girar, usa la rueda o dos dedos para acercarte y elige **Frente**, **Perfil** o **Espalda**. También sirven las flechas, las teclas 1, 2 y 3 y los signos + y −. Con **Esc** vuelves a la pausa. En los dos HTML independientes, **Guardar PNG** vuelve a dibujar la escena a unos 2,25 megapíxeles o más, conserva la proporción de la ventana e incluye los créditos al pie. El botón se oculta en la vista incrustada.

**Luz.** El selector del sol o **T** permite alternar mañana (09:40), mediodía (14:00), tarde (17:25) y cielo cubierto (14:00). Las posiciones corresponden al 10 de marzo de 2026, hora peninsular. El cielo y el estado de la nieve son recreaciones. La hora cambia las sombras y el aspecto de las huellas previas. La opción de nieve controla el comportamiento de los esquís.

**Pantalla táctil y ratón.** Arrastra sobre la nieve desde cualquier punto de la vista. Cuanto más te alejes del inicio del gesto, más inclinas los esquís. Arrastra hacia arriba para impulsarte o agacharte y hacia abajo para frenar. Al soltar vuelves al centro. En una pantalla táctil también puedes combinar las flechas, **Impulso**, **Freno** y **Salto** con varios dedos. Mientras giras con una flecha o sobre la nieve, arrastra otro dedo por la vista para mirar a los lados. Al soltarlo recuperas el encuadre. En pausa puedes ajustar la sensibilidad del giro, cambiar de lado las flechas y activar la vibración si está disponible.

**Mando.** Durante la carrera, pulsa un botón del mando para que el navegador lo reconozca. La palanca izquierda regula el giro, el gatillo izquierdo frena y el derecho impulsa o agacha. Mantén y suelta el botón inferior (A) para saltar. El izquierdo (X) cambia la cámara y Menú pone o quita la pausa. El mando necesita la [asignación estándar de la API Gamepad](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API). Si el navegador expone [vibración](https://developer.mozilla.org/en-US/docs/Web/API/GamepadHapticActuator/playEffect), puedes activarla en la pausa. Una compresión al bajar rápido se nota como un toque corto, el derrape como un roce más largo y el aterrizaje como un golpe más intenso. Al desconectar un mando que estabas usando, el juego se detiene.

**Nieve.** Los nombres son los del parte de nieve de una estación. Polvo dura es la de referencia. Con nieve dura aceleras más y necesitas anticipar el giro y la frenada. El polvo opone más resistencia y se levanta más al derrapar. Las tres son condiciones simuladas. El modo con guía ayuda a seguir el eje, modera la velocidad y ayuda a salir de los rellanos con los bastones. La línea azul se puede desactivar en ambos modos.

**Contrarreloj.** Cruza entre los banderines de cada puerta y termina dentro del arco de meta. Cada puerta perdida cuesta 2 s. Un rescate devuelve al esquiador unos metros atrás y suma 3 s. En la llegada puedes elegir cualquier puerta en **Practicar**. Repetir el giro recupera las condiciones de entrada de la última bajada. El resultado original y los récords se conservan.

El trofeo permite consultar una marca por circuito, modalidad y nieve. La silueta azul reproduce el mejor intento comparable durante una carrera y el intento original durante la práctica. Las marcas antiguas con salida lanzada siguen disponibles en el trofeo, separadas de las nuevas salidas desde parado. El navegador guarda las marcas y preferencias en su almacenamiento local. Si está bloqueado o lleno, las marcas de la sesión pueden perderse al cerrar. Cambiar de archivo, navegador o dirección puede separar los récords. Las copias de disco funcionan sin enviar datos de uso. En la web puedes decidir por separado si quieres publicar una marca o permitir las [estadísticas de audiencia](NEGOCIO.md).

### Clasificación mundial y reto semanal

En la web con clasificación abre **Clasificación** en la portada o pulsa el trofeo y **Clasificación mundial**. Elige la pista y pulsa **Competir** para salir sin ayudas, con nieve Polvo dura y esquís Original. También puedes tocar un tiempo de la lista para seguir su fantasma. La clasificación semanal cambia de pista los lunes a medianoche, hora de Cerler. Una marca publicada en esa pista opta a las dos tablas.

Al llegar, **Publicar marca** permite revisar qué se compartirá. Para enviarla, elige un alias y pulsa **Publicar mi marca**. Una vez verificada, **Copiar mi reto** crea el enlace a tu fantasma. Puedes retirar todas tus marcas públicas en **Reglas y privacidad** desde el mismo navegador. Hazlo antes de borrar los datos del sitio. Consulta las [reglas, la privacidad y la configuración del servicio](CLASIFICACION.md).

## Explorar

La pestaña **Explorar** da acceso a todo el rectángulo de 8 × 6,5 km. La lista superior incluye la vista general, ocho panorámicas y ocho lugares a pie de pista. El mapa pequeño sitúa la cámara o el centro de la órbita. Al pulsarlo puedes ir a otro punto.

Para ver el movimiento de cerca, abre el menú de lugares y elige **Seguir a un esquiador**. La cámara empieza en un viraje de Labert, bajo el telesilla. Las flechas junto al nombre de la pista cambian de recorrido. Puedes detener la imagen con **P**, mover la barra hasta cualquier momento, arrastrar para girar y acercarte con la rueda o dos dedos. **Explorar** o **Esc** devuelven la cámara a su posición anterior. **Esquiar** inicia una partida desde la salida de la pista elegida.

La vista incrustada empieza en esta cámara, en pausa. En los dos HTML independientes puedes añadir `#espectador` al final de la dirección para abrirlos así. Los descensos de muestra se han simulado y no guardan marcas.

**Subir en telesilla** está en ese mismo menú. La subida empieza en el remonte del lugar seleccionado o en El Molino. Puedes entrar directamente en la vista de subida con `#telesilla`. Elige otra línea con las flechas de la pantalla. Pulsa **C** o **A bordo** para cambiar de cámara y arrastra para mirar. **P** detiene el viaje y la barra permite adelantarlo. Al pausar o al aproximarte al final puedes explorar la llegada. Desde Cogulla, Gallinero y Rincón del Cielo hay un enlace a la salida próxima de Cogulla, Marmotas y Labert, respectivamente. **Esc** sale del recorrido.

| Lugar | Qué ver desde allí |
| --- | --- |
| Bosque de Labert | Pinos a ambos lados de la pista, sombras de las ramas y nieve pisada. |
| Telesilla Cogulla | Sillas con pasajeros, pilonas, poleas y los dos ramales del cable. |
| Base de El Molino | Edificios de la base, lectores de acceso y cola de embarque. |
| Embarque Basibé | Llegada de sillas de seis plazas, giro y salida del remonte. |
| Terraza Cota 2000 | Mesas, sombrillas, bancos y soportes para los esquís. |
| Cintas de Ampriu | Subida de principiantes por las cintas y regreso por la ladera. |
| Salida de Sarrau | Andén de embarque y cabecera de pinza fija. |
| Embarque Castanesa | Carenado, cristaleras y giro de las sillas de seis plazas. |

| Vista | Manejo |
| --- | --- |
| 1 · Órbita | Arrastra para girar, rueda para acercar, botón derecho o Mayús y arrastre para desplazar. Doble clic para centrar. |
| 2 · Vuelo | Arrastra para mirar, WASD para moverte, E para subir y Q para bajar. Mayús acelera. |
| 3 · A pie | WASD para caminar con los ojos a 1,68 m del suelo. La rueda cambia el ritmo y Mayús acelera. |
| Herramientas | H recupera la vista general. L abre las capas. Esc cierra el panel activo o vuelve al inicio. |

En pantalla táctil arrastra para orientar la vista, usa dos dedos para desplazar o acercar y la palanca para caminar o volar. Las flechas verticales del vuelo controlan la altura.

En **Capas**, usa **Estación y arbolado** para ver el terreno con o sin la escena. La opción está disponible en terreno y nieve. Las vistas de pendiente y arcilla despejan el relieve para leerlo. Hay curvas de nivel a 20 m, nombres, pistas y remontes. La lectura inferior muestra la cota del terreno, la inclinación y el paso de los datos disponibles, incluso al estar sobre una plataforma. La inclinación mide la máxima pendiente local en cualquier dirección. Al pasar el ratón sobre el indicador se muestran coordenadas UTM.

En **A pie**, la cámara rodea los edificios principales, los troncos, las pilonas y las casetas, y se apoya en rampas, andenes, cintas y terraza. En Esquí libre se comprueban los obstáculos y los otros esquiadores. En contrarreloj la escena decorativa queda fuera del cálculo de colisiones para que las marcas sean comparables.

El botón de ruta junto a la lista de lugares abre los perfiles. También se puede pulsar una línea visible. **Máx. 50 m** localiza los 50 m horizontales consecutivos de mayor pendiente media en la dirección del eje. Los tramos más cortos no tienen ese valor. Los perfiles de remontes siguen el suelo bajo el trazado. Los cuatro recorridos jugables ofrecen **Ir a la salida** desde su perfil.

## Qué se ha medido y qué se ha simulado

- El núcleo tiene 52 km² y 208 millones de celdas del MDT de 50 cm del vuelo de 2023. Cubre la estación y su entorno. La superficie es la del rectángulo estudiado. Los tramos esquiables ocupan solo una parte.
- El sistema horizontal es ETRS89 / UTM 31N, EPSG:25831. Límites E 296.500–304.500 m y N 4.712.000–4.718.500 m. La altitud ortométrica del recorte va de 1.186,4 a 2.857,9 m. Una unidad de escena equivale a un metro en los tres ejes. X = E − 300.500, Y = altura y Z = 4.715.250 − N.
- Las muestras están en los centros de celda. La primera está en E 296.500,25 y N 4.718.499,75. La separación de 50 cm describe el paso horizontal de la rejilla. La precisión del levantamiento es una cuestión distinta.
- El visor completo combina una vista general central a 4 m y 224 teselas de 512 × 512 m, con un borde compartido y algo de margen exterior. Las teselas conservan el paso de 0,5 m. La geometría varía con la distancia a la cámara. El horizonte combina las hojas vecinas, 16 recortes del [MDT05 del IGN](datos/origen_sierra.json) y Copernicus GLO-30. La [comprobación en el solape](datos/control_sierra.json) compara ambos modelos del IGN a intervalos de 32 m antes de integrar la cordillera.
- Las [comprobaciones de detalle](datos/control_detalle.json) comparan los 208 millones de valores codificados con el recorte original, sin los retornos de [vallas, postes y cables](datos/instalaciones.json), y los 418 bordes comunes. La altura de una tesela se guarda en pasos de 1/32 m. El error máximo añadido por esa codificación es de 0,015625 m. El error medio absoluto es de unos 0,0078 m. Estos valores se refieren a los nodos de detalle, antes de la interpolación y de la reducción de geometría con la distancia.
- Las dos ediciones comparten la misma superficie de contacto en carrera y en las bajadas de la jornada, muestreada a 1 m tras el [filtrado adaptativo](herramientas/depurar_nieve.py) del MDT de 50 cm. La desviación se ajusta entre 0,75 y 1,20 m según la forma del terreno. La nieve, su espesor, las huellas, la luz y las puertas son interpretaciones para el juego.
- En 20 km² que incluyen los cuatro recorridos y los nueve telesillas se han procesado [20 recortes LiDAR de 2023](datos/vuelo.json) con 200.471.116 puntos. Para contrastar los perfiles de los 75 descensos se han añadido otras dos hojas al [control de pendientes](PISTAS.md). Los LAZ se procesan fuera del navegador.
- El arbolado visible incluye 131.908 copas tras despejar edificios, tendidos y zonas de paso. 89.064 proceden de [máximos locales del vuelo](datos/alturas_laser.json) y 42.844 del [modelo de altura de copas CHMv2](datos/Alturas_copas_CHMv2.tif). La detección puede fusionar árboles o dividir una misma copa. La especie, la ramificación y la carga de nieve son aproximadas.
- En Labert el [límite de la nieve pisada](datos/lindes.json) se ajusta a las copas del borde. En el conjunto de la estación, los [márgenes](datos/margenes.json) se estiman con las áreas cartografiadas, las copas del arbolado y los taludes estudiados. En Abedules, Camino del Sarrau y Barranco, los [ajustes en planta](herramientas/plataformas.py) acercan el eje al firme del camino.
- El [extracto vectorial](datos/Entorno_OSM.geojson) y la [escena procesada](datos/estacion.json) aportan 55 huellas de edificio, 19 líneas de remonte y 124 referencias de apoyos en OpenStreetMap. Se han contrastado [36 cubiertas y ocho líneas de telesilla](datos/estructuras.json) con el vuelo. El nuevo Sarrau es posterior al vuelo. Las fachadas, las instalaciones y los apoyos sin medidas son reconstrucciones. El [diseño](DISENO.md) detalla las referencias utilizadas.
- Los cuatro [tejados principales](DISENO.md#suelo-de-los-accesos-y-edificios-principales) se han separado en alas. El resto de los edificios tiene un grado de detalle variable. Las tipografías, carpinterías y proporciones de las fachadas son aproximadas.
- La ubicación de las señales, la numeración de balizas, las redes, los cañones de nieve y la anchura de las pistas son propuestas visuales. Los rótulos del juego no sirven para orientarse en la estación real ni indican apertura.
- El [inventario de tramos](datos/Tramos_3D.csv) contiene 131 ejes de pista y 19 de remonte. Un eje puede ser solo un fragmento de una pista. El [GeoJSON de origen](datos/Trazados_OSM.geojson) también conserva el antiguo telesilla Ampriu, excluido del visor. Las distancias de portada se calculan sobre el eje de juego muestreado en planta cada metro y su altura en el MDT. Se redondean las esquinas del eje al diseñar el circuito. La longitud recorrida de cada bajada depende de la trazada.
- Perfiles en CSV con distancias, coordenadas, cota y pendiente longitudinal en ventana de 25 m de [Ampriu](datos/Perfil_Ampriu.csv), [Labert](datos/Perfil_Labert.csv), [Cogulla](datos/Perfil_Cogulla.csv), [Marmotas](datos/Perfil_Marmotas.csv), [Tempestades](datos/Perfil_Tempestades.csv) y [Quebrantahuesos](datos/Perfil_Quebrantahuesos.csv). Cerca de los extremos se acorta esa ventana. La cota es siempre la del MDT. La nieve que se añade en el rellano del pie de la pala de Quebrantahuesos va en una columna aparte, `rellano_m`.

## Modelos editables

[Cerler-terreno.glb](modelos/Cerler-terreno.glb) contiene la superficie en metros con normales y UV para Three.js o Blender. Tiene 346.474 vértices y 691.999 triángulos. La simplificación adaptativa usa una tolerancia de 1,1 m sobre una rejilla intermedia de 2 m. El GLB mantiene los límites de 8.000 × 6.500 m. El navegador usa su propia pirámide de resolución variable y genera el bosque, los edificios, los remontes, los carteles y los esquiadores al abrir el juego. El GLB contiene solo el relieve.

Los archivos de Blender están en metros y agrupados por familia. [Sillas y pilonas](modelos/Cerler-telesillas.blend), [terminales](modelos/Cerler-terminales.blend), [telesquís](modelos/Cerler-telesquis.blend), [accesos](modelos/Cerler-accesos.blend), [producción de nieve](modelos/Cerler-nieve.blend) y [árboles](modelos/Cerler-pinar.blend) contienen las piezas de partida. Pulsa **F12** en cada archivo para ver el conjunto con la cámara del taller. El navegador coloca y anima cada pieza y aplica los colores de la línea, los acabados y la luz de la estación.

Puedes editar una copia en Blender y [llevar los cambios al juego](#pasar-un-retoque-de-blender-al-juego). Otra posibilidad es cambiar los [generadores](herramientas/modelado/) para reconstruir las piezas de forma repetible. Conserva una copia de los retoques manuales antes de ejecutar los generadores, que sustituyen los cinco originales.

## Código y reconstrucción

El [documento de diseño](DISENO.md) explica la dificultad, el movimiento, los saltos y las pruebas de calibración. El [estudio de la interfaz](UX.md) recoge los cambios de portada y los ensayos con pantallas pequeñas. El ZIP conserva los fuentes editables, los datos procesados y el resultado ya listo para abrir. El repositorio incluye los 224 mosaicos, los datos preparados, los modelos, el motor WebAssembly y el código editable. El cuaderno de decisiones y la comparación de velocidad conservan los originales de sus imágenes y vídeos.

El [cuaderno de diseño](Cuaderno-Cerler.html) permite comparar las dos ediciones del juego. Arrastra la línea de separación entre las capturas o elige **Antes** y **Ahora**. Puedes buscar por palabras, filtrar por tema y saltar desde cada imagen a la elección relacionada. El [registro de decisiones](DECISIONES.md) reúne la misma lista en texto, con los motivos y las alternativas consideradas.

Para actualizar el cuaderno después de editar el registro, ejecuta `python herramientas/cuaderno.py` una vez instaladas las dependencias de Node.js. El programa reutiliza los PNG incluidos en el propio cuaderno. Para cambiar las capturas, usa `python herramientas/cuaderno.py --capturas ANTERIOR ACTUAL` con dos carpetas de PNG de 1120 × 686 píxeles. Los nombres de las escenas aparecen en `SCENES` dentro del script.

Con Node.js 24 y npm, desde la raíz de la carpeta, se puede recompilar el juego a partir de los datos incluidos.

```sh
npm ci
npm run build
npm test
```

El comando de compilación genera las dos ediciones, la vista incrustada, la base de terreno y la nieve de la jornada. Las teselas ya están hechas. La compilación normal funciona sin los vuelos originales, Blender, Python ni un servidor web. Los archivos generados se pueden volver a crear para cualquier versión: si cambias de versión con Git, repite estos pasos antes de abrir el juego. Para iterar en la interfaz basta con `npm run build -- --rapido`. El comando `node pruebas/fisica.mjs --informe` actualiza [simulaciones.json](datos/simulaciones.json).

### Compilar la pantalla de carga y la web

`npm run build:web -- --visor-carga` genera también dos salidas destinadas a usos distintos.

- `Ver-maqueta.html` incluye solo la maqueta de papel y sus controles. Se abre desde disco, funciona sin conexión y usa tiempos de ejemplo. Pulsa **Espacio** para pausar o repetir. Con movimiento reducido avanza por pasos.
- `dist/` contiene la web para servir mediante HTTP o HTTPS, incluida la cartografía. Conserva juntas las carpetas `recursos/` y `terreno/`. Las imágenes WebP y las fuentes viajan por separado. Los archivos `.bin` contienen JSON comprimido con zlib que descomprime el juego. Sírvelos como archivos binarios, sin añadirles manualmente una cabecera `Content-Encoding`. Para jugar desde disco se mantienen las dos ediciones anteriores.

Para probar el juego con clasificación ejecuta `npm run clasificacion`. Si vas a alojar solo archivos estáticos, compila con `npm run build:web -- --sin-clasificacion`.

Las láminas de la maqueta salen del relieve con `node herramientas/maqueta.mjs`, que escribe `fuentes/laminas.js`. Solo hace falta repetirlo si cambian el MDT, los trazados o las contrarrelojes.

Con Playwright, `python pruebas/inicio_web.py --caso libre` prueba el reto de Ampriu en la web compilada. Admite `--movil`, `--reducir` y `--url https://skicerler.vercel.app` si la versión publicada coincide con la local.

`node pruebas/integridad_web.mjs` compara los datos de las ediciones local y web, incluidas las 224 teselas. Con Playwright para Python, `python pruebas/visor_maqueta.py` recorre los controles, las láminas y el vuelo en seis tamaños. `python pruebas/inicio_web.py` comprueba en un navegador qué archivos carga la portada y verifica que el detalle se active al jugar. Usa rutas interceptadas y archivos locales. Admite `--motor firefox`, `--motor webkit`, `--caso jornada`, `--caso explora`, `--caso visita` y `--alternativo` para el lector sin descompresión nativa.

### Preparar las herramientas de Blender

Este paso es opcional. Para regenerar los modelos se usa Blender 4.5.9 mediante su módulo Python en un entorno separado con Python 3.11. El pinar se renderiza con Cycles. El atlas de ramas y el procesado de los materiales requieren FFmpeg con soporte WebP. El juego incluye los resultados.

```sh
uv venv --python 3.11 .venv-blender
uv pip install --python .venv-blender/bin/python -r herramientas/modelado/requirements.txt
```

### Pasar un retoque de Blender al juego

1. Guarda una copia del archivo fuera de `modelos/`. En el objeto con `exportar_cerler` activado, conserva la clave y el origen. Cambia la forma en modo Edición. Aplica la rotación, la escala y los modificadores. La pieza final debe ser una malla sin padre ni claves de forma.
2. Usa materiales del archivo o duplícalos. El [exportador](herramientas/modelado/exportar.py) toma el color de visualización del material y sus propiedades `acabado` (0 a 13) y `nieve` (0 a 1). Los nodos de Cycles se quedan en Blender. Cada pieza admite hasta 16.384 vértices y 114.688 índices tras triangular y separar normales y materiales.
3. En los árboles puedes mover, girar y escalar brotes o duplicarlos con **Alt+D** manteniendo el vínculo con su malla maestra. El exportador vuelve a renderizar las ramas y las copas con Cycles al escribir el pinar. Puedes añadir `--motor OPTIX` o `--motor CUDA` si tienes un equipo compatible.
4. Sin `--escribir`, el comando compara las mallas y los ejes de las ramas con los datos del juego. Sin rutas de archivos, procesa los seis originales. Para probar una copia sin tocar el juego, añade `--destino prueba` a la orden de escritura. Cuando estés conforme, ejecuta la orden sin ese parámetro y recompila.

```sh
.venv-blender/bin/python herramientas/modelado/exportar.py
cp modelos/Cerler-telesillas.blend Sillas-editadas.blend
# Abre Sillas-editadas.blend, edita y guarda antes de continuar.
.venv-blender/bin/python herramientas/modelado/exportar.py Sillas-editadas.blend --escribir
.venv-blender/bin/python herramientas/modelado/exportar.py Sillas-editadas.blend
node pruebas/modelos.mjs
npm run build -- --rapido
```

Para conservar el retoque como nuevo original, sustituye el archivo de la familia correspondiente en `modelos/` por tu copia. El juego abre los catálogos ya preparados. No necesita cargar Blender.

### Regenerar las piezas y las superficies

Este procedimiento parte de los generadores y sobrescribe las ediciones manuales en los originales.

```sh
for modelo in sillas terminales telesquis accesos nieve pinar
do
  .venv-blender/bin/python "herramientas/modelado/$modelo.py"
done
node herramientas/materiales.mjs
npm run build
```

El pinar usa CPU por defecto. Con equipo compatible se puede ejecutar por separado con `--motor OPTIX` o `--motor CUDA`. La opción `--cache directorio` permite reutilizar las ramas renderizadas. Cambia de directorio si modificas su forma. Los materiales se preparan a partir de [texturas y cielos HDR](datos/origen_materiales.json). El script de Node permite pasar como primer argumento una carpeta con las descargas originales.

### Regenerar la cartografía

Para contrastar los perfiles existentes con el GeoTIFF de 50 cm, ejecuta `python pruebas/contraste_mdt.py` desde la carpeta del juego. Acepta como argumento otra ubicación del mismo recorte. Comprueba el sistema de referencia, el tamaño de píxel y las altitudes en las coordenadas del eje. El GeoTIFF original se conserva en la carpeta de cartografía, fuera del ZIP.

La generación del entorno parte de [Entorno_OSM.geojson](datos/Entorno_OSM.geojson), del [recorte de copas](datos/Alturas_copas_CHMv2.tif) y de los derivados del vuelo incluidos. El preparador de bosque recupera las ventanas CHMv2 si falta ese ráster. Para actualizar la extracción se puede pasar un archivo XML OSM local con `python herramientas/estacion.py --osm ruta/al/recorte.osm`. Revisa los identificadores de los remontes y la coincidencia del vuelo antes de cambiar de fecha de referencia.

Para reconstruir desde los originales se necesitan junto a esta carpeta `../Cerler-MDT50cm/`, con el recorte, el VRT y sus 15 GeoTIFF, `../Cerler-cartografia.zip`, `../Cerler-LiDAR-2023/originales/` y `../Cerler-Coberturas/`. Estos originales se mantienen fuera del paquete web. El preparador de la cordillera admite `--descargar` si faltan las hojas MDT05 y verifica sus huellas. El preparador general recupera la hoja Copernicus si falta. En ambos casos se comprueban las versiones. El módulo WebAssembly viene compilado.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python herramientas/cordillera.py
python herramientas/preparar.py
python herramientas/iluminacion.py --mapa
python herramientas/laser.py ../Cerler-LiDAR-2023/originales .cache/laser
python herramientas/copas_laser.py .cache/laser
python herramientas/restituir.py .cache/laser
python herramientas/estacion.py
python herramientas/coberturas.py
python herramientas/canchales.py
python herramientas/bosque.py
python herramientas/circuitos.py
python herramientas/perfiles.py
python herramientas/jornada.py
python herramientas/malla.py
sh herramientas/rasterizar.sh
python pruebas/comprobar_alturas.py
python pruebas/comprobar_sierra.py
python pruebas/comprobar_cubiertas.py .cache/laser
node pruebas/estacion.mjs --detalle
npm run build
npm test
```

### Pruebas y distribución

Para comparar la entrega web, repetir una sesión de media hora o activar el panel de diagnóstico en un teléfono, consulta [Rendimiento móvil](RENDIMIENTO_MOVIL.md). Para probar en el teléfono la copia que tienes en el ordenador, compila con `npm run build:web` y ejecuta `npm run serve:web -- --lan`. Conecta el móvil a la misma wifi y abre la dirección de la red local que imprime el servidor. Se comparte la carpeta de juego compilada y, si está activada, la API de clasificación local. Sin `--lan` escucha solo en la máquina local. Reinícialo después de cada compilación. El diagnóstico solo aparece al pedirlo en la dirección. El enlace de producción apunta a la última versión publicada mediante el despliegue manual.

Tras compilar con `npm run build:web`, se puede verificar el terreno y el recorrido completo en los tres tipos de nieve con `npm run test:valle`. La prueba usa entradas analógicas simuladas y comprueba los cinco pasos, el tráfico y las colisiones. El piloto de prueba solo existe en [pruebas/valle.mjs](pruebas/valle.mjs).

La integración de la web se comprueba sin abrir puertos. Ejecuta `python pruebas/inicio_web.py --caso montana` para entrar desde la portada, `--caso montana-directa --movil` para empezar desde el enlace y `--caso aprendizaje` para revisar los ajustes, las marcas y el primer arranque. Los tres admiten las opciones `--motor chromium`, `--motor webkit` o `--motor firefox`. Añade el caso `--caso montana-incidencias` para ensayar el reintento sin Worker, el guardado bloqueado y la elección de silla con mando simulado.

Con `node pruebas/inventario.mjs` puedes contrastar el inventario de pistas y las dificultades con los datos preparados. La [revisión de las cinco fases](AVANCE.md) detalla las equivalencias de nombre aún pendientes.

`npm test` comprueba la red en polvo dura y los virajes con distintos dispositivos y frecuencias de entrada. `npm run test:gesto` comprueba los cambios de apoyo y repite los 540 saltos en las seis pistas. Con nombres (`npm run test:gesto -- tempestades marmotas`) solo recorre esas pistas, y así se reparten entre procesos. Si falla, dice el peor caso de cada medida: velocidad, nieve, metro y fase. Para probar además los otros dos tipos de nieve, la continuidad de las teselas y los desvíos con y sin guía, usa `npm run test:jornada`. La prueba de navegador con `--completa` enlaza nueve subidas y catorce descensos, recarga la partida y vuelve a la contrarreloj. Avanza parte de la física entre imágenes para comprobar las conexiones. El ensayo independiente con `--medir` deja transcurrir el tiempo real de las bajadas.

```sh
npm run test:jornada
npm run test:travesia
python pruebas/travesia.py --nvidia --vuelta
python pruebas/travesia.py --nvidia --movil --archivo Travesia-Cerler.html
python pruebas/travesia.py --movil --reducido --archivo Cerler-ligero.html
python pruebas/jornada.py --nvidia --completa
python pruebas/jornada.py --incidencias
python pruebas/jornada.py --ligero --movil --completa
python pruebas/jornada.py --motor firefox --ligero
python pruebas/jornada.py --motor webkit --movil --ligero
python pruebas/jornada.py --nvidia --pantalla 2560 1600 --frecuencias --medir /tmp/cerler-jornada
python pruebas/jornada.py --nvidia --pantalla 2560 1600 --cambio-malla /tmp/cerler-cambio.json
```

El ensayo `--cambio-malla` fuerza dos cambios de calidad en WebGL cerca de los metros 361 y 388 de Robellons. Guarda el trabajo de JavaScript y la construcción de bloques por imagen. Sus tiempos sirven para estudiar esa transición. La cadencia real se registra por separado.

Con `--medir` se registran Mirador y una salida de Fontanals con desvío a Robellons. Añade `--completa` para incluir Cogulla, Camino Les Pllanes y Les Pllanes. En `pruebas/jornada.py` y `pruebas/navegador.py` se puede usar `--url https://skicerler.vercel.app/` para probar la publicación. Ambas pruebas usan un perfil aislado. En Chromium sin `--nvidia` la prueba de jornada fuerza la ruta de CPU. Para los demás motores instala sus binarios de Playwright. Las pruebas táctiles emulan la entrada y el tamaño de pantalla en el ordenador.

Con `npm test` se comprueban también la continuidad de las cubiertas, los 13 recortes de terreno a 1 m, los cambios de detalle de la malla, la alineación y el giro de los rodillos, el balanceo de las sillas y las posturas de los viajeros. La prueba `node pruebas/estacion.mjs --detalle` comprueba el tendido y los accesos con las teselas de 50 cm. La opción `--paisaje` del navegador comprueba los ocho lugares a pie de pista, las capas, el seguimiento en las cuatro pistas, el rebobinado, el regreso a la cámara inicial y la descarga PNG sin avanzar el reloj. Con `--realismo` se comprueban las luces, los nueve telesillas, el enlace entre subida y descenso, la compañía en pista y el esquí libre.

Para las pruebas de navegador, Playwright usa un perfil temporal. Puede usar un Chrome o Chromium del sistema, el ejecutable indicado en `CERLER_BROWSER` o su navegador instalado. La simulación táctil en escritorio complementa las pruebas en dispositivos físicos, que siguen pendientes.

```sh
python -m playwright install chromium
python pruebas/cuaderno.py
python herramientas/velocidad.py
python pruebas/velocidad.py
python herramientas/mediciones.py
python pruebas/mediciones.py
python pruebas/navegador.py
python pruebas/navegador.py --incrustado
python pruebas/navegador.py --paisaje
python pruebas/navegador.py --realismo
python pruebas/navegador.py --ligero --cpu --movil --realismo
python pruebas/navegador.py --ligero --cpu --movil --paisaje
python pruebas/navegador.py --ligero --cpu --movil
python pruebas/navegador.py --ligero --sensacion
python pruebas/navegador.py --ligero --cpu --movil --sensacion
python pruebas/navegador.py --ligero --completa --pista ampriu --nieve dura
python pruebas/navegador.py --completa --pista todas --practica
python pruebas/navegador.py --completa --pista todas --practica --sin-ayudas
npm run pendientes
python pruebas/navegador.py --nvidia --sin-ayudas --completa --pista todas --pantalla 2560 1600 --medir /tmp/cerler-nativa
python pruebas/navegador.py --nvidia --sin-ayudas --completa --pista todas --pantalla 1920 1080 --calidad alta --medir /tmp/cerler-1080
python pruebas/navegador.py --nvidia --montana --pantalla 2560 1600 --calidad auto --medir /tmp/cerler-montana
python herramientas/empaquetar.py
sha256sum -c SHA256SUMS.txt
```

Con `--medir` se genera un JSON por pista con la GPU, el lienzo real, el tiempo de cada fase, las demoras largas y la velocidad leída en el marcador. Para medir otra gráfica omite `--nvidia`. El piloto registra las imágenes que el juego entrega al navegador y mide la posición del cuerpo visible con el reloj de animación. El compositor del sistema y la pantalla física quedan fuera de esta prueba. El comando `npm run pendientes` actualiza los [perfiles de comparación](datos/pendientes.json).

Para reconstruir el [informe de fluidez](Mediciones-Cerler.html) con los datos guardados, ejecuta `python herramientas/mediciones.py`. En Fluidez, selecciona una pista y una tanda.

- Los [ensayos de la 1.4](VERSIONES.md#fluidez-de-jornada) separan las bajadas a tiempo real de los cambios de calidad provocados. Los datos se guardan por pista con la resolución interna y la distribución de los intervalos entre imágenes.
- La [primera tanda](datos/descensos_13.json) y la [segunda](datos/repeticion_13.json) de la 1.3 se comparan con [1.2 · Control](datos/control_12.json). El control se repitió en el mismo equipo. Los FPS de la cuenta atrás se calculan por separado.
- La [tercera tanda de la 1.2](datos/prueba_fluidez.json) se compara con [1.1 · Control](datos/control_fluidez.json). Se conservan la [primera](datos/fluidez_carga.json) y la [segunda](datos/fluidez_segunda.json) de la 1.2, además de los datos iniciales de la [1.1](datos/prueba_velocidad.json) y la [1.0](datos/rendimiento.json).

El gráfico permite consultar cada segundo. La línea de 60 FPS indica el objetivo. La nota bajo el gráfico indica cuántas imágenes se dibujaron en cada resolución interna. La comparativa de cámaras sigue en el metro 804 de Marmotas.

En Linux, si hay acceso a las frecuencias en `sysfs`, añade `--frecuencias` al piloto con `--completa` y `--medir`. La prueba guarda cada segundo el máximo de los núcleos en `cpu.csv` y, si está disponible, la espera de CPU del equipo (PSI, media de diez segundos). Con `--nvidia` consulta también la GPU 0 y guarda `gpu.csv`. El resumen de GPU solo incluye las muestras con una utilización de al menos el 40 %. Las frecuencias sirven para comparar las condiciones del ensayo y se registran también durante la carga. El juego no necesita estos permisos para funcionar.

Para repetir la prueba completa con el mismo método se puede usar

```sh
python pruebas/navegador.py --nvidia --sin-ayudas --completa --pista todas --practica --pantalla 2560 1600 --frecuencias --medir /tmp/cerler-nativa
```

Para incorporar una nueva medición a la 1.3, elige la tanda que vas a reemplazar y guarda una copia de la anterior si quieres conservarla. Este ejemplo renueva la segunda y registra también las frecuencias.

```sh
python herramientas/mediciones.py --segunda13 /tmp/cerler-nativa --gpu /tmp/cerler-nativa/gpu.csv --cpu /tmp/cerler-nativa/cpu.csv
```

El informe conserva los datos anteriores si el desfase entre distancia medida e integrada llega a 0,5 m. Usa `--primera13` para la primera tanda. Para renovar el control, añade `--directorio /ruta/a/cerler-1.2` al piloto de la versión nueva, guarda la tanda en otra carpeta y pásala a `herramientas/mediciones.py --base12` con sus registros de frecuencias. Se conservan las opciones históricas `--fluidez` para la tercera tanda de la 1.2, `--control` y `--actual` para la 1.1 y el par `--nativa`, `--fhd` para la 1.0.

Para comparar la escena con una carpeta de la versión 1.2 ya compilada, ejecuta el siguiente comando desde la versión nueva.

```sh
python pruebas/equivalencia.py /ruta/a/cerler-1.2 --nvidia --pantalla 2560 1600 --medir /tmp/comparacion.json
```

La prueba lee dieciséis imágenes de cada versión, fija los instantes de la simulación y compara cada píxel. Las cuatro últimas escenas conservan la configuración de Auto que se usó en las bajadas a 903 × 564. También comprueba los datos del terreno, la posición del jugador, el número de árboles y el antialias. Añade `--capturas /tmp/cerler-pares` para guardar las parejas de PNG. El [resultado de la entrega](datos/equivalencia_13.json) conserva las llamadas de dibujo, los triángulos totales y los que solo escriben profundidad. Para comprobar las mismas escenas sin la pasada de profundidad, repite el comando con `--pantalla 1280 800` y otro archivo de salida. La [prueba a 1280 × 800](datos/equivalencia_1280_13.json) conserva las 16 parejas de resultados. El recorte de árboles informa por separado de las copas candidatas y las siluetas enviadas a la GPU. A partir de 1,2 millones de píxeles internos, la bajada de escritorio calcula primero la profundidad del relieve. A partir de 2,2 millones se incluyen los lotes grandes de vegetación y señalización. Esta técnica aumenta el número de vértices procesados y evita calcular el material de la nieve oculta. Elimina `--nvidia` para usar la GPU que elija el navegador.

Las pruebas largas conducen mediante eventos de teclado, comprueban la llegada, las marcas separadas, la práctica y la recarga. La opción `--sensacion` comprueba el sonido, el control gradual, la cámara, la persistencia y un mando virtual. La prueba `--incrustado` requiere la vista generada por `npm run build` y verifica el teclado y la pausa al salir de un marco sin almacenamiento local. Las pruebas de vibración miden las órdenes enviadas a ese dispositivo simulado. Falta valorar la vibración con mandos físicos y la sensación de esquí con personas en equipos distintos.

Para repetir la [prueba del coste de dibujo en Alta](datos/coste_alta_13.json) se necesita WebGL 2 con `EXT_disjoint_timer_query_webgl2`.

```sh
python pruebas/equivalencia.py /ruta/a/cerler-1.2 --nvidia --pantalla 2560 1600 --coste /tmp/coste-alta.json
```

El ensayo parte del bosque de Labert, a 968 m de la salida. Alterna dos pasadas de cada versión en orden 1.2, 1.3, 1.3, 1.2. Después de preparar la escena y calentarla durante 24 imágenes, en cada pasada cronometra 96 imágenes de la misma trayectoria. La consulta de GPU cubre el dibujo completo de una imagen. Se comprueba que la simulación avance, que coincidan las posiciones, los bloques del terreno y los árboles y que el controlador no invalide los tiempos. El tiempo del bucle de JavaScript puede incluir esperas y solaparse con el trabajo de la GPU. El ensayo registra además el ritmo del navegador en una página vacía, con y sin dibujo de color plano en WebGL. La cadencia del juego se obtiene del piloto de bajadas completas.

Para medir [el mismo tramo con el perfil económico de Auto](datos/coste_auto_13.json), añade `--perfil-auto` al comando de coste y elige otro archivo de salida. Así se mantiene fijo el perfil 6 y se puede aislar su coste. Las bajadas completas conservan la selección adaptativa normal.

## Créditos

- [IGN y CNIG · Modelo Digital del Terreno de 50 cm](https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm) · Obra derivada de MDT50cm-cob3 2022-2025 CC-BY 4.0 scne.es · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- [IGN y CNIG · Tercera cobertura LiDAR](https://centrodedescargas.cnig.es/CentroDescargas/lidar-tercera-cobertura) · Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es. Detección de vegetación y estimación de instalaciones.
- [IGN · MDT05](https://pnoa.ign.es/pnoa-lidar/productos-a-descarga) · Obra derivada del [servicio WCS de elevaciones](https://servicios.idee.es/wcs-inspire/mdt?request=GetCapabilities&service=WCS&version=2.0.1) del IGN · Elevacion25830_5 · CC BY 4.0 scne.es.
- [IGN · Ortofoto-PNOA Máxima Actualidad](https://pnoa.ign.es/pnoa-imagen/ortofotos-pnoa-maxima-actualidad) · Obra derivada CC-BY 4.0 scne.es. Estimación de la exposición de roca.
- [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221) · Zanaga et al. (2022). © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Recorte, reproyección y agregación de clases de cobertura bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [Poly Haven](https://polyhaven.com/license) · Materiales PBR y cielos bajo CC0. Texturas de nieve, roca, madera, mampostería y corteza, con cuatro cielos adaptados a la escena. El [inventario de materiales](datos/origen_materiales.json) identifica los originales.
- [NOAA](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) · Ecuaciones usadas para calcular la posición solar.
- [© colaboradores de OpenStreetMap](https://www.openstreetmap.org/copyright/es) · Ejes, edificios y apoyos consultados el 27 de diciembre de 2026. La base vectorial de referencia y su adaptación se ofrecen con [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- [Meta and World Resources Institute (WRI) - 2026. Version 2 High Resolution Canopy Height Maps (CHMv2)](https://registry.opendata.aws/dataforgood-fb-forestsv2/). Source imagery for CHM © 2016 Vantor. Accessed 27 December 2026. Recorte, reproyección a ETRS89 / UTM 31N, filtrado y adaptación a instancias de vegetación · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) · produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
- **Aire de altura** · Pieza instrumental original creada para esta travesía con Sound de OpenAI. Se reproduce de forma opcional desde el propio juego.
- [Licencias de las dependencias](LICENCIAS.txt) · Three.js, fflate, Lucide, Inter Tight, Barlow Condensed e IBM Plex Mono. Los textos se incluyen también dentro de los dos HTML.
