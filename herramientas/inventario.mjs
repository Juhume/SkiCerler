import inventory from '../datos/inventario.json' with { type: 'json' };

// Separar la dificultad de la geometría. Una cinta puede tener el mismo
// nombre que la pista contigua. Los ejes sin identificar conservan su valor.
const grades = new Map();
for (const { pistas } of Object.values(inventory.sectores)) {
  for (const [level, names] of Object.entries(pistas))
    for (const name of names) {
      if (grades.has(name)) throw Error('Nombre repetido en el inventario de pistas de Cerler: ' + name);
      grades.set(name, level);
    }
}

export function classify(paths) {
  return paths.map((path) => {
    const level = !path.lift && grades.get(path.name);
    return !level || level === path.level ? path : { ...path, level };
  });
}
