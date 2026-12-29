# Cerler · Cómo hacer que apetezca otra bajada

En una buena bajada el jugador mira dos puertas por delante, elige cuándo soltar los cantos y descubre a la salida de una curva si acertó. El momento que queremos provocar al cruzar la meta es «sé exactamente dónde puedo ganar medio segundo».

## La primera sesión

Para conocer la montaña, la portada muestra Cogulla con el relieve y la trazada a escala. Para aprender a esquiar, empezaría por **Cambiar pista → Debutante Ampriu → Con guía**. El primer intento dura unos veinte segundos. La guía permite conocer los giros y llegar a meta. En la cuarta puerta ya se puede ver qué aporta dirigir los esquís por cuenta propia.

En la meta aparecen los tres parciales, la velocidad máxima, el salto más largo y el resultado de las puertas. Saltarse una añade dos segundos. Volver a pista cuesta tres. Cada fallo deja margen para recuperar en la misma partida.

La [portada](fuentes/vuelo.js) encaja el rótulo de Cerler detrás de la cresta del terreno. El vuelo se puede cortar con la primera interacción. Si el navegador pide menos movimiento, se abre directamente el encuadre final. **Ver trazados** despliega la red para situar la pista. Los nombres se colocan donde dejan libres el relieve de referencia, los controles y las etiquetas de salida y meta.

Al llegar, [los parciales](fuentes/parciales.js) conservan por separado la mejor duración de cada tercio de una carrera limpia. La carrera más rápida conserva su propia repetición. Si falta una puerta se propone practicarla. Si todas han entrado y hay margen en un parcial, el objetivo recorta hasta medio segundo de la mayor pérdida respecto a tu mejor tramo. La consulta de otras categorías en **Mis marcas** mantiene la configuración de la próxima salida hasta que elijas competir.

**Practicar** recupera el estado físico de entrada a la puerta elegida. Conserva la velocidad, la posición, la dirección, la inclinación, la flexión, la carga y, si corresponde, el vuelo. La silueta azul reproduce el intento original. La práctica termina al cruzar la puerta y permite repetir el giro enseguida. La marca de carrera permanece intacta. Después se puede intentar una bajada completa con lo aprendido.

En cada pista se guardan por separado las mejores marcas con y sin asistencia y sobre nieve pisada, dura o suelta. Se puede competir contra la propia trayectoria y ver la diferencia de tiempo al pasar por el mismo punto. La barra de progreso indica dónde van los dos esquiadores. La comparación numérica incluye las penalizaciones. El rival reproduce el movimiento en tiempo de pista. Las marcas de la física anterior siguen visibles con su propia etiqueta.

La progresión propuesta consiste en completar el recorrido sin rescate, cruzar al menos el 70 % de las puertas, enlazarlas todas y después mejorar el tiempo. Las pistas están disponibles desde el principio. No hay vidas, esperas, recompensas aleatorias ni obligación de conectarse cada día.

## Un día en Cerler

**Elegir la siguiente bajada.** La primera decisión se toma a pie de pista. Desde El Molino, la llegada a El Mirador abre una bajada corta a Cota 2000. Desde Ampriu se puede subir a Basibé y buscar el enlace a Castanesa. El plano recuerda qué parte de la estación se ha recorrido. La progresión consiste en encontrar un circuito propio y volver a la base por otro camino. El cronómetro de competición, el rival grabado y la práctica siguen en Descenso.

**Del perfil a la nieve.** El [perfil de portada](fuentes/perfil_pista.js) cruza distancia sobre el relieve, longitud en planta y altitud de los cuatro CSV. El cursor parte del centro del máximo sostenido en 50 m horizontales. Al recorrer el gráfico se interpola la distancia en planta antes de situar la marca sobre el eje de pista. La [prueba de correspondencia](pruebas/portada.mjs) compara la proyección con los 4.468 registros originales. El error inferior al centímetro describe esa conversión interna. La precisión del levantamiento y del trazado es otra cuestión.

**El apoyo del esquiador.** Una orden de giro o freno en Jornada activa el [control de cantos](fuentes/dinamica.js) antes de aplicar la guía. Al cambiar de dirección las piernas se recogen y vuelven a extenderse. Cada esquí gana agarre según la carga, la inclinación, la distancia recorrida y el deslizamiento lateral. Al cambiar de canto se reinicia el apoyo. La distancia característica de 2,5 m es un parámetro de la simulación. La mano interior anticipa el siguiente movimiento y la carga de cada esquí regula el surco. Frenando recto se abre la cuña. Con velocidad y giro decidido se pasa al derrape en paralelo. Las contrarrelojes conservan sus condiciones de récord.

El [ensayo de Labert](pruebas/virajes.mjs) parte del metro 410 a 17 m/s, sin guía y con nieve pisada. Con **D** durante 1,2 s se sale a 59,4 km/h tras girar 34,7°, con 16° de deriva. Con **D** durante 0,4 s y **D + Mayús** durante 0,8 s se sale a 64,7 km/h tras girar 32,4°, con 1° de deriva. Se describe un giro un poco más abierto y se pierde menos velocidad en la nieve. Son dos maniobras simuladas. El ajuste de la sensación al esquiar sigue necesitando pruebas con jugadores.

**Enlazar virajes.** La primera meta de técnica consiste en hacer tres giros seguidos, alternando el canto. En las siguientes bajadas se propone superar la mejor serie de la jornada. Se empieza de nuevo en cada salida. La ventana de cuatro segundos permite corregir el rumbo y elegir dónde iniciar el siguiente apoyo. El indicador se retira durante los cruces y se puede ocultar en los ajustes. Las puertas y las marcas de competición tienen su propio modo.

El [detector](fuentes/virajes.js) observa el mando y la física a 120 Hz. Para reconocer un viraje exige al menos un cuarto de segundo continuo, 1,5 m sobre nieve y 10° de giro atribuible al jugador. La orden de giro debe alcanzar 0,25 en la escala normalizada de 0 a 1 después de aplicar la zona muerta y la respuesta del mando. La velocidad mínima es de 3 m/s. Comprueba el apoyo exterior, la orientación, el sentido de la fuerza y los límites izquierdo y derecho de la pista. Los pasos de vuelo, recepción, frenada fuerte y derrape excesivo interrumpen la acumulación del arco. Una curva sostenida solo cuenta una vez. Son criterios de juego para dar respuesta a una acción deliberada. La [prueba de virajes](pruebas/virajes.mjs) compara la trayectoria con la de la simulación sin detector y comprueba entradas a 20, 60, 120 y 144 Hz.

**Qué se puede enlazar.** El [generador](herramientas/jornada.py) recorre las vías de OpenStreetMap en el sentido de bajada y corta los tramos en vértices compartidos. Las 41 combinaciones de la [red](datos/jornada.json) usan 57 ejes distintos. Algunas comparten gran parte del trazado. Los nombres cortos que distinguen combinaciones y el color del tramo más difícil orientan en el juego. La lista de salidas depende de la última llegada y permite alcanzar cualquiera de las 15 zonas desde las demás. Los desplazamientos entre ejes dentro de una zona se indican por su separación horizontal a partir de 20 m. Se resuelven al iniciar la siguiente actividad.

**Volver a la base.** El [plan de vuelta](fuentes/red.js) usa las mismas 50 opciones de llegada y salida. Al comparar dos caminos se prefiere el que acumula menos negras. Si empatan, se comparan las rojas, después las azules y por último la cantidad total de tramos. Dijkstra con pesos en base 16 permite ordenar esos costes porque un camino simple por las 15 zonas tiene hasta 14 tramos. Se recalcula desde la última llegada y solo se preselecciona la siguiente salida. Los controles, el guiado y los contadores de trayecto funcionan igual.

