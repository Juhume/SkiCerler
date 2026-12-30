"""Desplazamientos laterales de la línea de juego en plataformas excavadas.

En estos tres caminos, el eje de partida subía por el talud contiguo. Cortes
de cuatro metros de ancho sobre el MDT, inspección de la ortofoto y control
con retornos de suelo. Se desplazan sólo vértices interiores y se conserva la
conexión entre el ramal y el camino. El relieve y los extremos quedan intactos.
"""

import numpy as np

# Id, primer índice, desplazamientos en metros a la derecha del eje al bajar.
# Ajuste local redondeado a 25 cm. El signo se refiere a X este y Z sur.
# No extender a palas abiertas ni a canales de paredes inclinadas.
TRAMOS = [
    (192306857, 2, [-0.75, -2.50, -2.50, -2.50, -3.75, -3.50, -1.75]),  # Abedules
    (27160688, 16, [-1.00, -1.50, -3.25, -1.25, -1.25, -1.25, -3.00]),  # Camino del Sarrau
    (27160688, 35, [-2.50, -2.75, -2.50, -2.50, -3.00]),
    (702032989, 19, [4.50]),  # Barranco, camino a Cota 2000
]


def ajustar(paths):
    """Medir todas las normales sobre las coordenadas originales."""
    origen = {p["id"]: p for p in paths}
    cambios = {}
    for eje, inicio, valores in TRAMOS:
        puntos = np.array(origen[eje]["line"])
        destino = cambios.setdefault(eje, puntos.copy())
        segmentos = np.diff(puntos, axis=0)
        segmentos /= np.linalg.norm(segmentos, axis=1, keepdims=True)
        indices = np.arange(inicio, inicio + len(valores))
        normal = segmentos[indices - 1] + segmentos[indices]
        normal /= np.linalg.norm(normal, axis=1, keepdims=True)
        destino[indices] += np.column_stack((-normal[:, 1], normal[:, 0])) * np.array(valores)[:, None]
    # El atajo comparte el punto intermedio del segundo tramo del Sarrau.
    # Debe cruzar exactamente en el nodo del eje largo tras el ajuste.
    atajo = 1580010778
    assert origen[atajo]["line"][2] == origen[27160688]["line"][37]
    cambios[atajo] = np.array(origen[atajo]["line"])
    cambios[atajo][2] = cambios[27160688][37]
    return [
        dict(p, line=cambios[p["id"]].round(2).tolist()) if p["id"] in cambios else p
        for p in paths
    ]
