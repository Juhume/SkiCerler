-- Ejecutar una vez en una base exclusiva de Cerler, como propietario.
-- Los cuatro usuarios nacen sin contraseña. Asignarla fuera de este archivo.
-- La instalación se realiza en una sola transacción para que las funciones
-- no estén disponibles para PUBLIC ni siquiera durante la preparación.
BEGIN;

CREATE ROLE cerler_envia_produccion LOGIN NOINHERIT;
CREATE ROLE cerler_envia_pruebas LOGIN NOINHERIT;
CREATE ROLE cerler_lee_produccion LOGIN NOINHERIT;
CREATE ROLE cerler_lee_pruebas LOGIN NOINHERIT;

CREATE SCHEMA cerler;
REVOKE ALL ON SCHEMA cerler FROM PUBLIC;
CREATE TABLE cerler.contadores (
    entorno text NOT NULL CHECK (entorno IN ('produccion', 'pruebas')),
    dia date NOT NULL,
    campo text NOT NULL CHECK (octet_length(campo) <= 100 AND campo ~ '^[A-Za-z]+:[A-Za-z0-9.]+:[a-z]+$'),
    n bigint NOT NULL CHECK (n > 0),
    PRIMARY KEY (entorno, dia, campo)
);

-- No hay permiso directo sobre la tabla. El usuario con que se inicia la
-- sesión determina qué contadores se pueden modificar, incluso si se cruzan
-- por error dos variables de despliegue. Los incrementos viajan en un lote.
CREATE FUNCTION cerler.sumar(destino text, lote jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    hoy date := (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date;
    filas integer;
BEGIN
    IF destino IS NULL OR destino NOT IN ('produccion', 'pruebas')
       OR SESSION_USER <> 'cerler_envia_' || destino THEN
        RAISE EXCEPTION 'Entorno de escritura no autorizado' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(lote) IS DISTINCT FROM 'array' OR jsonb_array_length(lote) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION 'Lote incorrecto';
    END IF;
    -- Un salto al horario de verano puede dejar tres fechas peninsulares
    -- dentro de las últimas 24 horas. Mismo orden de bloqueo en cada envío.
    INSERT INTO cerler.contadores AS c (entorno, dia, campo, n)
    SELECT destino, f.dia, f.campo, f.n
    FROM jsonb_to_recordset(lote) AS f(dia date, campo text, n integer)
    WHERE f.dia BETWEEN hoy - 2 AND hoy AND f.n BETWEEN 1 AND 12
    ORDER BY f.dia, f.campo
    ON CONFLICT (entorno, dia, campo) DO UPDATE SET n = c.n + EXCLUDED.n;
    GET DIAGNOSTICS filas = ROW_COUNT;
    IF filas <> jsonb_array_length(lote) THEN
        RAISE EXCEPTION 'Contadores fuera de rango';
    END IF;
    DELETE FROM cerler.contadores WHERE entorno = destino AND dia < hoy - 29;
    RETURN filas;
END;
$$;

CREATE FUNCTION cerler.leer(origen text) RETURNS TABLE(dia text, campo text, n bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    hoy date := (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date;
BEGIN
    IF origen IS NULL OR origen NOT IN ('produccion', 'pruebas')
       OR SESSION_USER <> 'cerler_lee_' || origen THEN
        RAISE EXCEPTION 'Entorno de lectura no autorizado' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT to_char(c.dia, 'YYYY-MM-DD'), c.campo, c.n
    FROM cerler.contadores AS c
    WHERE c.entorno = origen AND c.dia BETWEEN hoy - 29 AND hoy
    ORDER BY c.dia, c.campo;
END;
$$;

REVOKE ALL ON FUNCTION cerler.sumar(text, jsonb), cerler.leer(text) FROM PUBLIC;
GRANT USAGE ON SCHEMA cerler TO cerler_envia_produccion, cerler_envia_pruebas,
    cerler_lee_produccion, cerler_lee_pruebas;
GRANT EXECUTE ON FUNCTION cerler.sumar(text, jsonb) TO cerler_envia_produccion, cerler_envia_pruebas;
GRANT EXECUTE ON FUNCTION cerler.leer(text) TO cerler_lee_produccion, cerler_lee_pruebas;

COMMIT;
