# Cuándo volver a calcular las nubes

**Prueba optativa.** La web conserva su comportamiento habitual sin parámetro o con `?nubes=original`. Para comparar, se puede abrir la misma ruta con `?nubes=fija` o `?nubes=adaptativa`. El cálculo sólo se difiere en carrera o remonte cuando la calidad ya permite nubes volumétricas.

[La capa](../../../fuentes/nubes.js) ya renovaba por turnos cuatro grupos de cuadrados de 16 × 16 y reproyectaba los demás según la cámara y el viento. La regla fija difiere una actualización de cada dos. La adaptativa decide a partir de la distancia recorrida respecto al viento, la diferencia de paralaje entre 3.560 y 5.270 m, el giro y el cambio de focal en píxeles de pantalla. Reserva medio intervalo de movimiento a la velocidad reciente. Da más peso al error a contraluz y con mayor contraste entre iluminación directa y difusa. Es una estimación sin leer píxeles de la GPU.

La variante adaptativa conserva la secuencia de grupos y el ruido del original. Tras cuatro actualizaciones iniciales permite hasta dos aplazamientos seguidos. Si la siguiente oportunidad de renovar un grupo se estima a más de 150 ms de la anterior, lo actualiza ahora. En un aplazamiento, [el shader](../../../fuentes/nubes.glsl) sigue calculando las franjas nuevas. Proyecta la última textura que recibió rayos sin convertir la copia intermedia en historial. Los cortes, cambios de luz o tamaño y fotos invalidan la reutilización.

## Resultado

Tiempos de GPU en ms por fotograma. Cada celda es la mediana de las medias de tres recorridos de 84 fotogramas, tras 24 de calentamiento. Chrome 158 sin interfaz, RTX 4060 Laptop, 1280 × 720. Las tres primeras columnas se midieron con tres historiales independientes sobre la misma cámara en el mismo fotograma, rotando el orden. Las tres últimas corresponden al juego completo con una sola capa por pasada.

| Recorrido | Capa original | Fija | Adaptativa | Escena original | Fija | Adaptativa |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cogulla, cámara exterior | 0,593 | 0,447 | 0,457 | 4,85 | 4,93 | 4,32 |
| Ampriu, calidad media | 0,283 | 0,250 | 0,251 | 4,80 | 2,80 | 3,02 |
| Labert, dos barridos de cámara | 0,682 | 0,495 | 0,536 | 5,65 | 5,10 | 5,02 |
| El Molino, a bordo | 0,423 | 0,330 | 0,331 | 6,08 | 5,69 | 6,12 |

La regla adaptativa ahorró entre un 11 % y un 23 % del tiempo de la capa. Mantiene la renovación en los 16 fotogramas con más de 0,04 rad de giro, hasta 12,5° por fotograma. La fija sólo renovó ocho. Repetir la decisión adaptativa en CPU sobre las cámaras registradas costó de 0,12 a 0,59 µs por llamada. La GPU osciló entre 705 y 2.010 MHz durante las pasadas de escena. La variación entre recorridos y el resultado del telesilla impiden atribuir una mejora general de fluidez a la regla. Queda pendiente medir en hardware móvil.

## Diferencias de imagen

Se compararon 252 PNG del lienzo, 21 por recorrido y variante. Para cada píxel se tomó la mayor diferencia absoluta de sus tres canales frente al original, en la escala 0–255. El error medio de la adaptativa fue de 0,061 a 0,403, menor que con la regla fija en los cuatro recorridos. En los barridos de Labert, el porcentaje de píxeles con más de 16 niveles de diferencia pasó del 0,234 % de la fija al 0,050 % de la adaptativa. En seis pares consecutivos por recorrido también se comparó el cambio entre fotogramas. En Labert la diferencia media de ese cambio fue 1,35 con la fija y 0,69 con la adaptativa.

Las capturas del cambio de luz, corte y foto coincidieron píxel a píxel. En movimiento queda variación local, con un máximo de 77 niveles en Ampriu para la adaptativa frente a 72 con la fija. Esta prueba mide la proximidad al aspecto original, sin asumir que una integración temporal dé la imagen físicamente exacta.

## Repetición

Desde la raíz, en una copia de trabajo con Node.js 24, las dependencias del proyecto, Chrome y Python con Playwright, Pillow y NumPy. Omitir `--nvidia` fuera del portátil Linux con PRIME. Cada orden abre y cierra su servidor local de `dist/`. Guardar las capturas aparte evita incluir las lecturas en los tiempos.

```sh
node pruebas/nubes.mjs
npm run build:web
node pruebas/integridad_web.mjs
D=$(mktemp -d)
P=pruebas/experimentos/nubes
python3 "$P/medir.py" --nvidia --veces 3 --salida "$D/series"
python3 "$P/medir.py" --nvidia --imagen --salida "$D/capturas"
python3 "$P/analizar.py" "$D/series" "$D/capturas" --salida "$D/resultados.json"
```

[El ensayo](recorrido.js) usa el juego y las cámaras de carrera y Jornada, con entradas repetibles a intervalos simulados de 1/60 s. Verifica las poses, tiempos y fases fotograma a fotograma. Las consultas de WebGL 2 se leen al terminar cada pasada. [El JSON](resultados.json) contiene las medias individuales y el percentil 95 de los fotogramas. `paired` mide las tres capas juntas por turnos, `layer` la capa aislada y `scene` toda la escena. El registro `sceneMHz` resume mínimo, mediana y máximo de las muestras de frecuencia.
