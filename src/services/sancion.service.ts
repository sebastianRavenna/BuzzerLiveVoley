// ============================================
// BuzzerLive - Sanciones Disciplinarias Service
// ============================================

import { restDirect } from './supabase';
import { logger } from '../utils/logger';
import type { Sancion, SancionConDatos, EstadoSancion } from '../types';

// ============================================
// Queries
// ============================================

const SANCION_SELECT = `
  *,
  jugador:jugadores!jugador_id(nombre, apellido, numero_camiseta),
  entrenador:entrenadores!entrenador_id(nombre, apellido),
  equipo:equipos!equipo_id(nombre, nombre_corto, escudo_url),
  partido:partidos!partido_id(fecha, equipo_local:equipos!equipo_local_id(nombre_corto), equipo_visitante:equipos!equipo_visitante_id(nombre_corto)),
  torneo:torneos!torneo_id(nombre),
  categoria:categorias!categoria_id(nombre)
`;

// Fallback: if PostgREST FK joins don't resolve (e.g. schema cache stale),
// fetch player/coach names separately and populate them.
async function resolvePersonNames(sanciones: SancionConDatos[]): Promise<SancionConDatos[]> {
  // Find sanciones with jugador_id set but jugador data missing
  const missingJugadorIds = [...new Set(
    sanciones.filter(s => s.jugador_id && !s.jugador).map(s => s.jugador_id!)
  )];
  // Find sanciones with entrenador_id set but entrenador data missing
  const missingEntrenadorIds = [...new Set(
    sanciones.filter(s => s.entrenador_id && !s.entrenador).map(s => s.entrenador_id!)
  )];

  if (missingJugadorIds.length === 0 && missingEntrenadorIds.length === 0) return sanciones;

  // Fetch missing data in parallel
  const [jugadoresRes, entrenadoresRes] = await Promise.all([
    missingJugadorIds.length > 0
      ? restDirect<any[]>('jugadores', {
          method: 'GET',
          select: 'id, nombre, apellido, numero_camiseta',
          rawFilters: [`id=in.(${missingJugadorIds.join(',')})`],
        })
      : { data: [] },
    missingEntrenadorIds.length > 0
      ? restDirect<any[]>('entrenadores', {
          method: 'GET',
          select: 'id, nombre, apellido',
          rawFilters: [`id=in.(${missingEntrenadorIds.join(',')})`],
        })
      : { data: [] },
  ]);

  const jugadoresMap = new Map((jugadoresRes.data || []).map(j => [j.id, j]));
  const entrenadoresMap = new Map((entrenadoresRes.data || []).map(e => [e.id, e]));

  return sanciones.map(s => {
    if (s.jugador_id && !s.jugador && jugadoresMap.has(s.jugador_id)) {
      s.jugador = jugadoresMap.get(s.jugador_id);
    }
    if (s.entrenador_id && !s.entrenador && entrenadoresMap.has(s.entrenador_id)) {
      s.entrenador = entrenadoresMap.get(s.entrenador_id);
    }
    return s;
  });
}

// Get all sanciones for an org (admin view)
export async function getSanciones(organizacionId: string): Promise<SancionConDatos[]> {
  const { data, error } = await restDirect<SancionConDatos[]>('sanciones', {
    method: 'GET',
    select: SANCION_SELECT,
    filters: { organizacion_id: organizacionId },
    order: { column: 'created_at', ascending: false },
  });

  if (error) {
    logger.error('Error loading sanciones:', error);
    throw error;
  }
  return resolvePersonNames(data || []);
}

// Get sanciones for a specific club (club view)
export async function getSancionesClub(clubId: string): Promise<SancionConDatos[]> {
  const { data, error } = await restDirect<SancionConDatos[]>('sanciones', {
    method: 'GET',
    select: SANCION_SELECT,
    filters: { equipo_id: clubId },
    order: { column: 'created_at', ascending: false },
  });

  if (error) {
    logger.error('Error loading sanciones club:', error);
    throw error;
  }
  return resolvePersonNames(data || []);
}

// Count pending sanciones for admin badge (descargos to review)
export async function contarSancionesPendientesAdmin(organizacionId: string): Promise<number> {
  const { data, error } = await restDirect<any[]>('sanciones', {
    method: 'GET',
    select: 'id',
    filters: { organizacion_id: organizacionId, estado: 'DESCARGO_PRESENTADO' },
  });

  if (error) return 0;
  return data?.length || 0;
}

