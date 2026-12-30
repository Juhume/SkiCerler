# Anticipar los cambios de detalle del terreno

Experimento en Node, aislado del juego. Compara los bloques que crea `Ground.update` al esquiar con dos maneras de repartir el trabajo. Solo se adelanta la subdivisión de un bloque ya visitado.

- **Actual** crea bloques cuando se solicitan.
- **Proximidad** considera los padres a 8 m o menos del umbral de subdivisión y empieza por los más próximos.
- **Proyección** estima dónde estarán el esquiador y la cámara en 350 ms a partir del desplazamiento y la velocidad angular recientes. Integra el rumbo medio del arco y extrapola el giro horizontal de la mirada. Prioriza los umbrales que se cruzarían antes. Vacía la cola y pausa 350 ms si la dirección del esquiador supera 1,4 rad/s, la cámara supera 1,6 rad/s o la velocidad en planta sale del intervalo de 1 a 55 m/s.

Las dos variantes llaman a `Ground.visit` en modo de enumeración para seleccionar hijos y a `Ground.create` para generarlos en el mismo pool de la malla. La selección se renueva al recalcular la visibilidad o reanudar el plan. El cupo es de dos bloques por cuadro, descontando los creados bajo demanda. Se exige espacio libre y la demanda conserva prioridad sin límite. El experimento mantiene fija la nieve, la calidad y la revisión del relieve.

## Reproducción desde la raíz

```sh
nice -n 18 node pruebas/experimentos/anticipacion/medir.mjs --salida pruebas/experimentos/anticipacion/conteos.json
nice -n 18 node pruebas/experimentos/anticipacion/medir.mjs --completa --salida pruebas/experimentos/anticipacion/resultados.json
```

La primera orden toma 96 cuadros a 60 Hz en Labert. La segunda mide 600 por caso, con Labert en primera persona y Cogulla en cámara exterior, y los perfiles de juego de 16 y 32 celdas. La terna `config` especifica celdas, alcance y MiB de caché. Los recorridos parten a 70 km/h en modo guía, con `SkiRun`, `Rig`, la nieve preparada de cada pista y el relieve ligero. Se repiten con y sin una mirada lateral de 0,82 rad en seis cuadros y retorno amortiguado de `RideInput.glance`. La prueba reproduce las mismas poses para las tres políticas y verifica en cada cuadro el orden de bloques visibles, su máscara y los límites y bytes de cada malla nueva.

Se excluye la primera carga. Tras el tramo medido se añaden 21 cuadros sin adelantar nada para observar los últimos bloques. `aTiempo` cuenta los visitados dentro de 350 ms, `tarde` los visitados después y `sinVisita` los que no llegaron a solicitarse durante la prueba. `enCola` identifica el subconjunto usado por primera vez durante el seguimiento. `nuncaVisibles` también incluye los visitados pero descartados por altura. Una visita evita generación incluso si el bloque se descarta después.

## Validación corta

| Mirada | Política | Bajo demanda | Total creado | Máximo por cuadro | A tiempo | Tarde | Sin visita |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Normal | Actual | 65 | 65 | 9 | 0 | 0 | 0 |
| Normal | Proximidad | 13 | 105 | 2 | 25 | 35 | 32 |
| Normal | Proyección | 13 | 73 | 2 | 52 | 8 | 0 |
| Lateral | Actual | 164 | 164 | 22 | 0 | 0 | 0 |
| Lateral | Proximidad | 104 | 193 | 18 | 29 | 31 | 29 |
| Lateral | Proyección | 112 | 164 | 18 | 50 | 2 | 0 |

Los ocho adelantos extra en la primera simulación con proyección se usan durante el seguimiento. Los giros todavía provocan picos de 18 bloques. La coincidencia geométrica fue exacta en ambos tramos. Estos conteos de 32 m por tramo son insuficientes para activar el algoritmo.

La prueba completa calienta y valida cada política, rota el orden durante seis rondas (opción `--repeticiones` en múltiplos de tres) y exige repetir los conteos. Conserva tiempos de pared por ronda y la mediana de la suma, p95, p99 y máximo por cuadro, en ms. Se separan demanda, planificación y preparación. El total suma las tres fases por cuadro, excluye simulación, comprobaciones y contabilidad. Para decidir una integración hay que incluir el coste de planear y el desperdicio. Esta prueba carece de renderizado, transferencias y medición de FPS.

## Serie completa en CPU

