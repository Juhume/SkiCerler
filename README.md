# Cerler en pista

**Esquía en el navegador por una estación real del Pirineo, reconstruida a escala con datos láser del terreno.**

### [▶ Jugar gratis](https://skicerler.vercel.app/)

Sin instalar nada. Se disfruta más en el ordenador, pero también se juega en el móvil.

![Esquiador de espaldas en Perdiz Blanca, con la luz de la mañana sobre las cumbres de Cerler](docs/cerler-perdiz-blanca.jpg)

- **La montaña existe.** El relieve de 8 × 6,5 km sale de los vuelos láser del IGN, con detalle de hasta 50 cm y sin exagerar las alturas.
- **Cuatro pistas contra el reloj.** La verde se baja en veinte segundos. Mira la repetición desde cinco cámaras y vuelve a por unas décimas.
- **O sin reloj.** Sube en telesilla, baja de Gallinero a El Molino o deja que la Travesía te enseñe Cerler de la mañana al atardecer.

← → para girar, ↓ para frenar y ↑ para impulsarte. En el móvil, desliza el dedo por la nieve.

Datos de IGN-CNIG (MDT y LiDAR PNOA, CC BY 4.0 scne.es), © colaboradores de OpenStreetMap (ODbL), Copernicus, ESA WorldCover y Meta/WRI · Texturas de Poly Haven · Música creada con Sound de OpenAI · [Todos los créditos](LEEME.md#créditos)

> Juego independiente y gratuito. Sin relación con Aramón ni con la estación de Cerler. Las pistas y balizas son una interpretación para el juego: no sirven para orientarse en la montaña.

[Cómo se juega](LEEME.md#esquiar) · [Si el iPhone se cierra al cargar](LEEME.md#arranque-en-iphone-y-ipad) · [Compilar y probar](LEEME.md#código-y-reconstrucción) · [Decisiones de diseño](DECISIONES.md)

## Preparar una copia del repositorio

Con Node.js 24 y npm, ejecuta en esta carpeta

```sh
npm ci
npm run build
npm test
```

Después abre `index.html` directamente en el navegador. Si cambias de versión con Git, repite estos pasos antes de abrir el juego. La [guía de juego y herramientas](LEEME.md#código-y-reconstrucción) explica la compilación web, las pruebas largas y cómo probar la copia en el móvil.

## Documentación

- [Guía de juego y herramientas](LEEME.md)
- [Las 74 pistas y el itinerario Cibollés](PISTAS.md)
- [Diseño y física](DISENO.md)
- [Travesía: recorrido, rocas y luz](TRAVESIA.md)
- [Estudio de la interfaz y el acceso al juego](UX.md)
- [Experiencia de esquí y decisiones pendientes de probar](EXPERIENCIA.md)
- [Estado frente al plan original](AVANCE.md)
- [Versiones, historial y recuperación](VERSIONES.md)
- [Rendimiento en el móvil](RENDIMIENTO_MOVIL.md)
- [Decisiones y alternativas](DECISIONES.md)
- [Referencias del equipo](REFERENCIAS_EQUIPO.md)
- [Créditos y licencias de los datos](LEEME.md#créditos) · [Licencias de las dependencias](LICENCIAS.txt)
