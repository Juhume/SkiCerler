# Cerler 1.4 · Elegir cómo empezar

## Qué dificultaba la elección

En Cogulla, el trazado y **Esquiar** dejaban claro cómo empezar una bajada. Para descubrir que **Jornada** permite enlazar pistas y remontes había que entrar. La tecla **J** quedaba oculta y en pantalla táctil el punto de color de una jornada guardada carecía de explicación.

A 690 × 800 el rótulo de meta tapaba parte de **Cambiar pista**. A 568 × 320 el selector solo mostraba dos de las cuatro pistas y los ajustes daban el foco a **Esquiar** fuera de la zona visible. Para comparar la forma de dos bajadas había que salir de Descenso.

## Decisiones de diseño

**Un cartel alpino sobre la montaña.** El dorsal naranja, el nombre de la pista y el gesto que se practica comparten el margen izquierdo. La salida y la meta se distinguen por la bandera y por el contraste de sus rótulos. Probamos a agrupar todos los mandos junto al nombre. Una franja inferior resultó más legible en horizontal y dejó el trazado despejado. El botón de salida conserva su lugar al cambiar de pista. Intro inicia la bajada sin pasos previos.

**La montaña se construye mientras esperas.** La carga recorta el Cerler real en veinte láminas de papel y las apoya de una en una, del valle a la cumbre, mientras sube la cota. Al terminar, la cámara vuela hasta la pista elegida y el papel se funde con la nieve en el mismo sitio de la pantalla. Un clic o **Intro** saltan el vuelo.

**Tres maneras de empezar.** La misma cabecera acompaña a Descenso, Jornada y Explorar. En la portada, bajo cada nombre, dice qué se hace en dos o tres palabras: Contrarreloj, Sin meta, Sube y baja, Vuela o camina, Mira o esquía. Las cifras del autor se quedan fuera. Los textos se pueden pulsar. Una ayuda exclusiva al pasar el ratón habría dejado fuera a quien juega con los dedos. Al guardar una llegada aparece «Jornada en curso». El botón y la tecla J recuperan la última parada.

**Reconocer el terreno.** Las flechas recorren las seis pistas y **Cambiar pista** permite compararlas. Cada miniperfil adapta su escala al recorrido. El perfil interactivo abre en el tramo de mayor pendiente media en 50 m. Al mover el cursor, deslizar el dedo o usar las flechas del teclado se consultan la cota, la distancia recorrida y el punto correspondiente sobre el relieve.

**Aprovechar la altura.** El perfil se abre con **Perfil**. En el ordenador ocupa el rincón inferior derecho y en el móvil alterna con las cifras de la pista en el mismo espacio. En horizontal con poca altura se comparan las seis pistas en dos columnas, con fichas más compactas. En los ajustes se desplazan las opciones y **Esquiar** sigue a la vista. Las transiciones de entrada respetan la preferencia del sistema de reducir el movimiento.

**De la portada a la meta con las mismas reglas.** El nombre de la pista, los títulos de los paneles y las cifras de carrera comparten la letra del cartel. Cada pantalla tiene una sola llamada naranja inclinada. El resto de botones son discretos y miden al menos 44 píxeles o responden como si los midieran. Quien entra por primera vez encuentra bajo **Esquiar** un acceso directo a la pista verde con guía.

**Volver a salir.** En la meta se lee primero el tiempo, después qué pasó en cada puerta y luego una propuesta concreta para la siguiente bajada. Las tres metas de la pista se marcan al conseguirlas. **Repetir bajada** queda a la vista sin desplazarse, también en horizontal.

## Comprobaciones

A 390 × 844, **Cambiar pista** pasó de 31 a 46 píxeles CSS de alto y **Jornada** de 35 a 46. El contraste del texto de **Esquiar** con el fondo del botón en reposo pasó de 3,61:1 a 6,11:1. Un doble contorno distingue el foco sobre nieve y sombra. El modo activo se comunica mediante `aria-pressed`.

En la edición ligera local se recorrieron los modos con teclado, ratón y toque emulado. Se comprobaron los extremos del perfil de las cuatro pistas, los cambios de pista sin perder el foco y el acceso al esquí libre. También se reanudó la jornada en El Mirador y se volvió a la contrarreloj tras recargar.

Playwright permitió revisar capturas en Chrome, Firefox y WebKit, y medir los límites y solapes de los cuatro encuadres iniciales en Chromium. Se probaron WebGL 2 y el renderizado por CPU. Queda por evaluar la facilidad de descubrimiento con jugadores nuevos, dispositivos físicos y lectores de pantalla.
