import { logger } from '../utils/logger';
import { restDirect } from './supabase';
import type { EstadisticasAcumuladasJugador, EstadisticasTorneoJugador } from '../types';

// ============================================
// Player Search & Stats (Public)
// ============================================

// NOTE: The `jugadores` table has column-level GRANT for anon — the `dni`
// column is EXCLUDED. So public (skipAuth) queries on jugadores must NOT
// select or filter by `dni`. DNI is only used internally for stats lookup
// and is NEVER exposed to the public UI.

/** Unified search result — works for both live jugadores and accumulated stats */
export interface JugadorSearchResult {
  jugador_id: string;
  jugador_nombre: string;
  jugador_apellido: string;
  equipo_nombre: string;
  foto_url?: string | null;
  // Accumulated stats (null if no finalized tournaments)
  torneos_jugados?: number;
  partidos_jugados?: number;
  aces?: number;
}

/** Equipo info for the filter dropdown (deduplicated by name) */
export interface EquipoPublic {
  nombre: string;
  escudo_url?: string | null;
}

/** Minimal category info for the filter dropdown */
export interface CategoriaPublic {
  id: string;
  nombre: string;
}

// ── Search ──

/**
 * Search players by name within an organization.
 * Queries jugadores table directly (anon-safe, no dni column).
 */
export async function buscarJugadoresPublic(
  orgId: string,
  query: string
): Promise<JugadorSearchResult[]> {
  if (!query || query.trim().length < 2) return [];

  const trimmed = query.trim();

  const { data: jugadores, error } = await restDirect<{
    id: string;
    nombre: string;
    apellido: string;
    foto_url: string | null;
    equipo: { nombre: string } | null;
  }[]>('jugadores', {
    method: 'GET',
    select: 'id,nombre,apellido,foto_url,equipo:equipos(nombre)',
    filters: { organizacion_id: orgId, activo: true },
    rawFilters: [`or=(apellido.ilike.*${trimmed}*,nombre.ilike.*${trimmed}*)`],
    order: { column: 'apellido', ascending: true },
    limit: 50,
    skipAuth: true,
  });

  if (error) {
    logger.error('Error searching players:', error);
    return [];
  }

  if (!jugadores || jugadores.length === 0) return [];

  // Deduplicate by (nombre+apellido) — same person can be on multiple teams
  const byKey = new Map<string, JugadorSearchResult>();
  for (const j of jugadores) {
    const key = `${j.apellido.toLowerCase()}_${j.nombre.toLowerCase()}`;
    if (byKey.has(key)) continue;
    byKey.set(key, {
      jugador_id: j.id,
      jugador_nombre: j.nombre,
      jugador_apellido: j.apellido,
      equipo_nombre: j.equipo?.nombre || '',
      foto_url: j.foto_url,
    });
  }

  return [...byKey.values()].slice(0, 20);
}

// ── Club & Category filters ──

/** Get distinct equipos for an organization (public, from equipos table) */
export async function getEquiposPublic(orgId: string): Promise<EquipoPublic[]> {
  const { data, error } = await restDirect<{ nombre: string; escudo_url: string | null }[]>('equipos', {
    method: 'GET',
    select: 'nombre,escudo_url',
    filters: { organizacion_id: orgId, activo: true },
    order: { column: 'nombre', ascending: true },
    skipAuth: true,
  });

  if (error) {
    logger.error('Error fetching equipos:', error);
    return [];
  }

  if (!data) return [];

  // Deduplicate by nombre (same team can appear in multiple tournaments)
  const byName = new Map<string, EquipoPublic>();
  for (const e of data) {
    if (!byName.has(e.nombre)) {
      byName.set(e.nombre, { nombre: e.nombre, escudo_url: e.escudo_url });
    }
  }

  return [...byName.values()];
}

/** Get all active categories for an organization (public) */
export async function getCategoriasPublic(orgId: string): Promise<CategoriaPublic[]> {
  const { data, error } = await restDirect<CategoriaPublic[]>('categorias', {
    method: 'GET',
    select: 'id,nombre',
    filters: { organizacion_id: orgId, activa: true },
    order: { column: 'nombre', ascending: true },
    skipAuth: true,
  });

  if (error) {
    logger.error('Error fetching categories:', error);
    return [];
  }

  return data || [];
}

