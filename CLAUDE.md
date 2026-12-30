# Cerler en pista

- Código, comentarios y documentos en español. Leer `DECISIONES.md` antes de añadir un efecto: muchas ideas ya se descartaron con motivo.
- `npm run build -- --rapido` compila; `npm test` pasa la batería completa. Cada prueba de `pruebas/*.mjs` se puede lanzar por separado y en paralelo.
- El programa del terreno (`suelo.glsl`) ya está en el límite de 16 texturas. Lo nuevo debe ser procedural.
- Todo material que incluya `solar` necesita el uniform `film` (`lightUniforms` lo añade; `maniqui.js` lo define aparte).
- Con `film` a 1 los shaders escriben la raíz de la radiancia sin recortar. Usar `expose()` y `emit()`, nunca `clamp(...,0.,1.)`.
- Los codos y los bastones comparten el límite de la muñeca (`plantPole`). Al tocar brazos, pasar `pruebas/gesto.mjs`: un codo mal puesto hace saltar la punta.
- Un cuadrado orientado al movimiento debe girar en sentido antihorario o la GPU lo descarta sin avisar.
- En móvil (`render.compact`), calidad baja y CPU se conservan las rutas ligeras. No sustituirlas al añadir efectos de escritorio.
