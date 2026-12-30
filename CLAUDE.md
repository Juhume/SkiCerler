# Cerler en pista

- Código, comentarios y documentos en español. Leer `DECISIONES.md` antes de añadir un efecto: muchas ideas ya se descartaron con motivo.
- `npm run build -- --rapido` compila; `npm test` pasa la batería completa. Cada prueba de `pruebas/*.mjs` se puede lanzar por separado y en paralelo.
- El programa del terreno (`suelo.glsl`) ya está en el límite de 16 texturas. Lo nuevo debe ser procedural.
- Todo material que incluya `solar` necesita el uniform `film` (`lightUniforms` lo añade; `maniqui.js` lo define aparte).
- Con `film` a 1 los shaders escriben la raíz de la radiancia sin recortar. Usar `expose()` y `emit()`, nunca `clamp(...,0.,1.)`.
- Los codos y los bastones comparten el límite de la muñeca (`plantPole`). Al tocar brazos, pasar `pruebas/gesto.mjs`: un codo mal puesto hace saltar la punta.
- Un cuadrado orientado al movimiento debe girar en sentido antihorario o la GPU lo descarta sin avisar.
- En móvil (`render.compact`), calidad baja y CPU se conservan las rutas ligeras. No sustituirlas al añadir efectos de escritorio.
- La nieve en el aire se pide con `sports.ground()` y `sports.dust()`, que eligen entre rociada y nube ligera. No llamar a `polvo.js` ni a `rociada.js` directamente.
- `snowfall.update` va antes que `spindrift.update`: la ventisca mira si la nevada está visible para no duplicar copos.
- `selectCourse` es asíncrono, porque en la web descarga la nieve de la pista. Esperarlo antes de leer `app.course`.
- `servir.mjs` comprime `index.html` al arrancar. Reiniciarlo tras cada compilación o se prueba la versión vieja.
- Las placas llevan un bisel que sobresale unos 0,08 × su alto por cada lado. Dentro de una zona con desplazamiento hay que dejarle margen.
- Al tocar la interfaz, pasar `pruebas/zonas_tactiles.py` y `pruebas/dialogos_movil.py`, que recorren tamaños y orientaciones de teléfono.
- La postura baja y el recogido son solo dibujo (`Athlete.pose`). La simulación, las marcas y los fantasmas no los conocen.
- En recogido, manos y bastones se colocan en el marco del tronco. `pruebas/gesto.mjs` comprueba que el bastón no corta los triángulos del cuerpo: aplicar `transform` antes de medir.
- Quien baja de la silla (`llegadas.js`) es función del reloj del cable. Lo único con memoria es a quién se sigue (`kept`) y por qué lado se aparta (`avoid`).
- `selectCourse` espera el id numérico. Con un nombre o una cadena abre Cogulla sin avisar.