/** Get players by equipo name, optionally filtered by category */
export async function getJugadoresPorEquipo(
  orgId: string,
  equipoNombre: string,
  categoriaId?: string
): Promise<JugadorSearchResult[]> {
  // 1. Find all equipo IDs with this name in the org
  const equipoRawFilters: string[] = [];
  if (categoriaId) {
    const { data: torneos } = await restDirect<{ id: string }[]>('torneos', {
      method: 'GET',
      select: 'id',
      filters: { organizacion_id: orgId, categoria_id: categoriaId },
      skipAuth: true,
    });
    if (!torneos || torneos.length === 0) return [];
    equipoRawFilters.push(`torneo_id=in.(${torneos.map(t => t.id).join(',')})`);
  }

  const { data: equipos } = await restDirect<{ id: string; nombre: string }[]>('equipos', {
    method: 'GET',
    select: 'id,nombre',
    filters: { organizacion_id: orgId, nombre: equipoNombre, activo: true },
    rawFilters: equipoRawFilters,
    skipAuth: true,
  });

  if (!equipos || equipos.length === 0) return [];

  const equipoIds = equipos.map(e => e.id);

  // 2. Get jugadores (NO dni — anon restriction)
  const { data: jugadores } = await restDirect<{
    id: string;
    nombre: string;
    apellido: string;
    foto_url: string | null;
    equipo_id: string;
  }[]>('jugadores', {
    method: 'GET',
    select: 'id,nombre,apellido,foto_url,equipo_id',
    filters: { activo: true },
    rawFilters: [`equipo_id=in.(${equipoIds.join(',')})`],
    order: { column: 'apellido', ascending: true },
    skipAuth: true,
  });

  if (!jugadores || jugadores.length === 0) return [];

  // Deduplicate by (nombre+apellido)
  const byKey = new Map<string, JugadorSearchResult>();
  for (const j of jugadores) {
    const key = `${j.apellido.toLowerCase()}_${j.nombre.toLowerCase()}`;
    if (byKey.has(key)) continue;
    byKey.set(key, {
      jugador_id: j.id,
      jugador_nombre: j.nombre,
      jugador_apellido: j.apellido,
      equipo_nombre: equipoNombre,
      foto_url: j.foto_url,
    });
  }

  return [...byKey.values()];
}

// ── Stats ──

/**
 * Resolve a player's DNI from their jugador ID.
 * Uses authenticated access since anon can't read the dni column.
 * Falls back to matching by nombre+apellido in estadisticas_acumuladas.
 */
export async function resolveJugadorDni(
  orgId: string,
  jugadorId: string,
  nombre: string,
  apellido: string
): Promise<string | null> {
  // Try to find by nombre+apellido in accumulated stats (anon-safe)
  const { data } = await restDirect<{ jugador_dni: string }[]>('estadisticas_acumuladas_jugador', {
    method: 'GET',
    select: 'jugador_dni',
    filters: { organizacion_id: orgId, jugador_nombre: nombre, jugador_apellido: apellido },
    limit: 1,
    skipAuth: true,
  });

  if (data && data.length > 0) return data[0].jugador_dni;

  // Try authenticated query for the dni column
  const { data: jugData } = await restDirect<{ dni: string | null }[]>('jugadores', {
    method: 'GET',
    select: 'dni',
    filters: { id: jugadorId },
    limit: 1,
  });

  return jugData?.[0]?.dni || null;
}

/**
 * Get career stats for a player by DNI in an organization.
 */
export async function getEstadisticasCarrera(
  orgId: string,
  dni: string
): Promise<EstadisticasAcumuladasJugador | null> {
  if (!dni) return null;

  const { data, error } = await restDirect<EstadisticasAcumuladasJugador>('estadisticas_acumuladas_jugador', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: orgId, jugador_dni: dni },
    single: true,
    skipAuth: true,
  });

  if (error) {
    logger.error('Error fetching career stats:', error);
    return null;
  }

  return data;
}

/**
 * Get per-tournament stats for a player by DNI in an organization.
 */
