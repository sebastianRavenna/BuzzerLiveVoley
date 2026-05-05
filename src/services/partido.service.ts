/**
 * partido.service.ts — Servicio de partidos para BuzzerLive Vóley
 *
 * Adaptado desde BuzzerLive Básquetbol para el modelo de datos de vóley.
 * Sin reloj corriendo — solo registro de hora inicio/fin de set.
 */

import { logger } from '../utils/logger';
import { callRpcDirect, restDirect, supabase } from './supabase';
import type {
  Partido,
  Equipo,
  Jugador,
  TipoAccion,
  JugadorEnPartido,
  AlineacionSet,
} from '../types';

// ── Helpers internos ──

function getClienteId(): string {
  let clienteId = localStorage.getItem('buzzervoley_cliente_id');
  if (!clienteId) {
    clienteId = `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    localStorage.setItem('buzzervoley_cliente_id', clienteId);
  }
  return clienteId;
}

// ── Carga del partido ──

export async function getPartidoCompleto(partidoId: string) {
  if (!partidoId || typeof partidoId !== 'string') {
    throw new Error('partidoId es requerido y debe ser un string válido');
  }

  logger.debug('📥 getPartidoCompleto() vóley - Partido ID:', partidoId);

  const { data: partido, error: errorPartido } = await restDirect<Partido>('partidos', {
    method: 'GET',
    select: '*',
    filters: { id: partidoId },
    single: true,
  });

  if (errorPartido) {
    logger.error('Error obteniendo partido:', errorPartido);
    throw errorPartido;
  }
  if (!partido) throw new Error('Partido no encontrado');

  // Queries paralelas
  const results = await Promise.all([
    restDirect<Equipo>('equipos', { method: 'GET', select: '*', filters: { id: partido.equipo_local_id }, single: true }),
    restDirect<Equipo>('equipos', { method: 'GET', select: '*', filters: { id: partido.equipo_visitante_id }, single: true }),
    restDirect<Jugador[]>('jugadores', { method: 'GET', select: '*', filters: { equipo_id: partido.equipo_local_id, activo: true }, order: { column: 'numero_camiseta', ascending: true } }),
    restDirect<Jugador[]>('jugadores', { method: 'GET', select: '*', filters: { equipo_id: partido.equipo_visitante_id, activo: true }, order: { column: 'numero_camiseta', ascending: true } }),
    restDirect<any[]>('participaciones_partido', { method: 'GET', select: '*', filters: { partido_id: partidoId } }),
    // Sanciones en el partido (para estado de tarjetas)
    restDirect<any[]>('acciones', {
      method: 'GET',
      select: 'jugador_id,tipo,tipo_sancion,sancionado_id,sancionado_tipo,numero_set',
      filters: { partido_id: partidoId, anulada: false },
      rawFilters: ["tipo=eq.SANCION"],
    }),
  ]);

  const [
    { data: equipoLocal },
    { data: equipoVisitante },
    { data: jugadoresLocal },
    { data: jugadoresVisitante },
    { data: participaciones },
    { data: accionesSanciones },
  ] = results;

  // Mapear jugadores con estado de sanciones
  const mapJugadorConStats = (jugador: Jugador): JugadorEnPartido => {
    const participacion = participaciones?.find(p => p.jugador_id === jugador.id);

    const sancionesJugador = accionesSanciones?.filter(
      (a: any) => a.sancionado_id === jugador.id && a.sancionado_tipo === 'jugador'
    ) || [];

    const tarjetas_amarillas = sancionesJugador.filter((a: any) => a.tipo_sancion === 'AMARILLA').length;
    const tarjetas_rojas = sancionesJugador.filter((a: any) => a.tipo_sancion === 'ROJA').length;
    const expulsado_set = sancionesJugador.some((a: any) => a.tipo_sancion === 'AMARILLA_ROJA');
    const descalificado = sancionesJugador.some((a: any) => a.tipo_sancion === 'ROJA_ROJA');

    return {
      ...jugador,
      tarjetas_amarillas,
      tarjetas_rojas,
      expulsado_set,
      descalificado,
      participo: participacion?.participo || false,
      en_cancha: false,
      es_titular_set_actual: participacion?.es_titular || false,
      es_libero_activo: participacion?.es_libero || false,
      posicion_actual: null,
      aces: participacion?.aces || 0,
      errores_saque: participacion?.errores_saque || 0,
      // Stats avanzadas
      ataques: participacion?.ataques || 0,
      ataques_positivos: participacion?.ataques_positivos || 0,
      errores_ataque: participacion?.errores_ataque || 0,
      bloqueos: participacion?.bloqueos || 0,
      errores_bloqueo: participacion?.errores_bloqueo || 0,
      recepciones: participacion?.recepciones || 0,
      recepciones_excelente: participacion?.recepciones_excelente || 0,
      recepciones_positivas: participacion?.recepciones_positivas || 0,
      recepciones_error: participacion?.recepciones_error || 0,
      defensas: participacion?.defensas || 0,
      colocaciones: participacion?.colocaciones || 0,
    };
  };

  return {
    partido: partido as Partido,
    equipoLocal: equipoLocal as Equipo,
    equipoVisitante: equipoVisitante as Equipo,
    jugadoresLocal: (jugadoresLocal || []).map(mapJugadorConStats),
    jugadoresVisitante: (jugadoresVisitante || []).map(mapJugadorConStats),
  };
}

// ── Iniciar partido ──

export async function iniciarPartido(partidoId: string) {
  const { data, error } = await callRpcDirect('iniciar_partido', {
    p_partido_id: partidoId,
  });

  if (error) throw error;

  // Crear participaciones para todos los jugadores
  const partido = await getPartidoCompleto(partidoId);

  const participaciones = [
    ...partido.jugadoresLocal.map((j: Jugador) => ({
      partido_id: partidoId,
      jugador_id: j.id,
      equipo_id: partido.equipoLocal.id,
    })),
    ...partido.jugadoresVisitante.map((j: Jugador) => ({
      partido_id: partidoId,
      jugador_id: j.id,
      equipo_id: partido.equipoVisitante.id,
    })),
  ];

  await restDirect('participaciones_partido', {
    method: 'POST',
    body: participaciones,
    upsert: true,
    onConflict: 'partido_id,jugador_id',
  });

  return data;
}

// ── Registrar acción de vóley (via RPC) ──

export interface RegistrarAccionVoleyParams {
  partidoId: string;
  equipoId: string;
  jugadorId: string | null;
  tipo: TipoAccion;
  numeroSet: number;
  puntosLocal?: number | null;
  puntosVisitante?: number | null;
  setsLocal?: number | null;
  setsVisitante?: number | null;
  jugadorEntraId?: string | null;
  jugadorSaleId?: string | null;
  jugadorLiberoParId?: string | null;
  posicionesNuevas?: string | null;
  tipoSancion?: string | null;
  sancionadoTipo?: string | null;
  sancionadoId?: string | null;
  horaSet?: string | null;
  equipoSacaId?: string | null;
  tipoWo?: string | null;
  motivoWo?: string | null;
  puntoTecnico?: 8 | 16 | null;
}

export async function registrarAccionVoley(params: RegistrarAccionVoleyParams): Promise<string | null> {
  const { data, error } = await callRpcDirect('registrar_accion_voley', {
    p_partido_id: params.partidoId,
    p_equipo_id: params.equipoId,
    p_jugador_id: params.jugadorId ?? null,
    p_tipo: params.tipo,
    p_numero_set: params.numeroSet,
    p_timestamp_local: new Date().toISOString(),
    p_cliente_id: getClienteId(),
    p_puntos_local: params.puntosLocal ?? null,
    p_puntos_visitante: params.puntosVisitante ?? null,
    p_sets_local: params.setsLocal ?? null,
    p_sets_visitante: params.setsVisitante ?? null,
    p_jugador_entra_id: params.jugadorEntraId ?? null,
    p_jugador_sale_id: params.jugadorSaleId ?? null,
    p_jugador_libero_par_id: params.jugadorLiberoParId ?? null,
    p_posiciones_nuevas: params.posicionesNuevas ?? null,
    p_tipo_sancion: params.tipoSancion ?? null,
    p_sancionado_tipo: params.sancionadoTipo ?? null,
    p_sancionado_id: params.sancionadoId ?? null,
    p_hora_set: params.horaSet ?? null,
    p_equipo_saca_id: params.equipoSacaId ?? null,
    p_tipo_wo: params.tipoWo ?? null,
    p_motivo_wo: params.motivoWo ?? null,
    p_punto_tecnico: params.puntoTecnico ?? null,
  });

  if (error) throw error;

  const id = typeof data === 'string' ? data : (data as any)?.id ?? null;
  return id;
}

// ── Registrar acción de sistema (INICIO_SET / FIN_SET) ──

export async function registrarAccionSistema(
  partidoId: string,
  equipoId: string,
  tipo: TipoAccion,
  numeroSet: number,
  puntosLocal?: number,
  puntosVisitante?: number,
  setsLocal?: number,
  setsVisitante?: number,
  timestampOverride?: string,
): Promise<void> {
  const { error } = await callRpcDirect('registrar_accion_voley', {
    p_partido_id: partidoId,
    p_equipo_id: equipoId,
    p_jugador_id: null,
    p_tipo: tipo,
    p_numero_set: numeroSet,
    p_timestamp_local: timestampOverride ?? new Date().toISOString(),
    p_cliente_id: getClienteId(),
    p_puntos_local: puntosLocal ?? null,
    p_puntos_visitante: puntosVisitante ?? null,
    p_sets_local: setsLocal ?? null,
    p_sets_visitante: setsVisitante ?? null,
    p_jugador_entra_id: null,
    p_jugador_sale_id: null,
    p_jugador_libero_par_id: null,
    p_posiciones_nuevas: null,
    p_tipo_sancion: null,
    p_sancionado_tipo: null,
    p_sancionado_id: null,
    p_hora_set: null,
    p_equipo_saca_id: null,
    p_tipo_wo: null,
    p_motivo_wo: null,
    p_punto_tecnico: null,
  });

  if (error) throw error;
}

// ── Anular acción ──

export async function anularAccionPorId(accionId: string, _partidoId: string): Promise<void> {
  const { error } = await restDirect('acciones', {
    method: 'PATCH',
    filters: { id: accionId },
    body: { anulada: true },
  });

  if (error) throw error;
}

// ── Actualizar set actual en partidos ──

export async function actualizarSetActual(partidoId: string, nuevoSet: number): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: {
      set_actual: nuevoSet,
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// ── Guardar alineación de un set ──

export async function guardarAlineacionSet(alineacion: AlineacionSet): Promise<void> {
  const { error } = await restDirect('alineaciones_set', {
    method: 'POST',
    body: alineacion,
    upsert: true,
    onConflict: 'partido_id,equipo_id,numero_set',
  });

  if (error) throw error;
}

// ── Finalizar partido ──

export async function finalizarPartido(partidoId: string): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: {
      estado: 'FINALIZADO',
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;

  // Post-finalización: verificar copa bracket
  try {
    const { data: partido } = await restDirect<any>('partidos', {
      method: 'GET',
      filters: { id: partidoId },
      single: true,
    });

    const tieneProtesta = !!partido?.bajo_protesta?.trim();

    if (tieneProtesta) {
      await restDirect('partidos', {
        method: 'PATCH',
        filters: { id: partidoId },
        body: { resultado_en_revision: true, updated_at: new Date().toISOString() },
      });
      logger.debug('[finalizarPartido] Resultado en revisión por protesta');
    } else if (partido?.serie_id) {
      const { verificarYCancelarSerie, getEstadoSerie, avanzarGanadorEnBracket } = await import('./torneo.service');
      const resultado = await verificarYCancelarSerie(partido.serie_id);
      if (resultado.cancelados > 0) {
        logger.debug(`Serie decidida: ${resultado.cancelados} partidos cancelados`);
      }
      if (partido.torneo_id && partido.fase_copa) {
        const estadoSerie = await getEstadoSerie(partido.serie_id);
        if (estadoSerie?.ganadorId) {
          await avanzarGanadorEnBracket(partido.torneo_id, partidoId, estadoSerie.ganadorId);
        }
      }
    } else if (partido?.fase_copa && partido?.torneo_id) {
      // Partido único de copa — ganador por sets
      const ganadorId = partido.sets_local > partido.sets_visitante
        ? partido.equipo_local_id
        : partido.sets_visitante > partido.sets_local
          ? partido.equipo_visitante_id
          : null;
      if (ganadorId) {
        const { avanzarGanadorEnBracket } = await import('./torneo.service');
        await avanzarGanadorEnBracket(partido.torneo_id, partidoId, ganadorId);
      }
    }
  } catch (err) {
    logger.warn('[finalizarPartido] Error en post-finalización (best-effort):', err);
  }
}

// ── Suspender partido ──

export async function suspenderPartido(
  partidoId: string,
  observaciones: string,
): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: {
      estado: 'SUSPENDIDO',
      observaciones,
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// ── Reanudar partido ──

export async function reanudarPartido(partidoId: string): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: {
      estado: 'EN_CURSO',
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// ── Actualizar cuerpo arbitral ──

export async function actualizarCuerpoArbitral(
  partidoId: string,
  datos: {
    arbitro_principal?: string;
    arbitro_principal_matricula?: string;
    arbitro_2?: string;
    arbitro_2_matricula?: string;
    scorer_nombre?: string;
    asistente_scorer_nombre?: string;
    juez_linea_1?: string;
    juez_linea_2?: string;
    juez_linea_3?: string;
    juez_linea_4?: string;
    delegado_mesa?: string;
    delegado_mesa_club?: string;
  },
): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: {
      ...datos,
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// ── Persistir estadísticas finales en participaciones_partido ──
// Se llama al finalizar el partido — single source of truth son las acciones.

export async function persistirEstadisticasFinales(
  partidoId: string,
  _equipoLocalId: string,
  _equipoVisitanteId: string,
  playerStats: Record<string, any>,
): Promise<void> {
  const updates = Object.entries(playerStats)
    .filter(([, ps]) => ps.participo)
    .map(([jugadorId, ps]) => ({
      partido_id: partidoId,
      jugador_id: jugadorId,
      participo: ps.participo,
      es_titular: ps.es_titular_set_actual,
      es_libero: ps.es_libero_activo,
      tarjetas_amarillas: ps.tarjetas_amarillas,
      tarjetas_rojas: ps.tarjetas_rojas,
      descalificado: ps.descalificado,
      aces: ps.aces,
      errores_saque: ps.errores_saque,
      ataques: ps.ataques ?? 0,
      ataques_positivos: ps.ataques_positivos ?? 0,
      errores_ataque: ps.errores_ataque ?? 0,
      bloqueos: ps.bloqueos ?? 0,
      errores_bloqueo: ps.errores_bloqueo ?? 0,
      recepciones: ps.recepciones ?? 0,
      recepciones_excelente: ps.recepciones_excelente ?? 0,
      recepciones_positivas: ps.recepciones_positivas ?? 0,
      recepciones_error: ps.recepciones_error ?? 0,
      defensas: ps.defensas ?? 0,
      colocaciones: ps.colocaciones ?? 0,
      updated_at: new Date().toISOString(),
    }));

  if (updates.length === 0) return;

  const { error } = await restDirect('participaciones_partido', {
    method: 'POST',
    body: updates,
    upsert: true,
    onConflict: 'partido_id,jugador_id',
  });

  if (error) {
    logger.warn('[persistirEstadisticasFinales] Error (best-effort):', error);
  }
}

// ── Obtener sustituciones de un partido ──

export interface SustitucionRecord {
  id: string;
  equipo_id: string;
  jugador_entra_id: string | null;
  jugador_sale_id: string | null;
  numero_set: number;
  timestamp_local: string;
  anulada: boolean;
  puntos_local: number | null;
  puntos_visitante: number | null;
}

export async function getSustituciones(partidoId: string): Promise<SustitucionRecord[]> {
  const { data, error } = await restDirect<SustitucionRecord[]>('acciones', {
    method: 'GET',
    select: 'id,equipo_id,jugador_entra_id,jugador_sale_id,numero_set,timestamp_local,anulada,puntos_local,puntos_visitante',
    filters: { partido_id: partidoId, anulada: false },
    rawFilters: ['tipo=eq.SUSTITUCION'],
    order: { column: 'timestamp_local', ascending: true },
  });

  if (error) throw error;
  return data || [];
}

// ── Registrar sustitución ──

// ── Validar clave de planilla ──

export async function validarClavePlanilla(
  partidoId: string,
  clave: string,
): Promise<boolean> {
  try {
    const { data, error } = await restDirect<{ clave_planilla: string }>('partidos', {
      method: 'GET',
      select: 'clave_planilla',
      filters: { id: partidoId },
      single: true,
    });
    if (error || !data) return false;
    return data.clave_planilla === clave;
  } catch {
    return false;
  }
}

export async function registrarSustitucion(
  partidoId: string,
  equipoId: string,
  jugadorEntraId: string,
  jugadorSaleId: string,
  numeroSet: number,
  puntosLocal: number,
  puntosVisitante: number,
): Promise<string | null> {
  return registrarAccionVoley({
    partidoId,
    equipoId,
    jugadorId: null,
    tipo: 'SUSTITUCION',
    numeroSet,
    puntosLocal,
    puntosVisitante,
    jugadorEntraId,
    jugadorSaleId,
  });
}

// ── Regenerar clave de planilla ──

export async function regenerarClavePlanilla(partidoId: string): Promise<string> {
  const nuevaClave = Math.floor(100000 + Math.random() * 900000).toString();
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: { clave_planilla: nuevaClave, updated_at: new Date().toISOString() },
  });
  if (error) throw error;
  return nuevaClave;
}

// ── Marcar equipo como no presentado (WO pre-partido) ──

export async function marcarNoPresentado(
  partidoId: string,
  equipoId: string,
  _scoreWalkover?: any,
): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: {
      estado: 'FINALIZADO',
      resultado_tipo: 'WO',
      equipo_wo_id: equipoId,
      updated_at: new Date().toISOString(),
    },
  });
  if (error) throw error;
}

// ── Suscripción a cambios en tiempo real ──

export function suscribirseAPartido(
  partidoId: string,
  onCambio: (cambios: Partial<Partido>) => void,
): () => void {
  const channel = supabase
    .channel(`partido-${partidoId}`)
    .on(
      'postgres_changes' as any,
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'partidos',
        filter: `id=eq.${partidoId}`,
      },
      (payload: any) => {
        if (payload.new) onCambio(payload.new as Partial<Partido>);
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Contar partidos en revisión (admin) ──

export async function contarPartidosEnRevision(orgId: string): Promise<number> {
  try {
    const { data, error } = await restDirect<{ id: string }>('partidos', {
      method: 'GET',
      select: 'id',
      filters: { organizacion_id: orgId, resultado_en_revision: 'true' },
    });
    if (error) return 0;
    return Array.isArray(data) ? data.length : 0;
  } catch {
    return 0;
  }
}

// ── Confirmar resultado en revisión ──

export async function confirmarResultadoEnRevision(partidoId: string): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: { estado: 'FINALIZADO', updated_at: new Date().toISOString() },
  });
  if (error) throw error;
}

// ── Modificar resultado en revisión ──

export async function modificarResultadoEnRevision(
  partidoId: string,
  setsLocal: number,
  setsVisitante: number,
): Promise<void> {
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: partidoId },
    body: {
      sets_local: setsLocal,
      sets_visitante: setsVisitante,
      estado: 'FINALIZADO',
      updated_at: new Date().toISOString(),
    },
  });
  if (error) throw error;
}
