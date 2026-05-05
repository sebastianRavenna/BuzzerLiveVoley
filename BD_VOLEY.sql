-- ============================================================
-- BuzzerLive Vóley — Supabase PostgreSQL Schema
-- Adaptado desde BuzzerLive Básquetbol
-- Spec v1.0 — Marzo 2026
-- ============================================================
--
-- CAMBIOS PRINCIPALES RESPECTO AL ESQUEMA DE BÁSQUETBOL:
--
--  1. partidos          : Reemplaza cuarto_actual/puntos_local/puntos_visitante/
--                         reloj_*/relojero_oficial_id por set_actual, sets_local,
--                         sets_visitante, puntos_por_set (JSONB). Agrega campos
--                         de planilla de vóley (árbitro 2°, scorer, jueces de
--                         línea, horas de sets, firmas de cierre, etc.)
--  2. acciones          : Reemplaza `cuarto` por `numero_set`. Agrega campos
--                         específicos de vóley (posiciones_nuevas, libero_par,
--                         tipo_sancion_partido, hora_set, punto_tecnico, etc.)
--  3. participaciones_partido: Reemplaza estadísticas de básquet por las de
--                         vóley (aces, ataques, bloqueos, recepciones, etc.)
--                         Agrega numero_set para tracking por set.
--  4. categorias        : Reemplaza max_cuartos_refuerzo/refuerzo_cuartos_consecutivos
--                         por max_sets_refuerzo/refuerzo_sets_consecutivos/
--                         max_refuerzos_set.
--  5. estadisticas_torneo_jugador: Estadísticas de vóley (aces, ataques, etc.)
--  6. estadisticas_acumuladas_jugador: Ídem, cross-torneo.
--  7. alineaciones_set  : NUEVA tabla — alineación inicial por set (posiciones I-VI).
--  8. jugadores         : Agrega es_libero, es_vicecapitan.
--  9. Enums             : tipo_accion y tipo_planilla adaptados a vóley.
-- 10. torneos.config    : JSONB con TorneoConfig de vóley (sets_para_ganar,
--                         libero_activo, sustituciones_max_por_set, etc.)
--
-- Tablas SIN CAMBIOS: organizaciones, usuarios, equipos, entrenadores, jueces,
--   oficiales_mesa, llegadas_jueces, torneo_equipos, jugador_categorias,
--   grupo_categorias, grupo_categoria_torneos, sanciones, informes_arbitrales,
--   documentos, audit_log, asignaciones_planillero.
-- ============================================================

-- ============================================================
-- EXTENSIONES
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Genera clave de planilla aleatoria de 6 dígitos
CREATE OR REPLACE FUNCTION generar_clave_planilla()
RETURNS VARCHAR(6) AS $$
  SELECT lpad(floor(random() * 1000000)::text, 6, '0');
$$ LANGUAGE sql;

-- ============================================================
-- ENUMS
-- Adaptados para vóley (reemplaza PUNTO_1/2/3, FALTA_*, etc.)
-- ============================================================

-- Estado del partido (igual que básquetbol)
CREATE TYPE estado_partido AS ENUM (
  'PROGRAMADO',
  'EN_CURSO',
  'FINALIZADO',
  'SUSPENDIDO',
  'POSTERGADO',
  'CANCELADO'
);

-- Tipos de acción de vóley (modelo inmutable de eventos)
CREATE TYPE tipo_accion AS ENUM (
  'PUNTO',                -- Punto anotado por un equipo
  'ROTACION',             -- Rotación automática generada tras PUNTO
  'SUSTITUCION',          -- Sustitución regular
  'LIBERO_ENTRA',         -- Líbero entra (no consume sustitución)
  'LIBERO_SALE',          -- Líbero sale
  'SANCION',              -- Sanción disciplinaria (tarjeta amarilla/roja/etc.)
  'TIEMPO_SOLICITADO',    -- Tiempo técnico solicitado por equipo
  'TIEMPO_TECNICO',       -- Tiempo técnico automático (pts 8 o 16)
  'INICIO_SET',           -- Inicio de set
  'FIN_SET',              -- Fin de set
  'WO'                    -- Walkover de set o partido
);

-- Tipo de planilla
CREATE TYPE tipo_planilla AS ENUM (
  'basica',
  'avanzada'
);

-- ============================================================
-- TABLA: organizaciones
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.organizaciones (
  id                              UUID        NOT NULL DEFAULT gen_random_uuid(),
  nombre                          TEXT        NOT NULL,
  slug                            TEXT        NOT NULL,
  subdominio                      VARCHAR(50),
  dominio_propio                  TEXT,
  descripcion                     TEXT,
  logo_url                        TEXT,
  direccion                       TEXT,
  telefono                        TEXT,
  email                           TEXT,
  sitio_web                       TEXT,
  activa                          BOOLEAN     DEFAULT true,
  estadisticas_avanzadas_habilitadas BOOLEAN  DEFAULT false,
  config                          JSONB       DEFAULT '{}'::jsonb,
  -- Límites del plan
  limite_torneos                  INTEGER     DEFAULT 5,
  limite_clubes                   INTEGER     DEFAULT 20,
  limite_jugadores                INTEGER     DEFAULT 500,
  limite_partidos_mes             INTEGER     DEFAULT 100,
  plan                            TEXT        DEFAULT 'basico',
  -- Contadores (desnormalizados para performance)
  torneos_count                   INTEGER     DEFAULT 0,
  clubes_count                    INTEGER     DEFAULT 0,
  jugadores_count                 INTEGER     DEFAULT 0,
  created_at                      TIMESTAMPTZ DEFAULT now(),
  updated_at                      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT organizaciones_pkey PRIMARY KEY (id),
  CONSTRAINT organizaciones_slug_key UNIQUE (slug),
  CONSTRAINT organizaciones_subdominio_key UNIQUE (subdominio),
  CONSTRAINT organizaciones_dominio_propio_key UNIQUE (dominio_propio)
);

