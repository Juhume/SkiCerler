# Versiones de Cerler en pista

La rama de trabajo es `main`. Cada entrega probada tiene una etiqueta fija. La etiqueta identifica el código del juego y los datos con los que se preparó.

## v1.1.0 · 28 de diciembre de 2026

- La cámara se acerca a la nieve al acelerar y conserva la referencia del horizonte. La opción de cámara estable mantiene la óptica fija.
- En la nieve aparecen giros anteriores, pequeños montones y una estela fina al bajar en paralelo. Se alternan las balizas virtuales de ambos lados.
- El sonido distingue ambos esquís, el viento y el paso cerca de las referencias. Se activa con **M**.
- La vibración opcional del mando distingue los cambios de relieve, el derrape y la recepción de un salto.
- La calidad automática reacciona a una sucesión de fotogramas muy lentos.
- [Comparación en Labert](Velocidad-Cerler.html) con las dos cámaras, sonido y mediciones de movimiento visual.
- El [informe de fluidez](Mediciones-Cerler.html) identifica la versión y las condiciones del equipo en cada tanda. Las cuatro bajadas de la versión 1.1.0 registraron entre 19,6 y 20,5 FPS con la GPU limitada a 210 MHz.
- Se mantienen la escala de la montaña, la física de 120 Hz, el cronometraje y los récords locales.

## v1.0.0 · Punto de partida

Estado anterior al ajuste de la sensación de velocidad. Se ha recuperado del paquete de distribución verificado. Incluye las cuatro pistas, los perfiles de pendiente, el velocímetro tridimensional, el modo de exploración y el esquí libre. Esta es la primera entrega del historial de Git.

## Consultar el historial

Desde la carpeta del repositorio se pueden revisar las etiquetas y los cambios de cada entrega.

```sh
git tag --list
git log --oneline --decorate
git diff --stat v1.0.0..v1.1.0
```

Para probar la versión anterior en una carpeta nueva conservando intacta la copia de trabajo, utiliza Node.js 24 y npm.

```sh
git clone --no-hardlinks --branch v1.0.0 . ../Cerler-1.0.0
cd ../Cerler-1.0.0
npm ci
npm run build
npm test
```

Abre el `index.html` de esa carpeta. Al cambiar de versión en otra copia, vuelve a compilar. El historial conserva el código, los materiales, las capturas de referencia, los modelos y los 224 mosaicos necesarios. Las páginas de juego compiladas y los ZIP se generan a partir de esos archivos.

## Copia portátil

`Cerler-Web.zip` es la entrega para jugar. `Cerler-Historial.bundle` guarda la rama y las etiquetas de Git en el momento de la copia. Si se mueve el archivo de historial y su comprobante a otra máquina, se puede verificar y recuperar con estos comandos desde la carpeta que los contiene.

```sh
sha256sum -c Cerler-Historial.bundle.sha256
git clone Cerler-Historial.bundle Cerler-recuperado
cd Cerler-recuperado
git fsck --full
git tag --list
npm ci
npm run build
```

El historial portátil es una instantánea. Conviene guardar otra copia en un dispositivo distinto. La publicación en un servidor remoto es independiente.

## Seguir el desarrollo

Conviene registrar cada mejora por separado, con sus pruebas. Antes de etiquetar una entrega se actualizan la versión de npm y este documento, se compila, se prueban los controles y se comprueba que `git status --short` esté vacío. Las etiquetas ya publicadas se conservan.

Con la versión ya etiquetada, ejecuta desde la raíz del repositorio

```sh
npm run historial
```

El comando comprueba que la etiqueta de la revisión coincide con la versión de `package.json`, guarda las ramas locales y las etiquetas, verifica el archivo y añade el comprobante SHA-256. El nombre incluye la versión, por ejemplo `Cerler-v1.1.0.bundle`. Se puede elegir un nombre distinto como `npm run historial -- Cerler-Historial.bundle`. El comando se detiene si hay trabajo pendiente o el archivo ya existe y conserva las copias anteriores.

## Repetir la comparación de vídeo

La página [Labert a 70 km/h](Velocidad-Cerler.html) ya contiene las cuatro tomas. Una vez compiladas las dos versiones, también se pueden volver a capturar con Python 3.11 o posterior, Playwright, Chrome con WebGL 2, FFmpeg y ffprobe. Los siguientes comandos se ejecutan en la carpeta de la versión 1.1.0 después de reconstruir la versión anterior en `../Cerler-1.0.0`.

```sh
node pruebas/velocidad_visual.mjs --anterior ../Cerler-1.0.0
python herramientas/grabar_velocidad.py .cache/tomas/antes --juego ../Cerler-1.0.0/index.html
python herramientas/grabar_velocidad.py .cache/tomas/ahora
python herramientas/velocidad.py --tomas .cache/tomas
python pruebas/velocidad.py
```

El parámetro opcional `--nvidia` de la capturadora solicita la GPU dedicada en equipos con NVIDIA PRIME. El ensayo empieza en marcha y usa los mandos de giro, flexión y frenada. Guarda cada posición y verifica la coincidencia entre las cuatro tomas antes de crear la comparación.
