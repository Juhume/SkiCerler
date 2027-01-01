# Observabilidad de Cerler

Para consultar la audiencia de la web, los dispositivos, las horas de uso o los resultados de compartir un enlace, abre [Audiencia y difusión](NEGOCIO.md). El diagnóstico técnico de esta guía sigue siendo local y funciona con independencia del permiso de estadísticas.

## Diagnosticar una partida

El registro empieza en la cabecera del juego, antes de pedir la estación y antes de cargar Three.js. Funciona en la web y en las copias que se abren desde disco. El panel permanece oculto durante una partida normal.

1. En una copia local, pulsa **O** o entra por los créditos de la portada en **Sobre Cerler → Diagnóstico de esta sesión**. En la web publicada, añade antes `?observar=mini` a la dirección: sin él no aparecen ni la tecla ni los botones de diagnóstico. Si el juego no llega a la portada, usa el botón **Diagnóstico** que aparece al detectar el fallo de arranque.
2. Pulsa **Marcar** al notar el problema. En **Sucesos** aparecerá una marca numerada. Puedes repetirla. **Fijar** conserva la lectura actual mientras el registro y la partida siguen avanzando. **En vivo** vuelve al presente.
3. En **Avisos** mira primero los fallos activos. Cada incidencia conserva el momento, la fase, la cantidad de repeticiones y, cuando se detecta, el instante de recuperación. En **Red** busca operaciones pendientes, errores de lectura, códigos HTTP y tiempos de respuesta.
4. Pulsa **JSON ↓** antes de recargar o cerrar. Si has fijado la lectura, se guarda ese instante. **Traza** guarda una línea temporal para un lector del formato de eventos de Chrome. Los tiempos de traza están en microsegundos desde la navegación.
5. Abre [Observatorio-Cerler.html](Observatorio-Cerler.html) y arrastra el JSON. Puedes seleccionar varios informes y comparar hasta doce sesiones. La compilación genera el visor junto al juego. Tanto los informes como el visor funcionan sin conexión.

| Acceso | Efecto |
| --- | --- |
| **O** | Abre y cierra el panel sin pausar la partida. En la web publicada necesita `?observar` en la dirección. |
| **Mayús + O** | Inserta una marca con el instante, la pista y el progreso sin abrir el panel, en los mismos casos que **O**. |
| **Esc** con el panel abierto | Cierra primero el diagnóstico. |
| `?observar=mini` | Mantiene un botón con fase, FPS recientes o avisos, también en móvil. |
| `?observar=1` | Abre el panel desde la carga. |
| `?observar=0` | Desactiva el registro de sesión, sus manejadores, el punto de recuperación y el panel durante esa navegación. |
| `?medir=ampriu` | Activa además el banco de rendimiento reproducible de [medición móvil](RENDIMIENTO_MOVIL.md). |

Usa `&` si ya tienes otros parámetros y añade el fragmento al final. Por ejemplo, `?seguro=1&observar=mini#cpu`. El modo compatible y los guardados del juego siguen funcionando con el registro desactivado.

## Qué mirar en cada caso

| Síntoma | Recorrido de diagnóstico |
| --- | --- |
| Se queda en la carga | Mira la última fase, los trabajos en curso y la última respuesta. Un `paquete.fallo` en `descarga` con HTTP 503 señala la respuesta del servidor. Con HTTP 200 y `lectura`, revisa el contenido y su descompresión. |
| Tirón al esquiar | Fija la lectura. En el visor elige **Intervalo P95** y sitúa el cursor en el pico. Consulta el evento cercano, la distancia recorrida, el tiempo de CPU, el de dibujo y los cambios de calidad. Cruza ese instante con las transferencias y las tareas largas. |
| Respuesta tardía al giro | Consulta **Control P95**, las muestras disponibles y la cadencia de la bajada. En el JSON, `inputs.queue` llega hasta que el motor consume el cambio y `inputs.sent` hasta que termina de enviar el siguiente dibujo. |
| Falta detalle de relieve | Consulta el nivel de terreno, las teselas pendientes y fallidas, los bloques visibles y los errores de `relieve`, `tesela` o `nieve`. La vista puede continuar con el detalle anterior. |
| Desaparece la imagen | Busca `grafica.perdida`, la fase `sinImagen` y `grafica.restaurada`. La incidencia se cierra con `grafica.imagen`, al enviarse la primera imagen después de la restauración. |
| Falta una marca guardada | Busca `guardado.lectura` o `guardado.escritura`. El aviso da la categoría y el tipo de error. Una operación posterior correcta puede cerrar la incidencia. |
| Se recarga la pestaña | Si existe un punto reciente, **Avisos** muestra la última fase conocida. Una recarga sin cierre limpio es un indicio. El navegador no comunica necesariamente si hubo falta de memoria, finalización del proceso u otra causa. |

