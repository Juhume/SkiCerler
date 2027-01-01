# Audiencia y difusión de Cerler

¿Cuántas visitas desde WhatsApp empiezan una bajada? ¿En qué horas se comparte más? ¿Qué dispositivos usan quienes llegan desde un enlace? El informe responde a estas preguntas con los datos de las visitas que han permitido las estadísticas.

## Ver el panel

**Datos de la web publicada.** En el equipo del operador, con la [conexión de lectura](#conexión-con-postgresql) configurada y la web compilada, ejecuta `npm run negocio:monitor`. Abre la dirección de **Audiencia y difusión** que aparece en la consola. La cabecera debe indicar **Producción**. Para guardar una instantánea ejecuta `npm run negocio:informe -- --remoto`.

Usa Node.js 24 con las dependencias del proyecto instaladas. Para explorar el panel con **datos simulados** basta con ejecutar

```sh
npm run negocio:informe -- --ejemplo
```

Abre `.cache/negocio/ejemplo.html`. El informe de ejemplo funciona sin conexión, lleva una etiqueta visible de simulación y se genera sin leer ni modificar los contadores reales.

Para probar el circuito completo en tu ordenador, ejecuta

```sh
npm run negocio
```

Se compila la web con estadísticas y se inicia el servidor local. La consola indica las direcciones. Con el puerto predeterminado puedes abrir el [juego](http://127.0.0.1:4173/), el [observatorio](http://127.0.0.1:4173/__cerler/) y el [panel de audiencia](http://127.0.0.1:4173/__cerler/negocio/). En el juego, acepta el aviso de la portada, copia un enlace y ábrelo en otro perfil de navegador. Permite allí las estadísticas y juega una bajada. El panel distinguirá las dos visitas y atribuirá la segunda al enlace. **Actualizar** vuelve a leer las cifras. Mientras el panel está visible se actualiza también cada 30 segundos.

Para invitar a alguien de la misma wifi usa `npm run build:negocio` y luego `npm run observar -- --lan`. Abre en el teléfono la dirección de la red que imprime la consola. El panel y los datos de lectura requieren una conexión local al propio ordenador. Un enlace de `127.0.0.1` sólo funciona en la máquina que ejecuta el servidor. Algunos navegadores requieren HTTPS para usar el portapapeles o el menú del sistema. Si falla la copia, queda visible el enlace para seleccionarlo a mano.

## Cómo interpretar las cifras

Elige hoy, siete o treinta días naturales, incluido el día actual. Con **Otro día** puedes consultar uno de los 29 días anteriores y ver a qué horas se compartió la web y cuántas visitas llegaron ese día. Se utiliza la hora peninsular española (`Europe/Madrid`). En otoño se suman las dos apariciones de la misma hora y en primavera queda vacía la hora que se salta. El gráfico por hora agrupa los días seleccionados. Toca una barra o dale el foco para ver las cifras exactas.

| Medida | Qué se cuenta |
|---|---|
| Visita | Una navegación visible en la que se inicia el juego y hay permiso. Una recarga suma otra visita. Una pestaña que vuelve a primer plano conserva la suya. |
| Con bajada, meta y repetición | Visitas que inician al menos una bajada, llegan al menos una vez a meta o vuelven a salir en la misma página. Una segunda salida puede ser un reinicio. |
| Dispositivo | Estimación de móvil, tableta, ordenador o sin clasificar. El selector muestra las visitas totales, las que llegan por un canal o los dispositivos desde los que se comparte. |
| Entrada | Sin referencia, buscador, red social, misma web, otra web o invitación. La etiqueta de la invitación tiene prioridad. Abrir desde un chat sin etiqueta puede figurar sin referencia. |
| Apertura | Veces que se abre **Compartir el juego** desde la portada, la pausa, la meta o la ayuda. |
| Intento | Elección de un canal. Abrir el panel y luego cerrarlo no es un intento. |
| Acción | Copia confirmada por el navegador, resolución del menú del sistema o pulsación del enlace a WhatsApp o X. Las cancelaciones y errores aparecen aparte. |
| Visitas con difusión | Visitas con al menos una acción. La columna **Difunden** de un canal cuenta las que llegaron por él y a su vez generaron otra acción. |
| Desde enlaces | Visitas con permiso que abren una invitación etiquetada. Se muestran también sus bajadas, metas y repeticiones. |

Los hitos de la visita se atribuyen a la hora en que empieza a medirse. Las acciones de difusión se asignan a la hora en que ocurren. Si una visita cruza medianoche, sus hitos y sus acciones pueden aparecer en días distintos. La proporción que empieza una bajada divide visitas con inicio entre visitas. La que alcanza la meta divide visitas con llegada entre visitas con inicio.

En **Difusión por canal**, la vista **Actividad** distingue los intentos y las acciones de las visitas que llegan por ese canal. **Conversión de las visitas** permite comparar canales de distinto tamaño. Para cada uno se muestra el porcentaje de visitas con bajada o con nueva difusión y, entre las que juegan, el porcentaje que llega a meta o vuelve a salir. Cuando no hay visitas o inicios suficientes para dividir, aparece un guion. Los porcentajes son más variables con pocas visitas.

En **Dispositivos → Acciones de difusión** la barra indica la proporción de las acciones realizadas desde cada clase de equipo. Una visita puede realizar varias acciones y en la misma pantalla se ven también los intentos, las cancelaciones y los errores.

En **Por hora** se elige el canal y la medida. Con permiso, cada invitación lleva el canal y el sitio desde el que se creó. Por ejemplo, `?via=whatsapp&desde=meta` corresponde al botón de WhatsApp de la meta. **Quien recibe el enlace puede ver esos campos.** El juego limpia la consulta y el fragmento anteriores antes de crear cada invitación. Sin permiso, comparte el enlace sin etiquetas.

### Lo que no se puede deducir

- **No se identifica al destinatario.** La [API de compartir del navegador](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) no devuelve la aplicación final ni los contactos. La [especificación de Web Share](https://www.w3.org/TR/web-share/) protege la elección del destino. Una salida a otra aplicación no demuestra que se mandara, recibiera o leyera el mensaje.
- Una copia puede terminar en varios chats o no usarse. La aplicación desde la que se abre un enlace reenviado puede ser distinta del canal registrado. La barra de direcciones, las capturas y las opciones de compartir del propio navegador quedan fuera de los controles del juego.
- Los datos son **visitas con permiso**, con el sesgo que eso supone. No permiten contar personas únicas, saber quién volvió otro día ni unir un envío concreto con una persona. Un enlace se puede editar, repetir o bloquear. Las cifras de origen y dispositivo son orientativas.
- Los fallos previos a cargar la aplicación, la retirada del permiso, una pérdida de conexión o el cierre brusco de la pestaña pueden dejar datos sin enviar. Un reloj del dispositivo desviado fuera de la ventana de las últimas 24 horas se sustituye por la hora del servidor.

## Privacidad y coste en el juego

La [clasificación](CLASIFICACION.md) es independiente de la audiencia. Las consultas y las marcas enviadas voluntariamente van a `/api/clasificacion`. La clave del jugador, el alias, la bandera y el fantasma no forman parte de los contadores de audiencia.

`npm run build:web` conserva el control de compartir y elimina el cliente de estadísticas de negocio. Las copias abiertas desde disco tampoco lo activan. En `npm run build:negocio`, ignorar o rechazar la pregunta deja la recogida desactivada. La casilla **Estadísticas anónimas** de **Sobre Cerler** dice qué se cuenta y permite decidir más tarde o retirar el permiso.

Se guarda únicamente `si` o `no` en `cerler.estadisticas.1` para recordar esa elección. Si el almacenamiento está bloqueado, dura hasta la recarga. Al retirar el permiso, se vacía la cola pendiente y se actualizan las otras pestañas del mismo origen. Las cifras ya agregadas no tienen una clave con la que identificar a quien las generó. El navegador puede excluir la recogida con Global Privacy Control o Do Not Track. También se excluyen `?medir`, `?observar=0` y `?negocio=0`. Este último conserva el [diagnóstico técnico local](OBSERVABILIDAD.md).

- El cliente reacciona al permiso, al inicio y final de bajada, a diálogos, a las acciones de compartir y a cambios de visibilidad. No instala un reloj por fotograma, observadores de entrada ni un sondeo periódico de negocio.
- Incluso con el permiso guardado, se espera al primer dibujo jugable antes de crear los contadores. La visita espera cinco segundos más antes de solicitar un hueco libre. Al salir a pista se cancela la tarea pendiente y se conservan los contadores. La siguiente pausa, meta o vuelta a portada permite enviar el lote. Se vuelve a comprobar el estado del juego antes de serializar. Al ocultar o abandonar la página se intenta entregar la cola con [`keepalive`](https://developer.mozilla.org/en-US/docs/Web/API/Request/keepalive). Una petición que ya comenzó puede terminar mientras se juega.
- Como máximo hay 24 sucesos pendientes y 60 por navegación. Cada envío admite hasta 12 sucesos y el receptor valida un límite de 1536 bytes. No hay reintentos, esperas del motor, colas persistentes ni SDK de terceros. Si faltan recursos se pueden perder cifras.
- El cuerpo contiene la versión del formato, una categoría de dispositivo y filas de hora entera, suceso, canal, un campo reservado y lugar. El servidor permite sólo categorías conocidas y actualiza contadores. El diagnóstico de partida, las marcas, los nombres, los contactos, la URL completa y el agente de usuario no forman parte del cuerpo.
- El envío se limita al mismo origen, sin credenciales y con la referencia reducida al origen. Como en otras solicitudes HTTP, el alojamiento puede recibir la IP, la ruta y cabeceras del navegador. Revisa por separado la configuración de los registros del proveedor, los avisos de privacidad y el acceso al almacén.

## Guardar y consultar los resultados

La edición local guarda los contadores en `.cache/negocio/audiencia.sqlite`, fuera de la web. El servidor acepta `--archivo-negocio ruta` para aislar un ensayo o `--archivo-negocio :memory:` para descartar todo al cerrarlo. El HTML de lectura está en `/__cerler/negocio/` y los totales en `/__cerler/negocio/datos` con `--observar`. La ruta `/api/negocio` es sólo de escritura.

El botón **Descargar CSV** exporta todas las categorías del periodo elegido, incluso las que estén ocultas por los filtros del panel. El archivo incluye fecha, dimensión, categoría, suceso y cantidad. Las dimensiones son distintas vistas de los mismos sucesos. Para contar visitas usa sólo `total;todas;visita`. Para ver visitas desde enlaces de WhatsApp en móvil, usa la dimensión `equipoCanal`, la categoría `whatsapp.movil` y el suceso `visita`.

Para guardar un informe autónomo o los contadores en JSON, ejecuta desde la raíz

```sh
npm run negocio:informe
npm run negocio:informe -- --json
npm run negocio:informe -- --archivo .cache/negocio/ensayo.sqlite --salida .cache/negocio/ensayo.html
```

El HTML incluye los datos y puede abrirse sin servidor. Los informes locales predeterminados son `.cache/negocio/local.html` y `.cache/negocio/local.json`. Guarda los informes y la base en ubicaciones privadas. SQLite elimina los días fuera de la ventana al leer o escribir. El informe remoto cubre hoy y los 29 días anteriores en hora peninsular. PostgreSQL descarta los días antiguos al consultar y los elimina al recibir el siguiente lote del entorno. Redis fija una caducidad por día. Los archivos exportados permanecen donde los guardes hasta que los elimines.

## Preparar una web pública con receptor

La web con estadísticas utiliza una [función de Node.js](https://vercel.com/docs/functions/runtimes/node-js) del mismo origen y contadores compartidos entre instancias. La conexión con [Neon por HTTPS](https://neon.com/docs/serverless/serverless-driver) se realiza en el servidor. El juego sigue enviando como máximo una petición de hasta 1536 bytes por lote.

### Conexión con PostgreSQL

1. En una base exclusiva de Neon, ejecuta una vez [postgres.sql](herramientas/negocio/postgres.sql) como propietario. Crea cuatro usuarios sin contraseña y dos funciones con permisos restringidos. Asigna contraseñas independientes mediante `\password nombre_del_rol` en una sesión privada de psql. Conserva la conexión de administración fuera del juego y del paquete de publicación.
2. En los secretos de Vercel guarda `CERLER_PG_ESCRITURA` con la URL de conexión de `cerler_envia_produccion` para Production y la de `cerler_envia_pruebas` para Preview. Cada usuario puede sumar en su entorno. No puede leer los contadores ni acceder directamente a la tabla. El destino se contrasta con la sesión de PostgreSQL, de modo que un cruce de claves falla sin modificar cifras.
3. En el equipo del operador, guarda las URL de `cerler_lee_produccion` y `cerler_lee_pruebas` en las propiedades `produccion` y `pruebas` de `~/.config/skicerler/negocio.json` (o en `$XDG_CONFIG_HOME/skicerler/negocio.json`). El archivo debe pertenecer al operador y tener permisos `600`. También se admite la URL de lectura del entorno elegido en `CERLER_PG_LECTURA`. No copies las variables de lectura al proyecto público.
4. En Vercel, `VERCEL_ENV=production` selecciona producción. Los demás valores definidos seleccionan pruebas. La consola local sin esa variable consulta producción por defecto. El monitor sólo usa el acceso remoto para leer.

Se mantiene la compatibilidad con [Redis REST de Upstash](https://upstash.com/docs/redis/features/restapi). Para ese almacén configura `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` en la función, y la URL y `UPSTASH_REDIS_REST_READ_ONLY_TOKEN` en el operador. Los alias son `KV_REST_API_URL`, `KV_REST_API_TOKEN` y `KV_REST_API_READ_ONLY_TOKEN`. En Redis los contadores de pruebas usan un prefijo independiente. Si configuras ambos almacenes, la variable explícita de PostgreSQL tiene prioridad para su operación.

### Publicar

1. Ejecuta `npm run negocio:preparar`. La consola indica un directorio nuevo en `.cache/negocio/vercel-…` con `dist/`, `api/negocio.mjs`, `api/clasificacion.mjs` y `vercel.json`. Para incluir la competición, configura también [su base y su variable de servidor](CLASIFICACION.md#activar-en-el-servidor). Para preparar solo audiencia, usa `npm run negocio:preparar -- --sin-clasificacion`. El panel del operador, la base, los informes y las claves quedan fuera. Se conservan las reglas de caché por versión de recurso. La función se ejecuta en Fráncfort junto a la base.
2. Usa únicamente ese directorio como raíz de despliegue. Comprueba en una vista previa que una visita con permiso recibe un `204` en `POST /api/negocio`, que sólo aumenta la serie de pruebas y que `GET /api/negocio` devuelve `405`. Verifica también el rechazo y la retirada del permiso.
3. Prepara la versión de producción con [`--prod --skip-domain`](https://vercel.com/docs/cli/deploy) y comprueba su contenido antes de promoverla. Para verificar la web pública sin sumar visitas añade `?negocio=0`. La edición estática sin los dos servicios se genera con `npm run build:web -- --sin-clasificacion`.

Para respetar el [límite de subida del plan Hobby](https://vercel.com/docs/limits), la 1.9.0 usa como referencia la revisión pública de la 1.8.3. Desde el repositorio de Git ejecuta

```sh
CERLER_BASE_PUBLICADA=ff505562eaafd27f8019ff569c0b676cc882a965 npm run negocio:preparar
```

En esta modalidad, el paquete lleva también `terreno.json` y `terreno.mjs`. Las teselas modificadas se copian al paquete. Las que coinciden con la revisión de referencia se descargan desde el repositorio de Cerler durante la compilación en Vercel. Se compara cada SHA-256 con la compilación local y se cancela la publicación si falla alguna comprobación. La página sirve todo el terreno desde su propio dominio. Ningún navegador necesita acceder a GitHub para jugar.

### Consultar los datos privados

El informe usa el entorno elegido en el nombre del archivo. Para exportar una copia de pruebas y las dos presentaciones de producción, ejecuta

```sh
VERCEL_ENV=preview npm run negocio:informe -- --remoto
npm run negocio:informe -- --remoto
npm run negocio:informe -- --remoto --json
```

Los informes exportados son instantáneas. Para ver los datos remotos en vivo, con la web ya compilada en `dist/` y las credenciales de lectura en el equipo del operador, usa

```sh
npm run negocio:monitor
```

Abre **Audiencia y difusión** en la dirección local indicada en la consola. La cabecera distingue **Producción** de **Pruebas**. Para consultar la segunda, inicia el monitor con `VERCEL_ENV=preview npm run negocio:monitor`. Las partidas del servidor de prueba se quedan en SQLite aunque se esté consultando la audiencia remota. El monitor no envía visitas de ensayo a producción. El panel de `npm run negocio` sigue mostrando la base local.

El monitor elige un puerto libre del equipo. Mientras la página está visible actualiza los datos cada minuto. El servidor agrupa las consultas simultáneas y reutiliza el último resultado durante diez segundos. PostgreSQL devuelve los 30 días en una consulta. Redis lee 30 días al abrir y al cambiar de día, y los tres más recientes en cada actualización intermedia. Cierra el panel para interrumpir las consultas. Las claves quedan en el equipo del operador y el monitor sigue limitado a conexiones locales.

Para retirar la recogida de audiencia y mantener la clasificación, prepara la web con `npm run clasificacion:preparar` y desactiva el receptor de audiencia.

Las escrituras admiten únicamente peticiones JSON del mismo origen declarado. El receptor aplica un máximo de 1200 lotes por minuto por proceso. Las cabeceras públicas pueden imitarse y el límite no se comparte entre instancias. Para controlar el gasto, configura límites y alertas en el alojamiento y el almacén. Una escritura puede incrementar varios contadores. El recuento sirve para estudiar uso y difusión, con las limitaciones descritas anteriormente.

| Respuesta del receptor | Interpretación |
|---|---|
| 204 | Lote admitido o descartado por una señal de privacidad del navegador. |
| 400, 413 o 415 | Datos incorrectos, tamaño excesivo o tipo de contenido incompatible. |
| 403 o 405 | Origen o método no admitidos. |
| 429 | Límite local de lotes alcanzado. |
| 503 | Almacén sin configurar, caído o con una respuesta incompleta. La partida continúa. |

## Pruebas de rendimiento

Con las dependencias de [medición móvil](RENDIMIENTO_MOVIL.md), la prueba funcional inicia y cierra su propio servidor en el equipo, intercepta la mensajería y usa una base en memoria. Las pruebas de Redis y PostgreSQL usan servicios simulados.

```sh
npm run test:negocio
npm run build:negocio
python pruebas/negocio_web.py
python pruebas/negocio_web.py --motor webkit
python pruebas/negocio_web.py --motor firefox
python pruebas/negocio_web.py --solo-red
```

La opción `--solo-red` deja la primera petición de la portada pendiente mientras el jugador sale a pista. Tras cuatro segundos de carrera simula un error 503, comprueba que la simulación y el dibujo siguen avanzando otros cuatro segundos y pausa la bajada. Debe haber un único intento de enviar la visita. El inicio de la bajada se envía en la pausa.

La prueba funcional guarda en `bajada.json` los datos de red y las llamadas a la capa de difusión al arrancar y terminar. Mide los métodos síncronos con el reloj del navegador, cuya resolución puede redondear una llamada corta a cero. La prueba de cadencia se ejecuta por separado sin envolver esos métodos. Para repetir sólo la comprobación de arranque, `python pruebas/negocio_web.py --solo-arranque` simula una espera adicional de ocho segundos con el permiso guardado y una salida directa a pista. El primer envío debe esperar hasta la pausa.

Para comparar la cadencia con estadísticas de una partida de prueba, sirve la edición recién compilada con `npm run observar -- --archivo-negocio :memory:`. Ejecuta en otra terminal las series de una en una. Mantén constantes la pantalla, la alimentación y la carga del equipo. Las pruebas envían visitas de ensayo. Evita conectarlas a un almacén de producción.

```sh
python pruebas/observacion_web.py --casos juego --negocio solo --pares 5 --salida .cache/juego-negocio
python pruebas/observacion_web.py --casos juego --negocio completo --pares 5 --salida .cache/juego-completo
python pruebas/observacion_web.py --casos juego --negocio completo --gpu sistema --pares 5 --salida .cache/juego-gpu
python pruebas/observacion_web.py --casos juego --negocio solo --gpu sistema --fijo --pares 5 --salida .cache/juego-fijo
python pruebas/observacion_web.py --casos juego --negocio control --gpu sistema --fijo --pares 5 --salida .cache/juego-control
python pruebas/observacion_web.py --casos juego --negocio solo --gpu sistema --misma-pagina --pares 5 --salida .cache/juego-repetido
python pruebas/observacion_web.py --casos juego --negocio completo --cpu-hilo --pares 5 --salida .cache/hilo-completo
python pruebas/observacion_web.py --casos juego --negocio control --cpu-hilo --pares 5 --salida .cache/hilo-control
python pruebas/observacion_web.py --casos perfil --negocio completo --fijo --salida .cache/perfil-cpu
python pruebas/observacion_web.py --casos perfil --negocio completo --fijo --gpu sistema --salida .cache/perfil-gpu
```

Con `solo`, el registro técnico está activo en ambos perfiles. Con `completo`, la referencia lleva `?observar=0` y la otra pasada activa ambas capas. Se comprueba que la simulación termine con resultados idénticos y que el receptor acepte la visita, el inicio y la meta una sola vez. El campo `business` en cada pasada de `juego.json` mide peticiones y bytes del cuerpo. La prueba falla si una petición se inicia antes de que el juego sea interactivo (`early`) o durante la marcha visible (`during`). Los tiempos de cada equipo deben interpretarse junto a [los intervalos de dibujo y la calidad adaptativa](OBSERVABILIDAD.md#medir-el-impacto-en-una-bajada).

La opción `--fijo` solicita 60 FPS y una calidad constante en los dos perfiles temporales, media en WebGL y baja en CPU. Comprueba que coincida la resolución final de dibujo. En Chromium también lee el [tiempo de CPU acumulado](https://raw.githubusercontent.com/ChromeDevTools/devtools-protocol/master/pdl/domains/SystemInfo.pdl) de los procesos de renderizado antes y después del recorrido. `cpuMs` incluye sus hilos, la cuenta atrás y el trabajo de la página. `cpuPerTurn` lo divide por el número de turnos aceptados en ese intervalo. La medida incluye trabajo del navegador y no mide el tiempo de GPU. Usa `--negocio control` para estimar la variación entre dos ejecuciones sin permiso de audiencia con el registro técnico activo. `--invertir` cambia el orden inicial de las parejas.

Para reducir la variación que introduce preparar la escena, `--misma-pagina` mantiene el mismo contexto gráfico en cada pareja. Primero se completa una bajada de calentamiento sin estadísticas de negocio. A continuación se vuelve a portada y se simula el cambio de permiso de otra pestaña antes de cada bajada medida. Se alterna el orden entre parejas, con calidad fija. Esta opción admite `solo` y `control`. El archivo guarda los calentamientos en `warmups` y los excluye de las medianas. `ready` es el tiempo de carga común a cada pareja.

Si la carga del equipo varía, repite el ensayo con `--cpu-hilo` en Chromium. La prueba activa el [reloj de ejecución del hilo](https://raw.githubusercontent.com/ChromeDevTools/devtools-protocol/master/pdl/domains/Performance.pdl) y lee los contadores antes de la salida y tras la meta. [Chromium](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/core/inspector/inspector_performance_agent.cc) da el tiempo del hilo principal y la parte atribuida a scripts. Se guardan en milisegundos como `threadMs` y `scriptMs`. `threadPerTurn` y `scriptPerTurn` dividen esos tiempos por los turnos aceptados, incluida la cuenta atrás. Así se reducen las distorsiones por esperas. La carga, el trabajo por turno y la frecuencia del procesador pueden seguir cambiando. Compara estas mediciones entre sí, porque el propio navegador activa instrumentación adicional.

En un ensayo aparte, `--casos perfil --negocio completo` cronometra las dos capas en la misma partida sin abrir el banco de medición. En `perfil.json`, `sharePct` es el porcentaje de tiempo de la bajada empleado en los métodos del registro técnico que se detallan en `methods`. En `business`, `totalMs` suma las cuatro llamadas de audiencia de la salida y la llegada. La prueba falla si aparece una quinta llamada o un envío durante la marcha. El reloj incluye las esperas que coincidan con el método y puede redondear a cero las llamadas breves. Quedan fuera el trabajo diferido y la entrega de eventos del navegador. Usa las pruebas `juego` para contrastar estas medidas con el ritmo de dibujo sin instrumentar los métodos.

Para verificar que la versión normal queda sin cliente de estadísticas, compila con `npm run build:web` y ejecuta `python pruebas/negocio_web.py --sin-negocio`. Reinicia cualquier servidor que hubiera quedado abierto al recompilar.
