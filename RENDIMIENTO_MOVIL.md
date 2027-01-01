# Cerler en el teléfono

## Jugar desde la red local

El juego se ejecuta en el navegador. Con la compilación normal el ordenador sólo sirve archivos. El teléfono calcula la física y dibuja cada imagen.

Usa Node.js 24 y npm desde la raíz de Cerler-3D.

```sh
npm ci
npm run build:web
node pruebas/integridad_web.mjs
node pruebas/precarga.mjs
npm run serve:web -- --lan
```

Conecta el teléfono a la misma wifi y abre una de las direcciones que imprime el servidor. Si el ordenador tiene varias interfaces, puedes elegir una mediante `npm run serve:web -- --host 192.168.1.35`, sustituyendo la IP por la de esa interfaz. Reinicia el servidor tras recompilar. Con `npm run serve:web` sólo escucha en el ordenador local. El flujo de publicación sigue en Cerler-Despliegue.

Durante la carga toca **Salida rápida · Esquí libre** para empezar sin la cuenta atrás de la contrarreloj. La portada permite elegir pista, nieve, luz y modalidad. Mantén un dedo sobre la nieve para dosificar el giro. Deslízalo hacia arriba para impulsarte o hacia abajo para frenar. Con el primer dedo sobre la nieve o una flecha, arrastra otro para mirar alrededor. Mantén **Salto** con un tercero y suéltalo al despegar. El teclado y el mando conservan sus acciones.

Desde pausa puedes cambiar la sensibilidad lateral, colocar las flechas a la derecha, ajustar calidad, frecuencia y sonido o reiniciar. En la meta de Descenso, **Ver bajada** permite arrastrar la cámara y rebobinar. Elige una de las cinco vistas o deja que **Cine** encadene los planos. Toca la estrella varias veces para repasar los mejores momentos. En Esquí libre puedes ver cómo adelantas a otro esquiador desde un plano que sigue a los dos. En la contrarreloj elige un número de puerta, pulsa **Ver puerta** y espera al cruce. La línea señala el hueco reglamentario y el círculo muestra dónde pasaste. **Practicar** usa la entrada guardada por el juego.

La repetición conserva en RAM como máximo unos tres minutos a 20 muestras por segundo. El juego interpola el movimiento entre muestras y corta al recolocarse. Los cruces proceden de la simulación. Cambiar de bajada descarta esa grabación. El fantasma de la mejor marca y las claves de guardado de las versiones anteriores siguen siendo independientes. Los registros del navegador pertenecen al origen de la página. Abrir la dirección de la wifi y abrir el dominio público son sesiones distintas.

## Medir sin conectar un ordenador al móvil

El [diagnóstico de la sesión](OBSERVABILIDAD.md) registra la carga y la partida en segundo plano desde el primer script. Pulsa **O** o usa **Sobre Cerler** para verlo. El banco de rendimiento de esta sección añade medición detallada de GPU, etapas de simulación y recorridos repetibles. Para activarlo, añade uno de estos sufijos a la dirección servida, antes de cualquier fragmento que empiece por `#`.

| Sufijo | Qué hace |
| --- | --- |
| `?medir=1` | Muestra un botón de FPS mientras juegas con tus ajustes y guardados habituales. |
| `?medir=ampriu` | Repite la bajada corta con guía e Impulso. |
| `?medir=bosque` | Coloca al esquiador a 70 km/h en el tramo denso de Labert, con el valle cargado. |
| `?medir=cogulla` | Mide una bajada que supera el primer minuto. |
| `?medir=sesion` | Alterna Ampriu, Labert y Cogulla durante 30 minutos. |
| `?medir=sesion&minutos=1&calidad=media&fps=30` | Comprueba en un minuto la misma secuencia con calidad y cadencia fijas. |

En las pruebas guiadas toca **Iniciar** o **Probar**, mantén visible la pestaña y, al terminar, pulsa **Descargar JSON**. La sesión larga se interrumpe al tocar la pista, cambiar de aplicación o perder el contexto. Una interrupción queda registrada. Las pruebas guiadas generan entradas dentro de la página y aíslan las preferencias y las marcas. Para ensayar tu propio dedo usa `?medir=1`. No se envían resultados a ningún servicio.