En el visor, abre **Marcas e incidencias** para ir a un instante concreto o mueve el cursor con el ratón, el dedo o el teclado. Al cambiar de métrica se conserva ese instante. Si cae en un hueco, el visor indica que muestra la medición más cercana. Si la partida no llegó a dibujar, el gráfico inicial busca datos de transferencias o tareas largas.

Las tablas de **Cronología**, **Hitos**, **Fases**, **Operaciones**, **Recursos** y **Minutos** permiten filtrar por texto. En la tabla de comparación pulsa el código de sesión para cambiar de informe. El gráfico ofrece las últimas ventanas de actividad. Los resúmenes por fase y las operaciones abarcan la sesión completa. Los trabajos pueden solaparse, por lo que su tiempo acumulado puede superar la duración de la partida. Los guiones indican que no hay una medición disponible.

## Seguir el juego desde otra ventana

Con Node.js 24 y las dependencias instaladas mediante `npm ci`, ejecuta desde la raíz del proyecto

```sh
npm run build:web
npm run observar
```

Abre [el observatorio local](http://127.0.0.1:4173/__cerler/) y pulsa **Abrir juego**. Deja el juego en primer plano y coloca el observatorio al lado. El visor consulta el registro aproximadamente una vez por segundo. **Fijar lectura** detiene la consulta. Al cerrar el juego queda disponible la última lectura recibida. Con **Guardar sesión** se guarda el JSON elegido.

Si el navegador oculta el visor, éste conserva la lectura más reciente y deja el dibujo para cuando vuelvas. La cronología reutiliza las filas que siguen en pantalla. El visor prepara la tabla de peticiones del servidor al desplegarla.

El visor sólo puede leer la ventana que ha abierto en el mismo origen. Las partidas de otro teléfono o de otra pestaña conservan su propio registro. Con `npm run observar -- --lan` el móvil accede a los archivos del juego por la wifi. Para analizar su partida guarda el JSON en el móvil e impórtalo en el visor. El ordenador ve las solicitudes HTTP que recibe. Los controles de diagnóstico del servidor requieren una conexión local y un nombre de host local.

El servidor prepara la portada comprimida al arrancar. **Reinícialo al recompilar**. El servicio normal `npm run serve:web` sigue disponible sin endpoints de diagnóstico. Con `npm run observar -- --port 4210` puedes cambiar de puerto.

| Recurso local | Uso |
| --- | --- |
| `/__cerler/` | Visor. Actualiza el estado del servidor cada dos segundos. |
| `/__cerler/salud` | HTTP 200 si la portada de disco coincide con la que sirve el proceso. HTTP 503 si se ha sustituido o falta. |
| `/__cerler/estado` | Resumen JSON por categoría, memoria del proceso, retardo del bucle de eventos y últimas 100 peticiones del juego. |
| `/__cerler/metrics` | Contadores, indicadores e histograma en formato Prometheus. |

```sh
curl -fsS http://127.0.0.1:4173/__cerler/salud
curl -fsS http://127.0.0.1:4173/__cerler/metrics
npm run observar -- --registros 2> peticiones.ndjson
```

El último comando arranca otro servidor. Usa esa variante al iniciar el proceso si necesitas una línea JSON por solicitud en la salida de errores. Incluye la compilación, el número de petición, la hora UTC, el método, el tipo de recurso, el estado, los bytes y las duraciones. El identificador de `Server-Timing` se corresponde con **Petición** en la tabla de recursos del visor cuando el navegador lo expone. Los números vuelven a empezar al reiniciar el proceso. Los aciertos de caché sin transferencia no se atribuyen a otra petición.

Las métricas `cerler_http_requests_total` se agrupan por tipo de recurso, método y estado. El estado 0 identifica un corte antes de terminar. `cerler_http_request_duration_seconds` mide el tiempo en el proceso hasta el cierre de la respuesta. `cerler_http_response_bytes_total` cuenta el tamaño de los cuerpos GET terminados. Las cabeceras, las peticiones interrumpidas y los bytes realmente recibidos por el dispositivo explican posibles diferencias con las cifras del navegador. `cerler_ready` comprueba la vigencia de la portada. Las visitas al propio observatorio quedan fuera de los contadores.

## Comparar versiones y automatizar comprobaciones

```sh
npm run analizar -- partida.json
npm run analizar -- --html informe.html partida.json fallo.json
npm run analizar -- --traza partida-traza.json partida.json
npm run analizar -- --exigir --arranque-ms 6000 --fps-min 27 --intervalo-ms 50 --control-ms 150 --mb 16 partida.json
npm run analizar -- --base anterior.json --margen 10 actual.json
npm run --silent analizar -- --json partida.json
```

Los umbrales del ejemplo son ilustrativos. Compara la misma ruta, dispositivo, calidad, cadencia, duración y estado de caché. El análisis usa la fase `bajada` si tiene intervalos. En otro caso indica `movimiento` y toma todos los intervalos de las fases de movimiento continuo. Las métricas sin muestras se muestran como ausentes. Si exiges una de ellas, la comprobación falla.

- `--exigir` exige que se haya alcanzado `listo` y que no queden incidencias activas. Una advertencia recuperada queda en el historial.
- `--base` compara las medidas disponibles en la referencia. Permite por defecto un 10 % más de tiempo y transferencia o un 10 % menos de FPS. `--margen` ajusta esa tolerancia. Mezclar `bajada` y `movimiento` produce una infracción.
- El código de salida es 0 al terminar correctamente, 1 si se incumple un límite y 2 para opciones o archivos inválidos. `--json` da un resumen para otras herramientas y `--html` incrusta los informes en un visor portátil.
- Se aceptan informes de sesión con esquema `cerler.observacion/1` y los JSON del banco `?medir` que incluyen `observation`. El visor y el analizador usan sólo ese campo del banco. Cada archivo admite hasta 16 MiB. Una traza tiene otro formato.

La compilación deja en `.cache/observabilidad/` un mapa del programa del juego sin el contenido de los fuentes y una ficha por edición. Si el navegador ofrece línea y columna en el documento, el analizador intenta situar el error en el código original. Exige coincidencia de la compilación y del mapa. Conserva el mapa y la ficha antes de recompilar si vas a investigar una versión anterior. Estos archivos quedan fuera de `dist/`. Una línea vacía puede corresponder a un error en otro script o a una pila que el navegador no expone.

## Qué mide el registro

En la consola, `window.cerlerObserva?.snapshot()` devuelve una copia del estado. Las duraciones se expresan en milisegundos desde la navegación, salvo el reloj de esquí en segundos. La velocidad se expresa en km/h y las distancias en metros. Las transferencias usan bytes y MB decimales.

| Campos | Lectura |
| --- | --- |
| `version`, `build`, `edition`, `session` | Versión del paquete, huella corta del HTML, edición y código aleatorio de esta navegación. |
| `marks`, `phase`, `entered`, `phases` | Hitos de carga, primer dibujo, juego listo, primera salida y control, fase actual, hora de entrada y totales por fase. |
| `context` | Motor y motivo de selección, resolución interna, calidad, objetivo, cámara, iluminación, pista o remonte, terreno, memoria y recursos gráficos disponibles. |
| `events`, `counts`, `run` | Cronología, recuentos por tipo y número de salida. Acciones, selección de pista, puertas, parciales, recolocaciones, finales, cambios de vista y marcas manuales. |
| `operations`, `pending` | Cantidad, duración máxima, fallos y cancelaciones por tipo de trabajo. Los trabajos pendientes muestran el tiempo transcurrido. |
| `network`, `resources` | Documento y recursos reconocidos del juego. Tiempo hasta el primer byte, duración total, estado y tamaño cuando el navegador los expone. Las descargas en curso aún no tienen un registro final de red. |
| `frames`, `seconds`, `minutes` | Dibujos enviados, intervalos P50/P95/P99, máximos, tiempo de CPU y tiempo de dibujo. Ventanas recientes y agregados por minuto. |
| `inputs`, `longTasks`, `storage` | Espera de entradas, entrega al dibujo, tareas largas del navegador, lecturas y escrituras correctas y disponibilidad de la recuperación de pestaña. |
| `active`, `incidents`, `previous` | Avisos vigentes, historial con contexto y recuperaciones, y última fase anterior si existe. |
| `discarded` | Cantidad de elementos que ya no caben en cada historial. |

Los FPS cuentan intervalos entre dibujos de una fase continua, incluida la cuenta atrás. `interval` usa las marcas del navegador de los fotogramas que se dibujan. `submission` mide el intervalo entre los envíos efectivos al terminar de dibujar cada imagen. La espera en menús, las fotos, la pestaña oculta y las pausas separan los intervalos.

Los sucesos `escena` y `marca` toman la vista que se está mostrando. En una repetición, la posición y la velocidad corresponden al fotograma de la toma. Al volver a la meta se recupera el resultado. En un remonte, `lift` identifica la línea y `clock` indica el tiempo de recorrido. En Travesía, `leg` identifica el tramo desde cero en el JSON y desde uno en pantalla. En Montaña libre, `path` identifica el trazado bajo los esquís cuando se circula dentro de la pista. Los cambios de escena se muestrean al cambiar de fase, al consultar el informe y aproximadamente cada segundo.

El tiempo de CPU cubre el trabajo del juego hasta el envío del dibujo e incluye su preparación. El dibujo es parte de ese total. Durante la marcha, fuera de la cuenta atrás, se mide la espera de cada cambio de teclado o puntero hasta su consumo. Para medir la latencia hasta el dibujo se toma el primer cambio del lote y se detiene el reloj al enviar la siguiente imagen. La presentación física en pantalla queda fuera de ambas medidas. Para consultar las muestras de GPU y simulación por separado usa [el banco de rendimiento](RENDIMIENTO_MOVIL.md).

Los percentiles del registro continuo se estiman con histogramas de tamaño fijo. Los cubos miden 1 ms hasta 100 ms y se ensanchan en la cola. Se informa del límite superior del cubo, acotado por el máximo observado. La memoria JS depende de la API del navegador y excluye parte de la memoria nativa y de vídeo. Una tarea larga puede coincidir con una caída de cadencia sin ser su causa.

### Coste durante el juego

Cada dibujo actualiza una sola ventana de medición. Al cerrarla se suman los recuentos de cada cubo a los de la fase, el minuto y la sesión. Así se conservan todos los intervalos y los percentiles se calculan sobre el conjunto de muestras. Consultar o fijar la lectura incluye la ventana en curso sin reiniciarla. En la web, la petición de la estación empieza justo después de instalar el registro, antes de leer los estilos.

Con el panel cerrado, el juego sigue registrando la partida. Crea el panel al pedirlo o al ofrecer ayuda por un problema de arranque. El indicador y el panel en vivo se actualizan con el mismo reloj de las muestras, en un hueco libre cuando el navegador lo permite. Al fijar o cerrar el panel se suspenden sus actualizaciones. Si lo abriste con `?observar=mini` o `?observar=1`, al cerrarlo queda activo el indicador.

Las interfaces internas comparten las filas ya cerradas y conservan una copia de los contadores que pueden cambiar. La API `snapshot()` devuelve una copia independiente. Reservar la exportación de JSON y trazas para una pausa evita que la serialización y el diálogo de descarga coincidan con un giro.

### Cuándo se genera un aviso

| Condición | Recuperación |
| --- | --- |
| Operación pendiente durante 10 s | Finaliza, se cancela o queda identificado su fallo. |
| Más de 20 s en una fase del arranque | El juego alcanza el estado jugable. |
| 3 s sin dibujo en movimiento continuo | Se envía otro dibujo o termina esa fase. |
| Dos ventanas completas seguidas por debajo del 70 % del objetivo de FPS | Dos ventanas al 85 % o más, o cambio de fase. Para el motor de CPU se usan 15 y 18 FPS respectivamente. |
| Contexto WebGL perdido | Se envía la primera imagen después de la restauración. |
| Navegador sin conexión o fallo al leer un recurso | Vuelve la conexión o termina correctamente el reintento correspondiente. |

Los intervalos de 250 ms o más se cuentan individualmente. Se escribe como máximo un suceso de tirón por segundo. El contador de tareas largas usa la API del navegador cuando está disponible y anota en la cronología las de al menos 200 ms, como máximo una vez por segundo. Las comprobaciones periódicas se ejecutan mientras la página está visible y el hilo principal puede atenderlas. Un bloqueo de ese hilo retrasa también los avisos.

### Retención y privacidad

- El diagnóstico es local a la partida. En `context` se pueden consultar el tamaño de la ventana (`viewport`), la densidad de píxeles (`dpr`), el uso de controles táctiles (`touch`) y el motor de dibujo (`renderer`). Un ordenador con pantalla táctil también puede usar esos controles. Estos datos por sí solos no identifican un modelo de dispositivo ni permiten contar la audiencia de la web.
- Los tiempos de la partida se cuentan desde la navegación. La hora UTC de una petición en el servidor local sólo indica cuándo se atendió. La edición opcional de [audiencia](NEGOCIO.md) utiliza contadores separados por fecha y hora peninsular. El receptor de estadísticas no se incluye en el listado de descargas del juego.
- El diagnóstico técnico no envía informes ni registra texto escrito, pulsaciones individuales, valores de guardados, coordenadas de puntero, identificadores persistentes o URL completas. El registro recoge tipos de excepción conocidos y posiciones numéricas cuando puede hacerlo. El nombre del recurso procede de la lista de archivos del juego o de la capa integrada.
- El informe permite reconstruir la actividad de la partida. Incluye la pista, el progreso, las acciones del juego y las características de la escena. Revisa el archivo antes de compartirlo. El JSON completo del banco opcional `?medir` incluye además datos del navegador y la GPU.
- Se guardan en memoria hasta 384 sucesos, 128 recursos, 48 incidencias recientes, 48 activas, 64 operaciones pendientes, 180 ventanas cortas y 120 minutos terminados más el actual. Las ventanas se cierran aproximadamente cada segundo y también al cambiar de fase. Los totales de sesión siguen acumulándose al rotar el historial.
- En `sessionStorage` se sustituye un único punto pequeño, `cerler.observacion.1`. El arranque, los errores graves y los cambios de visibilidad se guardan al instante. Durante el juego, los avisos y la actualización periódica de 15 s se agrupan en una escritura diferida. Si el proceso termina antes de ejecutarla, queda el punto anterior. Un cierre normal lo retira.
- Durante los 15 minutos siguientes a una interrupción o un fallo se puede recuperar la última fase en la misma pestaña. Si queda un error HTTP activo, se conserva su código y el nombre del archivo reconocido. Si se bloquea el almacenamiento, el registro sigue en memoria. El punto no contiene el informe completo.
- El servidor de prueba mantiene contadores en RAM. La escritura de registros en la terminal se solicita expresamente con `--registros`. No se incluyen IP, cookies, cadenas de consulta, rutas desconocidas ni cabeceras de los usuarios.

## Comprobar la instrumentación

```sh
npm run test:observacion
npm run build:web
npm run coste:observacion
node pruebas/integridad_web.mjs
node pruebas/precarga.mjs
npm test
```

El ensayo de coste mide el núcleo en Node.js con ventanas, eventos, controles y dibujos simulados. Después de 70 minutos simulados mide por separado la lectura interna y la copia pública. Con `--base anterior.html` compara el tamaño del HTML y sus versiones comprimidas. Con `--registro` intercala los lotes de dos implementaciones locales del registro en el mismo proceso y comprueba si sus informes coinciden. Por ejemplo, para comparar con la primera versión del registro continuo, ejecuta

```sh
git show c0c8d96:fuentes/registro.js > .cache/observabilidad/referencia.mjs
npm run coste:observacion -- --registro .cache/observabilidad/referencia.mjs
```

Para las pruebas de navegador instala las dependencias de [medición móvil](RENDIMIENTO_MOVIL.md) y ejecuta `npm run observar`. En otra terminal puedes reproducir los recorridos con

```sh
python pruebas/observacion_web.py
python pruebas/observacion_web.py --motor firefox --casos panel fallo privacidad disco
python pruebas/observacion_web.py --motor webkit --casos panel fallo privacidad disco
python pruebas/observacion_web.py --casos modos
python pruebas/observacion_web.py --casos webgl
python pruebas/arranque_iphone.py
```

Para crear un ejemplo portátil con una partida y una interrupción de la carga, mantén el servidor local abierto durante la prueba y ejecuta

```sh
python pruebas/observacion_web.py --casos panel fallo
npm run analizar -- --html .cache/observacion-web/informe.html .cache/observacion-web/partida.json .cache/observacion-web/fallo.json
```

Abre el archivo generado y elige una marca en la primera sesión. Pasa a la segunda y selecciona **Paquete no disponible** para ver el error 503 provocado por la prueba. Puedes cerrar el servidor y volver a abrir el informe desde disco.

El caso `modos` guarda una sola sesión en `modos.json`. En el visor puedes saltar de la marca 3 en meta a la 4 en la repetición y volver a meta en la 5. Las siguientes recorren Espectador, Jornada, Travesía y Montaña libre. El caso `webgl` guarda en `webgl.json` una pérdida de contexto y la vuelta de la imagen. Puedes abrir esos archivos junto a los anteriores.

### Medir el impacto en una bajada

Con `npm run observar` en marcha, ejecuta las series de una en una. Usa `--salida` para conservar resultados de varias compilaciones, motores o estados del panel. Mantén constantes la pantalla, la alimentación y la carga del equipo.

```sh
python pruebas/observacion_web.py --casos juego --pares 5 --salida .cache/juego-cpu
python pruebas/observacion_web.py --casos juego --gpu sistema --pares 5 --salida .cache/juego-webgl
python pruebas/observacion_web.py --casos juego --gpu sistema --escritorio --salida .cache/juego-escritorio
python pruebas/observacion_web.py --casos juego --gpu sistema --panel abierto --salida .cache/juego-panel
python pruebas/observacion_web.py --casos juego --gpu sistema --panel visor --salida .cache/juego-visor
python pruebas/observacion_web.py --casos paneles
python pruebas/observacion_web.py --casos coste --pares 3
python pruebas/observacion_web.py --casos perfil
```

El caso `juego` recorre Ampriu sin `?medir`. Cada pareja empieza con dos perfiles limpios y alterna el orden de las pasadas con y sin `?observar=0`. Exige que coincidan el tiempo simulado, los metros, los pasos de física, las puertas y las recuperaciones. Los registros de `juego.json` incluyen las pasadas y las medianas de cada grupo. Elige `--panel cerrado` (predeterminado), `mini`, `abierto` o `visor`. Este último abre el observatorio local en ambos grupos.

Por defecto el ensayo rechaza las estadísticas de audiencia en ambos perfiles. Para [medir las dos capas](NEGOCIO.md#pruebas-de-rendimiento), usa una base efímera y elige `--negocio completo` o `--negocio solo`. Este último mantiene activo el diagnóstico técnico en ambas pasadas y cambia únicamente el permiso de estadísticas.

El ensayo mide los intervalos entre turnos aceptados por el limitador durante la bajada, excluida la cuenta atrás. `sentP95` y `sentP99` usan un segundo reloj al terminar cada turno. `ready` es el momento en que la prueba detectó que el juego estaba listo. En una pantalla limitada a 60 Hz conviene revisar también los percentiles, los tirones, la resolución y el nivel de calidad adaptativa. Una diferencia pequeña entre medianas puede deberse al navegador, el calentamiento o la carga de la máquina.

El motor predeterminado es CPU. En Chromium, `--gpu sistema` usa WebGL y comprueba que esté acelerado. `--gpu nvidia` solicita la segunda GPU en equipos compatibles con NVIDIA PRIME. El JSON identifica el dispositivo que se utilizó. La pantalla de 360 × 740 es una emulación de tamaño móvil en el equipo de prueba. Con `--escritorio` se abre una ventana de 1440 × 900 sin controles táctiles.

El caso `paneles` llena la cronología con 384 sucesos y el gráfico con 180 ventanas. Mide las actualizaciones habituales y la entrada de un suceso. En `paneles.json`, `js` mide el código, `ms` incluye el cálculo de las cajas y `nodes` cuenta altas y bajas de nodos. Son medianas de once muestras tras cuatro de calentamiento. La prueba también comprueba que se conserven las filas, los filtros y el desplazamiento en móvil.

El caso `coste` mantiene el banco `?medir` activo en ambos grupos y escribe las pasadas y sus medianas en `.cache/observacion-web/coste.json`. Sirve para contrastar la medición externa con los tiempos internos del juego.

El caso `perfil` cronometra los métodos del registro dentro de una bajada y guarda el desglose en `.cache/observacion-web/perfil.json`. Agrupa las llamadas anidadas con la operación que las inició. Es una estimación con la resolución del reloj del navegador. Incluye el propio cronometraje y puede incluir esperas del proceso. Quedan fuera el arranque, la entrega de eventos del navegador, el panel visual y el trabajo diferido del recolector de memoria. Úsalo junto a la comparación de pasadas completas.

Las pruebas provocan respuestas 503 controladas, denegación de almacenamiento, falta de observadores, pérdida de contexto mediante SwiftShader y cambios de página. Usan perfiles temporales. Las pruebas táctiles y de GPU emulada ayudan a detectar regresiones. Para atribuir una cifra de rendimiento a un modelo de teléfono hay que medir en ese dispositivo.
