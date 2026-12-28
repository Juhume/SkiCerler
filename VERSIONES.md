# Versiones de Cerler en pista

La rama de trabajo es `main`. Cada entrega probada tiene una etiqueta fija. La etiqueta identifica el código del juego y los datos con los que se preparó.

## v1.2.0 · 28 de diciembre de 2026

- La escena WebGL comparte el antialias y la profundidad entre el terreno, la estación y el esquiador. El sol y la cámara eligen por separado los modelos que necesitan dibujar.
- Los remontes comprueban los tramos de cable por sectores y el pinar reutiliza la altura de cada celda. La versión de escritorio prepara en segundo plano 49 piezas de Blender, 24 posturas de pasajeros y ocho figuras de los accesos con sus normales de iluminación.
- Auto puede recuperar nitidez en pantallas de 90 Hz aunque algunas imágenes se presenten cada dos refrescos. Si la carga es extrema durante la cuenta atrás, puede adelantar el último ajuste de resolución.
- Las [dieciséis escenas de comparación](datos/equivalencia.json) con ventana de 2560 × 1600 coinciden con la versión 1.1 en los 41 816 824 píxeles comprobados. Las llamadas de dibujo pasan de 2 415 a 1 994. Se evita enviar 1 923 713 triángulos entre las dieciséis escenas.
- El [informe de fluidez](Mediciones-Cerler.html) distingue las resoluciones internas, las frecuencias del equipo y la cadencia de cada pista. La prueba de velocidad conserva la comparación entre extremos de la imagen y añade la integración por separado antes y después de cada impulso o recepción.
- En la [prueba de dibujo en Alta](datos/coste_alta.json) se midieron 192 imágenes por versión en el mismo tramo de Labert a 2560 × 1600. La mediana de GPU bajó de 201,06 a 183,15 ms por imagen (8,9 %). El mismo navegador sin ventana visible entregó 60,0 avisos de animación por segundo sin dibujar y 38,1 FPS al rellenar el lienzo con un color plano cambiante. La RTX 4060 se mantuvo a 210 MHz en las 161 muestras con carga durante esta prueba.
- Se conservan las cámaras, la escala, las texturas originales, la simulación a 120 Hz, los tiempos de carrera y los récords locales.

### Cadencia en el portátil de prueba

En Chrome sin ventana visible, con una ventana virtual de 2560 × 1600 y calidad automática, la [última tanda](datos/prueba_fluidez.json) dio **21,07 FPS** de media durante 270,2 s de descenso. El [control de la 1.1](datos/control_fluidez.json) dio 20,26 FPS. El intervalo más largo bajó de 516,6 a 116,6 ms. En ambas se superaron las 49 puertas, con siete saltos y ninguna recolocación. En la última tanda la resolución interna fue de 903 × 564 en las cuatro pistas.

| Pista | FPS en la 1.1 | FPS en la 1.2 | Intervalo máximo en la 1.1 | Intervalo máximo en la 1.2 |
| --- | ---: | ---: | ---: | ---: |
| Ampriu | 18,15 | 20,33 | 516,6 ms | 83,3 ms |
| Labert | 19,29 | 20,80 | 233,4 ms | 116,6 ms |
| Cogulla | 20,46 | 20,77 | 183,3 ms | 66,8 ms |
| Marmotas | 21,95 | 21,95 | 150,0 ms | 66,8 ms |

El objetivo de 60 FPS queda pendiente. La RTX 4060 se mantuvo a 210 MHz y el controlador señaló `SW Thermal Slowdown` en las 357 muestras con carga. El sistema detectaba corriente externa y la batería estaba al 100 %. Estas lecturas no permiten saber qué activó la limitación. La frecuencia más alta de los núcleos osciló entre 400 y 402 MHz. La espera media de CPU del equipo (PSI a diez segundos) fue del 0,50 % en la última tanda y del 0,95 % en el control.

La [primera tanda](datos/fluidez_carga.json) y la [segunda](datos/fluidez_segunda.json) de la misma compilación dieron 19,52 y 18,12 FPS con más espera de CPU. Las diferencias entre pasadas superaron el cambio de la media entre versiones. La disminución de las pausas máximas por pista se observó en las tres tandas. Los tiempos a calidad fija y las comparaciones de píxeles se midieron aparte.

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
git diff --stat v1.1.0..v1.2.0
```

Para probar la versión anterior en una carpeta nueva conservando intacta la copia de trabajo, utiliza Node.js 24 y npm.

```sh
git clone --no-hardlinks --branch v1.1.0 . ../Cerler-1.1.0
cd ../Cerler-1.1.0
npm ci
npm run build
npm test
```

Abre el `index.html` de esa carpeta. Al cambiar de versión en otra copia, vuelve a compilar. El historial conserva el código, los materiales, las capturas de referencia, los modelos y los 224 mosaicos necesarios. Las páginas de juego compiladas y los ZIP se generan a partir de esos archivos.

## Copia portátil

`Cerler-Web.zip` es la entrega para jugar. `Cerler-v1.2.0.bundle` guarda la rama y las etiquetas de Git en el momento de la copia. Si se mueve el archivo de historial y su comprobante a otra máquina, se puede verificar y recuperar con estos comandos desde la carpeta que los contiene.

```sh
sha256sum -c Cerler-v1.2.0.bundle.sha256
git clone Cerler-v1.2.0.bundle Cerler-recuperado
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

El comando comprueba que la etiqueta de la revisión coincide con la versión de `package.json`, guarda las ramas locales y las etiquetas, verifica el archivo y añade el comprobante SHA-256. El nombre incluye la versión, por ejemplo `Cerler-v1.2.0.bundle`. Se puede elegir un nombre distinto como `npm run historial -- Cerler-respaldo.bundle`. El comando se detiene si hay trabajo pendiente o el archivo ya existe y conserva las copias anteriores.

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