1. Anota el modelo, la versión del sistema y del navegador, la orientación, el refresco del panel, el modo de alimentación, la batería inicial y la red. El navegador puede ocultar varios de esos datos.
2. Usa un perfil limpio o una pestaña privada nueva para el arranque en frío. Cierra las demás pestañas privadas entre pasadas. Evita borrar el almacenamiento de tu partida. Para la prueba caliente repite la navegación en el mismo perfil.
3. Repite al menos tres veces cada caso con la misma orientación. Primero usa `&calidad=media`, luego el modo automático. Prueba `&fps=nativa` sólo si quieres comprobar frecuencias mayores. Los restantes perfiles son `baja`, `alta` y `ultra`.
4. Para la sesión de media hora conserva la pestaña en primer plano y mantén constantes las condiciones de carga. El JSON contiene muestras por minuto. Compara los cinco primeros y los cinco últimos minutos. Anota batería final y cualquier interrupción. Un descenso de cadencia por sí solo no permite identificar la causa.
5. Comprueba también un giro, dos y tres dedos simultáneos, la rotación de pantalla, volver desde otra aplicación, la apertura de una foto y la llegada manteniendo Impulso. En la última prueba el resumen tiene que seguir visible al retirar el dedo.

## Interpretar los datos

El informe del banco incluye `observation` con el diagnóstico de la misma sesión, salvo si se ha pedido `&observar=0`. El visor local y `npm run analizar` reconocen ambos formatos. El JSON completo de `?medir` incluye el agente del navegador, el nombre de la GPU cuando está disponible y rutas de los recursos. Para compartir sólo el diagnóstico, usa **JSON ↓** en el panel de **O** o **Guardar sesión** en el visor.

