-- ============================================================
-- FUNCIÓN: registrar_accion_voley
-- RPC principal para registrar cualquier acción de vóley.
-- Inserta en `acciones` y actualiza el estado en `partidos`.
-- Retorna el UUID de la acción creada.
-- ============================================================

CREATE OR REPLACE FUNCTION public.registrar_accion_voley(
  p_partido_id            UUID,
  p_equipo_id             UUID,
  p_jugador_id            UUID            DEFAULT NULL,
  p_tipo                  tipo_accion     DEFAULT 'PUNTO',
  p_numero_set            INT             DEFAULT 1,
  p_timestamp_local       TIMESTAMPTZ     DEFAULT now(),
  p_cliente_id            VARCHAR(50)     DEFAULT NULL,
  p_puntos_local          INTEGER         DEFAULT NULL,
  p_puntos_visitante      INTEGER         DEFAULT NULL,
  p_sets_local            INTEGER         DEFAULT NULL,
  p_sets_visitante        INTEGER         DEFAULT NULL,
  p_jugador_entra_id      UUID            DEFAULT NULL,
  p_jugador_sale_id       UUID            DEFAULT NULL,
  p_jugador_libero_par_id UUID            DEFAULT NULL,
  p_posiciones_nuevas     TEXT            DEFAULT NULL,
  p_tipo_sancion          TEXT            DEFAULT NULL,
  p_sancionado_tipo       TEXT            DEFAULT NULL,
  p_sancionado_id         UUID            DEFAULT NULL,
  p_hora_set              VARCHAR(5)      DEFAULT NULL,
  p_equipo_saca_id        UUID            DEFAULT NULL,
  p_tipo_wo               TEXT            DEFAULT NULL,
  p_motivo_wo             TEXT            DEFAULT NULL,
  p_punto_tecnico         SMALLINT        DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_accion_id   UUID;
  v_org_id      UUID;
  v_eq_local    UUID;
  v_eq_visitante UUID;
  v_estado_actual estado_partido;
  v_set_actual  INT;
BEGIN

  -- ── Obtener datos del partido ──────────────────────────────
  SELECT organizacion_id, equipo_local_id, equipo_visitante_id, estado, set_actual
    INTO v_org_id, v_eq_local, v_eq_visitante, v_estado_actual, v_set_actual
    FROM public.partidos
   WHERE id = p_partido_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partido % no encontrado', p_partido_id;
  END IF;

  -- ── Insertar la acción ────────────────────────────────────
  INSERT INTO public.acciones (
    organizacion_id,
    partido_id,
    equipo_id,
    jugador_id,
    tipo,
    numero_set,
    timestamp_local,
    cliente_id,
    puntos_local,
    puntos_visitante,
    sets_local,
    sets_visitante,
    jugador_entra_id,
    jugador_sale_id,
    jugador_libero_par_id,
    posiciones_nuevas,
    tipo_sancion,
    sancionado_tipo,
    sancionado_id,
    hora_set,
    equipo_saca_id,
    tipo_wo,
    motivo_wo,
    punto_tecnico
  ) VALUES (
    v_org_id,
    p_partido_id,
    p_equipo_id,
    p_jugador_id,
    p_tipo,
    p_numero_set,
    p_timestamp_local,
    p_cliente_id,
    p_puntos_local,
    p_puntos_visitante,
    p_sets_local,
    p_sets_visitante,
    p_jugador_entra_id,
    p_jugador_sale_id,
    p_jugador_libero_par_id,
    p_posiciones_nuevas,
    p_tipo_sancion,
    p_sancionado_tipo,
    p_sancionado_id,
    p_hora_set,
    p_equipo_saca_id,
    p_tipo_wo,
    p_motivo_wo,
    p_punto_tecnico
  )
  RETURNING id INTO v_accion_id;

  -- ── Actualizar estado del partido según tipo de acción ────

  IF p_tipo = 'INICIO_SET' THEN
    -- Primer set: pasar a EN_CURSO
    UPDATE public.partidos
       SET estado     = CASE WHEN v_estado_actual = 'PROGRAMADO'
                             THEN 'EN_CURSO'::estado_partido
                             ELSE v_estado_actual END,
           set_actual = GREATEST(v_set_actual, COALESCE(p_numero_set, 1)),
           updated_at = now()
     WHERE id = p_partido_id;

  ELSIF p_tipo = 'FIN_SET' THEN
    -- Actualizar marcador de sets y avanzar al siguiente
    UPDATE public.partidos
       SET sets_local     = COALESCE(p_sets_local,     sets_local),
           sets_visitante = COALESCE(p_sets_visitante, sets_visitante),
           set_actual     = COALESCE(p_numero_set, set_actual) + 1,
           puntos_por_set = CASE
                              WHEN p_puntos_local IS NOT NULL
                               AND p_puntos_visitante IS NOT NULL
                              THEN puntos_por_set
                                || jsonb_build_object(
                                     'local',      p_puntos_local,
                                     'visitante',  p_puntos_visitante
                                   )
                              ELSE puntos_por_set
                            END,
           updated_at = now()
     WHERE id = p_partido_id;

  ELSIF p_tipo = 'WO' THEN
    -- Actualizar marcador y finalizar partido
    UPDATE public.partidos
       SET sets_local     = COALESCE(p_sets_local,     sets_local),
           sets_visitante = COALESCE(p_sets_visitante, sets_visitante),
           estado         = 'FINALIZADO'::estado_partido,
           walkover       = CASE
                              WHEN p_equipo_id = v_eq_local       THEN 'visitante'
                              WHEN p_equipo_id = v_eq_visitante   THEN 'local'
                              ELSE NULL
                            END,
           updated_at = now()
     WHERE id = p_partido_id;

  END IF;

  RETURN v_accion_id;

END;
$$;

-- Dar acceso a usuarios autenticados
GRANT EXECUTE ON FUNCTION public.registrar_accion_voley TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_accion_voley TO anon;
