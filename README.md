# Cerler en pista

Juego de esquí y explorador 3D de Cerler para navegador. **Un día en Cerler** permite encadenar 41 itinerarios de descenso y nueve telesillas entre 15 zonas. Puedes competir en Ampriu, Labert, Cogulla y Marmotas, practicar las puertas o esquiar sin reloj.

[Jugar en el navegador](https://skicerler.vercel.app/) · [Empezar la jornada](https://skicerler.vercel.app/#jornada) · [Novedades de la 1.5](VERSIONES.md#v150) · [Comparar las dos cámaras en Labert a 70 km/h](Velocidad-Cerler.html) · [Historial y recuperación](VERSIONES.md)

## Jugar

**Travesía** recorre Cerler de la mañana al atardecer. Pulsa **G** en la portada o abre `Travesia-Cerler.html` para entrar directamente. Enlaza doce bajadas y los nueve telesillas. Puedes dejar que el guía esquíe, tomar los mandos con las flechas o elegir otra pista con **L**. [Controles y cámaras](LEEME.md#travesía) · [Cómo se hizo](TRAVESIA.md).

Abre **Jornada** o pulsa **J**. Sube en El Molino y baja por Mirador hasta Cota 2000. Elige Fontanals y, al aparecer el cruce, prueba el desvío de Robellons. Para regresar a El Molino sigue **Camino Les Pllanes → Les Pllanes**. El juego guarda cada llegada en este navegador. En **Mapa → Vuelta a El Molino** puedes ver el regreso y pedir que se marque la salida de cada parada.

**Primer reto.** Entra en Mirador desde Jornada o pulsa **L** en la portada y elige Debutante Ampriu en Esquí libre. Deja que los esquís cojan velocidad. Mantén ← medio segundo, suelta y repite hacia →. Enlaza tres virajes y prueba a superar tu mejor serie. Puedes ocultar el reto en las preferencias. En Esquí libre, termina la bajada para que se guarde tu mejor serie.

**Cómo mantener velocidad.** Toca la flecha para corregir y mantenla para cargar el esquí exterior. En una curva amplia añade **Mayús** sin soltar la flecha. Al suavizar el giro puedes volver a apoyar el canto. Para frenar en cuña pulsa ↓. Si ya llevas velocidad, combina ↓ con un giro decidido para derrapar en paralelo.

**Cómo recibir un salto.** Mantén **Espacio** y suelta para despegar. En el aire, suelta la dirección y mantén **↑** para recoger las piernas y orientar los esquís. En móvil usa **Impulso** y en mando el gatillo derecho.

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

Para comprobar los encuadres de Travesía en horizontal y vertical usa `npm run test:travesia`. Para recorrer los 41 itinerarios con tráfico en nieve pisada, dura y suelta ejecuta `npm run test:jornada`. La [guía de pruebas](LEEME.md#pruebas-y-distribución) explica cómo verificar una jornada completa y medir la cadencia con el navegador.

El repositorio incluye los 224 mosaicos, los datos preparados, los modelos, el motor WebAssembly y el código editable. La compilación normal funciona sin los vuelos originales, Blender, Python ni un servidor web. El cuaderno de decisiones y la comparación de velocidad conservan los originales de sus imágenes y vídeos.

En la entrega descargable, abre `Mediciones-Cerler.html` para comparar los FPS, las pausas, la velocidad y la pendiente de las cuatro contrarrelojes hasta la versión 1.3. Si has clonado el repositorio, genera ese informe con `python3 herramientas/mediciones.py`. Los datos medidos están incluidos y se pueden consultar sin conexión.

Desde una versión etiquetada en Git, `npm run historial` genera una copia portátil con todas las ramas locales y sus etiquetas. Consulta [Versiones](VERSIONES.md) para restaurarla.

## Documentación

- [Guía de juego y herramientas](LEEME.md)
- [Diseño y física](DISENO.md)
- [Estudio de la interfaz y el acceso al juego](UX.md)
- [Fluidez de las bajadas de la jornada](VERSIONES.md#fluidez-de-jornada)
- [Elección de tecnología para la web](DISENO.md#elección-de-tecnología-para-la-web)
- [Decisiones y alternativas](DECISIONES.md)
- [Fuentes y licencias](LICENCIAS.txt)