export async function getEstadisticasPorTorneo(
  orgId: string,
  dni: string
): Promise<EstadisticasTorneoJugador[]> {
  if (!dni) return [];

  const { data, error } = await restDirect<EstadisticasTorneoJugador[]>('estadisticas_torneo_jugador', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: orgId, jugador_dni: dni },
    order: { column: 'created_at', ascending: false },
    skipAuth: true,
  });

  if (error) {
    logger.error('Error fetching tournament stats:', error);
    return [];
  }

  return data || [];
}

/** Participacion from the DB (volleyball fields) */
interface ParticipacionRaw {
  partido_id: string;
  participo: boolean;
  aces: number;
  errores_saque: number;
  ataques: number;
  ataques_positivos: number;
  errores_ataque: number;
  bloqueos: number;
  errores_bloqueo: number;
  recepciones: number;
  recepciones_excelente: number;
  recepciones_positivas: number;
  recepciones_error: number;
  defensas: number;
  colocaciones: number;
  tarjetas_amarillas: number;
  tarjetas_rojas: number;
}

/**
 * Compute live stats from participaciones_partido for a player.
 * Works by jugador_id (not DNI), so can use skipAuth.
 * Used as fallback when no accumulated stats exist.
 */
export async function getEstadisticasVivasJugador(
  orgId: string,
  jugadorId: string,
  nombre: string,
  apellido: string
): Promise<EstadisticasAcumuladasJugador | null> {
  // Get all jugador records with this name in this org (same person, different teams)
  const { data: jugadores } = await restDirect<{ id: string }[]>('jugadores', {
    method: 'GET',
    select: 'id',
    filters: { organizacion_id: orgId, nombre, apellido },
    skipAuth: true,
  });

  const jugadorIds = jugadores?.map(j => j.id) || [jugadorId];

  // Get participaciones
  const { data: participaciones } = await restDirect<ParticipacionRaw[]>('participaciones_partido', {
    method: 'GET',
    select: 'partido_id,participo,aces,errores_saque,ataques,ataques_positivos,errores_ataque,bloqueos,errores_bloqueo,recepciones,recepciones_excelente,recepciones_positivas,recepciones_error,defensas,colocaciones,tarjetas_amarillas,tarjetas_rojas',
    filters: { participo: true },
    rawFilters: [`jugador_id=in.(${jugadorIds.join(',')})`],
    skipAuth: true,
  });

  if (!participaciones || participaciones.length === 0) return null;

  // Aggregate
  const agg: EstadisticasAcumuladasJugador = {
    id: '',
    organizacion_id: orgId,
    jugador_dni: '',
    jugador_nombre: nombre,
    jugador_apellido: apellido,
    torneos_jugados: 0,
    partidos_jugados: participaciones.length,
    aces: 0, errores_saque: 0,
    ataques: 0, ataques_positivos: 0, errores_ataque: 0,
    bloqueos: 0, errores_bloqueo: 0,
    recepciones: 0, recepciones_excelente: 0, recepciones_positivas: 0, recepciones_error: 0,
    defensas: 0, colocaciones: 0,
    tarjetas_amarillas: 0, tarjetas_rojas: 0,
    ultimo_torneo_nombre: null,
    updated_at: new Date().toISOString(),
  };

  for (const p of participaciones) {
    agg.aces += p.aces || 0;
    agg.errores_saque += p.errores_saque || 0;
    agg.ataques += p.ataques || 0;
    agg.ataques_positivos += p.ataques_positivos || 0;
    agg.errores_ataque += p.errores_ataque || 0;
    agg.bloqueos += p.bloqueos || 0;
    agg.errores_bloqueo += p.errores_bloqueo || 0;
    agg.recepciones += p.recepciones || 0;
    agg.recepciones_excelente += p.recepciones_excelente || 0;
    agg.recepciones_positivas += p.recepciones_positivas || 0;
    agg.recepciones_error += p.recepciones_error || 0;
    agg.defensas += p.defensas || 0;
    agg.colocaciones += p.colocaciones || 0;
    agg.tarjetas_amarillas += p.tarjetas_amarillas || 0;
    agg.tarjetas_rojas += p.tarjetas_rojas || 0;
  }

  return agg;
}