**Mantener fuera del juego.** Al anticipar se redujeron los cuadros con ocho o más creaciones, de 171 a 67 por proyección y a 53 por proximidad. La suma de los tiempos medianos de terreno subió un 7,0 % y un 10,3 % respectivamente. La proyección redujo el p99 en las cuatro bajadas sin mirada lateral y lo empeoró en tres de las cuatro con giros de cámara.

La serie de [resultados.json](resultados.json) cubre ocho casos de 600 cuadros, seis rondas por política y una validación previa. Se recorrieron 208 m en Labert y 194 m en Cogulla, sin recolocar al jugador. La secuencia visible y los bytes de geometría coincidieron en todos los casos y los conteos se repitieron exactamente.

### Carga y aciertos

Cada terna de las tres primeras columnas numéricas sigue el orden **actual / proximidad / proyección**. Los dos últimos campos solo describen la proyección. La demanda cuenta los bloques nuevos que aún necesita generar la actualización de la vista. El máximo incluye lo adelantado.

| Pista y celdas | Mirada | Demanda | Total creado | Máximo por cuadro | Usados en 350 ms / adelantados | Sin visita |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Labert 16 | Normal | 452 / 112 / 112 | 452 / 508 / 464 | 25 / 6 / 6 | 295 / 352 | 0 |
| Labert 32 | Normal | 319 / 95 / 95 | 319 / 335 / 323 | 11 / 5 / 5 | 189 / 228 | 0 |
| Labert 16 | Lateral | 618 / 274 / 348 | 618 / 666 / 626 | 22 / 19 / 19 | 251 / 278 | 0 |
| Labert 32 | Lateral | 534 / 310 / 344 | 534 / 548 / 540 | 26 / 24 / 24 | 172 / 196 | 2 |
| Cogulla 16 | Normal | 482 / 120 / 122 | 482 / 535 / 490 | 27 / 5 / 5 | 300 / 368 | 0 |
| Cogulla 32 | Normal | 277 / 89 / 89 | 277 / 297 / 281 | 17 / 5 / 5 | 121 / 192 | 0 |
| Cogulla 16 | Lateral | 639 / 277 / 385 | 639 / 695 / 647 | 25 / 22 / 22 | 218 / 262 | 0 |
| Cogulla 32 | Lateral | 511 / 323 / 350 | 511 / 532 / 515 | 26 / 26 / 26 | 147 / 165 | 0 |

- **Proyección** desplazó 1987 de las 3832 creaciones bajo demanda a otros cuadros (51,9 %). De 2041 adelantos se usaron 1693 en 350 ms (82,95 %), 346 más tarde y dos quedaron sin visita al terminar. Hubo 52 primeras visitas durante el seguimiento. Esos 52 bloques y los dos sobrantes explican las 54 creaciones extra en los tramos medidos. 128 adelantos nunca llegaron a ser visibles, contando los rechazados por altura.
- **Proximidad** desplazó 2232 creaciones (58,2 %). Acertó en 350 ms en 566 de 2516 adelantos (22,5 %), 1722 se usaron tarde y 228 quedaron sin visita. Hubo 56 primeras visitas en el seguimiento y 361 adelantos nunca visibles. Creó 284 bloques extra.
- **En los giros** se alternaron cinco miradas por tramo lateral. La proyección pausó la preparación 1098 de 2400 cuadros (45,8 %). Las dos políticas eliminaron los 64 cuadros con al menos ocho creaciones durante la mirada normal. Al mirar a los lados, los 107 cuadros de esa magnitud bajaron a 53 por proximidad y 67 por proyección. Se siguen descubriendo bloques fuera del conjunto de padres candidatos. El máximo de Cogulla en 32 celdas permaneció en 26.

### Coste medido

Medianas en ms de seis rondas por caso. El total corresponde al tramo de 600 cuadros, el p99 a un cuadro. Las ternas mantienen el orden **actual / proximidad / proyección**. La última columna compara el p99 de la proyección con el actual en cada ronda, antes de calcular medianas.

