# Clasificación de Ski Cerler

## Correr y compartir

En la web, abre **Clasificación** en la portada o **Clasificación mundial** dentro del trofeo. Elige una de las seis contrarrelojes o el **Reto semanal** y pulsa **Competir**. Para correr contra un fantasma, pulsa **Retar al líder** desde cualquier página o elige otro tiempo de la lista. La pausa permite ocultarlo. Tu mejor bajada personal y sus parciales se guardan por separado.

Todos salen desde parado con **Sin ayudas**, nieve **Polvo dura** y el par **Original**. La competición aplica esos ajustes durante la bajada. Al volver a la portada se recuperan tu modo y tu nieve, y el par elegido en el vestuario sigue siendo el tuyo. Las prácticas, el esquí libre, la jornada y las contrarrelojes con otras condiciones quedan fuera.

En la pausa, **Continuar** mantiene la ayuda con la que saliste. **Reiniciar** conserva el duelo salvo que hayas marcado **Con guía**. Al reiniciar con guía se vuelve a una contrarreloj personal y se conserva la nueva elección de ayuda.

Desde la meta puedes practicar una puerta o un tramo y probar otros esquís. **Ver resultado original** recupera tu marca pendiente de publicación. **Volver a competir** inicia otra bajada completa con el mismo rival, la misma pista y los esquís Original.

En meta, **Publicar marca** abre la clasificación. Elige un alias de 2 a 16 caracteres sin datos personales y, si quieres, una bandera. Solo **Publicar mi marca** envía la bajada para verificarla. Si falla la conexión, conserva la meta abierta para volver a intentarlo. Se puede correr, repetir y guardar récords personales sin publicar.

- Cuenta tu mejor tiempo por pista y navegador, con las penalizaciones de puertas y rescates incluidas. Los empates a la centésima comparten puesto. Si dos personas empatan en el primero, la siguiente queda tercera.
- Se muestran diez marcas por página. Aunque estés fuera de los diez primeros, verás tu puesto y la diferencia respecto al décimo. **Ir a mi puesto** te lleva a la página de tu marca.
- Cada lunes a las 00:00 de Cerler cambia la pista semanal. Cuenta la fecha de recepción en el servidor. Publicar en esa pista opta a ambas tablas. Puedes mejorar tu semana aunque ya tuvieras un tiempo mundial mejor. Si cambia la semana mientras esquías, aún puedes enviar la marca desde **Mundial**.
- El ciclo de seis semanas empieza en Tempestades, sigue por Cogulla, Ampriu, Labert, Marmotas y Quebrantahuesos, y vuelve a Tempestades.
- **Copiar mi reto** crea un enlace a tu mejor marca de la tabla abierta. Al mejorar en esa tabla, el enlace lleva al nuevo tiempo. Si se retira la marca o caduca el reto semanal, la pista sigue abriéndose. Sin marca propia se puede copiar el enlace de la pista.

## Qué viaja y qué se conserva

La portada y una partida normal no necesitan consultar el servicio. Abrir la clasificación pide la tabla. Elegir un fantasma o abrir su enlace pide la trayectoria de ese rival. Solo al publicar se envían las órdenes de la bajada, sus puntos de control, el tiempo, el alias y la bandera elegida. El servidor repite la física, comprueba la llegada y calcula los tiempos, los parciales, las penalizaciones y el fantasma. Descarta la grabación de las órdenes. El alias, la bandera, la marca, el puesto, las penalizaciones y la trayectoria con sus parciales son públicos.

El primer intento de publicación crea una clave aleatoria de 32 bytes en `cerler.clasificacion.1` junto con el alias y la bandera. En las consultas personales, la publicación y la retirada se envía por `POST` al mismo origen. La base guarda su resumen SHA-256. Cada marca tiene un identificador público independiente. El enlace solo contiene `reto` y, si procede, `rival`. La clasificación funciona con las [estadísticas de audiencia](NEGOCIO.md) desactivadas y tiene su propio almacén. Como en cualquier petición, el alojamiento puede recibir la dirección de red y cabeceras. Evita registrar cuerpos de peticiones.

En **Reglas y privacidad → Retirar todas mis marcas públicas** confirma la retirada antes de borrar los datos del navegador. Se eliminan las marcas y los fantasmas de ese jugador en todas las pistas y versiones del reglamento de ese entorno. Se conserva el progreso local. La retirada no alcanza copias ya descargadas por otras personas. Sin la clave de ese navegador no hay recuperación de cuenta. Si se bloquea el almacenamiento puedes consultar y competir, pero la publicación se desactiva para que siempre tengas la posibilidad de retirar lo que envíes.

## Probar en este equipo

Con Node.js 24 y las dependencias de `npm ci`, ejecuta

```sh
npm run clasificacion
```