// Count pending sanciones for club badge (notifications to respond)
export async function contarSancionesPendientesClub(clubId: string): Promise<number> {
  const { data, error } = await restDirect<any[]>('sanciones', {
    method: 'GET',
    select: 'id',
    filters: { equipo_id: clubId, estado: 'NOTIFICADA' },
  });

  if (error) return 0;
  return data?.length || 0;
}

// Get active suspensions for a player (across all categories)
export async function getSancionesActivasJugador(jugadorId: string): Promise<Sancion[]> {
  const { data, error } = await restDirect<Sancion[]>('sanciones', {
    method: 'GET',
    select: '*, categoria:categorias!categoria_id(nombre)',
    filters: { jugador_id: jugadorId, estado: 'RESUELTA', tipo: 'SUSPENSION' },
  });

  if (error) return [];
  // Filter: only those with pending games
  return (data || []).filter(s => s.partidos_cumplidos < s.partidos_sancion);
}

// Get active suspensions for a coach
export async function getSancionesActivasEntrenador(entrenadorId: string): Promise<Sancion[]> {
  const { data, error } = await restDirect<Sancion[]>('sanciones', {
    method: 'GET',
    select: '*, categoria:categorias!categoria_id(nombre)',
    filters: { entrenador_id: entrenadorId, estado: 'RESUELTA', tipo: 'SUSPENSION' },
  });

  if (error) return [];
  return (data || []).filter(s => s.partidos_cumplidos < s.partidos_sancion);
}

// Get all active suspensions for a club's players (for CitadosScreen)
export async function getSancionesActivasEquipo(clubId: string): Promise<Sancion[]> {
  const { data, error } = await restDirect<Sancion[]>('sanciones', {
    method: 'GET',
    select: '*, categoria:categorias!categoria_id(nombre)',
    filters: { equipo_id: clubId, estado: 'RESUELTA', tipo: 'SUSPENSION' },
  });

  if (error) return [];
  return (data || []).filter(s => s.partidos_cumplidos < s.partidos_sancion);
}

// ============================================
// Mutations
// ============================================

