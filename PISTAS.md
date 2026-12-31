# Inventario de descensos de Cerler

Corte del [parte de Aramón Cerler](https://www.aramon.com/cerler/partes/parteNieve) del 29 de diciembre de 2026. Las 75 fichas aparecen en el mapa y tienen salida en Montaña libre. La columna «Pruebas» cuenta las llegadas con polvo dura, nieve dura y polvo. Las dos columnas de Jornada miden qué porcentaje de cada trazado figura en sus rutas dirigidas. La columna «Reloj» identifica los seis circuitos cronometrados.

La etiqueta «cubierta» identifica las 68 pistas asociadas a un eje de origen. «Ambigua» advierte de dos nombres que requieren confirmación. «Parcial» corresponde a Padellasos y a La Olla, que se completa con un final compartido. Las tres «estimadas» carecían de eje propio. Los números negativos son identificadores locales. El [plano de Aramón](https://www.aramon.com/cerler/conoce-la-estacion-cerler.html) permite reconocer los enlaces, pero sus distancias dibujadas carecen de escala topográfica.

Las [cotas y longitudes](datos/Pistas_3D.csv) se expresan en metros sobre el eje del juego y el modelo digital del terreno (MDT) depurado. «Máx. 50 m» indica el tramo con mayor caída media en 50 m horizontales, seguido del metro en que empieza. Al elegir una pista en **Montaña libre**, el mapa destaca ese tramo. La tecla **I** permite comparar lo que se baja al esquiar en una dirección con la inclinación local de la ladera.

## Cómo comprobar una pendiente

En Montaña libre, elige una pista y abre **Perfil**. Mueve la selección al lugar que quieras y pulsa **Ver tramo en el mapa**. Las cotas del dibujo salen de la nieve de contacto del juego. La pendiente se calcula en los extremos exactos del intervalo elegido. El dibujo usa un metro de altura por cada metro en planta y la etiqueta del mapa identifica la máxima del terreno. En Marmotas, por ejemplo, el mapa indica 32,1° y los esquís pisan 31,99° en ese mismo tramo. En Quebrantahuesos el mapa indica 36,2° y los esquís pisan 35,72°: la rampa de nieve que cubre el rellano empieza al pie del muro, y solo su redondeo toca los últimos metros del tramo.

Las compilaciones local y web generan `Pendientes-Cerler.html` junto al juego a partir de las [mediciones guardadas](datos/perfil_pistas.json). Para consultar el perfil abre ese archivo o esa ruta de la web. El juego no descarga el informe durante la partida. Los enlaces a un tramo abren el mapa directamente y esperan la confirmación de salida.

En la copia local abre `Pendientes-Cerler.html`, selecciona **Tempestades**, cambia a **10 m** y sitúa el inicio en el metro **155**. El ángulo de contacto pasa de 15,76° en la 1.7 a 23,16°. El ajuste a los retornos de suelo da 23,29°. Pulsa **Probar este tramo en el juego** y confirma la salida en el mapa para empezar a esquiar 25 m antes. En el tramo 234–284 de **Quebrantahuesos** la diferencia era mucho menor. La nieve sin la rampa da 36,05° y el control LiDAR, 36,04°.

El cálculo sigue el eje en planta. Divide la pérdida de altura por la distancia horizontal y aplica la arcotangente para obtener grados. Un descenso de 25 m en 50 m horizontales tiene un 50 % de pendiente, unos 26,57°. La pendiente de una diagonal puede quedarse muy por debajo de la línea de máxima caída. El ángulo que se ve en pantalla también depende del encuadre. El juego conserva la escala vertical y la gravedad.

### Qué se ha medido

- Se han comparado 63.129 posiciones en los 75 ejes completos, cada metro y en el extremo de cada pista. El [análisis por pista](datos/Pendientes_pistas.csv) separa las cotas del MDT, de la malla visible y del contacto con los esquís. La referencia de la 1.7 usa la superficie anterior en las mismas coordenadas para aislar el cambio en la nieve.
- En las 59.379 ventanas de 50 m, el percentil 95 del error absoluto del contacto frente al MDT depurado pasa de 0,177° a 0,139°. El máximo pasa de 1,50° a 0,64°. En las 62.379 ventanas de 10 m, el percentil 95 baja de 0,82° a 0,68° y el máximo de 7,41° a 4,03°. Las ventanas se solapan. En los tramos cortos influyen mucho más los baches, taludes y afloramientos.
- El [control LiDAR de las 75 palas](datos/Control_lidar_pistas.csv) ajusta un plano local en cada extremo. Usa retornos clasificados como suelo a 2 m o menos y exige al menos 12 puntos repartidos alrededor de la muestra. La diferencia absoluta con los esquís en estos 75 tramos de 50 m tiene una mediana de 0,011° y un máximo de 0,074°. Quebrantahuesos queda aparte, con 0,32° menos, por la nieve que redondea el pie de su muro. Son diferencias entre métodos aplicados al mismo vuelo, sin precisión topográfica garantizada a la centésima de grado.
- Se han podido contrastar 63.068 de las 63.129 posiciones con los [perfiles de retornos](datos/perfiles_lidar.npz). El informe identifica los tramos sin apoyo suficiente. Las cotas corresponden al suelo de 2023. El espesor de nieve, el pisado, obras posteriores y la trazada elegida en invierno pueden modificar la bajada.
- En las 62.284 ventanas de 10 m con retornos suficientes en ambos extremos, se han [comparado las dos superficies](pruebas/control_lidar.py) sobre las mismas líneas revisadas. Con la nieve de la 1.7, en 41 ventanas el contacto quedaba más de 1° por debajo de la estimación LiDAR y en 45 por encima. Sin contar la rampa de nieve de Quebrantahuesos, ahora queda una por debajo y tres por encima. Tres están en Pilonas y una en Barraina. En las 59.300 ventanas de 50 m verificables, fuera de esa rampa, la mayor diferencia actual es de 0,255°.
- En el juego, la flecha de **I** mide la pendiente en el sentido de marcha, tomando 5 m por delante y 5 m por detrás. **Ladera** busca la mayor caída en esa misma distancia sobre la nieve visible. Prueba 360 diámetros, refina la lectura alrededor del mejor y comprueba también la dirección del esquiador. Un [barrido cada 0,1°](pruebas/laderas.mjs) en las 63.129 posiciones ha dado como máximo 0,009° más que el indicador antes del redondeo. La lectura es local y puede diferir de la media de 50 m del mapa.

### Ajustes de terreno y señales

El [filtro del terreno](herramientas/depurar_nieve.py) trata en memoria 1.405 de los 208 millones de celdas del recorte, en puntos elevados junto a cables y dos zonas de instalaciones. Afecta a diez muestras de los ejes. Conserva los originales. Después ajusta el suavizado entre 0,75 y 1,20 m según la forma del terreno y limita la influencia del talud sobre el camino. El juego utiliza una rejilla de contacto de 1 m.

En siete tramos de Abedules, Camino del Sarrau, Barranco y Epic Trail, la línea discurría en parte sobre el talud. Se han [movido lateralmente 30 vértices](herramientas/plataformas.py) entre 0,75 y 4,50 m. Las dos líneas del atajo del Sarrau siguen cruzándose en un único nodo. La llegada del ramal de Epic Trail se ha desplazado junto con el eje en el que desemboca. Se conservan las salidas y las llegadas de las pistas principales.

La [prueba de las plataformas](pruebas/plataformas.py) compara el desnivel entre puntos a dos metros a cada lado del eje. En Abedules el percentil 95 de la inclinación transversal pasa de 37,85° a 5,77° en 274 cortes con apoyo LiDAR. En una de las [curvas del Sarrau](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=298624,4715011,298774,4715161&WIDTH=750&HEIGHT=750&FORMAT=image/jpeg) pasa de 25,06° a 5,82° en 219 cortes. En el [paso del arroyo de Epic Trail](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=300850,4714570,301030,4714690&WIDTH=1080&HEIGHT=720&FORMAT=image/jpeg) pasa de 21,88° a 7,89° en 136. Estas medidas describen el peralte de un camino y son distintas de la pendiente en el sentido de la bajada.

También se revisó la llegada de [Nou Fons a Castanesa](https://www.nevasport.com/noticias/art/61688/La-estacion-de-esqui-de-Cerler-inaugura-su-nuevo-telesilla-Castanesa/). En el metro 2.027 la [ortofoto del IGN](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=303477,4713863,303505,4713891&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg) muestra un objeto en la explanada. Entre los 49 puntos de clase suelo hay 37 bajos y otros 12 más altos, con un hueco de 1,43 m entre los grupos. Para evitar que dos superficies separadas inclinen el plano, el [control LiDAR](herramientas/control_laderas.py) separa las cotas altas si al menos dos tercios de las muestras se concentran en los primeros 50 cm y hay un hueco de 1 m o más. Se mantienen los requisitos de apoyo en ambos ejes. Este cálculo usa solo la nube de puntos y conserva intactos los originales.

Para estimar los [dos bordes](datos/margenes.json) se han usado 46 áreas de pista, el arbolado y las plataformas estudiadas en 138 ejes y ramales. Hay tramos de anchura estimada. El juego coloca 3.133 postes finos rematados por un disco del color de la pista. Los 585 hitos con texto llevan una cuenta descendente propia del juego. En Cibollés, clasificado como itinerario, se usa amarillo. Las posiciones de las señales, redes y equipos de nieve son reconstrucciones. No sirven para orientarse en la estación real.

### Referencias

- [MDT50cm del IGN/CNIG](https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm) y [tercera cobertura LiDAR del PNOA](https://pnoa.ign.es/pnoa-lidar/tercera-cobertura), Aragón, vuelo de 2023, ETRS89 / UTM 31 N. Se han añadido las hojas [298-4714](https://centrodedescargas.cnig.es/CentroDescargas/detalleArchivo?sec=12302544) y [299-4713](https://centrodedescargas.cnig.es/CentroDescargas/detalleArchivo?sec=12308559) a las [20 originales](datos/vuelo.json). Datos derivados de LiDAR-PNOA-cob3 y MDT50cm © IGN/CNIG, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- Trazados y polígonos © [colaboradores de OpenStreetMap](https://www.openstreetmap.org/copyright/es), ODbL. Se incluyen el [trazado original](datos/Trazados_OSM.geojson) y las [áreas proyectadas](datos/areas_pistas.json).
- Fotos de [Cogulla y su entorno](https://www.nevasport.com/reportajes/art/50395/25-anos-del-telesilla-Cogulla-de-Cerler-La-madre-de-todas-las-pistas/) y [recorrido de Cerler de 2025](https://www.nevasport.com/ferranpow/art/68260/esquiar-en-cerler-mejores-pistas-y-lo-que-no-puedes-perderte/) para la silueta de las balizas, la anchura aparente y las señales de los cruces. [Reglamento ATUDEM](https://escuelaskicerler.com/medios/Reglamento-interno-ATUDEM.pdf#page=9), páginas 9–10, para colores y tipos de itinerario. Las fotos se usan como referencia visual.
- [Obras de Sarrau anunciadas por Aramón](https://www.aramon.com/blog/cerler-telesilla-sarrau/) y [proyecto de innivación publicado en el BOA](https://www.boa.aragon.es/cgi-bin/EBOA/BRSCGI?CMD=VEROBJ&MLKOB=1400115420808&type=pdf#page=3). Las previsiones de cinco pistas orientan la distribución de 106 lanzas recreadas. El proyecto no certifica las posiciones finales de la obra.

- Ortofotos del PNOA consultadas en el servicio de máxima actualidad del IGN. Entre los recortes de control están [Abedules](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=298267,4716617,298347,4716697&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg), [Camino del Sarrau](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=298773,4714850,298853,4714930&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg), [Barranco](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=298450,4715200,298580,4715330&WIDTH=640&HEIGHT=640&FORMAT=image/jpeg), [Tempestades](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=299386,4713579,299496,4713689&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg), [Perdiz Blanca](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=299325,4713332,299435,4713442&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg), [Canal Amplla](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=299728,4713169,299838,4713279&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg), [Nou Fons](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=303451,4713837,303531,4713917&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg), [El Tubo](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25831&BBOX=298542,4715154,298652,4715264&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg). El servicio puede actualizar las imágenes.

## Cerler · 39 descensos

| Bajada | Grado | Geometría | Ejes de ficha | Altitud | Sobre relieve | Máx. 50 m | Jornada 41 | Jornada 76 | Reloj | Pruebas |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Bosque Encantado | verde | cubierta | [986702925](https://www.openstreetmap.org/way/986702925) | 1900 → 1871 | 238 | 10,9° · 78 m | 0 % | 100 % | — | 3/3 |
| Deb. Remáscaro | verde | ambigua | [1530376076](https://www.openstreetmap.org/way/1530376076) | 1516 → 1507 | 115 | 7,9° · 31 m | 0 % | 0 % | — | 3/3 |
| Fontanals | verde | cubierta | [27153770](https://www.openstreetmap.org/way/27153770), [1580171297](https://www.openstreetmap.org/way/1580171297) | 1961 → 1856 | 744 | 12,3° · 229 m | 100 % | 100 % | — | 3/3 |
| Mirador | verde | cubierta | [1548589528](https://www.openstreetmap.org/way/1548589528), [1548589529](https://www.openstreetmap.org/way/1548589529) | 2022 → 1981 | 357 | 11,5° · 18 m | 70,64 % | 100 % | — | 3/3 |
| Puentet | verde | ambigua | [1580171296](https://www.openstreetmap.org/way/1580171296), [27153839](https://www.openstreetmap.org/way/27153839) | 1885 → 1860 | 162 | 11,3° · 4 m | 60,43 % | 60,43 % | — | 3/3 |
| Robellóns | verde | cubierta | [1580171294](https://www.openstreetmap.org/way/1580171294), [1580010768](https://www.openstreetmap.org/way/1580010768), [231241161](https://www.openstreetmap.org/way/231241161), [231241024](https://www.openstreetmap.org/way/231241024) | 1995 → 1874 | 1128 | 9,6° · 3 m | 100 % | 100 % | — | 3/3 |
| Snowspeed | verde | cubierta | [1516572289](https://www.openstreetmap.org/way/1516572289) | 1863 → 1858 | 55 | 6,0° · 3 m | 0 % | 100 % | — | 3/3 |
| Abedules | azul | cubierta | [192306857](https://www.openstreetmap.org/way/192306857), [27153751](https://www.openstreetmap.org/way/27153751) | 1810 → 1608 | 1393 | 18,8° · 978 m | 47,21 % | 100 % | — | 3/3 |
| Barranco | azul | cubierta | [27160467](https://www.openstreetmap.org/way/27160467), [702032987](https://www.openstreetmap.org/way/702032987), [702032989](https://www.openstreetmap.org/way/702032989) | 2367 → 2015 | 2498 | 16,3° · 2363 m | 100 % | 100 % | — | 3/3 |
| Camino Les Pllanes | azul | cubierta | [1516572286](https://www.openstreetmap.org/way/1516572286), [208557278](https://www.openstreetmap.org/way/208557278) | 1856 → 1818 | 584 | 5,4° · 26 m | 100 % | 100 % | — | 3/3 |
| El Sarrau | azul | cubierta | [27160570](https://www.openstreetmap.org/way/27160570) | 2323 → 2257 | 738 | 8,0° · 677 m | 100 % | 100 % | — | 3/3 |
| Farnuserals | azul | cubierta | [27154139](https://www.openstreetmap.org/way/27154139), [1580010769](https://www.openstreetmap.org/way/1580010769) | 2141 → 1995 | 796 | 16,4° · 41 m | 100 % | 100 % | — | 3/3 |
| La Cabanera | azul | cubierta | [37747537](https://www.openstreetmap.org/way/37747537) | 2300 → 2197 | 462 | 20,3° · 7 m | 0 % | 100 % | — | 3/3 |
| La Liebre | azul | cubierta | [27154020](https://www.openstreetmap.org/way/27154020) | 2310 → 2176 | 823 | 18,7° · 491 m | 0 % | 100 % | — | 3/3 |
| Labert | azul | cubierta | [27153891](https://www.openstreetmap.org/way/27153891) | 2301 → 1818 | 1800 | 21,9° · 453 m | 100 % | 100 % | labert | 3/3 |
| Les Abelles | azul | cubierta | [37747481](https://www.openstreetmap.org/way/37747481) | 2136 → 2036 | 391 | 21,7° · 267 m | 0 % | 100 % | — | 3/3 |
| Les Pllanes | azul | cubierta | [23320153](https://www.openstreetmap.org/way/23320153) | 1818 → 1503 | 1635 | 18,7° · 253 m | 100 % | 100 % | — | 3/3 |
| Moixardóns | azul | cubierta | [27153914](https://www.openstreetmap.org/way/27153914) | 2022 → 1994 | 206 | 10,4° · 66 m | 100 % | 100 % | — | 3/3 |
| Rincón del Cielo | azul | cubierta | [27154010](https://www.openstreetmap.org/way/27154010) | 2310 → 2141 | 898 | 18,0° · 327 m | 100 % | 100 % | — | 3/3 |
| Urogallo | azul | cubierta | [37747539](https://www.openstreetmap.org/way/37747539) | 2354 → 2133 | 1217 | 18,4° · 23 m | 0 % | 100 % | — | 3/3 |
| Ardillas | roja | cubierta | [27153715](https://www.openstreetmap.org/way/27153715) | 1917 → 1818 | 385 | 23,8° · 298 m | 100 % | 100 % | — | 3/3 |
| Camino del Sarrau | roja | cubierta | [1548589535](https://www.openstreetmap.org/way/1548589535), [27160688](https://www.openstreetmap.org/way/27160688) | 2257 → 1996 | 2039 | 11,0° · 1171 m | 100 % | 100 % | — | 3/3 |
| Chinebros | roja | cubierta | [37853818](https://www.openstreetmap.org/way/37853818) | 2233 → 2152 | 321 | 23,7° · 128 m | 0 % | 100 % | — | 3/3 |
| Cogulla | roja | cubierta | [27160513](https://www.openstreetmap.org/way/27160513) | 2368 → 1996 | 1341 | 22,3° · 973 m | 100 % | 100 % | cogulla | 3/3 |
| Cronoslalom | roja | cubierta | [1580010763](https://www.openstreetmap.org/way/1580010763) | 2119 → 2063 | 255 | 16,4° · 80 m | 0 % | 100 % | — | 3/3 |
| Diagonal del Royero | roja | cubierta | [27154208](https://www.openstreetmap.org/way/27154208) | 2368 → 2230 | 950 | 19,4° · 32 m | 100 % | 100 % | — | 3/3 |
| El Royero | roja | cubierta | [1580010774](https://www.openstreetmap.org/way/1580010774) | 2287 → 2154 | 375 | 26,0° · 205 m | 0 % | 100 % | — | 3/3 |
| Esparbé | roja | cubierta | [37747480](https://www.openstreetmap.org/way/37747480) | 2154 → 2000 | 500 | 24,3° · 247 m | 0 % | 100 % | — | 3/3 |
| Estadium | roja | cubierta | [27161946](https://www.openstreetmap.org/way/27161946) | 2295 → 2119 | 590 | 25,7° · 352 m | 0 % | 100 % | — | 3/3 |
| Güelles | roja | cubierta | [1580010767](https://www.openstreetmap.org/way/1580010767), [1580010771](https://www.openstreetmap.org/way/1580010771) | 2262 → 2088 | 548 | 24,1° · 206 m | 0 % | 100 % | — | 3/3 |
| Pilonas | roja | cubierta | [27153822](https://www.openstreetmap.org/way/27153822) | 1840 → 1540 | 1174 | 22,9° · 573 m | 100 % | 100 % | — | 3/3 |
| Pinar | roja | cubierta | [27153873](https://www.openstreetmap.org/way/27153873), [192306834](https://www.openstreetmap.org/way/192306834) | 2085 → 1817 | 1273 | 20,0° · 376 m | 100 % | 100 % | — | 3/3 |
| Rabosa | roja | cubierta | [37721031](https://www.openstreetmap.org/way/37721031) | 2298 → 2091 | 1019 | 22,6° · 472 m | 0 % | 100 % | — | 3/3 |
| Snowpark | roja | estimada | -98598461 | 2068 → 2027 | 201 | 14,2° · 79 m | 0 % | 0 % | — | 3/3 |
| Tubo del Cogulla | roja | cubierta | [27160488](https://www.openstreetmap.org/way/27160488) | 2366 → 1996 | 1206 | 22,6° · 856 m | 100 % | 100 % | — | 3/3 |
| El Tubo | negra | cubierta | [49343139](https://www.openstreetmap.org/way/49343139) | 2304 → 2016 | 1091 | 30,7° · 92 m | 25,84 % | 100 % | — | 3/3 |
| Muidors | negra | cubierta | [121391564](https://www.openstreetmap.org/way/121391564) | 2283 → 1995 | 851 | 31,7° · 306 m | 0 % | 100 % | — | 3/3 |
| Pitarroy | negra | cubierta | [1512201171](https://www.openstreetmap.org/way/1512201171) | 2146 → 1996 | 532 | 28,2° · 181 m | 0 % | 100 % | — | 3/3 |
| Quebrantahuesos | negra | cubierta | [49343132](https://www.openstreetmap.org/way/49343132) | 2346 → 2169 | 557 | 36,2° · 234 m | 0 % | 100 % | quebrantahuesos | 3/3 |

## Ampriu · 32 descensos

| Bajada | Grado | Geometría | Ejes de ficha | Altitud | Sobre relieve | Máx. 50 m | Jornada 41 | Jornada 76 | Reloj | Pruebas |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Debutante Ampriu | verde | cubierta | [1290234898](https://www.openstreetmap.org/way/1290234898) | 1943 → 1907 | 239 | 14,5° · 33 m | 0 % | 0 % | ampriu | 3/3 |
| Infantil | verde | cubierta | [1516572294](https://www.openstreetmap.org/way/1516572294) | 1912 → 1908 | 78 | 5,6° · 6 m | 0 % | 0 % | — | 3/3 |
| Turberes | verde | cubierta | [1516572295](https://www.openstreetmap.org/way/1516572295) | 1914 → 1908 | 100 | 5,0° · 15 m | 0 % | 0 % | — | 3/3 |
| Ampriu | azul | cubierta | [27160859](https://www.openstreetmap.org/way/27160859) | 2257 → 1906 | 1685 | 19,2° · 301 m | 100 % | 100 % | — | 3/3 |
| Basibé | azul | cubierta | [1512217857](https://www.openstreetmap.org/way/1512217857), [24307899](https://www.openstreetmap.org/way/24307899), [639787867](https://www.openstreetmap.org/way/639787867) | 2378 → 1906 | 2586 | 20,0° · 2179 m | 99,49 % | 99,49 % | — | 3/3 |
| Epic Trail | azul | cubierta | [208556334](https://www.openstreetmap.org/way/208556334) | 2161 → 1909 | 1462 | 19,7° · 703 m | 100 % | 100 % | — | 3/3 |
| Funny Track | azul | cubierta | [1580171291](https://www.openstreetmap.org/way/1580171291) | 2156 → 2065 | 465 | 28,1° · 376 m | 0 % | 100 % | — | 3/3 |
| Ixarsos | azul | cubierta | [27160972](https://www.openstreetmap.org/way/27160972) | 2242 → 2008 | 929 | 20,1° · 256 m | 100 % | 100 % | — | 3/3 |
| Perdiz Blanca | azul | cubierta | [1560605893](https://www.openstreetmap.org/way/1560605893), [27161384](https://www.openstreetmap.org/way/27161384) | 2618 → 2258 | 1750 | 21,2° · 1189 m | 100 % | 100 % | — | 3/3 |
| Boardercross | roja | cubierta | [27161585](https://www.openstreetmap.org/way/27161585), [126352104](https://www.openstreetmap.org/way/126352104) | 2232 → 2079 | 996 | 16,2° · 315 m | 0 % | 100 % | — | 3/3 |
| Canal de Gallinero | roja | cubierta | [27161256](https://www.openstreetmap.org/way/27161256) | 2581 → 2153 | 1476 | 27,5° · 426 m | 100 % | 100 % | — | 3/3 |
| Cantal | roja | cubierta | [1503666202](https://www.openstreetmap.org/way/1503666202), [1503666201](https://www.openstreetmap.org/way/1503666201) | 2026 → 1905 | 637 | 22,1° · 390 m | 54,97 % | 100 % | — | 3/3 |
| Els Falcons | roja | cubierta | [27161491](https://www.openstreetmap.org/way/27161491) | 2258 → 2128 | 507 | 24,5° · 286 m | 0 % | 100 % | — | 3/3 |
| Falda Gallinero | roja | cubierta | [27161510](https://www.openstreetmap.org/way/27161510) | 2141 → 1956 | 1101 | 20,3° · 641 m | 100 % | 100 % | — | 3/3 |
| La Fetiella | roja | cubierta | [49342518](https://www.openstreetmap.org/way/49342518) | 2259 → 2128 | 713 | 28,3° · 51 m | 0 % | 100 % | — | 3/3 |
| La Olla | roja | parcial | [27160813](https://www.openstreetmap.org/way/27160813), [98598456](https://www.openstreetmap.org/way/98598456), [1503666201](https://www.openstreetmap.org/way/1503666201) | 2322 → 1905 | 1920 | 27,7° · 581 m | 100 % | 100 % | — | 3/3 |
| La Solana | roja | cubierta | [98598456](https://www.openstreetmap.org/way/98598456) | 2323 → 1993 | 1623 | 29,5° · 488 m | 100 % | 100 % | — | 3/3 |
| Las Codornices | roja | cubierta | [27161462](https://www.openstreetmap.org/way/27161462) | 2267 → 1907 | 1294 | 26,2° · 816 m | 100 % | 100 % | — | 3/3 |
| Las Torcaces | roja | cubierta | [37747578](https://www.openstreetmap.org/way/37747578) | 2410 → 2266 | 673 | 28,4° · 76 m | 0 % | 100 % | — | 3/3 |
| Pasolobino | roja | cubierta | [37747615](https://www.openstreetmap.org/way/37747615) | 2280 → 2156 | 408 | 30,8° · 42 m | 0 % | 100 % | — | 3/3 |
| Tempestades | roja | cubierta | [208556845](https://www.openstreetmap.org/way/208556845) | 2442 → 2153 | 873 | 30,0° · 418 m | 0 % | 100 % | tempestades | 3/3 |
| Barraina | negra | cubierta | [1580171281](https://www.openstreetmap.org/way/1580171281) | 2397 → 2194 | 628 | 32,7° · 461 m | 0 % | 100 % | — | 3/3 |
| Canal Amplla | negra | cubierta | [49342425](https://www.openstreetmap.org/way/49342425) | 2529 → 1906 | 2445 | 30,7° · 850 m | 0 % | 100 % | — | 3/3 |
| Cresta | negra | cubierta | [27161255](https://www.openstreetmap.org/way/27161255) | 2591 → 2514 | 219 | 28,0° · 88 m | 0 % | 100 % | — | 3/3 |
| Edelweiss | negra | cubierta | [49342358](https://www.openstreetmap.org/way/49342358) | 2507 → 2324 | 558 | 31,7° · 372 m | 0 % | 100 % | — | 3/3 |
| El Ibón | negra | cubierta | [208556005](https://www.openstreetmap.org/way/208556005) | 2311 → 2074 | 622 | 34,2° · 199 m | 0 % | 100 % | — | 3/3 |
| La Canal | negra | estimada | -493424251 | 2493 → 2028 | 1195 | 32,1° · 117 m | 0 % | 0 % | — | 3/3 |
| La Fuina | negra | cubierta | [27161514](https://www.openstreetmap.org/way/27161514) | 2415 → 2293 | 357 | 24,1° · 205 m | 0 % | 100 % | — | 3/3 |
| Marmotas | negra | cubierta | [27161171](https://www.openstreetmap.org/way/27161171) | 2618 → 2183 | 1308 | 32,1° · 791 m | 100 % | 100 % | marmotas | 3/3 |
| Padellasos | negra | parcial | [49342920](https://www.openstreetmap.org/way/49342920) | 2285 → 2187 | 214 | 34,4° · 49 m | 0 % | 100 % | — | 3/3 |
| Águilas | negra | cubierta | [37721116](https://www.openstreetmap.org/way/37721116) | 2378 → 2253 | 448 | 32,1° · 102 m | 96,9 % | 96,9 % | — | 3/3 |
| Cibollés | itinerario | estimada | -493424252 | 2414 → 1991 | 1352 | 35,1° · 341 m | 0 % | 0 % | — | 3/3 |

## Castanesa · 4 descensos

| Bajada | Grado | Geometría | Ejes de ficha | Altitud | Sobre relieve | Máx. 50 m | Jornada 41 | Jornada 76 | Reloj | Pruebas |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Nou Fons | azul | cubierta | [1578015127](https://www.openstreetmap.org/way/1578015127), [1580171292](https://www.openstreetmap.org/way/1580171292), [1581608280](https://www.openstreetmap.org/way/1581608280), [1580171293](https://www.openstreetmap.org/way/1580171293), [1553393004](https://www.openstreetmap.org/way/1553393004) | 2288 → 2039 | 2068 | 13,2° · 792 m | 99,41 % | 99,41 % | — | 3/3 |
| Els Fallas | roja | cubierta | [1011462804](https://www.openstreetmap.org/way/1011462804) | 2328 → 2251 | 359 | 25,3° · 290 m | 0 % | 100 % | — | 3/3 |
| Els Salineras | roja | cubierta | [1011462802](https://www.openstreetmap.org/way/1011462802) | 2191 → 2108 | 294 | 23,0° · 222 m | 0 % | 100 % | — | 3/3 |
| Pala Dreta | negra | cubierta | [1011462803](https://www.openstreetmap.org/way/1011462803) | 2358 → 2221 | 347 | 36,5° · 95 m | 0 % | 100 % | — | 3/3 |

El [inventario inicial](datos/Inventario_pistas.csv) y los [ensayos originales](datos/Ensayos_pistas.csv) se conservan como antecedentes. Para las longitudes y pendientes revisadas, usa las tablas enlazadas al principio. La prueba de esquiabilidad actual recorre las 75 fichas, 131 ejes, 26 accesos y dos enlaces con cada una de las tres nieves.

## Reproducir la revisión

Para jugar basta con los archivos compilados. Para regenerar los datos desde la carpeta `Juego`, instala las dependencias de [Python](requirements.txt) y ejecuta `npm ci`. Los ejemplos presuponen que el GeoTIFF y las 22 hojas LAZ originales están en sus carpetas de descarga. Ajusta las tres rutas si trabajas desde otra copia del proyecto.

```sh
mdt="../../Cerler-MDT50cm/Cerler_50cm.tif"
vuelo="../../Cerler-LiDAR-2023/originales"
hojas="../Control-LiDAR"
python herramientas/perfiles.py --mdt "$mdt"
python herramientas/perfiles.py --mdt "$mdt" --catalogo
python herramientas/margenes.py --mdt "$mdt"
python herramientas/circuitos.py --mdt "$mdt"
python herramientas/jornada.py --mdt "$mdt"
node herramientas/colocar_balizas.mjs
npm run pendientes
python herramientas/pendientes_catalogo.py --mdt "$mdt" --guardar
python herramientas/control_laderas.py --laz "$vuelo" "$hojas" --guardar
python herramientas/pendientes_catalogo.py --mdt "$mdt" --comprobar \
  --control-lidar datos/Control_lidar_pistas.csv --perfiles datos/perfil_pistas.json
npm run build
```

Para incluir la comparación con la 1.7, añade `--anterior ../../Cerler-Gesto/Juego/datos/nieve_jornada.json` al comando que genera el informe. Para renovar las áreas de pista, añade `--osm archivo.osm` a `margenes.py` con el extracto XML de la zona. La copia incluida permite repetir las secciones sin descargar ese archivo.

Las siguientes pruebas leen los originales y comprueban que los resultados guardados siguen siendo válidos. La última abre un navegador sin conexión y requiere Chrome, Chromium o el navegador de Playwright.

```sh
python pruebas/perfiles_catalogo.py --mdt "$mdt"
python pruebas/control_lidar.py --tramos Tramos.csv
python pruebas/plataformas.py --mdt "$mdt" --laz "$vuelo" "$hojas"
python herramientas/control_laderas.py --laz "$vuelo" "$hojas" --comprobar
npm run test:pistas
node pruebas/laderas.mjs --completa
npm run test:esquiabilidad
python pruebas/informe_pistas.py --control-lidar --juego
```

Para comparar la aceleración con la nieve de la 1.7 pasa `--anterior=../../Cerler-Gesto/Juego/datos/nieve_jornada.json` a `node pruebas/laderas.mjs`. La prueba utiliza las dos superficies en la misma versión del motor. El primer paso por cada tramo empieza a 36 km/h, sin impulso. El segundo empieza en la salida del mapa. En ambos se deja correr al esquiador sin guiarlo.

Para comprobar la transición entre una bajada y una contrapendiente, elige 10 m en el perfil. El Camino del Sarrau entre los metros 976 y 986 sigue descendiendo y los esquís ganan velocidad. A la salida del arroyo de Epic Trail entre los metros 910 y 920, el terreno remonta ligeramente. Al entrar a 36 km/h en ambos tramos, las velocidades de salida simuladas son 37,30 y 32,32 km/h, respectivamente. Desde el mapa se parte antes y la trayectoria puede cambiar.

Para comprobar la entrega web local con las rutas HTTPS simuladas y sin abrir un puerto, ejecuta las siguientes pruebas.

```sh
npm run build:web
python pruebas/inicio_web.py --caso perfil --movil
python pruebas/inicio_web.py --caso montana-incidencias
```