**El cruce.** El [selector de ramal](fuentes/forfait.js) ordena izquierda y derecha por el rumbo que toma cada eje a 45 m del vértice común. La distancia de aviso crece con la velocidad. Una decisión explícita tiene prioridad. Si se está esquiando hacia un lado, se comprueban desplazamiento lateral, dirección de la velocidad e intención de giro. El guía anticipa la curva. En manual se decide a 6 m del cruce. Sin elección explícita, durante los primeros 36 m se admite el otro ramal si el esquiador avanza por él y su eje queda claramente más cerca. La indicación en la nieve se oculta si hay un cambio de rasante delante.

En el cambio se conserva el esquiador con posición, velocidad, vuelo, carga, reloj y huellas. Se actualiza la proyección sobre el nuevo eje. Los [acompañantes](fuentes/grupo.js) salen con distintos ritmos y un destino propio. Su movimiento es una simulación simplificada. Anticipan curvas y frenadas a partir de la energía y de la curvatura, buscan paso junto al jugador y comprueban las protecciones. El integrador completo se dedica al jugador.

**Medir la jornada.** Se suman desplazamientos tridimensionales de los esquís a 120 Hz, con el vuelo y sin el salto de posición de cada recuperación. El desnivel es la diferencia entre las cotas del inicio y del final. El resumen guarda también el tiempo sobre la pista y la velocidad máxima. La longitud de la tarjeta se calcula sobre el eje del MDT antes del acondicionamiento. Puede diferir de lo que esquíes. El [registro](fuentes/forfait.js) solo admite trayectos acabados y consecutivos desde una de las dos entradas.

**Subir en la silla.** El [sonido de la línea](fuentes/sonido.js) toma la posición de cada rodillo del lado ascendente. Se oyen el viento, el cable, el paso por los apoyos y la proximidad de las estaciones. A 4× y 12× se reduce el peso de los impulsos. La pausa y el altavoz afectan también al remonte. La [prueba de sonido](pruebas/sonido.mjs) recorre las 840 posiciones de las nueve líneas.

**Recordar el día.** La [postal](fuentes/postal.js) se compone al pedirla. Encuadra los ejes completados sobre el mapa con el norte arriba y la misma escala en ambos ejes. Una bajada repetida ocupa un solo trazo en el dibujo y se suma en cada ocasión a las cifras del día. Basta con guardar la secuencia de llegadas y sus contadores en el dispositivo.

### Qué cuesta preparar una bajada

El [depósito de nieve](fuentes/red.js) agrupa las salidas en 25 familias. Descarga una vez los bloques comprimidos al entrar en Jornada. Solo descomprime el rectángulo que abarca los ramales de la salida elegida, con margen. Al cambiar rápido de tarjeta se conserva la última petición. Un trabajador local entrega las alturas al hilo principal. Si el navegador impide crear el trabajador se usa el mismo código en el hilo principal. Al llegar se liberan las referencias de la bajada anterior. La [caché de relieve](fuentes/relieve.js) identifica la superficie sin retener su matriz de alturas.

Los 960 bloques de 128 m de lado comparten los nodos de borde. La nieve procede del MDT de 50 cm filtrado con una desviación de 1,2 m y muestreado a 1 m, con alturas en pasos de 1/64 m. La [prueba de nieve](pruebas/nieve.mjs) compara los 1.828 bordes adyacentes y las 3.250.468 alturas de las cuatro contrarrelojes. Los valores conservados son idénticos.

En WebGL 2, el detalle de pisado de todos los ramales comparte una textura de 320 × 320 × 4 bytes, unos 400 KiB. La ventana se desplaza en pasos de 96 m. En CPU se actualiza una ventana del mismo tamaño cada 128 m para respetar la capacidad del campo de distancias de WebAssembly. El detalle lejano procede de la cobertura general y la física conserva todo el terreno de la bajada, independientemente de la resolución de pantalla.

## Montaña libre

En [el mapa](fuentes/atlas.js) puedes partir de una de las quince zonas o tocar la ladera. El [punto de salida](fuentes/libre.js) apunta en el sentido de la pista o hacia la máxima pendiente local. Con un obstáculo delante se busca un pasillo de seis metros en un radio de hasta 28 m. En un embarque se empieza en reposo. Durante la primera selección se prepara el terreno de la vista elegida en los huecos de tiempo del navegador.

El jugador puede abandonar cualquier eje. El buscador localiza los tramos cercanos en celdas de 128 m. Una franja de ocho metros alrededor del borde estimado interpola los parámetros de nieve hasta la nieve suelta. Las 960 teselas de la [capa de nieve](fuentes/nieve_abierta.js) comparten el relieve de contacto y el de dibujo. En los 24 m junto a un borde sin vecina se mezclan las cotas con el modelo general. Las discrepancias de nieve real se deben contrastar en invierno.

El [tráfico](fuentes/grupo.js) distribuye 219 esquiadores virtuales en 25 recorridos. Se consultan las posiciones próximas al jugador y se pueden desactivar los acompañantes. Al chocar o alcanzar el borde del recorte, se recupera una posición anterior de apoyo, habitualmente entre nueve y dieciocho metros atrás. La distancia esquiada excluye ese traslado. La huella y la serie de virajes orientan a quien vuelve a abrir el mapa.