// Create a sanction (admin or auto)
// For DEDUCCION_PUNTOS: jugador_id and entrenador_id are not required; puntos_sancion must be set.
// For SUSPENSION/AMONESTACION: jugador_id or entrenador_id is required.
export async function crearSancion(sancion: {
  organizacion_id: string;
  partido_id?: string;
  torneo_id?: string;
  categoria_id?: string;
  jugador_id?: string;
  entrenador_id?: string;
  equipo_id: string;
  tipo?: string;
  motivo: string;
  origen: string;
  partidos_sancion?: number;
  puntos_sancion?: number;
  estado?: EstadoSancion;
}): Promise<Sancion> {
  const tipo = sancion.tipo || 'SUSPENSION';
  const esDeduccion = tipo === 'DEDUCCION_PUNTOS';

  const { data, error } = await restDirect<Sancion>('sanciones', {
    method: 'POST',
    body: {
      ...sancion,
      tipo,
      partidos_sancion: esDeduccion ? 0 : (sancion.partidos_sancion || 1),
      partidos_cumplidos: 0,
      puntos_sancion: esDeduccion ? (sancion.puntos_sancion || null) : null,
      estado: sancion.estado || 'PENDIENTE_REVISION',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    single: true,
  });

  if (error) {
    logger.error('Error creating sancion:', error);
    throw error;
  }
  return data as Sancion;
}

// Admin: Notify club (PENDIENTE_REVISION/RESUELTA → NOTIFICADA)
export async function notificarSancion(
  sancionId: string,
  notificacionTexto: string,
  plazoDescargo: string | null,
  partidosSancion: number,
): Promise<void> {
  const { error } = await restDirect('sanciones', {
    method: 'PATCH',
    filters: { id: sancionId },
    body: {
      estado: 'NOTIFICADA',
      notificacion_texto: notificacionTexto,
      plazo_descargo: plazoDescargo,
      partidos_sancion: partidosSancion,
      fecha_notificacion: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// Club: Submit defense (NOTIFICADA → DESCARGO_PRESENTADO, or append to existing)
export async function presentarDescargo(
  sancionId: string,
  descargo: string,
  descargoExistente?: string | null,
): Promise<void> {
  const nuevoDescargo = descargoExistente
    ? `${descargoExistente}\n\n--- Agregado ${new Date().toLocaleString('es-AR')} ---\n${descargo}`
    : descargo;

  const { error } = await restDirect('sanciones', {
    method: 'PATCH',
    filters: { id: sancionId },
    body: {
      estado: 'DESCARGO_PRESENTADO',
      descargo: nuevoDescargo,
      fecha_descargo: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// Admin: Edit sanction details
export async function editarSancion(
  sancionId: string,
  data: { motivo?: string; partidos_sancion?: number; puntos_sancion?: number; notificacion_texto?: string },
): Promise<void> {
  const { error } = await restDirect('sanciones', {
    method: 'PATCH',
    filters: { id: sancionId },
    body: { ...data, updated_at: new Date().toISOString() },
  });

  if (error) throw error;
}

// Admin: Resolve sanction
export async function resolverSancion(
  sancionId: string,
  resolucion: string,
  partidosSancion: number,
  anular: boolean = false,
): Promise<void> {
  const { error } = await restDirect('sanciones', {
    method: 'PATCH',
    filters: { id: sancionId },
    body: {
      estado: anular ? 'ANULADA' : 'RESUELTA',
      resolucion,
      partidos_sancion: partidosSancion,
      fecha_resolucion: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// Admin: Update sanction game count (editable at any time)
export async function actualizarFechasSancion(
  sancionId: string,
  partidosSancion: number,
): Promise<void> {
  const { error } = await restDirect('sanciones', {
    method: 'PATCH',
    filters: { id: sancionId },
    body: {
      partidos_sancion: partidosSancion,
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// Admin: Manually mark as completed
export async function marcarCumplida(sancionId: string): Promise<void> {
  const { error } = await restDirect('sanciones', {
    method: 'PATCH',
    filters: { id: sancionId },
    body: {
      estado: 'CUMPLIDA',
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// Admin: Annul sanction
export async function anularSancion(sancionId: string, resolucion?: string): Promise<void> {
  const { error } = await restDirect('sanciones', {
    method: 'PATCH',
    filters: { id: sancionId },
    body: {
      estado: 'ANULADA',
      resolucion: resolucion || 'Sanción anulada por la asociación',
      fecha_resolucion: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// ============================================
// Auto-sanction on match finalization
// ============================================

// Called after a match is finalized to auto-create sanctions for descalificantes
export async function crearSancionesAutomaticas(
  partidoId: string,
  organizacionId: string,
  torneoId: string,
  categoriaId: string | undefined,
): Promise<number> {
  // Get all descalificante actions from the match
  const { data: acciones, error: accionesError } = await restDirect<any[]>('acciones', {
    method: 'GET',
    select: 'jugador_id, equipo_id, tipo',
    filters: { partido_id: partidoId, anulada: false },
    rawFilters: ['tipo=in.(FALTA_DESCALIFICANTE,FALTA_DESCALIFICANTE_ENTRENADOR)'],
  });

  if (accionesError || !acciones || acciones.length === 0) return 0;

  // Get club IDs for the teams
  const { data: partido } = await restDirect<any>('partidos', {
    method: 'GET',
    select: 'equipo_local_id, equipo_visitante_id',
    filters: { id: partidoId },
    single: true,
  });

  if (!partido) return 0;

  // Map equipo_id → parent club id (column is "club" in equipos table)
  const equipoIds = [partido.equipo_local_id, partido.equipo_visitante_id].filter(Boolean);
  const { data: equipos } = await restDirect<any[]>('equipos', {
    method: 'GET',
    select: 'id, club',
    rawFilters: [`id=in.(${equipoIds.join(',')})`],
  });

  const equipoToClub = new Map<string, string>();
  for (const eq of equipos || []) {
    // club points to the parent club; if null, the equipo IS the club
    equipoToClub.set(eq.id, eq.club || eq.id);
  }

  let count = 0;

  // Process player descalificantes
  const playerDescals = acciones.filter(a => a.tipo === 'FALTA_DESCALIFICANTE' && a.jugador_id);
  const uniquePlayers = [...new Set(playerDescals.map(a => a.jugador_id))];

  for (const jugadorId of uniquePlayers) {
    const accion = playerDescals.find(a => a.jugador_id === jugadorId)!;
    const clubId = equipoToClub.get(accion.equipo_id) || accion.equipo_id;

    // Check if sanction already exists for this player+match
    const { data: existing } = await restDirect<any[]>('sanciones', {
      method: 'GET',
      select: 'id',
      filters: { partido_id: partidoId, jugador_id: jugadorId },
    });

    if (existing && existing.length > 0) continue;

    await crearSancion({
      organizacion_id: organizacionId,
      partido_id: partidoId,
      torneo_id: torneoId,
      categoria_id: categoriaId,
      jugador_id: jugadorId,
      equipo_id: clubId,
      motivo: 'Falta descalificante',
      origen: 'AUTOMATICA',
      partidos_sancion: 1,
      estado: 'RESUELTA', // Immediate 1-game suspension
    });
    count++;
  }

  // Process coach descalificantes
  const coachDescals = acciones.filter(a => a.tipo === 'FALTA_DESCALIFICANTE_ENTRENADOR');
  for (const accion of coachDescals) {
    const clubId = equipoToClub.get(accion.equipo_id) || accion.equipo_id;

    // Get entrenador for this equipo
    const { data: partido2 } = await restDirect<any>('partidos', {
      method: 'GET',
      select: 'entrenador_local_id, entrenador_visitante_id, equipo_local_id',
      filters: { id: partidoId },
      single: true,
    });

    if (!partido2) continue;
    const entrenadorId = accion.equipo_id === partido2.equipo_local_id
      ? partido2.entrenador_local_id
      : partido2.entrenador_visitante_id;

    if (!entrenadorId) continue;

    // Check existing
    const { data: existing } = await restDirect<any[]>('sanciones', {
      method: 'GET',
      select: 'id',
      filters: { partido_id: partidoId, entrenador_id: entrenadorId },
    });

    if (existing && existing.length > 0) continue;

    await crearSancion({
      organizacion_id: organizacionId,
      partido_id: partidoId,
      torneo_id: torneoId,
      categoria_id: categoriaId,
      entrenador_id: entrenadorId,
      equipo_id: clubId,
      motivo: 'Falta descalificante de entrenador',
      origen: 'AUTOMATICA',
      partidos_sancion: 1,
      estado: 'RESUELTA',
    });
    count++;
  }

  if (count > 0) {
    logger.debug(`[crearSancionesAutomaticas] Created ${count} automatic sanctions for partido ${partidoId}`);
  }

  return count;
}

// ============================================
// Auto-increment partidos_cumplidos on match finalization
// ============================================

// Called after a match is finalized to increment served games for suspended players/coaches
// partidoId is used to EXCLUDE sanctions created for the current match (the disqualification
// match itself doesn't count as a served game — the player must miss the NEXT match).
export async function incrementarPartidosCumplidos(
  equipoId: string,
  categoriaId: string | undefined,
  partidoId?: string,
): Promise<number> {
  if (!categoriaId) return 0;

  // Find the parent club for this equipo (column is "club" in equipos table)
  const { data: equipo } = await restDirect<any>('equipos', {
    method: 'GET',
    select: 'id, club',
    filters: { id: equipoId },
    single: true,
  });

  const clubId = equipo?.club || equipoId;

  // Get all active suspensions for this club in this category
  const { data: sanciones, error } = await restDirect<Sancion[]>('sanciones', {
    method: 'GET',
    select: '*',
    filters: { equipo_id: clubId, categoria_id: categoriaId, estado: 'RESUELTA', tipo: 'SUSPENSION' },
  });

  if (error || !sanciones) return 0;

  let count = 0;
  for (const sancion of sanciones) {
    if (sancion.partidos_cumplidos >= sancion.partidos_sancion) continue;

    // Skip sanctions originating from this same match — the disqualification match
    // doesn't count as a served game. The player must miss the NEXT match(es).
    if (partidoId && sancion.partido_id === partidoId) continue;

    const nuevosCumplidos = sancion.partidos_cumplidos + 1;
    const nuevoEstado = nuevosCumplidos >= sancion.partidos_sancion ? 'CUMPLIDA' : 'RESUELTA';

    await restDirect('sanciones', {
      method: 'PATCH',
      filters: { id: sancion.id },
      body: {
        partidos_cumplidos: nuevosCumplidos,
        estado: nuevoEstado,
        updated_at: new Date().toISOString(),
      },
    });
    count++;
  }

  if (count > 0) {
    logger.debug(`[incrementarPartidosCumplidos] Incremented ${count} sanctions for club ${clubId} in category ${categoriaId}`);
  }

  return count;
}