-- ============================================================
-- TABLA: usuarios
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.usuarios (
  id              UUID        NOT NULL DEFAULT gen_random_uuid(),
  auth_id         UUID,
  email           TEXT        NOT NULL,
  nombre          TEXT        NOT NULL,
  apellido        TEXT,
  telefono        TEXT,
  avatar_url      TEXT,
  rol             TEXT        NOT NULL, -- 'superadmin' | 'admin' | 'club'
  organizacion_id UUID,
  club_id         UUID,                 -- FK a equipos.id (club del usuario)
  activo          BOOLEAN     DEFAULT true,
  ultimo_acceso   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT usuarios_pkey PRIMARY KEY (id),
  CONSTRAINT usuarios_auth_id_key UNIQUE (auth_id),
  CONSTRAINT usuarios_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- FK para usuarios.club_id se agrega después via ALTER TABLE
-- (equipos aún no existe en este punto del script)

-- ============================================================
-- HELPER FUNCTIONS (Supabase auth helpers)
-- Definidas DESPUÉS de la tabla usuarios para evitar error 42P01
-- ============================================================

CREATE OR REPLACE FUNCTION get_user_role()
RETURNS TEXT AS $$
  SELECT rol FROM public.usuarios WHERE auth_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION get_user_org_id()
RETURNS UUID AS $$
  SELECT organizacion_id FROM public.usuarios WHERE auth_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION is_superadmin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE auth_id = auth.uid() AND rol = 'superadmin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ============================================================
-- TABLA: categorias
-- CAMBIO: reemplaza campos de cuartos por campos de sets
--   REMOVIDOS: max_refuerzos_cuarto, refuerzo_cuartos_consecutivos, max_cuartos_refuerzo
--   AGREGADOS: max_refuerzos_set, refuerzo_sets_consecutivos, max_sets_refuerzo
-- ============================================================
CREATE TABLE public.categorias (
  id                          UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id             UUID        NOT NULL,
  nombre                      VARCHAR(100) NOT NULL,
  genero                      VARCHAR(20),          -- 'masculino' | 'femenino' | 'mixto'
  anio_nacimiento_desde       INTEGER,
  anio_nacimiento_hasta       INTEGER,
  activa                      BOOLEAN     DEFAULT true,
  -- Límites de plantilla
  max_jugadores_lista         SMALLINT,
  max_jugadores_partido       SMALLINT,
  jugadores_minimos           SMALLINT,
  -- Configuración de refuerzos (vóley: por set en vez de por cuarto)
  permite_refuerzos           BOOLEAN     DEFAULT false,
  refuerzo_anio_desde         INTEGER,
  refuerzo_anio_hasta         INTEGER,
  max_refuerzos_lista         INTEGER     DEFAULT 3,
  max_refuerzos_partido       INTEGER     DEFAULT 3,
  max_refuerzos_set           INT,                  -- Máx refuerzos en cancha por set
  refuerzo_sets_consecutivos  BOOLEAN     DEFAULT true,
  max_sets_refuerzo           INT,                  -- Máx sets que puede jugar un refuerzo
  created_at                  TIMESTAMPTZ DEFAULT now(),
  updated_at                  TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT categorias_pkey PRIMARY KEY (id),
  CONSTRAINT categorias_organizacion_id_nombre_key UNIQUE (organizacion_id, nombre),
  CONSTRAINT categorias_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: equipos
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.equipos (
  id                  UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id     UUID,
  torneo_id           UUID,
  club_id             UUID,
  nombre              VARCHAR(100) NOT NULL,
  nombre_corto        VARCHAR(20),
  club                VARCHAR(100),
  escudo_url          TEXT,
  color_primario      VARCHAR(30),
  color_secundario    VARCHAR(30),
  direccion           TEXT,
  telefono            TEXT,
  email               TEXT,
  sitio_web           TEXT,
  maps_url            TEXT,
  delegado            TEXT,
  telefono_delegado   TEXT,
  activo              BOOLEAN     DEFAULT true,
  logo_url            TEXT,
  created_at          TIMESTAMPTZ DEFAULT now(),
  updated_at          TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT equipos_pkey PRIMARY KEY (id),
  CONSTRAINT equipos_torneo_id_nombre_key UNIQUE (torneo_id, nombre),
  CONSTRAINT equipos_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- FK para equipos.torneo_id se agrega después via ALTER TABLE
-- (torneos aún no existe en este punto del script)

-- ============================================================
-- TABLA: jugadores
-- CAMBIO: agrega es_libero, es_vicecapitan (específicos de vóley)
--         elimina cuartos_limite (básquetbol)
-- ============================================================
CREATE TABLE public.jugadores (
  id                              UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id                 UUID,
  equipo_id                       UUID        NOT NULL,
  categoria_id                    UUID,
  credencial                      VARCHAR(50),
  numero_camiseta                 SMALLINT    NOT NULL,
  nombre                          VARCHAR(50) NOT NULL,
  apellido                        VARCHAR(50) NOT NULL,
  dni                             VARCHAR(15),
  fecha_nacimiento                DATE,
  telefono                        TEXT,
  email                           TEXT,
  direccion                       TEXT,
  instagram                       TEXT,
  foto_url                        TEXT,
  dni_foto_url                    TEXT,
  certificado_medico_url          TEXT,
  certificado_medico_vencimiento  DATE,
  ficha_federativa                TEXT,
  categoria                       TEXT,
  posicion                        TEXT,       -- posición preferida (e.g. 'central', 'libero')
  altura                          NUMERIC(3,2),
  peso                            NUMERIC(5,2),
  es_capitan                      BOOLEAN     DEFAULT false,
  es_vicecapitan                  BOOLEAN     DEFAULT false,
  es_libero                       BOOLEAN     DEFAULT false, -- Jugador registrado como líbero del equipo
  es_refuerzo                     BOOLEAN     DEFAULT false,
  activo                          BOOLEAN     DEFAULT true,
  created_at                      TIMESTAMPTZ DEFAULT now(),
  updated_at                      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT jugadores_pkey PRIMARY KEY (id),
  CONSTRAINT idx_jugadores_dni_categoria_unico UNIQUE (dni, categoria_id),
  CONSTRAINT jugadores_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE,
  CONSTRAINT jugadores_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  CONSTRAINT jugadores_categoria_id_fkey
    FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE NO ACTION
);

-- ============================================================
-- TABLA: entrenadores
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.entrenadores (
  id                              UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id                 UUID        NOT NULL,
  equipo_id                       UUID        NOT NULL,
  nombre                          TEXT        NOT NULL,
  apellido                        TEXT        NOT NULL,
  dni                             TEXT,
  fecha_nacimiento                DATE,
  telefono                        TEXT,
  email                           TEXT,
  foto_url                        TEXT,
  licencia_entrenador             TEXT,
  licencia_vencimiento            DATE,
  certificado_medico_url          TEXT,
  certificado_medico_vencimiento  DATE,
  rol                             TEXT        DEFAULT 'principal', -- 'principal' | 'asistente' | 'preparador_fisico'
  activo                          BOOLEAN     DEFAULT true,
  created_at                      TIMESTAMPTZ DEFAULT now(),
  updated_at                      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT entrenadores_pkey PRIMARY KEY (id),
  CONSTRAINT entrenadores_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE,
  CONSTRAINT entrenadores_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: torneos
-- CAMBIO: config JSONB ahora almacena TorneoConfig de vóley
--         Elimina duracion_cuarto, duracion_suplementario, max_refuerzos (nivel torneo)
--         El config default refleja reglas FIVB básicas
-- ============================================================
CREATE TABLE public.torneos (
  id                          UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id             UUID,
  nombre                      VARCHAR(100) NOT NULL,
  tipo                        TEXT        DEFAULT 'liga', -- 'liga' | 'copa'
  categoria                   VARCHAR(50),
  categoria_id                UUID,
  temporada                   VARCHAR(20) DEFAULT '2026',
  descripcion                 TEXT,
  fecha_inicio                DATE,
  fecha_fin                   DATE,
  fecha_limite_inscripcion    DATE,
  estado                      TEXT        DEFAULT 'PROGRAMADO',
  puntos_victoria             SMALLINT    DEFAULT 3,
  puntos_derrota              SMALLINT    DEFAULT 0,
  grupo_id                    UUID,
  liga_origen_id              UUID,
  -- config JSONB: TorneoConfig de vóley
  -- Campos del objeto: libero_activo, cantidad_liberos, sets_para_ganar,
  --   puntos_set_regular, puntos_set_decisivo, diferencia_minima,
  --   tiempos_tecnicos_automaticos, tiempos_solicitados_por_set,
  --   sustituciones_max_por_set, control_rotaciones, validacion_posicion_libero,
  --   libero_puede_sacar, numeracion_valida, estadisticas_avanzadas,
  --   puntos_victoria, puntos_derrota, puntos_nopresentarse,
  --   score_nopresentarse_sets, formato_copa, partidos_por_serie,
  --   partidos_ida_vuelta, rojas_para_suspension, partidos_suspension_por_rojas,
  --   descalificaciones_para_suspension, partidos_suspension_por_descalificacion,
  --   amarillas_para_roja_automatica
  config                      JSONB       DEFAULT '{
    "libero_activo": false,
    "cantidad_liberos": 1,
    "sets_para_ganar": 2,
    "puntos_set_regular": 25,
    "puntos_set_decisivo": 15,
    "diferencia_minima": 2,
    "tiempos_tecnicos_automaticos": false,
    "tiempos_solicitados_por_set": 2,
    "sustituciones_max_por_set": 6,
    "control_rotaciones": "solo_visual",
    "validacion_posicion_libero": "solo_visual",
    "libero_puede_sacar": false,
    "numeracion_valida": "libre",
    "estadisticas_avanzadas": false,
    "puntos_victoria": 3,
    "puntos_derrota": 0,
    "puntos_nopresentarse": 0,
    "score_nopresentarse_sets": 3,
    "partidos_ida_vuelta": false,
    "rojas_para_suspension": 2,
    "partidos_suspension_por_rojas": 1,
    "descalificaciones_para_suspension": 1,
    "partidos_suspension_por_descalificacion": 1
  }'::jsonb,
  created_at                  TIMESTAMPTZ DEFAULT now(),
  updated_at                  TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT torneos_pkey PRIMARY KEY (id),
  CONSTRAINT torneos_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  CONSTRAINT torneos_categoria_id_fkey
    FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE NO ACTION,
  CONSTRAINT torneos_liga_origen_id_fkey
    FOREIGN KEY (liga_origen_id) REFERENCES public.torneos(id) ON DELETE SET NULL
);

-- FK torneos.grupo_id -> grupo_categorias se agrega vía ALTER TABLE
-- (grupo_categorias se crea después de torneos)

-- ============================================================
-- TABLA: torneo_equipos
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.torneo_equipos (
  id          UUID        NOT NULL DEFAULT gen_random_uuid(),
  torneo_id   UUID        NOT NULL,
  equipo_id   UUID        NOT NULL,
  grupo       TEXT,
  created_at  TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT torneo_equipos_pkey PRIMARY KEY (id),
  CONSTRAINT torneo_equipos_torneo_id_equipo_id_key UNIQUE (torneo_id, equipo_id),
  CONSTRAINT torneo_equipos_torneo_id_fkey
    FOREIGN KEY (torneo_id) REFERENCES public.torneos(id) ON DELETE CASCADE,
  CONSTRAINT torneo_equipos_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: jugador_categorias
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.jugador_categorias (
  id              UUID        NOT NULL DEFAULT gen_random_uuid(),
  jugador_id      UUID        NOT NULL,
  categoria_id    UUID        NOT NULL,
  organizacion_id UUID        NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT jugador_categorias_pkey PRIMARY KEY (id),
  CONSTRAINT jugador_categorias_jugador_id_categoria_id_key UNIQUE (jugador_id, categoria_id),
  CONSTRAINT jugador_categorias_jugador_id_fkey
    FOREIGN KEY (jugador_id) REFERENCES public.jugadores(id) ON DELETE CASCADE,
  CONSTRAINT jugador_categorias_categoria_id_fkey
    FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: partidos
-- CAMBIO: Adaptado para vóley
--   REMOVIDOS: cuarto_actual, puntos_local, puntos_visitante,
--              faltas_equipo_*, tiempos_muertos_*, reloj_*,
--              relojero_oficial_id, arbitro_auxiliar_1/2, planillero,
--              cronometrista, hora_inicio_real, hora_fin_real,
--              es_descanso, anotador, presentacion_incompleta
--   AGREGADOS:  set_actual, sets_local, sets_visitante, puntos_por_set,
--              tipo_planilla, arbitro_2, arbitro_2_matricula,
--              arbitro_principal_matricula, scorer_id, scorer_nombre,
--              asistente_scorer_nombre, juez_linea_1..4,
--              delegado_mesa, delegado_mesa_club,
--              hora_inicio_sets, hora_fin_sets (JSONB arrays),
--              lado_cancha_local, firma_* (booleans),
--              planillero_oficial_id (renombrado desde relojero)
-- ============================================================
CREATE TABLE public.partidos (
  id                          UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id             UUID,
  torneo_id                   UUID,
  equipo_local_id             UUID,
  equipo_visitante_id         UUID,

  -- Datos del partido
  fecha                       DATE        NOT NULL,
  hora                        TIME,
  lugar                       TEXT,
  maps_url                    TEXT,
  jornada                     SMALLINT,
  fase                        VARCHAR(50),
  estado                      estado_partido DEFAULT 'PROGRAMADO',
  tipo_planilla               tipo_planilla  DEFAULT 'basica',

  -- Marcador de vóley (en vez de puntos/cuartos)
  set_actual                  INT         DEFAULT 1,
  sets_local                  INT         DEFAULT 0,
  sets_visitante              INT         DEFAULT 0,
  -- [{local: N, visitante: N}, ...] — un elemento por set disputado
  puntos_por_set              JSONB       DEFAULT '[]'::jsonb,

  -- Árbitros y mesa de vóley
  arbitro_principal           VARCHAR(100),
  arbitro_principal_matricula VARCHAR(50),
  arbitro_2                   VARCHAR(100),           -- 2° árbitro
  arbitro_2_matricula         VARCHAR(50),
  scorer_id                   UUID,                   -- Usuario scorer (FK a usuarios)
  scorer_nombre               VARCHAR(100),           -- Scorer oficial en planilla
  asistente_scorer_nombre     VARCHAR(100),           -- Estadístico (planilla avanzada)
  juez_linea_1                VARCHAR(100),
  juez_linea_2                VARCHAR(100),
  juez_linea_3                VARCHAR(100),
  juez_linea_4                VARCHAR(100),
  delegado_mesa               VARCHAR(100),
  delegado_mesa_club          VARCHAR(100),

  -- Horas de sets (arrays JSON — un elemento por set)
  hora_inicio_sets            JSONB       DEFAULT '[]'::jsonb,
  hora_fin_sets               JSONB       DEFAULT '[]'::jsonb,

  -- Sorteo inicial
  lado_cancha_local           VARCHAR(10), -- 'norte' | 'sur' | 'este' | 'oeste'

  -- Acceso a planilla
  clave_planilla              VARCHAR(6)  NOT NULL DEFAULT generar_clave_planilla(),

  -- Cierre y revisión
  observaciones               TEXT,
  informe_arbitral            TEXT,
  bajo_protesta               TEXT,
  resultado_en_revision       BOOLEAN     DEFAULT false,

  -- Walkover
  walkover                    VARCHAR(10) DEFAULT NULL, -- 'local' | 'visitante'

  -- Copa / series
  fase_copa                   TEXT,
  numero_partido_copa         INTEGER,
  serie_id                    UUID,
  numero_partido_serie        INTEGER,

  -- Oficiales de mesa (FK a tablas dedicadas)
  planillero_oficial_id       UUID,      -- Oficial de mesa (scorer oficial)
  juez_1_id                   UUID,
  juez_2_id                   UUID,
  juez_3_id                   UUID,

  -- Capitanes y entrenadores
  capitan_local_id            UUID,
  capitan_visitante_id        UUID,
  entrenador_local_id         UUID,
  entrenador_visitante_id     UUID,

  -- Firmas de cierre de planilla
  firma_arbitro_principal     BOOLEAN     DEFAULT false,
  firma_arbitro_2             BOOLEAN     DEFAULT false,
  firma_scorer                BOOLEAN     DEFAULT false,
  firma_capitan_local         BOOLEAN     DEFAULT false,
  firma_capitan_visitante     BOOLEAN     DEFAULT false,

  created_at                  TIMESTAMPTZ DEFAULT now(),
  updated_at                  TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT partidos_pkey PRIMARY KEY (id),
  CONSTRAINT partidos_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  CONSTRAINT partidos_torneo_id_fkey
    FOREIGN KEY (torneo_id) REFERENCES public.torneos(id) ON DELETE CASCADE,
  CONSTRAINT partidos_equipo_local_id_fkey
    FOREIGN KEY (equipo_local_id) REFERENCES public.equipos(id) ON DELETE NO ACTION,
  CONSTRAINT partidos_equipo_visitante_id_fkey
    FOREIGN KEY (equipo_visitante_id) REFERENCES public.equipos(id) ON DELETE NO ACTION,
  CONSTRAINT partidos_capitan_local_id_fkey
    FOREIGN KEY (capitan_local_id) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT partidos_capitan_visitante_id_fkey
    FOREIGN KEY (capitan_visitante_id) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT partidos_entrenador_local_id_fkey
    FOREIGN KEY (entrenador_local_id) REFERENCES public.entrenadores(id) ON DELETE NO ACTION,
  CONSTRAINT partidos_entrenador_visitante_id_fkey
    FOREIGN KEY (entrenador_visitante_id) REFERENCES public.entrenadores(id) ON DELETE NO ACTION
);

-- FKs a tablas creadas después se agregan vía ALTER TABLE:
--   partidos.planillero_oficial_id -> oficiales_mesa
--   partidos.juez_1_id / juez_2_id / juez_3_id -> jueces
--   partidos.scorer_id -> usuarios

-- ============================================================
-- TABLA: acciones
-- CAMBIO: Reemplaza `cuarto` por `numero_set`.
--   REMOVIDOS: cuarto, segundo_reloj, tiros_libres, numero_falta
--   AGREGADOS:  numero_set, sets_local, sets_visitante,
--              tipo_sancion_partido, sancionado_tipo, sancionado_id,
--              jugador_libero_par_id, posiciones_nuevas,
--              hora_set, equipo_saca_id, tipo_wo, motivo_wo,
--              punto_tecnico
-- ============================================================
CREATE TABLE public.acciones (
  id                      UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id         UUID,
  partido_id              UUID        NOT NULL,
  equipo_id               UUID        NOT NULL,
  jugador_id              UUID,
  tipo                    tipo_accion NOT NULL,

  -- Vóley: set en lugar de cuarto
  numero_set              INT         NOT NULL DEFAULT 1,

  valor                   SMALLINT    DEFAULT 0,
  timestamp_local         TIMESTAMPTZ NOT NULL,
  timestamp_servidor      TIMESTAMPTZ DEFAULT now(),
  cliente_id              VARCHAR(50),
  anulada                 BOOLEAN     DEFAULT false,
  notas                   TEXT,

  -- Marcador al momento del evento
  puntos_local            INTEGER,
  puntos_visitante        INTEGER,
  sets_local              INTEGER,
  sets_visitante          INTEGER,

  -- SUSTITUCION
  jugador_entra_id        UUID,
  jugador_sale_id         UUID,

  -- LIBERO_ENTRA: par fijo del líbero
  jugador_libero_par_id   UUID,

  -- ROTACION: array JSON con [jugId_I, jugId_II, ..., jugId_VI]
  posiciones_nuevas       TEXT,       -- JSON string: ["uuid", "uuid", ...]

  -- SANCION
  tipo_sancion            TEXT,       -- 'AMARILLA' | 'ROJA' | 'AMARILLA_ROJA' | 'ROJA_ROJA' | 'WO_SET' | 'WO_PARTIDO'
  sancionado_tipo         TEXT,       -- 'jugador' | 'entrenador' | 'asistente' | 'delegado' | 'aficionado'
  sancionado_id           UUID,       -- jugador_id o entrenador_id sancionado

  -- INICIO_SET / FIN_SET
  hora_set                VARCHAR(5), -- HH:MM
  equipo_saca_id          UUID,       -- Equipo que saca en INICIO_SET

  -- WO
  tipo_wo                 TEXT,       -- 'set' | 'partido'
  motivo_wo               TEXT,

  -- TIEMPO_TECNICO automático
  punto_tecnico           SMALLINT,   -- 8 o 16

  created_at              TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT acciones_pkey PRIMARY KEY (id),
  CONSTRAINT acciones_partido_id_fkey
    FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE,
  CONSTRAINT acciones_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE NO ACTION,
  CONSTRAINT acciones_jugador_id_fkey
    FOREIGN KEY (jugador_id) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT acciones_jugador_entra_id_fkey
    FOREIGN KEY (jugador_entra_id) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT acciones_jugador_sale_id_fkey
    FOREIGN KEY (jugador_sale_id) REFERENCES public.jugadores(id) ON DELETE NO ACTION
);

-- ============================================================
-- TABLA: alineaciones_set  (NUEVA — exclusiva de vóley)
-- Almacena la alineación inicial de cada equipo en cada set
-- (posiciones I a VI en sentido horario)
-- ============================================================
CREATE TABLE public.alineaciones_set (
  id                  UUID        NOT NULL DEFAULT gen_random_uuid(),
  partido_id          UUID        NOT NULL,
  equipo_id           UUID        NOT NULL,
  numero_set          INT         NOT NULL,
  -- Cada posicion almacena un jugador_id (UUID como TEXT para simplicidad JSONB-less)
  posicion_I          UUID,
  posicion_II         UUID,
  posicion_III        UUID,
  posicion_IV         UUID,
  posicion_V          UUID,
  posicion_VI         UUID,
  equipo_saca_primero BOOLEAN     DEFAULT false,
  created_at          TIMESTAMPTZ DEFAULT now(),
  updated_at          TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT alineaciones_set_pkey PRIMARY KEY (id),
  CONSTRAINT alineaciones_set_partido_equipo_set_key UNIQUE (partido_id, equipo_id, numero_set),
  CONSTRAINT alineaciones_set_partido_id_fkey
    FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE,
  CONSTRAINT alineaciones_set_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE NO ACTION,
  CONSTRAINT alineaciones_set_posicion_I_fkey
    FOREIGN KEY (posicion_I) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT alineaciones_set_posicion_II_fkey
    FOREIGN KEY (posicion_II) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT alineaciones_set_posicion_III_fkey
    FOREIGN KEY (posicion_III) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT alineaciones_set_posicion_IV_fkey
    FOREIGN KEY (posicion_IV) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT alineaciones_set_posicion_V_fkey
    FOREIGN KEY (posicion_V) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT alineaciones_set_posicion_VI_fkey
    FOREIGN KEY (posicion_VI) REFERENCES public.jugadores(id) ON DELETE NO ACTION
);

-- ============================================================
-- TABLA: participaciones_partido
-- CAMBIO: Reemplaza estadísticas de básquetbol por estadísticas de vóley.
--   REMOVIDOS: puntos, faltas, faltas_tecnicas, faltas_antideportivas,
--              expulsado_directo, segundos_jugados, tiros_libres_*,
--              tiros_2_*, tiros_3_*, rebotes, rebotes_ofensivos,
--              rebotes_defensivos, asistencias, robos, bloqueos,
--              bloqueos_recibidos, perdidas, faltas_recibidas
--   AGREGADOS:  numero_set (0 = totales del partido), es_libero, sustituciones,
--              aces, errores_saque, ataques, ataques_positivos, errores_ataque,
--              bloqueos, errores_bloqueo, recepciones, recepciones_excelente,
--              recepciones_positivas, recepciones_error, defensas, colocaciones,
--              tarjetas_amarillas, tarjetas_rojas, expulsado_set, descalificado
--   MANTENIDOS: participo, es_titular, numero_camiseta
-- ============================================================
CREATE TABLE public.participaciones_partido (
  id                      UUID        NOT NULL DEFAULT gen_random_uuid(),
  partido_id              UUID        NOT NULL,
  jugador_id              UUID        NOT NULL,
  equipo_id               UUID        NOT NULL,
  numero_set              INT         NOT NULL DEFAULT 0, -- 0 = totales partido; 1..5 = por set
  es_titular              BOOLEAN     DEFAULT false,
  es_libero               BOOLEAN     DEFAULT false,
  participo               BOOLEAN     DEFAULT false,
  numero_camiseta         SMALLINT,
  sustituciones           INT         DEFAULT 0,

  -- ── Estadísticas básicas (planilla Básica y Avanzada) ──
  aces                    INT         DEFAULT 0,   -- Saques directos (punto sin toque rival)
  errores_saque           INT         DEFAULT 0,   -- Saques fallados

  -- ── Estadísticas avanzadas (solo planilla Avanzada) ──
  ataques                 INT         DEFAULT 0,
  ataques_positivos       INT         DEFAULT 0,   -- Puntos directos de ataque
  errores_ataque          INT         DEFAULT 0,
  bloqueos                INT         DEFAULT 0,   -- Puntos directos de bloqueo
  errores_bloqueo         INT         DEFAULT 0,
  recepciones             INT         DEFAULT 0,
  recepciones_excelente   INT         DEFAULT 0,
  recepciones_positivas   INT         DEFAULT 0,
  recepciones_error       INT         DEFAULT 0,
  defensas                INT         DEFAULT 0,
  colocaciones            INT         DEFAULT 0,

  -- ── Disciplina ──
  tarjetas_amarillas      INT         DEFAULT 0,
  tarjetas_rojas          INT         DEFAULT 0,
  expulsado_set           INT,                     -- Número del set en que fue expulsado (amarilla+roja)
  descalificado           BOOLEAN     DEFAULT false, -- roja+roja: descalificado del partido

  created_at              TIMESTAMPTZ DEFAULT now(),
  updated_at              TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT participaciones_partido_pkey PRIMARY KEY (id),
  CONSTRAINT participaciones_partido_partido_jugador_set_key
    UNIQUE (partido_id, jugador_id, numero_set),
  CONSTRAINT participaciones_partido_partido_id_fkey
    FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE,
  CONSTRAINT participaciones_partido_jugador_id_fkey
    FOREIGN KEY (jugador_id) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT participaciones_partido_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE NO ACTION
);

-- ============================================================
-- TABLA: estadisticas_torneo_jugador
-- CAMBIO: Reemplaza estadísticas de básquetbol por las de vóley.
--   (matching EstadisticasTorneoJugador en types/index.ts)
-- ============================================================
CREATE TABLE public.estadisticas_torneo_jugador (
  id                      UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id         UUID        NOT NULL,
  torneo_id               UUID,
  torneo_nombre           TEXT        NOT NULL,
  temporada               TEXT,
  categoria               TEXT,
  categoria_id            UUID,
  equipo_nombre           TEXT        NOT NULL,
  jugador_dni             VARCHAR(15) NOT NULL,
  jugador_nombre          TEXT        NOT NULL,
  jugador_apellido        TEXT        NOT NULL,
  partidos_jugados        INTEGER     NOT NULL DEFAULT 0,

  -- Stats básicas
  aces                    INTEGER     NOT NULL DEFAULT 0,
  errores_saque           INTEGER     NOT NULL DEFAULT 0,

  -- Stats avanzadas
  ataques                 INTEGER     NOT NULL DEFAULT 0,
  ataques_positivos       INTEGER     NOT NULL DEFAULT 0,
  errores_ataque          INTEGER     NOT NULL DEFAULT 0,
  bloqueos                INTEGER     NOT NULL DEFAULT 0,
  errores_bloqueo         INTEGER     NOT NULL DEFAULT 0,
  recepciones             INTEGER     NOT NULL DEFAULT 0,
  recepciones_excelente   INTEGER     NOT NULL DEFAULT 0,
  recepciones_positivas   INTEGER     NOT NULL DEFAULT 0,
  recepciones_error       INTEGER     NOT NULL DEFAULT 0,
  defensas                INTEGER     NOT NULL DEFAULT 0,
  colocaciones            INTEGER     NOT NULL DEFAULT 0,

  -- Disciplina
  tarjetas_amarillas      INTEGER     NOT NULL DEFAULT 0,
  tarjetas_rojas          INTEGER     NOT NULL DEFAULT 0,

  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT estadisticas_torneo_jugador_pkey PRIMARY KEY (id),
  CONSTRAINT estadisticas_torneo_jugador_torneo_id_jugador_dni_key
    UNIQUE (torneo_id, jugador_dni),
  CONSTRAINT estadisticas_torneo_jugador_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: estadisticas_acumuladas_jugador
-- CAMBIO: Reemplaza estadísticas de básquetbol por las de vóley.
--   (matching EstadisticasAcumuladasJugador en types/index.ts)
-- ============================================================
CREATE TABLE public.estadisticas_acumuladas_jugador (
  id                      UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id         UUID        NOT NULL,
  jugador_dni             VARCHAR(15) NOT NULL,
  jugador_nombre          TEXT        NOT NULL,
  jugador_apellido        TEXT        NOT NULL,
  torneos_jugados         INTEGER     NOT NULL DEFAULT 0,
  partidos_jugados        INTEGER     NOT NULL DEFAULT 0,

  -- Stats básicas
  aces                    INTEGER     NOT NULL DEFAULT 0,
  errores_saque           INTEGER     NOT NULL DEFAULT 0,

  -- Stats avanzadas
  ataques                 INTEGER     NOT NULL DEFAULT 0,
  ataques_positivos       INTEGER     NOT NULL DEFAULT 0,
  errores_ataque          INTEGER     NOT NULL DEFAULT 0,
  bloqueos                INTEGER     NOT NULL DEFAULT 0,
  errores_bloqueo         INTEGER     NOT NULL DEFAULT 0,
  recepciones             INTEGER     NOT NULL DEFAULT 0,
  recepciones_excelente   INTEGER     NOT NULL DEFAULT 0,
  recepciones_positivas   INTEGER     NOT NULL DEFAULT 0,
  recepciones_error       INTEGER     NOT NULL DEFAULT 0,
  defensas                INTEGER     NOT NULL DEFAULT 0,
  colocaciones            INTEGER     NOT NULL DEFAULT 0,

  -- Disciplina
  tarjetas_amarillas      INTEGER     NOT NULL DEFAULT 0,
  tarjetas_rojas          INTEGER     NOT NULL DEFAULT 0,

  ultimo_torneo_nombre    TEXT,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT estadisticas_acumuladas_jugador_pkey PRIMARY KEY (id),
  CONSTRAINT estadisticas_acumuladas_jugador_organizacion_id_jugador_dni_key
    UNIQUE (organizacion_id, jugador_dni),
  CONSTRAINT estadisticas_acumuladas_jugador_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: jueces
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.jueces (
  id              UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id UUID        NOT NULL,
  nombre          VARCHAR(50) NOT NULL,
  apellido        VARCHAR(50) NOT NULL,
  dni             VARCHAR(15),
  telefono        VARCHAR(20),
  email           VARCHAR(100),
  matricula       VARCHAR(50),
  categoria       VARCHAR(50),
  activo          BOOLEAN     DEFAULT true,
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT jueces_pkey PRIMARY KEY (id),
  CONSTRAINT jueces_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: oficiales_mesa
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.oficiales_mesa (
  id              UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id UUID        NOT NULL,
  nombre          VARCHAR(50) NOT NULL,
  apellido        VARCHAR(50) NOT NULL,
  dni             VARCHAR(15),
  telefono        VARCHAR(20),
  email           VARCHAR(100),
  activo          BOOLEAN     DEFAULT true,
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT oficiales_mesa_pkey PRIMARY KEY (id),
  CONSTRAINT oficiales_mesa_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: llegadas_jueces
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.llegadas_jueces (
  id              UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id UUID        NOT NULL,
  partido_id      UUID        NOT NULL,
  juez_id         UUID        NOT NULL,
  rol             VARCHAR(20) NOT NULL, -- 'principal' | 'auxiliar_1' | 'auxiliar_2'
  hora_llegada    TIMESTAMPTZ NOT NULL DEFAULT now(),
  partido_iniciado BOOLEAN    NOT NULL DEFAULT false,
  registrado_por  UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT llegadas_jueces_pkey PRIMARY KEY (id),
  CONSTRAINT llegadas_jueces_partido_id_juez_id_key UNIQUE (partido_id, juez_id),
  CONSTRAINT llegadas_jueces_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  CONSTRAINT llegadas_jueces_partido_id_fkey
    FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE,
  CONSTRAINT llegadas_jueces_juez_id_fkey
    FOREIGN KEY (juez_id) REFERENCES public.jueces(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: sanciones
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.sanciones (
  id                      UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id         UUID        NOT NULL,
  partido_id              UUID,
  torneo_id               UUID,
  categoria_id            UUID,
  jugador_id              UUID,
  entrenador_id           UUID,
  equipo_id               UUID        NOT NULL,
  tipo                    TEXT        NOT NULL DEFAULT 'SUSPENSION', -- 'SUSPENSION' | 'AMONESTACION' | 'DEDUCCION_PUNTOS'
  motivo                  TEXT        NOT NULL,
  origen                  TEXT        NOT NULL DEFAULT 'MANUAL',     -- 'AUTOMATICA' | 'MANUAL'
  partidos_sancion        INTEGER     NOT NULL DEFAULT 1,
  partidos_cumplidos      INTEGER     NOT NULL DEFAULT 0,
  puntos_sancion          INTEGER,
  estado                  TEXT        NOT NULL DEFAULT 'PENDIENTE_REVISION',
  notificacion_texto      TEXT,
  fecha_notificacion      TIMESTAMPTZ,
  plazo_descargo          DATE,
  descargo                TEXT,
  fecha_descargo          TIMESTAMPTZ,
  resolucion              TEXT,
  fecha_resolucion        TIMESTAMPTZ,
  created_at              TIMESTAMPTZ DEFAULT now(),
  updated_at              TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT sanciones_pkey PRIMARY KEY (id),
  CONSTRAINT sanciones_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE NO ACTION,
  CONSTRAINT sanciones_partido_id_fkey
    FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE NO ACTION,
  CONSTRAINT sanciones_torneo_id_fkey
    FOREIGN KEY (torneo_id) REFERENCES public.torneos(id) ON DELETE NO ACTION,
  CONSTRAINT sanciones_categoria_id_fkey
    FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE NO ACTION,
  CONSTRAINT sanciones_jugador_id_fkey
    FOREIGN KEY (jugador_id) REFERENCES public.jugadores(id) ON DELETE NO ACTION,
  CONSTRAINT sanciones_entrenador_id_fkey
    FOREIGN KEY (entrenador_id) REFERENCES public.entrenadores(id) ON DELETE NO ACTION,
  CONSTRAINT sanciones_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE NO ACTION
);

-- ============================================================
-- TABLA: informes_arbitrales
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.informes_arbitrales (
  id                      UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id         UUID        NOT NULL,
  partido_id              UUID,
  origen                  TEXT        NOT NULL DEFAULT 'PLANILLA', -- 'PLANILLA' | 'MANUAL'
  titulo                  TEXT        NOT NULL,
  descripcion             TEXT        NOT NULL,
  estado                  TEXT        NOT NULL DEFAULT 'BORRADOR', -- 'BORRADOR' | 'NOTIFICADO' | 'RESUELTO' | 'ARCHIVADO'
  equipo_1_id             UUID,
  equipo_2_id             UUID,
  arbitro_nombre          TEXT,
  descargo_equipo_1       TEXT,
  fecha_descargo_equipo_1 TIMESTAMPTZ,
  descargo_equipo_2       TEXT,
  fecha_descargo_equipo_2 TIMESTAMPTZ,
  fecha_notificacion      TIMESTAMPTZ,
  plazo_descargo          DATE,
  resolucion              TEXT,
  fecha_resolucion        TIMESTAMPTZ,
  created_at              TIMESTAMPTZ DEFAULT now(),
  updated_at              TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT informes_arbitrales_pkey PRIMARY KEY (id),
  CONSTRAINT informes_arbitrales_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE NO ACTION,
  CONSTRAINT informes_arbitrales_partido_id_fkey
    FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE NO ACTION,
  CONSTRAINT informes_arbitrales_equipo_1_id_fkey
    FOREIGN KEY (equipo_1_id) REFERENCES public.equipos(id) ON DELETE NO ACTION,
  CONSTRAINT informes_arbitrales_equipo_2_id_fkey
    FOREIGN KEY (equipo_2_id) REFERENCES public.equipos(id) ON DELETE NO ACTION
);

-- ============================================================
-- TABLA: grupo_categorias
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.grupo_categorias (
  id                          UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id             UUID        NOT NULL,
  nombre                      TEXT        NOT NULL,
  temporada                   TEXT,
  descripcion                 TEXT,
  tipo                        TEXT        NOT NULL, -- 'liga' | 'copa'
  estado                      TEXT        NOT NULL DEFAULT 'PROGRAMADO',
  participacion_obligatoria   BOOLEAN     NOT NULL DEFAULT true,
  config                      JSONB,               -- TorneoConfig de vóley
  fecha_inicio                DATE,
  fecha_fin                   DATE,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT grupo_categorias_pkey PRIMARY KEY (id),
  CONSTRAINT grupo_categorias_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: grupo_categoria_torneos
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.grupo_categoria_torneos (
  id                      UUID        NOT NULL DEFAULT gen_random_uuid(),
  grupo_id                UUID        NOT NULL,
  torneo_id               UUID        NOT NULL,
  categoria_id            UUID        NOT NULL,
  orden                   SMALLINT    NOT NULL DEFAULT 0,
  cuenta_para_general     BOOLEAN     NOT NULL DEFAULT true,
  hora_inicio             TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT grupo_categoria_torneos_pkey PRIMARY KEY (id),
  CONSTRAINT grupo_categoria_torneos_grupo_id_categoria_id_key UNIQUE (grupo_id, categoria_id),
  CONSTRAINT grupo_categoria_torneos_grupo_id_torneo_id_key UNIQUE (grupo_id, torneo_id),
  CONSTRAINT grupo_categoria_torneos_grupo_id_fkey
    FOREIGN KEY (grupo_id) REFERENCES public.grupo_categorias(id) ON DELETE CASCADE,
  CONSTRAINT grupo_categoria_torneos_torneo_id_fkey
    FOREIGN KEY (torneo_id) REFERENCES public.torneos(id) ON DELETE CASCADE,
  CONSTRAINT grupo_categoria_torneos_categoria_id_fkey
    FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE NO ACTION
);

-- ============================================================
-- TABLA: documentos
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.documentos (
  id              UUID        NOT NULL DEFAULT gen_random_uuid(),
  organizacion_id UUID        NOT NULL,
  jugador_id      UUID,
  entrenador_id   UUID,
  equipo_id       UUID,
  tipo            TEXT        NOT NULL,
  nombre          TEXT        NOT NULL,
  url             TEXT        NOT NULL,
  fecha_emision   DATE,
  fecha_vencimiento DATE,
  notas           TEXT,
  created_at      TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT documentos_pkey PRIMARY KEY (id),
  CONSTRAINT documentos_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  CONSTRAINT documentos_jugador_id_fkey
    FOREIGN KEY (jugador_id) REFERENCES public.jugadores(id) ON DELETE CASCADE,
  CONSTRAINT documentos_entrenador_id_fkey
    FOREIGN KEY (entrenador_id) REFERENCES public.entrenadores(id) ON DELETE CASCADE,
  CONSTRAINT documentos_equipo_id_fkey
    FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: asignaciones_planillero
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.asignaciones_planillero (
  id          UUID        NOT NULL DEFAULT gen_random_uuid(),
  partido_id  UUID        NOT NULL,
  usuario_id  UUID        NOT NULL,
  rol         TEXT        DEFAULT 'planillero',
  confirmado  BOOLEAN     DEFAULT false,
  notas       TEXT,
  created_at  TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT asignaciones_planillero_pkey PRIMARY KEY (id),
  CONSTRAINT asignaciones_planillero_partido_id_usuario_id_key UNIQUE (partido_id, usuario_id),
  CONSTRAINT asignaciones_planillero_partido_id_fkey
    FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE,
  CONSTRAINT asignaciones_planillero_usuario_id_fkey
    FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE CASCADE
);

-- ============================================================
-- TABLA: audit_log
-- Sin cambios respecto al esquema de básquetbol
-- ============================================================
CREATE TABLE public.audit_log (
  id                UUID        NOT NULL DEFAULT gen_random_uuid(),
  usuario_id        UUID,
  organizacion_id   UUID,
  accion            TEXT        NOT NULL,
  entidad           TEXT        NOT NULL,
  entidad_id        UUID,
  datos_anteriores  JSONB,
  datos_nuevos      JSONB,
  ip_address        TEXT,
  created_at        TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT audit_log_pkey PRIMARY KEY (id),
  CONSTRAINT audit_log_usuario_id_fkey
    FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE NO ACTION,
  CONSTRAINT audit_log_organizacion_id_fkey
    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones(id) ON DELETE NO ACTION
);


-- ============================================================
-- ALTER TABLE: foreign keys con referencias circulares o adelantadas
-- (Se agregan aquí porque las tablas referenciadas no existían antes)
-- ============================================================

-- usuarios.club_id -> equipos (equipos se crea después de usuarios)
ALTER TABLE public.usuarios
  ADD CONSTRAINT usuarios_club_id_fkey
  FOREIGN KEY (club_id) REFERENCES public.equipos(id) ON DELETE SET NULL;

-- equipos.torneo_id -> torneos (torneos se crea después de equipos)
ALTER TABLE public.equipos
  ADD CONSTRAINT equipos_torneo_id_fkey
  FOREIGN KEY (torneo_id) REFERENCES public.torneos(id) ON DELETE CASCADE;

-- partidos -> oficiales_mesa (se crea después de partidos en este script)
ALTER TABLE public.partidos
  ADD CONSTRAINT partidos_planillero_oficial_id_fkey
  FOREIGN KEY (planillero_oficial_id) REFERENCES public.oficiales_mesa(id) ON DELETE NO ACTION;

-- partidos -> jueces (se crea después de partidos en este script)
ALTER TABLE public.partidos
  ADD CONSTRAINT partidos_juez_1_id_fkey
  FOREIGN KEY (juez_1_id) REFERENCES public.jueces(id) ON DELETE NO ACTION;

ALTER TABLE public.partidos
  ADD CONSTRAINT partidos_juez_2_id_fkey
  FOREIGN KEY (juez_2_id) REFERENCES public.jueces(id) ON DELETE NO ACTION;

ALTER TABLE public.partidos
  ADD CONSTRAINT partidos_juez_3_id_fkey
  FOREIGN KEY (juez_3_id) REFERENCES public.jueces(id) ON DELETE NO ACTION;

-- partidos -> usuarios (scorer_id)
ALTER TABLE public.partidos
  ADD CONSTRAINT partidos_scorer_id_fkey
  FOREIGN KEY (scorer_id) REFERENCES public.usuarios(id) ON DELETE NO ACTION;

-- torneos.grupo_id -> grupo_categorias (grupo_categorias se crea después de torneos)
ALTER TABLE public.torneos
  ADD CONSTRAINT torneos_grupo_id_fkey
  FOREIGN KEY (grupo_id) REFERENCES public.grupo_categorias(id) ON DELETE SET NULL;

-- ============================================================
-- INDEXES
-- ============================================================

-- organizaciones
CREATE INDEX idx_org_subdominio ON public.organizaciones (subdominio);
CREATE INDEX idx_organizaciones_dominio_propio ON public.organizaciones (dominio_propio);

-- usuarios
CREATE INDEX idx_usuarios_auth ON public.usuarios (auth_id);
CREATE INDEX idx_usuarios_organizacion ON public.usuarios (organizacion_id);
CREATE INDEX idx_usuarios_club ON public.usuarios (club_id);
CREATE INDEX idx_usuarios_rol ON public.usuarios (rol);

-- categorias
CREATE INDEX idx_categorias_organizacion ON public.categorias (organizacion_id);

-- equipos
CREATE INDEX idx_equipos_organizacion ON public.equipos (organizacion_id);
CREATE INDEX idx_equipos_torneo ON public.equipos (torneo_id);

-- jugadores
CREATE INDEX idx_jugadores_equipo ON public.jugadores (equipo_id);
CREATE INDEX idx_jugadores_organizacion ON public.jugadores (organizacion_id);
CREATE INDEX idx_jugadores_categoria ON public.jugadores (categoria_id);

-- entrenadores
CREATE INDEX idx_entrenadores_equipo ON public.entrenadores (equipo_id);

-- torneos
CREATE INDEX idx_torneos_organizacion ON public.torneos (organizacion_id);
CREATE INDEX idx_torneos_categoria ON public.torneos (categoria_id);
CREATE INDEX idx_torneos_grupo ON public.torneos (grupo_id);
CREATE INDEX idx_torneos_liga_origen ON public.torneos (liga_origen_id);

-- torneo_equipos
CREATE INDEX idx_torneo_equipos_torneo ON public.torneo_equipos (torneo_id);
CREATE INDEX idx_torneo_equipos_equipo ON public.torneo_equipos (equipo_id);

-- jugador_categorias
CREATE INDEX idx_jugador_categorias_jugador ON public.jugador_categorias (jugador_id);
CREATE INDEX idx_jugador_categorias_categoria ON public.jugador_categorias (categoria_id);
CREATE INDEX idx_jugador_categorias_org ON public.jugador_categorias (organizacion_id);

-- partidos
CREATE INDEX idx_partidos_torneo ON public.partidos (torneo_id);
CREATE INDEX idx_partidos_organizacion ON public.partidos (organizacion_id);
CREATE INDEX idx_partidos_estado ON public.partidos (estado);
CREATE INDEX idx_partidos_fecha ON public.partidos (fecha);
CREATE INDEX idx_partidos_entrenador_local ON public.partidos (entrenador_local_id);
CREATE INDEX idx_partidos_entrenador_visitante ON public.partidos (entrenador_visitante_id);
CREATE INDEX idx_partidos_planillero ON public.partidos (planillero_oficial_id);
CREATE INDEX idx_partidos_fase_copa ON public.partidos (fase_copa);
CREATE INDEX idx_partidos_serie_id ON public.partidos (serie_id);
CREATE INDEX idx_partidos_en_revision ON public.partidos (resultado_en_revision) WHERE resultado_en_revision = true;

-- acciones
CREATE INDEX idx_acciones_partido ON public.acciones (partido_id);
CREATE INDEX idx_acciones_partido_active ON public.acciones (partido_id) WHERE anulada = false;
CREATE INDEX idx_acciones_partido_set ON public.acciones (partido_id, numero_set);
CREATE INDEX idx_acciones_timestamp ON public.acciones (timestamp_local);
CREATE INDEX idx_acciones_partido_timestamp ON public.acciones (partido_id, timestamp_local);
CREATE INDEX idx_acciones_jugador_entra ON public.acciones (jugador_entra_id);
CREATE INDEX idx_acciones_jugador_sale ON public.acciones (jugador_sale_id);

-- alineaciones_set (nueva)
CREATE INDEX idx_alineaciones_set_partido ON public.alineaciones_set (partido_id);
CREATE INDEX idx_alineaciones_set_equipo ON public.alineaciones_set (equipo_id);

-- participaciones_partido
CREATE INDEX idx_participaciones_partido ON public.participaciones_partido (partido_id);
CREATE INDEX idx_participaciones_partido_jugador ON public.participaciones_partido (jugador_id);
CREATE INDEX idx_participaciones_partido_set ON public.participaciones_partido (partido_id, numero_set);

-- estadisticas_torneo_jugador
CREATE INDEX idx_est_torneo_jugador_org ON public.estadisticas_torneo_jugador (organizacion_id);
CREATE INDEX idx_est_torneo_jugador_torneo ON public.estadisticas_torneo_jugador (torneo_id);
CREATE INDEX idx_est_torneo_jugador_dni ON public.estadisticas_torneo_jugador (jugador_dni);

-- estadisticas_acumuladas_jugador
CREATE INDEX idx_est_acumuladas_org ON public.estadisticas_acumuladas_jugador (organizacion_id);
CREATE INDEX idx_est_acumuladas_dni ON public.estadisticas_acumuladas_jugador (jugador_dni);
CREATE INDEX idx_est_acumuladas_nombre ON public.estadisticas_acumuladas_jugador (jugador_apellido, jugador_nombre);

-- jueces
CREATE INDEX idx_jueces_org ON public.jueces (organizacion_id);

-- oficiales_mesa
CREATE INDEX idx_oficiales_mesa_org ON public.oficiales_mesa (organizacion_id);

-- llegadas_jueces
CREATE INDEX idx_llegadas_jueces_org ON public.llegadas_jueces (organizacion_id);
CREATE INDEX idx_llegadas_jueces_partido ON public.llegadas_jueces (partido_id);
CREATE INDEX idx_llegadas_jueces_juez ON public.llegadas_jueces (juez_id);

-- sanciones
CREATE INDEX idx_sanciones_organizacion ON public.sanciones (organizacion_id);
CREATE INDEX idx_sanciones_partido ON public.sanciones (partido_id);
CREATE INDEX idx_sanciones_jugador ON public.sanciones (jugador_id);
CREATE INDEX idx_sanciones_entrenador ON public.sanciones (entrenador_id);
CREATE INDEX idx_sanciones_equipo ON public.sanciones (equipo_id);
CREATE INDEX idx_sanciones_estado ON public.sanciones (estado);

-- informes_arbitrales
CREATE INDEX idx_informes_organizacion ON public.informes_arbitrales (organizacion_id);
CREATE INDEX idx_informes_partido ON public.informes_arbitrales (partido_id);
CREATE INDEX idx_informes_equipo_1 ON public.informes_arbitrales (equipo_1_id);
CREATE INDEX idx_informes_equipo_2 ON public.informes_arbitrales (equipo_2_id);
CREATE INDEX idx_informes_estado ON public.informes_arbitrales (estado);

-- grupo_categorias
CREATE INDEX idx_grupo_categorias_org ON public.grupo_categorias (organizacion_id);

-- grupo_categoria_torneos
CREATE INDEX idx_grupo_cat_torneos_grupo ON public.grupo_categoria_torneos (grupo_id);
CREATE INDEX idx_grupo_cat_torneos_torneo ON public.grupo_categoria_torneos (torneo_id);

-- documentos
CREATE INDEX idx_documentos_jugador ON public.documentos (jugador_id);
CREATE INDEX idx_documentos_entrenador ON public.documentos (entrenador_id);

-- asignaciones_planillero
CREATE INDEX idx_asignaciones_partido ON public.asignaciones_planillero (partido_id);
CREATE INDEX idx_asignaciones_usuario ON public.asignaciones_planillero (usuario_id);

-- ============================================================
-- VIEWS
-- ============================================================

-- Vista pública de partidos (sin datos sensibles como clave_planilla)
CREATE OR REPLACE VIEW public.partidos_publico AS
SELECT
  p.id,
  p.organizacion_id,
  p.torneo_id,
  p.equipo_local_id,
  p.equipo_visitante_id,
  p.fecha,
  p.hora,
  p.lugar,
  p.maps_url,
  p.jornada,
  p.fase,
  p.estado,
  p.tipo_planilla,
  p.set_actual,
  p.sets_local,
  p.sets_visitante,
  p.puntos_por_set,
  p.walkover,
  p.resultado_en_revision,
  p.fase_copa,
  p.numero_partido_copa,
  p.serie_id,
  p.numero_partido_serie,
  p.created_at,
  p.updated_at
FROM public.partidos p;

-- Vista de marcador en vivo (join con nombres de equipos)
CREATE OR REPLACE VIEW public.marcador_partido AS
SELECT
  p.id                            AS partido_id,
  p.torneo_id,
  p.estado,
  p.set_actual,
  p.fecha,
  p.hora,
  p.lugar,
  p.jornada::text,
  p.observaciones,
  -- Local
  el.id                           AS local_id,
  el.nombre                       AS local_nombre,
  el.nombre_corto                 AS local_nombre_corto,
  el.escudo_url                   AS local_escudo,
  p.sets_local,
  -- Visitante
  ev.id                           AS visitante_id,
  ev.nombre                       AS visitante_nombre,
  ev.nombre_corto                 AS visitante_nombre_corto,
  ev.escudo_url                   AS visitante_escudo,
  p.sets_visitante,
  p.puntos_por_set,
  -- Torneo
  t.nombre                        AS torneo_nombre,
  t.categoria                     AS torneo_categoria,
  -- Copa
  p.fase_copa,
  p.numero_partido_copa,
  p.serie_id,
  p.numero_partido_serie,
  p.resultado_en_revision
FROM public.partidos p
LEFT JOIN public.equipos el  ON el.id = p.equipo_local_id
LEFT JOIN public.equipos ev  ON ev.id = p.equipo_visitante_id
LEFT JOIN public.torneos t   ON t.id  = p.torneo_id;

-- Vista tabla de posiciones de vóley
-- Calcula PJ, PG, PP, sets y puntos a partir de partidos finalizados
CREATE OR REPLACE VIEW public.tabla_posiciones AS
WITH resultados AS (
  SELECT
    p.torneo_id,
    p.equipo_local_id                                   AS equipo_id,
    CASE WHEN p.sets_local > p.sets_visitante THEN 1 ELSE 0 END AS ganado,
    CASE WHEN p.sets_local < p.sets_visitante THEN 1 ELSE 0 END AS perdido,
    p.sets_local                                        AS sets_favor,
    p.sets_visitante                                    AS sets_contra,
    -- Suma de puntos en todos los sets del partido
    (SELECT COALESCE(SUM((s->>'local')::int), 0)
     FROM jsonb_array_elements(p.puntos_por_set) s)     AS puntos_favor,
    (SELECT COALESCE(SUM((s->>'visitante')::int), 0)
     FROM jsonb_array_elements(p.puntos_por_set) s)     AS puntos_contra
  FROM public.partidos p
  WHERE p.estado = 'FINALIZADO' AND p.walkover IS NULL

  UNION ALL

  SELECT
    p.torneo_id,
    p.equipo_visitante_id                               AS equipo_id,
    CASE WHEN p.sets_visitante > p.sets_local THEN 1 ELSE 0 END AS ganado,
    CASE WHEN p.sets_visitante < p.sets_local THEN 1 ELSE 0 END AS perdido,
    p.sets_visitante                                    AS sets_favor,
    p.sets_local                                        AS sets_contra,
    (SELECT COALESCE(SUM((s->>'visitante')::int), 0)
     FROM jsonb_array_elements(p.puntos_por_set) s)     AS puntos_favor,
    (SELECT COALESCE(SUM((s->>'local')::int), 0)
     FROM jsonb_array_elements(p.puntos_por_set) s)     AS puntos_contra
  FROM public.partidos p
  WHERE p.estado = 'FINALIZADO' AND p.walkover IS NULL
),
wo_resultados AS (
  -- Partidos walkover: el que no se presentó pierde todos sets 0-3 (o según config)
  SELECT
    p.torneo_id,
    CASE WHEN p.walkover = 'local' THEN p.equipo_visitante_id
         ELSE p.equipo_local_id END                     AS equipo_id,
    1 AS ganado, 0 AS perdido,
    3 AS sets_favor, 0 AS sets_contra,
    0 AS puntos_favor, 0 AS puntos_contra
  FROM public.partidos p
  WHERE p.estado = 'FINALIZADO' AND p.walkover IS NOT NULL

  UNION ALL

  SELECT
    p.torneo_id,
    CASE WHEN p.walkover = 'local' THEN p.equipo_local_id
         ELSE p.equipo_visitante_id END                 AS equipo_id,
    0 AS ganado, 1 AS perdido,
    0 AS sets_favor, 3 AS sets_contra,
    0 AS puntos_favor, 0 AS puntos_contra
  FROM public.partidos p
  WHERE p.estado = 'FINALIZADO' AND p.walkover IS NOT NULL
),
all_resultados AS (
  SELECT * FROM resultados
  UNION ALL
  SELECT * FROM wo_resultados
),
aggregated AS (
  SELECT
    r.torneo_id,
    r.equipo_id,
    COUNT(*)::int                       AS pj,
    SUM(r.ganado)::int                  AS pg,
    SUM(r.perdido)::int                 AS pp,
    SUM(r.sets_favor)::int              AS sets_favor,
    SUM(r.sets_contra)::int             AS sets_contra,
    SUM(r.puntos_favor)::int            AS pf,
    SUM(r.puntos_contra)::int           AS pc
  FROM all_resultados r
  GROUP BY r.torneo_id, r.equipo_id
)
SELECT
  a.equipo_id,
  a.torneo_id,
  e.nombre                            AS equipo_nombre,
  e.escudo_url,
  a.pj,
  a.pg,
  a.pp,
  a.sets_favor,
  a.sets_contra,
  a.pf,
  a.pc,
  (a.pf - a.pc)                       AS dif,
  -- Puntos tabla: 3 por victoria, 0 por derrota (default FIVB liga)
  -- Se usa el valor de torneos.puntos_victoria / puntos_derrota si está disponible
  (a.pg * COALESCE(t.puntos_victoria, 3) +
   a.pp * COALESCE(t.puntos_derrota,  0))::int AS pts,
  ROW_NUMBER() OVER (
    PARTITION BY a.torneo_id
    ORDER BY
      (a.pg * COALESCE(t.puntos_victoria, 3) + a.pp * COALESCE(t.puntos_derrota, 0)) DESC,
      a.sets_favor::float / NULLIF(a.sets_contra, 0) DESC,
      a.pf::float / NULLIF(a.pc, 0) DESC
  )::int AS posicion
FROM aggregated a
JOIN public.equipos e ON e.id = a.equipo_id
LEFT JOIN public.torneos t ON t.id = a.torneo_id;

-- ============================================================
-- TRIGGERS
-- ============================================================

-- Trigger updated_at genérico
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_organizaciones_updated_at
  BEFORE UPDATE ON public.organizaciones
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_usuarios_updated_at
  BEFORE UPDATE ON public.usuarios
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_categorias_updated_at
  BEFORE UPDATE ON public.categorias
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_equipos_updated_at
  BEFORE UPDATE ON public.equipos
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_jugadores_updated_at
  BEFORE UPDATE ON public.jugadores
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_entrenadores_updated_at
  BEFORE UPDATE ON public.entrenadores
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_torneos_updated_at
  BEFORE UPDATE ON public.torneos
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_partidos_updated_at
  BEFORE UPDATE ON public.partidos
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_participaciones_updated_at
  BEFORE UPDATE ON public.participaciones_partido
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_alineaciones_set_updated_at
  BEFORE UPDATE ON public.alineaciones_set
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_jueces_updated_at
  BEFORE UPDATE ON public.jueces
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_oficiales_mesa_updated_at
  BEFORE UPDATE ON public.oficiales_mesa
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_llegadas_jueces_updated_at
  BEFORE UPDATE ON public.llegadas_jueces
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_sanciones_updated_at
  BEFORE UPDATE ON public.sanciones
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_informes_updated_at
  BEFORE UPDATE ON public.informes_arbitrales
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_grupo_categorias_updated_at
  BEFORE UPDATE ON public.grupo_categorias
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- TRIGGER: Acumular estadísticas en estadisticas_acumuladas_jugador
-- Se dispara al insertar/actualizar participaciones_partido
-- Solo acumula registros con numero_set = 0 (totales de partido)
-- ============================================================
CREATE OR REPLACE FUNCTION acumular_estadisticas_jugador()
RETURNS TRIGGER AS $$
DECLARE
  v_jugador RECORD;
  v_partido RECORD;
  v_torneo  RECORD;
BEGIN
  -- Solo procesar totales de partido (numero_set = 0) de partidos finalizados
  IF NEW.numero_set <> 0 THEN
    RETURN NEW;
  END IF;

  -- Obtener datos del jugador y del partido
  SELECT j.dni, j.nombre, j.apellido
  INTO v_jugador
  FROM public.jugadores j WHERE j.id = NEW.jugador_id;

  SELECT p.torneo_id, p.estado
  INTO v_partido
  FROM public.partidos p WHERE p.id = NEW.partido_id;

  IF v_partido.estado <> 'FINALIZADO' THEN
    RETURN NEW;
  END IF;

  IF v_jugador.dni IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT t.nombre, t.organizacion_id
  INTO v_torneo
  FROM public.torneos t WHERE t.id = v_partido.torneo_id;

  -- Upsert en estadisticas_acumuladas_jugador
  INSERT INTO public.estadisticas_acumuladas_jugador (
    organizacion_id, jugador_dni, jugador_nombre, jugador_apellido,
    partidos_jugados,
    aces, errores_saque,
    ataques, ataques_positivos, errores_ataque,
    bloqueos, errores_bloqueo,
    recepciones, recepciones_excelente, recepciones_positivas, recepciones_error,
    defensas, colocaciones,
    tarjetas_amarillas, tarjetas_rojas,
    ultimo_torneo_nombre,
    updated_at
  )
  VALUES (
    v_torneo.organizacion_id,
    v_jugador.dni,
    v_jugador.nombre,
    v_jugador.apellido,
    CASE WHEN NEW.participo THEN 1 ELSE 0 END,
    NEW.aces, NEW.errores_saque,
    NEW.ataques, NEW.ataques_positivos, NEW.errores_ataque,
    NEW.bloqueos, NEW.errores_bloqueo,
    NEW.recepciones, NEW.recepciones_excelente, NEW.recepciones_positivas, NEW.recepciones_error,
    NEW.defensas, NEW.colocaciones,
    NEW.tarjetas_amarillas, NEW.tarjetas_rojas,
    v_torneo.nombre,
    now()
  )
  ON CONFLICT (organizacion_id, jugador_dni)
  DO UPDATE SET
    jugador_nombre        = EXCLUDED.jugador_nombre,
    jugador_apellido      = EXCLUDED.jugador_apellido,
    partidos_jugados      = estadisticas_acumuladas_jugador.partidos_jugados
                            + EXCLUDED.partidos_jugados
                            - CASE WHEN TG_OP = 'UPDATE' AND OLD.participo THEN 1 ELSE 0 END,
    aces                  = estadisticas_acumuladas_jugador.aces
                            + EXCLUDED.aces
                            - COALESCE(OLD.aces, 0),
    errores_saque         = estadisticas_acumuladas_jugador.errores_saque
                            + EXCLUDED.errores_saque
                            - COALESCE(OLD.errores_saque, 0),
    ataques               = estadisticas_acumuladas_jugador.ataques
                            + EXCLUDED.ataques
                            - COALESCE(OLD.ataques, 0),
    ataques_positivos     = estadisticas_acumuladas_jugador.ataques_positivos
                            + EXCLUDED.ataques_positivos
                            - COALESCE(OLD.ataques_positivos, 0),
    errores_ataque        = estadisticas_acumuladas_jugador.errores_ataque
                            + EXCLUDED.errores_ataque
                            - COALESCE(OLD.errores_ataque, 0),
    bloqueos              = estadisticas_acumuladas_jugador.bloqueos
                            + EXCLUDED.bloqueos
                            - COALESCE(OLD.bloqueos, 0),
    errores_bloqueo       = estadisticas_acumuladas_jugador.errores_bloqueo
                            + EXCLUDED.errores_bloqueo
                            - COALESCE(OLD.errores_bloqueo, 0),
    recepciones           = estadisticas_acumuladas_jugador.recepciones
                            + EXCLUDED.recepciones
                            - COALESCE(OLD.recepciones, 0),
    recepciones_excelente = estadisticas_acumuladas_jugador.recepciones_excelente
                            + EXCLUDED.recepciones_excelente
                            - COALESCE(OLD.recepciones_excelente, 0),
    recepciones_positivas = estadisticas_acumuladas_jugador.recepciones_positivas
                            + EXCLUDED.recepciones_positivas
                            - COALESCE(OLD.recepciones_positivas, 0),
    recepciones_error     = estadisticas_acumuladas_jugador.recepciones_error
                            + EXCLUDED.recepciones_error
                            - COALESCE(OLD.recepciones_error, 0),
    defensas              = estadisticas_acumuladas_jugador.defensas
                            + EXCLUDED.defensas
                            - COALESCE(OLD.defensas, 0),
    colocaciones          = estadisticas_acumuladas_jugador.colocaciones
                            + EXCLUDED.colocaciones
                            - COALESCE(OLD.colocaciones, 0),
    tarjetas_amarillas    = estadisticas_acumuladas_jugador.tarjetas_amarillas
                            + EXCLUDED.tarjetas_amarillas
                            - COALESCE(OLD.tarjetas_amarillas, 0),
    tarjetas_rojas        = estadisticas_acumuladas_jugador.tarjetas_rojas
                            + EXCLUDED.tarjetas_rojas
                            - COALESCE(OLD.tarjetas_rojas, 0),
    ultimo_torneo_nombre  = EXCLUDED.ultimo_torneo_nombre,
    updated_at            = now();

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_acumular_estadisticas
  AFTER INSERT OR UPDATE ON public.participaciones_partido
  FOR EACH ROW EXECUTE FUNCTION acumular_estadisticas_jugador();

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- Patrones idénticos al esquema de básquetbol
-- ============================================================

-- Habilitar RLS en todas las tablas
ALTER TABLE public.organizaciones             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipos                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jugadores                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entrenadores               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.torneos                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.torneo_equipos             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jugador_categorias         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partidos                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acciones                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alineaciones_set           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participaciones_partido    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estadisticas_torneo_jugador       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estadisticas_acumuladas_jugador   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jueces                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oficiales_mesa             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.llegadas_jueces            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sanciones                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.informes_arbitrales        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grupo_categorias           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grupo_categoria_torneos    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documentos                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asignaciones_planillero    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log                  ENABLE ROW LEVEL SECURITY;

-- ── organizaciones ──────────────────────────────────────────
CREATE POLICY org_select_anon ON public.organizaciones
  FOR SELECT TO anon USING (true);

CREATE POLICY org_select_authenticated ON public.organizaciones
  FOR SELECT TO authenticated USING (true);

CREATE POLICY org_insert_superadmin ON public.organizaciones
  FOR INSERT TO authenticated WITH CHECK (is_superadmin());

CREATE POLICY org_update_superadmin_or_own_admin ON public.organizaciones
  FOR UPDATE TO authenticated
  USING (is_superadmin() OR (id = get_user_org_id() AND get_user_role() = 'admin'));

CREATE POLICY org_delete_superadmin ON public.organizaciones
  FOR DELETE TO authenticated USING (is_superadmin());

-- ── usuarios ────────────────────────────────────────────────
CREATE POLICY usuarios_select_own_or_same_org ON public.usuarios
  FOR SELECT TO authenticated
  USING (auth_id = auth.uid() OR organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY usuarios_insert_org ON public.usuarios
  FOR INSERT TO authenticated
  WITH CHECK (
    (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin']))
    OR is_superadmin()
  );

CREATE POLICY usuarios_update_own_or_admin ON public.usuarios
  FOR UPDATE TO authenticated
  USING (
    auth_id = auth.uid()
    OR (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin']))
    OR is_superadmin()
  );

CREATE POLICY usuarios_delete_superadmin ON public.usuarios
  FOR DELETE TO authenticated USING (is_superadmin());

-- ── categorias ───────────────────────────────────────────────
CREATE POLICY categorias_anon_select ON public.categorias
  FOR SELECT USING (true);

CREATE POLICY categorias_auth_insert ON public.categorias
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY categorias_auth_update ON public.categorias
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY categorias_auth_delete ON public.categorias
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── equipos ─────────────────────────────────────────────────
CREATE POLICY equipos_select_anon ON public.equipos
  FOR SELECT TO anon USING (true);

CREATE POLICY equipos_select_authenticated ON public.equipos
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY equipos_insert_org ON public.equipos
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY equipos_update_org ON public.equipos
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY equipos_delete_org ON public.equipos
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── jugadores ────────────────────────────────────────────────
CREATE POLICY jugadores_select_anon ON public.jugadores
  FOR SELECT TO anon USING (true);

CREATE POLICY jugadores_select_authenticated ON public.jugadores
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY jugadores_insert_org ON public.jugadores
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY jugadores_update_org ON public.jugadores
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY jugadores_delete_org ON public.jugadores
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── entrenadores ─────────────────────────────────────────────
CREATE POLICY entrenadores_select_anon ON public.entrenadores
  FOR SELECT TO anon USING (true);

CREATE POLICY entrenadores_select_authenticated ON public.entrenadores
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY entrenadores_insert_org ON public.entrenadores
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY entrenadores_update_org ON public.entrenadores
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY entrenadores_delete_org ON public.entrenadores
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── torneos ──────────────────────────────────────────────────
CREATE POLICY torneos_select_anon ON public.torneos
  FOR SELECT TO anon USING (true);

CREATE POLICY torneos_select_authenticated ON public.torneos
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY torneos_insert_org ON public.torneos
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY torneos_update_org ON public.torneos
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY torneos_delete_org ON public.torneos
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── torneo_equipos ───────────────────────────────────────────
CREATE POLICY torneo_equipos_select_anon ON public.torneo_equipos
  FOR SELECT USING (true);

CREATE POLICY torneo_equipos_auth_write ON public.torneo_equipos
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── jugador_categorias ───────────────────────────────────────
CREATE POLICY jugador_categorias_select_anon ON public.jugador_categorias
  FOR SELECT USING (true);

CREATE POLICY jugador_categorias_insert_authenticated ON public.jugador_categorias
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY jugador_categorias_select_authenticated ON public.jugador_categorias
  FOR SELECT TO authenticated USING (true);

CREATE POLICY jugador_categorias_delete_authenticated ON public.jugador_categorias
  FOR DELETE TO authenticated USING (true);

-- ── partidos ─────────────────────────────────────────────────
CREATE POLICY partidos_select_anon ON public.partidos
  FOR SELECT TO anon USING (true);

CREATE POLICY partidos_select_authenticated ON public.partidos
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY partidos_insert_org ON public.partidos
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY partidos_update_org ON public.partidos
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY partidos_delete_org ON public.partidos
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── acciones ─────────────────────────────────────────────────
CREATE POLICY acciones_select_anon ON public.acciones
  FOR SELECT TO anon USING (true);

CREATE POLICY acciones_select_authenticated ON public.acciones
  FOR SELECT TO authenticated USING (true);

CREATE POLICY acciones_insert_authenticated ON public.acciones
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY acciones_update_authenticated ON public.acciones
  FOR UPDATE TO authenticated USING (true);

-- ── alineaciones_set ─────────────────────────────────────────
CREATE POLICY alineaciones_set_select_anon ON public.alineaciones_set
  FOR SELECT USING (true);

CREATE POLICY alineaciones_set_auth_write ON public.alineaciones_set
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── participaciones_partido ──────────────────────────────────
CREATE POLICY participaciones_select_anon ON public.participaciones_partido
  FOR SELECT TO anon USING (true);

CREATE POLICY participaciones_select_authenticated ON public.participaciones_partido
  FOR SELECT TO authenticated USING (true);

CREATE POLICY participaciones_insert_authenticated ON public.participaciones_partido
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY participaciones_update_authenticated ON public.participaciones_partido
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- ── estadisticas_torneo_jugador ──────────────────────────────
CREATE POLICY estadisticas_torneo_jugador_select_anon ON public.estadisticas_torneo_jugador
  FOR SELECT TO anon USING (true);

CREATE POLICY estadisticas_torneo_jugador_select_auth ON public.estadisticas_torneo_jugador
  FOR SELECT TO authenticated USING (true);

CREATE POLICY estadisticas_torneo_jugador_insert_auth ON public.estadisticas_torneo_jugador
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY estadisticas_torneo_jugador_update_auth ON public.estadisticas_torneo_jugador
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- ── estadisticas_acumuladas_jugador ──────────────────────────
CREATE POLICY estadisticas_acumuladas_jugador_select_anon ON public.estadisticas_acumuladas_jugador
  FOR SELECT TO anon USING (true);

CREATE POLICY estadisticas_acumuladas_jugador_select_auth ON public.estadisticas_acumuladas_jugador
  FOR SELECT TO authenticated USING (true);

CREATE POLICY estadisticas_acumuladas_jugador_insert_auth ON public.estadisticas_acumuladas_jugador
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY estadisticas_acumuladas_jugador_update_auth ON public.estadisticas_acumuladas_jugador
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- ── jueces ───────────────────────────────────────────────────
CREATE POLICY jueces_visibles_para_todos ON public.jueces
  FOR SELECT USING (true);

CREATE POLICY jueces_insert_org ON public.jueces
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY jueces_update_org ON public.jueces
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY jueces_delete_org ON public.jueces
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── oficiales_mesa ───────────────────────────────────────────
CREATE POLICY oficiales_visibles_para_todos ON public.oficiales_mesa
  FOR SELECT USING (true);

CREATE POLICY oficiales_mesa_insert_org ON public.oficiales_mesa
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY oficiales_mesa_update_org ON public.oficiales_mesa
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY oficiales_mesa_delete_org ON public.oficiales_mesa
  FOR DELETE TO authenticated
  USING ((organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin'])) OR is_superadmin());

-- ── llegadas_jueces ──────────────────────────────────────────
CREATE POLICY llegadas_jueces_select ON public.llegadas_jueces
  FOR SELECT USING (true);

CREATE POLICY llegadas_jueces_insert ON public.llegadas_jueces
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY llegadas_jueces_update ON public.llegadas_jueces
  FOR UPDATE TO authenticated USING (true);

CREATE POLICY llegadas_jueces_delete ON public.llegadas_jueces
  FOR DELETE TO authenticated USING (true);

-- ── sanciones ────────────────────────────────────────────────
CREATE POLICY sanciones_anon_select ON public.sanciones
  FOR SELECT TO anon USING (true);

CREATE POLICY sanciones_auth_select ON public.sanciones
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY sanciones_auth_insert ON public.sanciones
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin']));

CREATE POLICY sanciones_auth_update ON public.sanciones
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin','club']));

CREATE POLICY sanciones_auth_delete ON public.sanciones
  FOR DELETE TO authenticated
  USING (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin']));

-- ── informes_arbitrales ──────────────────────────────────────
CREATE POLICY informes_anon_select ON public.informes_arbitrales
  FOR SELECT TO anon USING (true);

CREATE POLICY informes_auth_select ON public.informes_arbitrales
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY informes_auth_insert ON public.informes_arbitrales
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin']));

CREATE POLICY informes_auth_update ON public.informes_arbitrales
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin','club']));

CREATE POLICY informes_auth_delete ON public.informes_arbitrales
  FOR DELETE TO authenticated
  USING (organizacion_id = get_user_org_id() AND get_user_role() = ANY(ARRAY['admin','superadmin']));

-- ── grupo_categorias ─────────────────────────────────────────
CREATE POLICY grupo_categorias_anon_select ON public.grupo_categorias
  FOR SELECT TO anon USING (true);

CREATE POLICY grupo_categorias_auth_select ON public.grupo_categorias
  FOR SELECT TO authenticated
  USING (organizacion_id = get_user_org_id() OR is_superadmin());

CREATE POLICY grupo_categorias_auth_insert ON public.grupo_categorias
  FOR INSERT TO authenticated
  WITH CHECK (organizacion_id = get_user_org_id());

CREATE POLICY grupo_categorias_auth_update ON public.grupo_categorias
  FOR UPDATE TO authenticated
  USING (organizacion_id = get_user_org_id());

CREATE POLICY grupo_categorias_auth_delete ON public.grupo_categorias
  FOR DELETE TO authenticated
  USING (organizacion_id = get_user_org_id());

-- ── grupo_categoria_torneos ──────────────────────────────────
CREATE POLICY grupo_cat_torneos_anon_select ON public.grupo_categoria_torneos
  FOR SELECT TO anon USING (true);

CREATE POLICY grupo_cat_torneos_auth_write ON public.grupo_categoria_torneos
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── documentos ───────────────────────────────────────────────
CREATE POLICY documentos_select_auth ON public.documentos
  FOR SELECT TO authenticated USING (true);

CREATE POLICY documentos_insert_auth ON public.documentos
  FOR INSERT TO authenticated
  WITH CHECK (
    organizacion_id = get_user_org_id()
    OR get_user_role() = ANY(ARRAY['admin','superadmin'])
    OR is_superadmin()
  );

CREATE POLICY documentos_update_auth ON public.documentos
  FOR UPDATE TO authenticated
  USING (
    organizacion_id = get_user_org_id()
    OR get_user_role() = ANY(ARRAY['admin','superadmin'])
    OR is_superadmin()
  );

CREATE POLICY documentos_delete_admin ON public.documentos
  FOR DELETE TO authenticated
  USING (get_user_role() = ANY(ARRAY['admin','superadmin']) OR is_superadmin());

-- ── asignaciones_planillero ──────────────────────────────────
CREATE POLICY asignaciones_auth_all ON public.asignaciones_planillero
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── audit_log ────────────────────────────────────────────────
CREATE POLICY audit_log_select_admin ON public.audit_log
  FOR SELECT TO authenticated
  USING (get_user_role() = ANY(ARRAY['admin','superadmin']) OR is_superadmin());

-- ============================================================
-- STORAGE POLICIES (Supabase Storage buckets)
-- Buckets: fotos, certificados, logos
-- ============================================================

-- fotos
CREATE POLICY fotos_public_read ON storage.objects
  FOR SELECT USING (bucket_id = 'fotos');

CREATE POLICY fotos_auth_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'fotos' AND auth.role() = 'authenticated');

CREATE POLICY fotos_auth_update ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'fotos' AND auth.role() = 'authenticated');

CREATE POLICY fotos_auth_delete ON storage.objects
  FOR DELETE
  USING (bucket_id = 'fotos' AND auth.role() = 'authenticated');

-- certificados
CREATE POLICY certs_auth_read ON storage.objects
  FOR SELECT
  USING (bucket_id = 'certificados' AND auth.role() = 'authenticated');

CREATE POLICY certs_auth_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'certificados' AND auth.role() = 'authenticated');

CREATE POLICY certs_auth_update ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'certificados' AND auth.role() = 'authenticated');

CREATE POLICY certs_auth_delete ON storage.objects
  FOR DELETE
  USING (bucket_id = 'certificados' AND auth.role() = 'authenticated');

CREATE POLICY anon_upload_certificados ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = 'certificados');

-- logos
CREATE POLICY logos_public_read ON storage.objects
  FOR SELECT USING (bucket_id = 'logos');

CREATE POLICY logos_auth_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'logos' AND auth.role() = 'authenticated');

CREATE POLICY logos_auth_update ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'logos' AND auth.role() = 'authenticated');

CREATE POLICY logos_auth_delete ON storage.objects
  FOR DELETE
  USING (bucket_id = 'logos' AND auth.role() = 'authenticated');

CREATE POLICY anon_upload_fotos ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = 'fotos');

-- ============================================================
-- GRANT PERMISSIONS
-- ============================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

-- ============================================================
-- FIN DEL SCHEMA BuzzerLive Vóley
-- ============================================================