La flecha de remonte marca el rumbo directo al embarque. A un máximo de 88 m, con los esquís en el suelo y a 4 m/s o menos, se habilita el acceso a la silla. El radio cubre las explanadas de llegada del modelo. El trayecto se suma al recuento al llegar arriba. La [ruta opcional de Gallinero a El Molino](fuentes/valle.js) señala cinco pasos. Con los mismos mandos, la posición y la velocidad son idénticas con y sin indicaciones. [Cómo se contrastó el trazado](AVANCE.md#4--cuánto-mide-la-ruta-al-valle).

## Qué vuelve difícil una pista

La dificultad es el margen disponible para elegir una trayectoria y corregirla. En una curva que empieza a 30 m, a 36 km/h hay tres segundos para prepararse. A 72 km/h hay uno y medio. Si el radio es 25 m, la aceleración lateral necesaria aumenta de 4 a 16 m/s². En el modelo del juego ese segundo giro ya exige reducir velocidad o abrir la curva.

Las cuatro bajadas comparten gravedad, resistencia del aire, fricción y límite de giro. El color informa. La dificultad se siente por la forma del terreno y por las decisiones que exige el circuito.

| Circuito de referencia | Longitud sobre el MDT | Desnivel neto | Máx. en 50 m | Puertas | Decisión que se practica |
| --- | ---: | ---: | ---: | ---: | --- |
| Debutante Ampriu · verde | 239 m | 37 m | 14,5° | 5 | Iniciar un giro corto y volver al centro |
| Labert · azul | 1.800 m | 483 m | 21,9° | 13 | Conservar la velocidad durante una diagonal larga |
| Cogulla · roja | 1.341 m | 372 m | 22,3° | 14 | Cambiar de canto antes de la siguiente puerta |
| Marmotas · negra | 1.308 m | 435 m | 32,1° | 17 | Llegar con impulso al rellano y frenar antes de una combinación cerrada |

Labert tiene más desnivel y longitud que Cogulla. Sus máximas inclinaciones medias en una ventana horizontal de 50 m solo difieren en 0,4°. En el tramo final de Labert, varias puertas están separadas por unos 130 m. En Cogulla esa separación ronda los 90 m y hay menos margen lateral. En la combinación de Marmotas se reduce a 53–56 m, con unos 9,4 m de abertura. A 72 km/h sobre una superficie plana, 54 m se recorren en 2,7 s. Con pendiente cambia la relación entre velocidad sobre la nieve y distancia horizontal.

Esas puertas, las balizas y la recuperación a 35 m del eje en los circuitos son reglas del juego. En Cerler todavía hace falta verificar anchuras útiles, cruces, peraltes, obstáculos, visibilidad y bordes de nieve. Los colores combinan los ejes de OpenStreetMap con el [inventario de dificultades](datos/inventario.json). La [revisión de los tres sectores](AVANCE.md#5--qué-cubre-cada-sector) explica qué nombres siguen en duda.

### Cuánto ayudan los controles

**Con guía** se orientan los esquís hacia el eje y se modera la velocidad antes de curvas. Para acertar las puertas desplazadas sigue siendo necesario dirigirlos. **Sin ayudas** se delegan las dos decisiones en quien juega. La línea azul se puede apagar en cualquiera de los dos modos.

En una recta, la frenada automática empieza cerca de 79,4 km/h. En una curva se anticipa en función de la velocidad y del cambio de rumbo. Cuando la dirección solicitada alcanza el 10 % del recorrido útil, la corrección opuesta deja al menos la mitad de esa orden. La postura y la velocidad de giro conservan su inercia. Al volver al centro se recupera gradualmente la asistencia. En Montaña libre siempre se esquía en manual.

Un piloto de prueba emite órdenes de teclado a 30 Hz y apunta a una posición futura. La tabla cuenta las puertas acertadas sobre nieve pisada. El último ensayo combina dos cambios, mirar menos lejos y prescindir de la frenada, por lo que su resultado mide el efecto conjunto.

| Entrada simulada | Ampriu | Labert | Cogulla | Marmotas |
| --- | ---: | ---: | ---: | ---: |
| Guía sola, sin tocar los controles | 4/5 | 8/13 | 6/14 | 3/17 |
| Guía con giros y frenadas | 5/5 | 13/13 | 14/14 | 17/17 |
| Dirección manual con anticipación y frenada | 5/5 | 13/13 | 14/14 | 17/17 |
| Dirección manual tardía y a fondo | 5/5 | 13/13 | 14/14 | 13/17 |

Con anticipación y frenada, el piloto cruza las 49 puertas con y sin guía en cada uno de los tres tipos de nieve. Al girar tarde en Marmotas acierta 13 de 17 sobre pisada, 12 sobre dura y 13 sobre suelta. En pisada tarda 64,87 s y suma 8 s por fallos. Los 72,87 s finales mejoran los 73,25 s de la bajada manual limpia de referencia. Sigue siendo posible ganar tiempo arriesgando. Conviene comprobar con jugadores si la penalización compensa los atajos. La bajada de referencia no es un tiempo óptimo.

Las referencias para proponer el siguiente objetivo son 20 s, 1 min 38 s, 1 min 15 s y 1 min 14 s. Son metas provisionales de diseño. Se pueden consultar los [resultados completos](datos/simulaciones.json) y el [ensayo reproducible](pruebas/fisica.mjs).

## Cómo se siente el movimiento

**Contacto con la montaña.** La [simulación](fuentes/dinamica.js) avanza 120 pasos por segundo, independientemente de los fotogramas que pueda dibujar el navegador. Los dos esquís leen por separado la altura bajo la espátula, el patín y la cola. A partir de esas seis muestras se estima la pendiente en el sentido de avance, la inclinación transversal y la distribución de peso. La nieve de carrera parte del MDT de 50 cm, suavizado y muestreado a 1 m. Una [interpolación B-spline cúbica](fuentes/pista.js) evita que las diagonales de los triángulos del dibujo se perciban como pequeños baches.

**Entrada y salida de una curva.** En un giro a la derecha, el esquiador cambia de canto, adelanta la presión y carga progresivamente el esquí izquierdo. Cada esquí responde según su carga, el ángulo de canto y el ángulo entre la tabla y la trayectoria. Si se pide más fuerza lateral de la que admite la nieve, las colas empiezan a deslizar. A mayor velocidad, el mismo apoyo necesita más espacio. Se puede frenar en cuña o combinar giro y freno para derrapar. Las barras I y D, la anchura de las huellas, la nieve que se levanta y el sonido de cada lado permiten corregir el gesto sin abrir ningún menú.

**Impulso y postura.** Las bajadas completas empiezan desde parado. Durante los primeros ocho metros, como máximo cuatro segundos, los bastones ayudan a salir de la plataforma. Se interrumpe la ayuda al frenar, preparar un salto o ganar velocidad. La práctica de una puerta recupera la velocidad con la que se entró en ese tramo. En un rellano, mantener ↑ inicia ciclos de empuje con los bastones a baja velocidad. La guía puede iniciarlos automáticamente al quedarse casi parado. En manual, sin desnivel ni impulso, el esquiador en reposo se queda quieto. A más velocidad, ↑ baja el cuerpo y reduce la resistencia aerodinámica, que crece con el cuadrado de la velocidad. Se puede suavizar el giro y la frenada con Mayús o graduarlos con un arrastre sobre la nieve o un mando.

**Movimiento del esquiador.** [El cuerpo](fuentes/cuerpo.js) se integra a 120 Hz con la física. Los tobillos inician el cambio de canto, el peso cruza hacia el nuevo esquí exterior y la cadera acompaña. La mirada anticipa el giro y los hombros contrarrotan. La presión, la inclinación, la velocidad de cada gesto y el contacto de ambas botas alimentan la [postura articulada](fuentes/esquiador.js). Un brazo puede recuperar una palada interrumpida por el freno desde su posición actual. La práctica de una puerta conserva la velocidad de flexión y de giro de las articulaciones.

**Despegue.** Cuando el terreno cae y los esquís pierden apoyo, se despega por inercia. En un salto voluntario la carga crece hasta 0,5 s. Al soltar, el impulso de referencia va de 1,50 a 3,19 m/s, modulado por el apoyo, el derrape, el freno y la nieve. Cerca del reposo se dirige en vertical y a velocidad de descenso, según la normal de la ladera. El movimiento de las piernas desplaza las botas respecto al punto simulado. Las tablas se retrasan al extender las piernas y suben al recogerlas. La cámara y el modelo comparten este desplazamiento, que se guarda también con el fantasma.

**Vuelo y recepción.** La gravedad y el arrastre determinan el vuelo. Girar orienta las tablas sin redirigir la trayectoria. Soltar el giro y mantener ↑ ayuda a alinearlas. El tiempo estimado hasta el suelo sirve para adelantar la extensión de las piernas y leer la inclinación de llegada. El contacto real se calcula por bisección contra la nieve. Solo la fracción del paso posterior al contacto aplica la flexión del impacto. La velocidad de salida queda limitada por la componente tangencial y disminuye con la desalineación y el golpe. La distancia de vuelo se mide en horizontal. Se registran vuelos de más de 0,29 s y saltos voluntarios de más de 0,08 s.

**Referencias del gesto.** Los ejercicios de [salto en recta](https://psia-c.org/education/alpine/alpine-resources/straight-run-leapers/) y [cambio de giro con salto](https://psia-c.org/education/alpine/alpine-resources/short-turn-leapers/) de PSIA-AASI Central orientan la secuencia de extensión, giro de los pies y recepción. La diferenciación entre ambas piernas se apoya en [este estudio de la cinemática de los esquiadores](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2020.00056/full). Las constantes se ajustaron en el juego. La postura es una aproximación articulada, sin captura de movimiento.

**Cámara y cuerpo.** En tercera persona el encuadre sigue el relieve durante los saltos cortos. En vuelos grandes se limita el desplazamiento del punto de mira a 82 cm para mantener al esquiador en plano. El visor sigue con amortiguación el movimiento del pecho y la cadera. Al despegar se cortan los surcos y el sonido de contacto. Queda el viento. La cámara estable conserva el horizonte y el campo de visión.

**Pruebas.** [La secuencia de gestos](pruebas/gesto.mjs) comprueba el movimiento por paso del casco, las manos, las rodillas y las puntas de los bastones, el impulso desde parado, dos saltos seguidos, el encuadre y la disipación de energía. Reproduce las mismas entradas a 10, 30, 48, 60, 90, 120 y 144 Hz. Con `npm run test:gesto` se añaden diez puntos de salida por pista, tres velocidades y tres nieves. Se comprueba que las 360 recepciones terminan sin rescate y se acota la penetración visual de las tablas. Estas pruebas miden continuidad y estabilidad de la simulación. La cadencia de dibujo depende del equipo.

### Qué mide el velocímetro

El movimiento usa metros en los tres ejes. Una bajada de 30° a 72 km/h recorre 20 m de trayectoria por segundo. En ese segundo avanza 17,32 m en planta y baja 10 m de cota. Si el esquiador cruza la pista también recorre distancia lateral. El avance por el eje de puertas solo sirve para ubicarlo en el circuito.

En la nieve, cada paso ajusta el avance horizontal hasta que la longitud 3D coincide con la integral de la velocidad. En vuelo se combinan la velocidad horizontal y la vertical. En el paso de recepción se busca el instante de contacto con la superficie, se registra el máximo anterior al impacto y se resuelve el resto del paso en la nieve. Los parciales y el paso por puerta usan la velocidad interpolada en el cruce.

La [postura visible](fuentes/movimiento.js) interpola las últimas dos posiciones resueltas. Su tiempo de referencia va un paso, 8,33 ms, detrás del reloj físico al avanzar. El velocímetro, la animación y la cámara comparten ese instante. A 90 Hz esto evita alternar movimientos de un paso y dos pasos consecutivos. Un rescate reinicia el historial para evitar interpretar el traslado como un pico de velocidad. Las salidas antiguas a 5,1 m/s quedan separadas en el historial.

La [comprobación numérica](pruebas/velocimetro.mjs) calcula la longitud de los desplazamientos durante giros, frenadas, vuelos y recepciones. Además, la [prueba del navegador](pruebas/medicion.js) registra el texto real del marcador, la posición visible y el tiempo de cada imagen. La diferencia entre una velocidad instantánea y la media de un intervalo puede crecer en una recepción o un cambio brusco de dirección. Las [mediciones](Mediciones-Cerler.html) incluyen esos intervalos.

La prueba de navegador conserva dos estimaciones por segundo. La primera promedia las velocidades de los extremos de cada intervalo entre imágenes. La segunda, desde la versión 1.2, divide el intervalo cuando hay un impulso o una recepción y mide cada parte con su duración. A 20 FPS y con un aterrizaje a los 367 ms, pasar de 20 a 12 m/s de golpe introduce 0,2304 km/h de error en el promedio de un segundo si se supone que el cambio ocurrió a mitad de la imagen. La [prueba de integración](pruebas/integracion.mjs) reproduce ese caso y detecta también un error deliberado del 3 % en la distancia. Las dos estimaciones usan los mismos tiempos del navegador. La lectura del marcador se contrasta por separado.

### Sensación de velocidad

A 70 km/h se recorren 19,44 m por segundo. En una recta con el cuerpo recogido, la vista de [primera persona](fuentes/camara.js) se sitúa aproximadamente a 1,07 m de la nieve. En seguimiento la distancia horizontal entre la cámara y las botas baja de 5,61 m en la versión anterior a 3,74 m. La variación de apertura se limita a partir de 86,4 km/h. Ninguna de estas operaciones interviene en la simulación.

Las [huellas de otros giros](fuentes/huellas.js) ocupan un mapa de 256 × 256 muestras. En WebGL, los canales libres del ruido guardan el relieve transversal y el tono de la nieve apartada. Se mezclan dos orientaciones en el espacio de la montaña y las marcas desaparecen gradualmente entre 8 y 32 m de distancia. En WebAssembly se reutiliza la primera capa de 16 m con la iluminación precalculada. Las balizas de los márgenes se alternan cada 10,5 a 15 m antes de excluir las zonas ocupadas, los cruces y las puertas. Sus posiciones son escenográficas.

El [sonido estéreo](fuentes/sonido.js) varía según la velocidad, la postura y el apoyo en cada esquí. La rugosidad se promedia en celdas de medio metro para que los cristales individuales no produzcan chasquidos. Al pasar cerca de un cartel, una baliza o una red, el aire se oye más por ese lado. Una loneta de una puerta sólo suena en contrarreloj. El impulso del bastón y los aterrizajes tienen su propia respuesta.

La [prueba de movimiento visual](pruebas/velocidad_visual.mjs) compara puntos del suelo en una pantalla de 1920 × 1080 a 60 Hz. En una pendiente de 20° y en posición baja a 70 km/h, las 16 referencias pasan de recorrer una media de 115,3 a 138,0 píxeles por imagen en primera persona y de 25,0 a 37,7 en seguimiento. Es una medida geométrica. La [comparación de Labert](Velocidad-Cerler.html) permite valorar la sensación con el mismo recorrido y sonido opcional. Se grabó fotograma a fotograma y queda separada de las mediciones de fluidez en tiempo real.

### Qué se ve en una pala

Al girar la cámara tanto como la propia ladera se perdía la referencia de la vertical. En primera persona la mirada compensa el 59 % de la caída adicional por encima de 4°, con límite de 22,8°. En seguimiento compensa el 38,9 %, con límite de 13° y una segunda restricción para conservar las botas en el encuadre. En formato apaisado el campo vertical dinámico va de 79° a 87,5° en primera persona y de 61° a 69° en seguimiento. En cámara estable es de 81° y 61° respectivamente. A 57,6 km/h, en el metro 804 de Marmotas, la mirada pasa de 47,4° a 31,3° bajo la horizontal. Los esquís ocupan las mismas coordenadas y la montaña conserva su escala métrica.

Para contrastar el relieve se comparan las mismas coordenadas del [modelo del CNIG](https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm), de los triángulos dibujados y del contacto suavizado de los esquís. En Marmotas, entre los metros horizontales 791 y 841 del eje, se obtienen respectivamente 32,08°, 31,97° y 31,96°. En los 10 m que comienzan en el metro 799 se alcanzan 37,04°, 36,54° y 36,50°. El primer tramo equivale a un 62,67 % de pendiente del terreno. La nieve de una fecha concreta puede cubrir o suavizar los cambios cortos de rasante. Los [perfiles](datos/pendientes.json) permiten comprobar las cuatro bajadas. La tecla **I** toma diez metros en la dirección del esquiador, que puede diferir del eje y de la línea de máxima caída.

### Cómo se ha calibrado

En una pendiente uniforme de 15°, partiendo de 72 km/h y manteniendo el freno, la distancia horizontal hasta parar es de 31,99 m en pisada, 41,10 m en dura y 27,87 m en suelta. En otro ensayo, al saltar a 54 km/h sobre una pendiente de 12°, la velocidad de salida de la recepción es de 58,62 km/h al flexionar, 54,74 km/h al seguir erguido y 48,49 km/h al caer de través. Son resultados de [ensayos del juego](pruebas/dinamica.mjs) sobre planos sintéticos. No sirven para estimar distancias de seguridad en una pista real.

La distinción entre canto y ángulo de ataque sigue el análisis de [Reid y colaboradores](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2020.00025/full). El reparto del apoyo se inspira en las [mediciones de presión bajo los pies en eslalon gigante](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0176975). Para separar la fricción de deslizamiento de la resistencia del aire se han consultado [ensayos de esquís sobre nieve](https://www.frontiersin.org/journals/mechanical-engineering/articles/10.3389/fmech.2021.728722/full) y un [modelo aerodinámico de esquí alpino](https://www.mdpi.com/2504-3900/2/6/310).

La masa de 82 kg, el radio de cotas de 18,5 m y los coeficientes de cada nieve son ajustes del juego. Los dos apoyos mueven un único cuerpo. Se aproxima la flexión de las tablas y las piernas. Quedan fuera la torsión de los materiales, la deformación permanente de la nieve y el equilibrio muscular completo. La calibración en Cerler con observaciones de invierno y personas esquiando sigue pendiente.

## La estación vista desde los esquís

La primera referencia de velocidad es lo que pasa por los lados de la cámara. En la salida de Cogulla se reconoce el remonte y el cruce hacia Cota 2000. En Labert, el cambio de escala se aprecia al entrar en el bosque. En Ampriu se ven las colas, las cintas y los principiantes. En Marmotas la pista queda expuesta por encima del bosque. La posición de los objetos se expresa en los mismos metros que el terreno. Las dos cámaras de carrera comparten la pista, el personaje y los puntos de contacto.

En **Esquí libre** se puede volver al mismo punto sin puertas ni reloj de competición y cambiar de cámara para comparar referencias. En la configuración se escogen por separado la conducción asistida, el estado de la nieve, la luz y la presencia de otros esquiadores. En **Contrarreloj** se conserva la trazada de competición y se guarda una marca por combinación de pista, asistencia y nieve.

### Cómo se construye el paisaje

| Capa | Información de partida | Reconstrucción para el juego |
| --- | --- | --- |
| Arbolado | [LiDAR de 2023](datos/vuelo.json) en el entorno de pistas, [CHMv2](datos/Alturas_copas_CHMv2.tif) como complemento | [Detección de máximos de copa](herramientas/copas_laser.py) y [filtrado](herramientas/bosque.py). Hay 89.064 copas derivadas del vuelo y 42.844 del modelo complementario. La posición individual y la especie son estimaciones. |
| Roca y fondo de valle | Rugosidad del MDT, [ortofoto PNOA y ESA WorldCover](datos/origen_coberturas.json) | [Estimación de afloramientos](herramientas/coberturas.py), densidad del bosque, agua y variación de la nieve en cotas bajas. |
| Remontes | Ejes de [OpenStreetMap](datos/Entorno_OSM.geojson), [medidas extraídas del vuelo](datos/estructuras.json) y [fichas de remontes](https://www.skiresort.info/ski-resort/cerler/ski-lifts/) | [Ajuste de cotas y flechas](herramientas/estacion.py) por vano, comprobación del paso de cada silla sobre las tres mallas. En los huecos sin observaciones se estiman apoyos y curvaturas. |
| Edificios | 55 contornos de la extracción OSM y retornos de altura de 36 edificios | [Reconstrucción de cubiertas y fachadas](fuentes/refugios.js). Se estima el alero y se aproxima el tejado por faldones o por un conjunto de alturas según la regularidad de la nube. |
| Orientación | Trazados, nombres y dificultad de referencia de las pistas | [Señalización](fuentes/balizas.js) con 64 carteles, 242 balizas, redes y 22 equipos de nieve. Las posiciones, la numeración y las puertas de cronometraje son virtuales. |
| Nieve | El eje de cada pista y el relieve cargado en ese momento | [Campo local de distancias](fuentes/pisado.js) de 160 m de lado para colocar juntas, estrías y huellas anteriores. Cada cola abre un surco que se estrecha al tomar canto, se ensancha al derrapar y se interrumpe en vuelo. |

En Labert se estrecha la franja derecha de nieve pisada donde se aproxima la arboleda, en particular cerca de los metros 1.040–1.085. La [función de anchura](fuentes/lindes.js) reserva espacio a las ramas y cambia de forma gradual. El eje y las cotas se conservan. Este ajuste recupera doce copas cercanas que quedaban dentro de una franja de despeje uniforme. Para conocer el borde exacto de una pista concreta haría falta medirlo en invierno.

El terreno central procede de la malla de 50 cm. Para las crestas se han reproyectado [16 recortes MDT05](datos/origen_sierra.json) a ETRS89 / UTM 31 N. La superficie lejana se enlaza con Copernicus GLO-30. En [50.250 muestras comunes](datos/control_sierra.json) la mediana de la diferencia absoluta de altura entre los dos modelos del IGN es de 0,41 m y el percentil 95 de 1,48 m. Se trata de una comprobación de registro entre fuentes con resolución y antigüedad distintas.

Durante la exploración invernal, [43 esquiadores](fuentes/bajadas.js) se reparten entre las cuatro pistas, además de los principiantes de las cintas. En la compilación se [simulan dos trazadas por pista](herramientas/trazadas.mjs) con la misma dinámica a 120 Hz que utiliza el jugador. Se guardan muestras a 5 Hz de posición, orientación, flexión, derrape y reparto de carga. El navegador interpola las trayectorias y ajusta cada postura al relieve local. Las contrarrelojes quedan libres de este tráfico.

La [cámara de seguimiento](fuentes/espectador.js) recorre las mismas muestras y se puede detener o desplazar en el tiempo. Al saltar a un instante se reconstruye únicamente la [estela visible](fuentes/estela.js) con la presión y el deslizamiento de ambos esquís. La [prueba de visitantes](pruebas/visitantes.mjs) verifica la separación entre esquiadores cada 50 ms y la distancia a los obstáculos de la escena.

Durante el esquí libre, [un grupo de tres a nueve esquiadores](fuentes/bajadas.js) se reparte por delante del jugador. La maniobra para apartarse se decide en la simulación y se mantiene hasta que termina el cruce. Las personas que llegan a meta reducen la velocidad y se apartan a los márgenes. Si hay contacto con otra persona o con un obstáculo sólido se recupera una posición anterior de la misma pista. Se comparten los obstáculos fijos con la cámara a pie. El polvo y las huellas siguen al visitante cercano cuando la calidad de dibujo lo permite.

### Suelo de los accesos y edificios principales

La edición autónoma incluye [trece recortes a 1 m](herramientas/preparar.py) obtenidos tomando uno de cada dos nodos del MDT en ambos ejes. Cubren las tres bases y las dos terminales de cada uno de los nueve telesillas. En los 16 m exteriores de cada recorte se pasa gradualmente a la malla general. El relieve, la marcha a pie y los anclajes comparten el [mismo muestreo](fuentes/dem.js). Al entrar en un andén se aplica además la superficie construida para la animación.

La [prueba de los accesos](pruebas/bases.mjs) compara los 574.797 nodos interiores con la edición de 50 cm, comprueba los cuatro lados de cada recorte y coteja los vértices dibujados a seis niveles de detalle. En ventanas de 45 × 45 nodos centradas en los 18 extremos, la raíz del promedio de las diferencias cuadráticas entre la versión anterior de 16 m y la actual es de 0,768 m. Es una comparación entre resoluciones de los mismos datos.

En 36 de las 55 huellas hay datos suficientes de clase 6 del vuelo para ajustar tejados. En 23 se utilizan planos simples y en nueve se aproxima la superficie mediante una retícula. Para las otras cuatro, la [separación por alas](herramientas/cubiertas.py) conserva los saltos de altura entre tejados que una retícula continua transformaría en rampas. Se han modelado 128 triángulos y 50 muros entre cubiertas en estas cuatro huellas. Las 19 restantes usan tejados generados a partir de la planta del edificio.

| Edificio | Retornos interiores | Mediana de la diferencia absoluta | Percentil 90 |
| --- | ---: | ---: | ---: |
| El Molino | 4.241 | 2,7 cm | 10,8 cm |
| Ampriu, edificio de servicios | 3.280 | 2,5 cm | 7,1 cm |
| Ampriu, restaurante | 2.059 | 2,0 cm | 5,2 cm |
| Cota 2000 | 6.221 | 1,7 cm | 7,1 cm |

La [comparación](pruebas/comprobar_cubiertas.py) interpola la altura de los triángulos finales en los 15.801 puntos de clase 6 situados al menos 21,5 cm dentro del contorno final. Mide el ajuste a la propia nube que se usó para modelar. Una validación de la altura absoluta, de las fachadas o del estado actual requeriría observaciones independientes.

En la cafetería de Ampriu se ha retirado la parte de la envolvente cartográfica donde se observó suelo delante del acceso. La [memoria del estudio de arquitectura](https://benasquearquitectura.com/Proyecto.aspx?idProyecto=4835) documenta la cubierta diagonal y los tres niveles del restaurante. La piedra, el vidrio, las carpinterías, los vanos y las letras se reconstruyen en [la escena](fuentes/refugios.js) con proporciones estimadas. Las fotos consultadas sirven de referencia visual.

### Qué se ha podido medir en los remontes

El [procesado del vuelo](herramientas/laser.py) lee 200.471.116 puntos en 20 km², incluidos los nueve ejes de telesilla y las cuatro bajadas. La [restitución](herramientas/restituir.py) busca parejas de ramales y travesaños, y descarta indicios sin suficiente continuidad. Ocho telesillas tienen observaciones en 2023. El Sarrau actual se construyó más tarde.

En los [datos de ajuste](datos/estructuras.json) se conservan 79 observaciones de altura de apoyos y 676 muestras repartidas en 72 vanos. Al comparar con la geometría final, la diferencia absoluta mediana es de unos 14 cm en los apoyos y 8 cm en las muestras del cable. Hay desviaciones locales de varios metros, hasta 3,66 y 4,32 m respectivamente. Estas diferencias se calculan sobre los mismos datos usados para ajustar el modelo. La exactitud real necesita un levantamiento independiente.

| Telesilla | Plazas | Tipo de pinza | Pilonas del modelo | Velocidad en línea usada en la animación |
| --- | ---: | --- | ---: | ---: |
| Robellons | 4 | Fija | 10 | 2,3 m/s |
| Cogulla | 4 | Fija | 15 | 2,3 m/s |
| El Molino | 4 | Desembragable | 26 | 5 m/s |
| Sarrau | 4 | Fija | 10 | 2,3 m/s |
| Basibé | 6 | Desembragable | 22 | 5 m/s |
| Gallinero | 4 | Desembragable | 13 | 4,2 m/s |
| Batisielles | 4 | Desembragable | 17 | 5 m/s |
| Rincón del Cielo | 6 | Desembragable | 14 | 5 m/s |
| Castanesa | 6 | Desembragable | 13 | 5 m/s |

En Castanesa se contrastaron el [anuario del fabricante](https://www.doppelmayr.com/wp-content/uploads/2023/07/Yearbook_2022_ESP_web.pdf#page=89) y las [13 pilonas publicadas durante la obra](https://www.heraldo.es/noticias/aragon/huesca/2021/10/24/cerler-completa-las-obras-del-telesilla-a-castanesa-en-su-primera-ampliacion-en-22-anos-1528502.html). El modelo agrupa dos referencias contiguas del mapa en una sola cabecera e incorpora dos apoyos detectados en el vuelo. En Sarrau se tomaron del [anuario de Doppelmayr](https://www.doppelmayr.com/wp-content/uploads/2026/04/Jahrbuch-2026_Einzelseiten_RGB_96dpi_DE.pdf#page=114) los 824 m de longitud, 327 m de desnivel y 2,3 m/s. Se usaron también las [diez pilonas descritas durante la obra](https://www.diariodelaltoaragon.es/noticias/comarcas/2025/11/03/el-nuevo-telesilla-sarrau-modernizara-el-transporte-1867148-daa.html) y el [anteproyecto publicado en el BOA](https://www.boa.aragon.es/cgi-bin/EBOA/BRSCGI?CMD=VEROBJ&MLKOB=1405733400808&type=pdf#page=2) para la separación de los ramales. Cuatro apoyos se han interpolado. El emplazamiento de la cabecera inferior es aproximado.

### Movimiento y modelado

Hay nueve telesillas, cuatro arrastres y seis cintas. En las seis instalaciones desembragables, las sillas se separan de la línea y reducen su velocidad al rodear la estación. En las tres de pinza fija mantienen la velocidad del cable. La flecha de cada vano se aproxima con una parábola. Los tiempos de paso combinan velocidades nominales de referencia, capacidad de diseño y curvas de velocidad ajustadas para la animación. Las [cintas](fuentes/escuela.js) tienen recorridos cíclicos para los figurantes con tangentes comunes entre la subida, las dos vueltas y el regreso en cuña.

La [animación de embarque](fuentes/embarque.js) usa el mismo reloj que la [línea del remonte](fuentes/remontes.js). La plaza y el color de la chaqueta corresponden al vehículo. El grupo atraviesa los tornos, espera en la línea, toma asiento y se levanta en la llegada. El movimiento de la barra y el de la pinza se calculan por separado. El acceso de Gallinero se apoya en el resalte del terreno y la salida de Robellons pasa entre la escuela y la cafetería. El [recorrido a pie](fuentes/paseo.js) y los pasajeros consultan la misma superficie de [andenes y taludes](fuentes/accesos.js). Las filas y las salidas son recorridos locales de ambientación.

En las 140 pilonas intermedias de telesilla, dos [balancines](fuentes/balancines.js) acompañan los ramales. Cada conjunto usa tres pares de rodillos. Un tramo de cable de 1,178 m centrado sobre el apoyo enlaza las tangentes de entrada y salida. Los pares exteriores se orientan con los tramos vecinos. Las bielas unen sus ejes a la articulación central. En los 62 ramales donde la pendiente crece al pasar por el apoyo se dibuja el tren de ruedas encima del cable. La elección del lado, la cantidad de ruedas y sus dimensiones son estimaciones visuales, pendientes de contrastar con fotografías de cada apoyo.

En primer plano una sola malla de rueda se repite sobre ejes independientes. El sentido del giro se invierte al pasar de apoyo a compresión y el ángulo varía con la velocidad de línea y un radio de 19,7 cm. La [prueba de rodillos](pruebas/balancines.mjs) comprueba las 1.680 posiciones, las uniones de las bielas, el sentido de avance y la vuelta a la misma fase al rebobinar. Estas comprobaciones describen el modelo visual del juego.

La [suspensión](fuentes/suspension.js) responde a las variaciones de velocidad horizontal al cambiar la pendiente del cable y al entrar o salir de las estaciones. Se precalcula un péndulo amortiguado con una longitud efectiva estimada de 2,61 m. Para las nueve líneas la oscilación máxima resultante es de unos 2°. El apoyo conserva la dirección del cable mientras la bancada, la barra y los pasajeros giran alrededor del pasador. La [prueba mecánica](pruebas/suspension.mjs) contrasta las transformaciones y el reposo al llegar a los andenes. El modelo solo reproduce el balanceo longitudinal y sus parámetros son estimaciones visuales.

La [cámara del telesilla](fuentes/telesilla.js) se sitúa en la silla seguida y permite ver el paisaje desde el asiento exterior. La orientación del horizonte permanece estable. Si el navegador pide reducir el movimiento, la silla seguida también permanece vertical. En la vista exterior se conserva el lado libre del fuste. El botón para pasar a una bajada solo aparece cuando su salida se encuentra a menos de 70 m en planta de la cabecera. Los otros destinos abren la vista de exploración.

Los [scripts de Blender](herramientas/modelado/) producen 49 piezas y variantes para el navegador, con 135.831 vértices y 214.648 triángulos antes de repetir instancias. Los ficheros editables están en [modelos](modelos/). El [catálogo](fuentes/taller.js) descomprime las piezas a medida que se necesitan. Se comparten posiciones, normales, oclusión del entorno próximo y códigos de material. La presencia de una pieza en el catálogo no implica que se dibuje a todos los niveles de detalle.

El [pinar de Blender](herramientas/modelado/pinar.py) reúne siete siluetas de pino y una de frondosa sin hojas. Los 2.713 grupos de ramas de los originales se reutilizan a distinta escala. Las copas asimétricas, las bifurcaciones y la cantidad de nieve retenida varían de forma estable. La [descripción de los bosques de Cerler de Aramón](https://www.aramon.com/cerler/pistas-especiales.html) sirve como referencia visual del pino negro.

El [vestuario de los visitantes](fuentes/vestuario.js) combina dos cortes de chaqueta y ocho conjuntos. La misma persona conserva el color de la ropa y los esquís entre los tornos, la bancada y la salida del remonte. Los visitantes dejan la espalda libre al estar sentados.

### Esquiador, cámara e iluminación

El [esquiador](fuentes/esquiador.js) resuelve botas, rodillas, pelvis, hombros, codos y manos con la postura de la simulación. El [equipo](fuentes/equipo.js) se modela por secciones y se coloca en el sistema local de cada miembro. Conserva los refuerzos, los puños, las fijaciones, las hebillas, el casco y las correas al pasar de erguido a agachado. En primera persona se estabilizan los brazos respecto a la mirada y se conservan las espátulas visibles. En seguimiento se aprecia la inclinación y la descarga de la pierna interior.

El [modo foto](fuentes/foto.js) encuadra los 17 puntos de la postura actual y detiene el reloj. El casco, la tela, los bastones y las lentes tienen acabados distintos. El horizonte reflejado en la máscara se estima con el terreno del juego. En WebGL, la sombra del cuerpo se genera cerca de los esquís con una resolución distinta de la usada para los elementos de la estación. Las partículas de nieve continúan en el aire tras la salida del canto.

En las dos cámaras y en la foto, la [sombra](fuentes/sombras.js) parte de la misma malla articulada de cuerpo entero. En primera persona solo se ven algunas piezas del equipo, pero el cuerpo entero sigue tapando la luz. La alternativa de CPU rasteriza los triángulos con WebAssembly y conserva un cálculo equivalente en JavaScript. Al orbitar una foto se puede reutilizar la proyección mientras se mantengan la pose y la iluminación.

[La posición solar](herramientas/sol.py) se calcula para el 10 de marzo de 2026 con las [ecuaciones de NOAA](https://gml.noaa.gov/grad/solcalc/solareqns.PDF), la longitud local y la convergencia de la proyección UTM. Los tres instantes son las 09:40, las 14:00 y las 17:25 en hora peninsular. El cielo cubierto se basa en el segundo instante con luz directa atenuada. Se [precalculan](herramientas/iluminacion.py) la sombra de las montañas y la exposición al cielo. Las sombras móviles, la neblina y las características de los materiales se resuelven durante el juego.

[Los materiales de Poly Haven](datos/origen_materiales.json) incluyen Snow 02, Cliff Side, Wood Planks, Rock Wall 08, Pine Bark y cuatro cielos HDR sin paisaje visible. Son materiales genéricos [CC0](https://polyhaven.com/license). La textura de nieve se combina con estrías de pisadora, juntas y trazas de cantos. El relieve de roca se proyecta en tres direcciones para evitar estiramientos en las paredes verticales.

La [selección automática de calidad](fuentes/rendimiento.js) evalúa intervalos sucesivos mientras se esquía. Durante el vuelo de portada estima el primer perfil. En los intervalos sin dibujo de la portada o de una pausa mide la frecuencia de refresco. Si es inferior a 60 Hz, ajusta el objetivo al límite observado. Un fotograma tardío aislado se cuenta en las estadísticas y se evita reaccionar a él con un cambio de resolución. Cuatro fotogramas seguidos por encima de 100 ms activan una reducción rápida del coste para que el ajuste siga funcionando incluso si todos los cuadros superan 250 ms. El presupuesto de píxeles de los tres primeros niveles de escritorio es de 4 096 000, 2 304 000 y 1 440 000 píxeles respectivamente. La recuperación de detalle se espacia si no se puede mantener. En Alta se conservan el sombreado de contacto y hasta cuatro muestras de antialiasing en el búfer intermedio. El marcador de FPS contabiliza los dibujos entregados al navegador durante la bajada o el viaje.

En la [prueba de referencia](datos/referencia_rendimiento.json) la ventana de 2560 × 1600 generaba 1909 × 1193 píxeles internos en Alta. El límite nuevo añade un 79,9 % de píxeles en la misma ventana cuando se mantiene Alta a resolución nativa. Las mediciones de ambos juegos se hicieron en perfiles independientes. La partida de referencia empezaba en movimiento, así que las trayectorias y los tiempos de llegada no son idénticos.

En un panel de 90 Hz, cuatro imágenes de un refresco y una de dos dan 75 FPS. Auto recupera detalle si, durante ocho ventanas consecutivas, la media supera el objetivo en al menos un 10 % y ningún intervalo supera los 25 ms con objetivo de 60. También lo recupera si la cadencia se mantiene en el objetivo con muy pocos retrasos. Durante la cuenta atrás, si el nivel de Equilibrada con un máximo de 850 000 píxeles rinde por debajo del 45 % del objetivo, pasa directamente a Fluida con un máximo de 245 000 píxeles. Tras cuatro imágenes de calentamiento bastan ocho retrasos consecutivos para tomar esa decisión antes de que termine el segundo de observación. Así evita reservar otro lienzo al iniciar el descenso. Alta fija mantiene sus límites.

Al pasar entre Alta y Equilibrada en plena bajada, el [cambio de malla](fuentes/relieve.js) dibuja la anterior mientras construye bloques de la siguiente. Cada preparación dispone de 1,4 ms como referencia, con un mínimo de ocho bloques cuando quedan suficientes y un tope de 48. A ese trabajo se añaden los bloques que van entrando en la vista normal. Al completarlo se revisan los bordes que hayan entrado en el encuadre durante el movimiento. La [comprobación de geometría](pruebas/pendiente.mjs) compara los vértices finales con una preparación inmediata y prueba la cancelación si el usuario cambia de nuevo de calidad.

Tras dos ventanas estables, Auto espera confirmación antes de reducir calidad si la mayoría de imágenes de la ventana siguiente llegaron a tiempo. Una caída brusca por debajo de 38 FPS tras ocho ventanas estables a resolución nativa permite probar primero el límite de 1,44 megapíxeles con materiales de Alta en pantallas que lo superan. Si tres de las cuatro ventanas siguientes recuperan el margen de forma consecutiva, vuelve al nivel nativo. Una nueva caída inmediata sigue la vía habitual para evitar oscilaciones.

El menú prepara en segundo plano los bloques que se ven desde la salida elegida y, cuando el controlador lo permite, enlaza los programas de sombreado. En equipos de escritorio con WebGL, un hilo independiente [descomprime las piezas de Blender](fuentes/decoder.js) y transfiere sus datos una vez. Si el navegador bloquea ese hilo o una pieza hace falta antes de recibirla, el juego la lee localmente al usarla por primera vez. Las articulaciones del [esquiador](fuentes/articulacion.js) usan las mismas transformaciones sobre el cuerpo y su sombra. Las celdas que siguen en pantalla mantienen sus árboles y se actualizan las partes de las huellas que cambian.

Al mostrar la portada en WebGL de escritorio, [otro hilo](fuentes/pasajeros.js) prepara las ocho equipaciones de los pasajeros en tres posturas. Los modelos se incorporan a la escena en el orden de siempre y solo cuando hacen falta. El hilo entrega las normales calculadas con Three.js y las dimensiones para el recorte, además de vértices e índices. Las 24 mallas suman aproximadamente 8 MiB en memoria. El mismo hilo prepara las ocho variantes de los esquiadores de pie en los accesos. La cola y los tornos reutilizan vértices, índices y normales de cada variante y conservan sus posiciones independientes. Si el primer telesilla aparece antes de la entrega, se usa la construcción local y se descarta la respuesta tardía. El pasajero al que se sigue de cerca en el paseo continúa articulado y animado.

La [escena WebGL](fuentes/webgl.js) comparte el búfer de profundidad entre el terreno, la estación, las estelas y el jugador. La resolución del antialias y la copia de profundidad para el sombreado de contacto se hacen una vez. El [recorte de instancias](fuentes/mallas.js) respeta los límites de cada modelo y el orden del lote. La cámara de luz y la del jugador seleccionan los objetos por separado para conservar las sombras proyectadas desde fuera del encuadre. En los remontes, una esfera contiene hasta 16 tramos sucesivos de cable. Si esa esfera entra en la vista, cada tramo se comprueba por separado.

La [prueba de equivalencia](pruebas/equivalencia.py) contrasta las dos versiones en el mismo navegador a instantes fijos. Las [dieciséis escenas medidas](datos/equivalencia.json) cubren cuatro pistas, las dos cámaras, cuatro luces, tres tipos de nieve, tres calidades manuales y cuatro tomas con la resolución mínima de Auto. La cadencia se mide aparte durante [bajadas completas](datos/prueba_fluidez.json) con el piloto, las animaciones y el marcador activos. La resolución interna del modo automático puede variar entre pasadas.

Para WebGL 2, Three.js comparte geometría, rótulos y materiales entre instancias. Los [lotes del terreno](fuentes/lotes.js) reúnen las teselas visibles sin variar sus triángulos. La aplicación actualiza los tramos del búfer que cambian al avanzar. Si caen los fotogramas por segundo en calidad equilibrada se reduce el filtrado de las texturas en movimiento y se limita la resolución de juego. El modo foto conserva el filtrado completo. Los pinos cercanos tienen tronco, ramas y ramillas. A distancia se usan planos con transparencia y una máscara de cobertura. El terreno y los objetos comparten las sombras del entorno cercano. En [WebAssembly](fuentes/raster.c) se reducen las distancias de dibujo y se reutiliza el fondo con su profundidad cuando la cámara queda inmóvil. Las sombras móviles se vuelven a evaluar donde su proyección puede cambiar la imagen. Las dos rutas se ejecutan sin descargar modelos durante la partida.

En WebGL se combinan tres distancias para las sombras de las copas. Cerca de la cámara se proyectan las ramas y las siluetas. En el [mapa de distancia intermedia](fuentes/sombras_bosque.js) se proyecta una silueta vertical por árbol desde la dirección del sol. La textura de profundidad se reutiliza al girar y se vuelve a calcular tras un desplazamiento de 96 m, un cambio de luz o una actualización del relieve. La contribución se desvanece antes de los 735 m. A mayor distancia y en el modo económico queda la sombra agregada a 8 m. El eje y la línea recomendada ocupan dos capas independientes de la misma textura.

## Elección de tecnología para la web

**Decisión de la 1.4.** Mantener Three.js con WebGL 2, WebAssembly como alternativa de dibujo, modelos preparados en Blender y [física de esquí](fuentes/dinamica.js) a 120 Hz. El terreno, las sombras de arbolado, las huellas y el esquiador utilizan materiales propios. La misma partida puede ejecutarse desde el sitio o desde un archivo local. La compatibilidad con los modelos y los datos de nieve ya está cubierta por pruebas.

**WebGPU.** El [manual de Three.js](https://threejs.org/manual/pages/webgpurenderer) explica que su renderizador WebGPU admite una salida alternativa por WebGL 2. La migración de nuestros `ShaderMaterial` requiere reescribir los materiales con nodos y TSL. Afectaría al [terreno](fuentes/webgl.js), los [lotes de vegetación y remontes](fuentes/mallas.js), el [esquiador](fuentes/esquiador.js), las [sombras](fuentes/sombras_bosque.js) y la [oclusión de contacto](fuentes/contacto.js). La [compatibilidad de WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) también depende del navegador y del equipo.

**Otros motores.** Babylon.js o PlayCanvas requerirían adaptar la composición de la escena, los materiales y las herramientas de medida. La [exportación web de Godot 4](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html) también usa WebGL 2. En la nieve, sustituir el cálculo de las dos tablas por una cápsula rígida perdería información sobre agarre, derrape y reparto de carga. Para incorporar cuerpos móviles independientes se podría evaluar un motor de colisiones generalista por separado.

**Próximo experimento.** Dibujar el mismo tramo de Labert, el giro hacia Robellons y una llegada concurrida con los dos sistemas. Fijar cámara, resolución interna, luz y tráfico. Medir por separado CPU, GPU, inicio en frío, memoria, P95 y P99 de los intervalos entre imágenes. Comparar además las sombras, la silueta y la lectura de la pendiente en fotogramas equivalentes. Solo tendría sentido ampliar la migración si las pruebas reproducen una mejora clara en más de una familia de equipos y conservan la calidad visual.

## Qué comprobar antes de ampliar Cerler

**Primera prueba con personas.** Observar a principiantes y a esquiadores que conozcan Cerler durante varios intentos sin explicarles la trazada. Comprobar si saben por qué fallaron una puerta, si reconocen los cambios de rasante y si deciden volver a intentarlo. Medir repeticiones voluntarias, puertas recuperadas, dispersión de los parciales y mareo en las dos cámaras. Las pruebas automáticas por sí solas no miden la diversión.

**Segunda prueba de terreno.** Medir anchuras, cambios de peralte y bordes, sobre todo en el giro central y en la pala final. Contrastar las plataformas y los ejes con imágenes y mediciones de invierno. El perfil del MDT de Cogulla da unos 8,3° de descenso longitudinal en una ventana de 25 m centrada cerca del metro 550 y 22,2° alrededor del metro 1000. El primer caso pide elegir una línea y el segundo permite probar la gestión de velocidad.

**Prueba de reconocimiento.** Pedir a personas que esquíen en Cerler que identifiquen una curva sin leer el nombre de la pista. Contrastar las señales y las fachadas con fotografías tomadas desde el mismo punto y la misma altura. Falta medir el espesor de nieve, la anchura operativa y las alturas reales de edificios, apoyos y cables.

### Procedencia

Los cálculos usan [el MDT de 50 cm del CNIG](https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm) y ejes de [OpenStreetMap](https://www.openstreetmap.org/copyright/es). El [CSV de tramos](datos/Tramos_3D.csv) y los cuatro perfiles están en la carpeta de datos. Relieve y métricas derivados de MDT50cm-cob3 2022-2025 CC-BY 4.0 scne.es. © colaboradores de OpenStreetMap, ODbL 1.0.

El arbolado central procede de la [tercera cobertura LiDAR del PNOA](https://pnoa.ign.es/pnoa-lidar/tercera-cobertura). El complemento vegetal procede de [Meta and World Resources Institute (WRI) - 2026. Version 2 High Resolution Canopy Height Maps (CHMv2)](https://registry.opendata.aws/dataforgood-fb-forestsv2/). Source imagery for CHM © 2016 Vantor. Accessed 27 December 2026. Recorte, reproyección y filtrado bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).

La [ortofoto PNOA](https://pnoa.ign.es/pnoa-imagen/ortofotos-pnoa-maxima-actualidad) apoya la estimación de afloramientos. El [modelo de cubierta vegetal ESA WorldCover 2021 v200](https://doi.org/10.5281/zenodo.7254221) aporta fracciones de bosque, suelo desnudo y agua en los valles. El [documento de uso](LEEME.md#créditos) recoge las atribuciones, transformaciones y licencias.

Como referencias visuales se consultaron el [telesilla de Basibé](https://www.remontees-mecaniques.net/bdd/reportage-tsd6-basibe-doppelmayr-1865.html), la [renovación de Sarrau](https://www.aramon.com/blog/cerler-telesilla-sarrau/), los [establecimientos en pistas](https://www.cerler.com/comer-en-pistas-cerler.html) y reportajes de [Cogulla](https://www.nevasport.com/reportajes/art/50395/25-anos-del-telesilla-Cogulla-de-Cerler-La-madre-de-todas-las-pistas/) y [señalización en Cerler](https://www.nevasport.com/ferranpow/art/68260/esquiar-en-cerler-mejores-pistas-y-lo-que-no-puedes-perderte/). Las mallas, las siluetas de coníferas y los rótulos se generan con código del proyecto.
