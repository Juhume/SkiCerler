-- Ejecutar una vez como propietario. Las contraseñas de los dos usuarios
-- se asignan por separado y nunca se guardan en la web ni en el repositorio.
BEGIN;
CREATE ROLE cerler_clasificacion_produccion LOGIN NOINHERIT;
CREATE ROLE cerler_clasificacion_pruebas LOGIN NOINHERIT;
CREATE SCHEMA clasificacion;
REVOKE ALL ON SCHEMA clasificacion FROM PUBLIC;

CREATE TABLE clasificacion.marcas (
    entorno text NOT NULL CHECK (entorno IN ('produccion', 'pruebas')),
    reglas text NOT NULL CHECK (octet_length(reglas) BETWEEN 1 AND 48),
    pista text NOT NULL CHECK (pista ~ '^[a-z]{1,32}$'),
    periodo text NOT NULL CHECK (periodo = '*' OR periodo ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    jugador text NOT NULL CHECK (jugador ~ '^[a-f0-9]{64}$'),
    id text NOT NULL UNIQUE CHECK (id ~ '^[a-f0-9]{24}$'),
    alias text NOT NULL CHECK (length(alias) BETWEEN 2 AND 16),
    pais text NOT NULL CHECK (pais = '' OR pais ~ '^[A-Z]{2}$'),
    tiempo integer NOT NULL CHECK (tiempo > 0),
    penalizacion integer NOT NULL CHECK (penalizacion >= 0),
    fantasma text NOT NULL CHECK (octet_length(fantasma) BETWEEN 1 AND 2097152),
    PRIMARY KEY (entorno, reglas, pista, periodo, jugador)
);
CREATE INDEX tabla ON clasificacion.marcas(entorno, reglas, pista, periodo, tiempo, id);
CREATE INDEX jugador ON clasificacion.marcas(entorno, jugador);
CREATE INDEX semanas ON clasificacion.marcas(entorno, periodo) WHERE periodo <> '*';

-- El rol de la función sólo tiene acceso a sus filas, aunque se confundan
-- las variables de Preview y Production. Los contadores son independientes.
ALTER TABLE clasificacion.marcas ENABLE ROW LEVEL SECURITY;
CREATE POLICY por_entorno ON clasificacion.marcas
  USING (SESSION_USER = 'cerler_clasificacion_' || entorno)
  WITH CHECK (SESSION_USER = 'cerler_clasificacion_' || entorno);
GRANT USAGE ON SCHEMA clasificacion TO cerler_clasificacion_produccion, cerler_clasificacion_pruebas;
GRANT SELECT, INSERT, DELETE, UPDATE(alias, pais, tiempo, penalizacion, fantasma)
  ON clasificacion.marcas TO cerler_clasificacion_produccion, cerler_clasificacion_pruebas;
COMMIT;