Para [medir el impacto del registro en una bajada](OBSERVABILIDAD.md#medir-el-impacto-en-una-bajada) puedes alternar partidas de Ampriu con el registro activo y desactivado, con o sin el banco. También puedes medir el indicador, el panel abierto y el visor externo.

El banco `?medir` excluye las estadísticas opcionales de audiencia. Para [medirlas por separado](NEGOCIO.md#pruebas-de-rendimiento) usa el caso `juego` con `--negocio solo`. El piloto comprueba además que no se inicien envíos de negocio durante el descenso visible.

| Campo | Qué mide |
| --- | --- |
| `marks.ready` | Tiempo desde la navegación hasta que la página tiene el juego listo. |
| `marks.input`, `marks.step`, `marks.control` | Entrada de usuario, primer paso de física que responde y primer dibujo enviado tras ese cambio. La espera reglamentaria antes de salir cuenta para el total. |
| `inputs` | Latencia durante la marcha, excluyendo las pulsaciones durante la cuenta atrás. El envío del dibujo es el último hito observable. Medir la luz emitida por la pantalla exigiría instrumentación externa. |
| `phases`, `minutes`, `raf` | Ritmo de dibujo, P50/P95/P99 de intervalos, tiempo en CPU, preparación de escena, simulación, llamadas y triángulos. El pulso de la pestaña puede diferir de la frecuencia física del panel. |
| `changes` | Tamaño interno, perfil de renderizado, escalón de ajuste y objetivo de FPS al cambiar. El texto y los controles permanecen en la resolución del documento. |
| `gpu` en la fase | Muestras asíncronas con EXT_disjoint_timer_query_webgl2 cuando está disponible. Se descartan los intervalos GPU inválidos. |
| `shaders` | Llamadas de compilación y enlace y tiempo de CPU empleado en ellas. La compilación que el controlador difiere a otro momento queda fuera de esta medida. |
| `longTasks`, `memory` | Tareas largas y memoria JS expuestas por el navegador. Los tiempos de recolección y las asignaciones se estudian aparte con la traza de Chromium. Las cifras de heap excluyen parte de la memoria nativa y la memoria de vídeo. |
| `resources`, `bytes` | Respuestas terminadas del mismo origen, con el documento, código, WASM, fuentes y recursos. Las transferencias en curso se contabilizan aparte en las pruebas de escritorio con CDP. |

Todas las duraciones de rendimiento se expresan en milisegundos. El reloj de la bajada se expresa en segundos. Se usa MB decimal para transferencias y MiB para capacidad de memoria. Una medición ausente indica que no se pudo observar. La cadencia se calcula sobre imágenes enviadas. El presupuesto es 1000 dividido por los FPS seleccionados, con 0,5 ms de tolerancia al contar retrasos. Cada pasada calcula sus propios percentiles antes de obtener la mediana de la serie.

## Reproducir el banco de producción

Las pruebas de Node trabajan con las pistas, mallas, colisiones y guardados del juego. Las de navegador necesitan Python 3.11 o posterior, Playwright, Pillow y acceso al navegador correspondiente. El primer bloque usa Chromium, Firefox y WebKit instalados para Playwright. Si existe Google Chrome o Chromium del sistema, el banco lo prefiere. La variable `CERLER_BROWSER` permite especificar un ejecutable de Chromium.

```sh
npm test
npm run test:travesia
npm run test:jornada
npm run test:valle
python3 -m venv .venv
. .venv/bin/activate
python -m pip install playwright pillow numpy
python -m playwright install chromium firefox webkit
python -m unittest discover -s pruebas -p 'test_informe_movil.py'
```

Deja la web preparada en el puerto 4173 y ejecuta estos comandos en otra terminal desde la raíz. Cada piloto abre un perfil temporal. La prueba de caída de WebGL fuerza dos pérdidas del contexto de su propia pestaña. La de fallos de red retrasa y reordena dos selecciones de pista, simula un error HTTP 503 y comprueba el reintento. También simula que WebGPU rechaza la petición de adaptador.

```sh
python pruebas/tactil_web.py --salida .cache/tactil
python pruebas/tactil_web.py --motor firefox --salida .cache/firefox
python pruebas/tactil_web.py --motor webkit --salida .cache/webkit
python pruebas/descarga_movil.py --salida .cache/red
python pruebas/zonas_tactiles.py --salida .cache/zonas
python pruebas/repeticion.py --salida .cache/repeticion
python pruebas/repeticion.py --libre --salida .cache/repeticion-libre
python pruebas/panel_movil.py --casos 1 ampriu bosque cogulla sesion --salida .cache/panel
python pruebas/recursos_web.py --url 'http://127.0.0.1:4173/#webgl' --salida .cache/contextos --contexto --restauraciones 2 --gc-todas --exigir-limpieza
python pruebas/recursos_web.py --url 'http://127.0.0.1:4173/#webgl' --salida .cache/catalogo --catalogo
```

En un emulador Android de pruebas con Chrome abierto, usa el puerto de depuración de ese emulador. El piloto crea una pestaña y respeta las barras del navegador, la densidad y el área disponible de Android. Usa un perfil de pruebas porque esta partida guarda su marca. La segunda pasada envía tres contactos a Chrome, gira el emulador, vuelve a Inicio con un dedo pulsado y recupera la pestaña. Al salir restaura el ajuste de giro anterior.

```sh
adb -s emulator-5554 forward tcp:9229 localabstract:chrome_devtools_remote
python pruebas/android_movil.py --puerto 9229 --url http://10.0.2.2:4173/ --salida .cache/android
python pruebas/android_movil.py --puerto 9229 --fria --emulador emulator-5554 --url http://10.0.2.2:4173/ --salida .cache/android-giro
adb -s emulator-5554 forward --remove tcp:9229
```

Para comparar dos distribuciones ya compiladas, sirve la anterior en 4172 con `node herramientas/servir.mjs --dir /ruta/a/la/distribucion/anterior --port 4172`. El piloto instala el mismo observador en ambas páginas sin editar el original. Ejecuta las series de forma consecutiva. Añade `--nvidia` a cada serie si el equipo tiene una segunda GPU mediante NVIDIA PRIME. Usa `--mostrar` para ver la lista completa de órdenes sin lanzar el navegador.

```sh
python pruebas/serie_movil.py --etapa antes --url http://127.0.0.1:4172/ --datos .cache/banco
python pruebas/serie_movil.py --etapa despues --url http://127.0.0.1:4173/ --datos .cache/banco
python pruebas/sesion_movil.py --url http://127.0.0.1:4172/ --salida .cache/banco/repeticion/antes-30min
python pruebas/sesion_movil.py --url http://127.0.0.1:4173/ --salida .cache/banco/repeticion/despues-30min
python pruebas/informe_movil.py --datos .cache/banco --salida .cache/informe
python pruebas/pares_movil.py --urls http://127.0.0.1:4172/ 'http://127.0.0.1:4173/?detalle=total' http://127.0.0.1:4173/ --nombres antes total movil --salida .cache/pares
python pruebas/pinos.py --comparar pinos --calidad alta --salida .cache/pinos
python pruebas/pinos.py --comparar crestas --calidad alta --salida .cache/crestas
python pruebas/pinos.py --comparar profundidad --calidad alta --salida .cache/profundidad
node pruebas/muestras.mjs --medir
```

La serie corta de arranque mantiene Impulso hasta que responde el esquiador. El recorrido habitual es Ampriu con guía. La escena de estrés corresponde a Labert, a 968 m de la salida y 70 km/h, con el reloj de simulación en 20 s. Esta escena comprueba el bosque y la preparación de la geometría. Se excluye de las mediciones de primera acción porque el piloto coloca al esquiador en marcha. Cogulla se sigue hasta meta para comparar el primer minuto con una bajada completa. La red principal se configura a 50 Mbps y 40 ms de latencia mediante CDP. La secundaria usa 5 Mbps y 140 ms. La captura de asignaciones y GC usa una sola pasada separada por su coste.

Para inspeccionar el movimiento instala FFmpeg con el codificador libx264 y ejecuta el siguiente comando. El vídeo se obtiene con un reloj fijo, sin sonido, a partir de cámaras de espectador y de la repetición de bajadas del piloto a 120 pasos por segundo. Su velocidad de reproducción se elige al codificar. Los datos de rendimiento se toman en sesiones independientes.

```sh
python pruebas/secuencia.py --pantalla 1600 900 --fps 30 --salida .cache/secuencia
```
