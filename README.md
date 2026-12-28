# Cerler en pista

Juego de esquí y explorador 3D de Cerler para navegador. Incluye Ampriu, Labert, Cogulla y Marmotas, con esquí libre, contrarreloj y práctica de puertas.

## Jugar

Si tienes el paquete distribuible, descomprímelo y abre `index.html`. La carpeta `terreno` conserva la resolución de 50 cm en las zonas de detalle. El archivo `Cerler-ligero.html` funciona por separado.

## Preparar una copia del repositorio

Con Node.js 24 y npm, ejecuta en esta carpeta

```sh
npm ci
npm run build
npm test
```

Después abre `index.html` directamente en el navegador. Los archivos generados se pueden volver a crear para cualquier versión. Si cambias de versión con Git, repite estos pasos antes de abrir el juego.

El repositorio incluye los 224 mosaicos, los datos preparados, los modelos, el motor WebAssembly y el código editable. La compilación normal funciona sin los vuelos originales, Blender, Python ni un servidor web. El archivo `Cuaderno-Cerler.html` conserva las capturas originales de las decisiones visuales.

## Documentación

- [Guía de juego y herramientas](LEEME.md)
- [Diseño y física](DISENO.md)
- [Decisiones y alternativas](DECISIONES.md)
- [Fuentes y licencias](LICENCIAS.txt)