El comando compila la web y sirve el juego en [127.0.0.1:4173](http://127.0.0.1:4173/). Dos perfiles de navegador conectados a esa dirección comparten la clasificación local. Para probar en la misma red wifi usa `npm run serve:web -- --lan` tras compilar. El servidor local escribe en `.cache/clasificacion/marcas.sqlite`, incluso si existen credenciales de un servicio remoto. Para una partida efímera usa `npm run serve:web -- --archivo-clasificacion :memory:`.

| Comando | Resultado |
| --- | --- |
| `npm run build` | Juego para disco, con récords personales y sin servicio de clasificación. |
| `npm run build:web -- --sin-clasificacion` | Web para alojamiento estático sin el cliente de clasificación. |
| `npm run build:web` | Web con clasificación para el servidor local o un servidor que ofrezca la API. |
| `npm run clasificacion:preparar` | Directorio independiente para Vercel con el juego y la función de clasificación. |
| `npm run negocio:preparar` | Directorio con las funciones de clasificación y audiencia. Añade `-- --sin-clasificacion` para incluir solo audiencia. |

## Activar en el servidor

1. Ejecuta [postgres.sql](herramientas/clasificacion/postgres.sql) una sola vez como propietario de la base PostgreSQL. Crea el esquema `clasificacion` y dos usuarios con acceso limitado a su entorno por una política de filas. Asigna una contraseña distinta a cada uno en el gestor de la base. Mantén las contraseñas fuera de Git y del HTML.
2. Configura `CERLER_PG_CLASIFICACION` como secreto de servidor con la dirección de conexión PostgreSQL de Neon. En Production usa el usuario `cerler_clasificacion_produccion`. En Preview usa `cerler_clasificacion_pruebas`. La función selecciona producción únicamente con `VERCEL_ENV=production`. Las claves de audiencia y la cuenta propietaria no son necesarias para clasificar tiempos.
3. Ejecuta uno de los comandos de preparación. La consola indica una carpeta nueva en `.cache/negocio/vercel-…` que contiene `dist/`, `api/clasificacion.mjs` y `vercel.json`. Si necesitas reutilizar teselas ya publicadas, se admite la misma [revisión base](NEGOCIO.md#publicar) que en la web con audiencia. Preparar la carpeta no publica ni cambia la base remota.
4. Usa la carpeta generada completa como raíz de la vista previa. Despliega la web y la función de la misma compilación juntas. Si proceden de revisiones distintas, el servidor puede rechazar una grabación válida. Comprueba con dos perfiles que uno pueda publicar en la pista semanal, el segundo ver el tiempo y abrir el reto, y el primero retirarlo. Comprueba que las marcas queden en el entorno de pruebas. Para producción genera la misma copia con las variables del entorno adecuado. Una copia de `dist/` por sí sola carece de función.
5. Con la base ausente, `POST /api/clasificacion` responde con 503 y el juego sigue disponible. Para desactivar la clasificación de forma permanente genera la web con `--sin-clasificacion` y retira la función. Si ya hay marcas publicadas, prevé cómo atender las retiradas pendientes.

## Reglas y límites

- La API acepta JSON del mismo origen. Usa las acciones `list`, `ghost`, `publish` y `remove`. Las respuestas son privadas y sin caché. Los identificadores y las trayectorias se consultan por separado de la tabla.
- Para publicar se graban hasta seis minutos de simulación, con un máximo de 200 rescates y 1 MiB de prueba. Superar esos límites deja la bajada fuera de la tabla pública. No interrumpe la carrera ni afecta a los récords locales.
- La preparación fija [la duración máxima de la función de Vercel](https://vercel.com/docs/functions/configuring-functions/duration) en 40 s. El navegador espera 45 s al publicar. Si se corta la respuesta después de guardar, al repetir el envío se conserva una sola marca.
- El servidor impone un presupuesto por minuto e instancia de 1.200 solicitudes, 60 verificaciones y hasta ocho intentos por clave. Para tráfico público alto conviene aplicar también límites en el alojamiento. La verificación comprueba que la simulación permite la bajada. No acredita que una persona controlara los esquís ni impide crear perfiles distintos.
- El reglamento se identifica con `RULES` en [reglas_clasificacion.js](fuentes/reglas_clasificacion.js). Si cambian la física, la nieve, los obstáculos, las puertas o el material de competición, revisa las pruebas y cambia ese identificador para separar las tablas. Cámbialo también si la función deja de poder leer las grabaciones publicables de la versión anterior. Así, las pestañas abiertas reciben el aviso de actualizar. Las semanas anteriores dejan de consultarse al cambiar de semana y se eliminan al guardar otra marca.
- SQLite y PostgreSQL usan las mismas consultas. Cada mejora se escribe en una transacción para las dos tablas aplicables. Se conserva el identificador público al mejorar y se ignoran los tiempos iguales o peores.

## Comprobar los cambios

```sh
npm run test:clasificacion
npm run test:clasificacion:postgres
npm run build:web
python pruebas/clasificacion_web.py --todas --roces
python pruebas/clasificacion_web.py --motor firefox --todas --roces
python pruebas/clasificacion_web.py --motor webkit --todas --roces
```

La prueba de PostgreSQL necesita Docker y usa un contenedor temporal sin red. Las pruebas de navegador requieren Playwright, Chrome o Chromium y los motores que se quieran probar. Inician su propio servidor en un puerto libre y usan una base en memoria. Con `--todas` se recorren las seis pistas y con `--roces` se añade otra serie de bajadas con mando analógico, saltos y golpes en las puertas. Las capturas quedan en `.cache/clasificacion/`.
