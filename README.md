# Ski Cerler

[In English](#in-english)

**Esquía en el navegador por una estación real del Pirineo, reconstruida a escala con datos láser del terreno.**

### [▶ Jugar gratis](https://skicerler.vercel.app/)

No hay que instalar nada ni crear una cuenta. Se disfruta más en un ordenador; en el móvil, pon la pantalla en horizontal.

![Esquiador de espaldas en Perdiz Blanca, con la luz de la mañana sobre las cumbres de Cerler](docs/cerler-perdiz-blanca.jpg)

## Qué puedes hacer

- **Descenso.** Seis pistas contra el reloj, desde la verde de Ampriu, que se baja en veinte segundos, hasta las negras de Marmotas y Quebrantahuesos. Las puertas se tumban si las golpeas, tu mejor bajada te persigue como un fantasma y la repetición se puede ver desde cinco cámaras.
- **[Clasificación](CLASIFICACION.md).** En la web con competición puedes elegir un rival, seguir su fantasma y publicar tu tiempo al llegar. Cada lunes cambia la pista del reto semanal.
- **Montaña libre.** Las 74 pistas de la estación, sin reloj ni puertas.
- **Jornada.** Sube en telesilla y encadena bajadas por toda la estación.
- **Explorar.** Vuela sobre el valle o camina por las bases y los remontes.
- **Travesía.** Cerler de la mañana al atardecer, para mirarlo o para esquiarlo.

## Cómo se esquía

| | Teclado | Pantalla táctil |
| --- | --- | --- |
| Girar | ← → | Desliza el dedo a los lados |
| Frenar | ↓ | Desliza hacia abajo |
| Impulsarte o agacharte | ↑ | Desliza hacia arriba |
| Saltar | Mantén Espacio y suelta | Botón Salto |
| Absorber una rasante | Mantén Espacio al pasarla | Mantén Salto al pasarla |
| Inclinarte en el aire | ↑ adelante, ↓ atrás | Desliza arriba o abajo |
| Cambiar de cámara | C | Botón de la cámara, arriba |
| Pausa | Esc o P | Botón de pausa |

También se juega con mando: la palanca izquierda gira, los gatillos frenan e impulsan y A salta. Todos los atajos están en la [guía completa](LEEME.md#esquiar).

## Unos consejos

- **Primera vez:** elige **Ampriu** y **Con guía**. La guía te ayuda a girar y a frenar mientras aprendes. Se quita y se pone también en la pausa.
- **Cada puerta cuenta:** fallarla suma 2 s, y volver a la pista después de salirte, 3 s.
- **Reta a alguien:** el enlace [skicerler.vercel.app/?reto=cogulla](https://skicerler.vercel.app/?reto=cogulla) abre directamente la contrarreloj de Cogulla, sin ayudas. Cambia `cogulla` por `ampriu`, `labert`, `tempestades`, `marmotas` o `quebrantahuesos`.
- **En el iPhone:** en Safari, toca **Compartir** y luego **Añadir a pantalla de inicio**, y se abrirá como una app, sin las barras del navegador. En Safari 26, Compartir está dentro de **···**.
- **Si el iPhone se cierra al cargar:** prueba el [modo compatible](https://skicerler.vercel.app/?seguro=1).
- **Tus marcas son tuyas.** Los récords personales se guardan en tu navegador. Solo si pulsas **Publicar mi marca** se verificará la bajada y se compartirán tu alias, bandera opcional, tiempo y fantasma. Si das permiso en la portada, el juego cuenta visitas y bajadas, [sin nombres ni contactos](NEGOCIO.md#privacidad-y-coste-en-el-juego). Puedes retirarlo en **Sobre Cerler**.

## Por qué se parece tanto a Cerler

El relieve de 8 × 6,5 km sale de los vuelos láser del Instituto Geográfico Nacional, con detalle de hasta 50 cm y sin exagerar las alturas. Las pistas y los remontes siguen OpenStreetMap, y los bosques salen de los mapas de cubierta vegetal y de altura de los árboles. Lo que no se puede medir, como la nieve, la luz o la gente, está recreado para el juego.

## Para quien quiera mirar el código

Con Node.js 24 y npm, ejecuta en esta carpeta

```sh
npm ci
npm run build
npm test
```

y abre `index.html` en el navegador. Si cambias de versión con Git, repite estos pasos antes de abrir el juego. La [guía de juego y herramientas](LEEME.md#código-y-reconstrucción) explica la compilación web, las pruebas largas y cómo probar la copia en el móvil.

Para probar la clasificación con dos perfiles de navegador ejecuta `npm run clasificacion`. La [guía de la clasificación](CLASIFICACION.md) explica cómo activar el servicio en la web.

Para seguir leyendo:

- [Las decisiones de diseño y sus alternativas](DECISIONES.md)
- [Diseño y física](DISENO.md)
- [Las 74 pistas y el itinerario Cibollés](PISTAS.md)
- [Travesía: recorrido, rocas y luz](TRAVESIA.md)
- [Versiones e historial](VERSIONES.md)
- Más documentación: [interfaz](UX.md), [experiencia de esquí](EXPERIENCIA.md), [avances](AVANCE.md), [rendimiento en el móvil](RENDIMIENTO_MOVIL.md), [diagnóstico de una partida](OBSERVABILIDAD.md), [audiencia y difusión](NEGOCIO.md) y [referencias del equipo](REFERENCIAS_EQUIPO.md)

## Créditos

Datos de IGN-CNIG (MDT y LiDAR PNOA, CC BY 4.0 scne.es), © colaboradores de OpenStreetMap (ODbL), Copernicus, ESA WorldCover y Meta/WRI · Texturas de Poly Haven · Música creada con Sound de OpenAI · [Todos los créditos](LEEME.md#créditos) · [Licencias de las dependencias](LICENCIAS.txt)

> Juego independiente y gratuito. Sin relación con Aramón ni con la estación de Cerler. Las pistas y las balizas son una interpretación para el juego: no sirven para orientarse en la montaña.

---

Lo hace [Juhume](https://github.com/Juhume). ¿Has encontrado un fallo o se te ocurre una mejora? [Cuéntamelo aquí](https://github.com/Juhume/SkiCerler/issues).

## In English

**Ski a real resort in the Spanish Pyrenees, right in your browser.** Cerler is rebuilt at 1:1 scale from laser terrain data, with its 74 runs, its chairlifts and its forests. It’s free and there’s nothing to install: [▶ Play now](https://skicerler.vercel.app/?lang=en).

Race the clock down six runs, roam the whole mountain, ride the lifts for a day, fly over the valley or just watch it go by from morning to dusk. Turn with ← →, brake with ↓, push or tuck with ↑, and hold Space and let go to jump. On a phone, turn it sideways and swipe on the snow. Controllers work too. First time? Pick **Ampriu** and **Guided**. Personal records stay in your browser. On the web edition with leaderboards, you can race a ghost, send a challenge link or try a new course each Monday. Only submitting a run for verification makes your nickname, optional flag, time and ghost public. Separately, if you allow it, the game counts visits and runs without names or contact details.

Terrain by IGN-CNIG, Spain’s mapping agency (MDT and LiDAR PNOA, CC BY 4.0 scne.es). Runs and lifts © OpenStreetMap contributors (ODbL). More data from Copernicus, ESA WorldCover and Meta/WRI. Textures by Poly Haven. Music made with Sound by OpenAI. An independent game by [Juhume](https://github.com/Juhume), not affiliated with Aramón or the Cerler resort. The runs and markers are made for the game, so don’t use it to find your way on the mountain.