| Pista y celdas | Mirada | Tiempo total | p99 por cuadro | Rondas con p99 inferior |
| --- | --- | ---: | ---: | ---: |
| Labert 16 | Normal | 18,96 / 20,45 / 22,33 | 0,287 / 0,262 / 0,263 | 3 de 6 |
| Labert 32 | Normal | 29,53 / 31,96 / 32,65 | 0,534 / 0,399 / 0,414 | 5 de 6 |
| Labert 16 | Lateral | 32,31 / 33,29 / 35,60 | 0,370 / 0,341 / 0,381 | 2 de 6 |
| Labert 32 | Lateral | 50,06 / 62,21 / 55,49 | 1,123 / 1,275 / 1,280 | 3 de 6 |
| Cogulla 16 | Normal | 18,70 / 19,60 / 19,12 | 0,306 / 0,244 / 0,238 | 5 de 6 |
| Cogulla 32 | Normal | 27,82 / 30,62 / 29,07 | 0,543 / 0,397 / 0,353 | 6 de 6 |
| Cogulla 16 | Lateral | 22,80 / 26,46 / 28,40 | 0,316 / 0,257 / 0,351 | 1 de 6 |
| Cogulla 32 | Lateral | 54,06 / 55,73 / 49,44 | 1,186 / 1,170 / 0,957 | 6 de 6 |

| Suma de las medianas de los ocho casos, ms | Actual | Proximidad | Proyección |
| --- | ---: | ---: | ---: |
| Actualizar la vista | 254,2 | 204,4 | 210,2 |
| Planear | 0 | 20,6 | 15,5 |
| Preparar bloques | 0 | 55,2 | 44,2 |
| Total medido por cuadro y acumulado | 254,2 | 280,3 | 272,1 |

Las medianas de fases independientes no tienen por qué sumar la del total. La reducción de trabajo al actualizar la vista se consume al preparar los mismos bloques en otros cuadros. Solo Cogulla 32 con mirada lateral redujo a la vez el tiempo total mediano y el p99 mediante proyección. En Labert 32 lateral el máximo mediano subió de 1,606 a 2,579 ms pese a crear dos bloques menos en el peor cuadro.

### Alimentación, frecuencia y límites

Para repetir la prueba con el registro en Linux, la siguiente orden lanza el mismo proceso de Node con `nice -n 18` y escribe [estado.csv](estado.csv) junto al JSON. El muestreo es de solo lectura.

```sh
python3 pruebas/experimentos/anticipacion/serie.py
```

- Node 24.18.0, Intel Core i7-13700H, controlador `intel_pstate`, gobernador `powersave`, 11,15 s de reloj para la serie completa incluido el arranque. En las 53 lecturas de `/sys/class/power_supply`, `AC0/online` valía 1, `BAT0/status` indicaba `Charging` y `BAT0/capacity` marcaba 10 %.
- Se muestreó cada 200 ms aproximadamente. La primera lectura precede a la aplicación de la prioridad. Las otras 52 registran `nice=18`. En ellas, la frecuencia asociada al último procesador del hilo principal osciló entre 857 y 3963 MHz, con mediana de 2784 MHz. Las 41 que caen dentro de las rondas cronometradas tienen mediana de 2737 MHz. Para cruzarlas se compara `unix_ms` con `inicioMs` y `finMs` de cada ronda.
- El campo 39 de `/proc/PID/stat` permite localizar el último procesador del hilo. Se lee `scaling_cur_freq` de su política en sysfs. El hilo migró entre procesadores y el muestreo no resuelve los cambios de frecuencia durante un cuadro. Las ventanas incluyen también la creación inicial y el seguimiento, excluidos de los tiempos de terreno. El planificador, el compilador de V8 y la recolección de memoria pueden afectar a la cola de tiempos. No se fijaron frecuencias ni afinidad.
- Se comparan solo dos recorridos con cámara vinculada a la pista. Se usó el relieve ligero y no hubo expulsiones de bloques adelantados. Faltan recorridos largos con presión de memoria, cambios de detalle, cargas de teselas, cambios de calidad y maniobras libres. El resultado mide tiempo de pared de operaciones en Node y no permite inferir consumo, temperatura ni fluidez del juego.

### Posible prueba en el juego

Si se ensaya aparte, usar una bandera desactivada por defecto, por ejemplo `?anticipacion=proyeccion` y `?anticipacion=proximidad`. Empezar por Cogulla en 32 celdas y conservar Labert 32 lateral como control de regresión. Preparar después de resolver la demanda real, con cupo de dos y solo si queda tiempo en el cuadro. Adaptar el horizonte al tiempo real entre poses y vaciar el plan al cambiar cámara, nieve, calidad o revisión del relieve. Comparar la misma repetición con y sin bandera, registrar p95 y p99 de cuadro completo, tiempo de preparación, bloques desperdiciados, transferencias y memoria, y comprobar la igualdad de las capturas. Ninguna de estas banderas está implementada.
