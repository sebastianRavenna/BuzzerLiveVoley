import { logger } from '../utils/logger';
import { restDirect, callRpcDirect } from './supabase';
import type { EstadoTorneo, TorneoConfig } from '../types';
import { getConfigTorneo } from '../types';
export type { TorneoConfig };

// Phase filter for copa tournaments linked to a liga: 'liga' = source liga stats, 'playoff' = copa stats, 'completo' = both combined
export type FaseFilter = 'completo' | 'liga' | 'playoff';

export interface Torneo {
  id: string;
  organizacion_id: string;
  nombre: string;
  tipo: 'liga' | 'copa';
  estado: EstadoTorneo;
  temporada: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  categoria: string | null;
  categoria_id: string | null;
  fecha_limite_inscripcion: string | null;
  descripcion: string | null;
  config: TorneoConfig | null;
  created_at: string;
  // Grouped categories
  grupo_id: string | null;
  // For copa tournaments: references the liga used to seed the bracket
  liga_origen_id: string | null;
  // Datos expandidos
  _count?: {
    equipos: number;
    partidos: number;
  };
}


export interface TorneoEquipo {
  id: string;
  torneo_id: string;
  equipo_id: string;
  grupo: string | null;
  equipo?: {
    id: string;
    nombre: string;
    nombre_corto: string;
    escudo_url: string | null;
  };
}

export interface TorneoInput {
  nombre: string;
  tipo: 'liga' | 'copa';
  categoria?: string;
  categoria_id?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  fecha_limite_inscripcion?: string;
  descripcion?: string;
  config?: Partial<TorneoConfig>;
  grupo_id?: string;
}

const DEFAULT_CONFIG: TorneoConfig = getConfigTorneo();

// Obtener torneos de una organización
export async function getTorneos(organizacionId: string): Promise<Torneo[]> {
  const { data, error } = await restDirect<Torneo[]>('torneos', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: organizacionId },
    order: { column: 'fecha_inicio', ascending: false },
  });

  if (error) {
    logger.error('Error fetching torneos:', error);
    return [];
  }

  return data || [];
}

// Obtener un torneo por ID
export async function getTorneo(id: string, skipAuth?: boolean): Promise<Torneo | null> {
  const { data, error } = await restDirect<Torneo>('torneos', {
    method: 'GET',
    select: '*',
    filters: { id },
    single: true,
    skipAuth,
  });

  if (error) {
    logger.error('Error fetching torneo:', error);
    return null;
  }

  return data;
}

// Crear torneo
// Note: Tournaments are created in PROGRAMADO state - they don't count against plan limits.
// Plan limits are checked when changing state to EN_CURSO (in TorneosTab).
export async function createTorneo(
  organizacionId: string,
  input: TorneoInput
): Promise<{ torneo: Torneo | null; error: string | null }> {
  const { data, error } = await restDirect<Torneo[]>('torneos', {
    method: 'POST',
    body: {
      organizacion_id: organizacionId,
      nombre: input.nombre,
      tipo: input.tipo,
      estado: 'PROGRAMADO',
      temporada: new Date().getFullYear().toString(),
      categoria: input.categoria || null,
      categoria_id: input.categoria_id || null,
      fecha_inicio: input.fecha_inicio || null,
      fecha_fin: input.fecha_fin || null,
      fecha_limite_inscripcion: input.fecha_limite_inscripcion || null,
      descripcion: input.descripcion || null,
      config: { ...DEFAULT_CONFIG, ...input.config },
      grupo_id: input.grupo_id || null,
    },
  });

  if (error) {
    return { torneo: null, error: error.message };
  }

  const torneo = Array.isArray(data) ? data[0] : data;
  return { torneo, error: null };
}

// Actualizar torneo
export async function updateTorneo(
  id: string,
  updates: Partial<TorneoInput & { estado: Torneo['estado'] }>
): Promise<{ success: boolean; error: string | null }> {
  const { error } = await restDirect('torneos', {
    method: 'PATCH',
    filters: { id },
    body: updates,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// Eliminar torneo
export async function deleteTorneo(id: string): Promise<{ success: boolean; error: string | null }> {
  // Verificar que no tenga partidos
  const { data: partidos } = await restDirect<{ id: string }[]>('partidos', {
    method: 'GET',
    select: 'id',
    filters: { torneo_id: id },
    limit: 1,
  });

  if (partidos && partidos.length > 0) {
    return { success: false, error: 'No se puede eliminar: tiene partidos asociados' };
  }

  // Eliminar equipos del torneo primero (tabla de relación torneo_equipos)
  const { error: equiposError } = await restDirect('torneo_equipos', {
    method: 'DELETE',
    filters: { torneo_id: id }
  });

  if (equiposError) {
    return { success: false, error: `Error al eliminar equipos del torneo: ${equiposError.message}` };
  }

  // Eliminar el torneo
  const { error } = await restDirect('torneos', {
    method: 'DELETE',
    filters: { id },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// Obtener equipos de un torneo
export async function getTorneoEquipos(torneoId: string, skipAuth?: boolean): Promise<TorneoEquipo[]> {
  const { data, error } = await restDirect<TorneoEquipo[]>('torneo_equipos', {
    method: 'GET',
    select: '*, equipo:equipos(id, nombre, nombre_corto, escudo_url)',
    filters: { torneo_id: torneoId },
    order: { column: 'grupo', ascending: true },
    skipAuth,
  });

  if (error) {
    logger.error('Error fetching torneo equipos:', error);
    return [];
  }

  return data || [];
}

// Agregar equipo a torneo
export async function addEquipoToTorneo(
  torneoId: string,
  equipoId: string,
  grupo?: string
): Promise<{ success: boolean; error: string | null }> {
  // Validate team pool limit for active tournaments
  const torneo = await getTorneo(torneoId);
  if (torneo?.organizacion_id && torneo.estado === 'EN_CURSO') {
    const { data: org } = await restDirect<{ limite_clubes: number }>('organizaciones', {
      method: 'GET',
      select: 'limite_clubes',
      filters: { id: torneo.organizacion_id },
      single: true,
    });
    if (org) {
      const equiposActuales = await contarEquiposEnTorneosActivos(torneo.organizacion_id);
      if (equiposActuales >= org.limite_clubes) {
        return { success: false, error: `Límite de equipos en torneos activos alcanzado (${org.limite_clubes}). Contacte al administrador para ampliar su plan.` };
      }
    }
  }

  const { error } = await restDirect('torneo_equipos', {
    method: 'POST',
    body: {
      torneo_id: torneoId,
      equipo_id: equipoId,
      grupo: grupo || null,
    },
  });

  if (error) {
    if (error.code === '23505') {
      return { success: false, error: 'El equipo ya está en el torneo' };
    }
    return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// Remover equipo de torneo
export async function removeEquipoFromTorneo(
  torneoId: string,
  equipoId: string
): Promise<{ success: boolean; error: string | null }> {
  // Verificar que no tenga partidos
  const { data: partidos } = await restDirect<{ id: string }[]>('partidos', {
    method: 'GET',
    select: 'id',
    filters: { torneo_id: torneoId },
    rawFilters: [`or=(equipo_local_id.eq.${equipoId},equipo_visitante_id.eq.${equipoId})`],
    limit: 1,
  });

  if (partidos && partidos.length > 0) {
    return { success: false, error: 'No se puede quitar: tiene partidos en el torneo' };
  }

  const { error } = await restDirect('torneo_equipos', {
    method: 'DELETE',
    filters: { torneo_id: torneoId, equipo_id: equipoId },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// ============================================
// Plan enforcement helpers
// ============================================

// Count active (EN_CURSO) tournaments for an organization.
// Grouped (formativas) categories count as ceil(numCategories / 2) per group.
export async function contarTorneosActivos(organizacionId: string): Promise<number> {
  const { data } = await restDirect<{ id: string; grupo_id: string | null }[]>('torneos', {
    method: 'GET',
    select: 'id, grupo_id',
    filters: { organizacion_id: organizacionId, estado: 'EN_CURSO' },
  });
  if (!data || data.length === 0) return 0;

  // Standalone tournaments (no grupo_id) count as 1 each
  const standalone = data.filter(t => !t.grupo_id).length;

  // Grouped tournaments: each group counts as ceil(numCategories / 2)
  const grupoMap = new Map<string, number>();
  for (const t of data) {
    if (t.grupo_id) {
      grupoMap.set(t.grupo_id, (grupoMap.get(t.grupo_id) || 0) + 1);
    }
  }
  let grouped = 0;
  for (const count of grupoMap.values()) {
    grouped += Math.ceil(count / 2);
  }

  return standalone + grouped;
}

// Count total team registrations across active (EN_CURSO) tournaments for an organization
export async function contarEquiposEnTorneosActivos(organizacionId: string): Promise<number> {
  // Get active tournament IDs
  const { data: torneos } = await restDirect<{ id: string }[]>('torneos', {
    method: 'GET',
    select: 'id',
    filters: { organizacion_id: organizacionId, estado: 'EN_CURSO' },
  });

  if (!torneos || torneos.length === 0) return 0;

  const torneoIds = torneos.map(t => t.id);
  const { data: registros } = await restDirect<{ id: string }[]>('torneo_equipos', {
    method: 'GET',
    select: 'id',
    rawFilters: [`torneo_id=in.(${torneoIds.join(',')})`],
  });

  return registros?.length || 0;
}

// Delete all matches from a tournament (for fixture regeneration)
export async function eliminarPartidosTorneo(torneoId: string): Promise<{ success: boolean; error: string | null }> {
  // Fetch all partido IDs for this tournament
  const { data: partidos } = await restDirect<{ id: string }[]>('partidos', {
    method: 'GET',
    select: 'id',
    filters: { torneo_id: torneoId },
  });

  if (partidos && partidos.length > 0) {
    const ids = partidos.map(p => p.id);
    const inFilter = `partido_id=in.(${ids.join(',')})`;

    // Delete all related rows in a single request each (IN filter instead of one-by-one)
    await Promise.all([
      restDirect('participaciones_partido', { method: 'DELETE', rawFilters: [inFilter] }),
      restDirect('acciones', { method: 'DELETE', rawFilters: [inFilter] }),
    ]);

    // Delete all matches
    const { error } = await restDirect('partidos', {
      method: 'DELETE',
      filters: { torneo_id: torneoId },
    });
    if (error) return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// Check if tournament has any matches and auto-finalize if all are done
export async function verificarAutoFinalizarTorneo(torneoId: string): Promise<boolean> {
  const torneo = await getTorneo(torneoId);
  if (!torneo || torneo.estado !== 'EN_CURSO') return false;

  // Count pending matches (PROGRAMADO or EN_CURSO)
  const { data: pendientes } = await restDirect<{ id: string }[]>('partidos', {
    method: 'GET',
    select: 'id',
    filters: { torneo_id: torneoId },
    rawFilters: ['estado=in.(PROGRAMADO,EN_CURSO)'],
    limit: 1,
  });

  if (pendientes && pendientes.length > 0) return false;

  // Verify there are actually some finished matches (not an empty tournament)
  const { data: finalizados } = await restDirect<{ id: string }[]>('partidos', {
    method: 'GET',
    select: 'id',
    filters: { torneo_id: torneoId, estado: 'FINALIZADO' },
    limit: 1,
  });

  if (!finalizados || finalizados.length === 0) return false;

  // All matches done, auto-finalize
  await updateTorneo(torneoId, { estado: 'FINALIZADO' });
  logger.debug(`🏆 Torneo ${torneoId} auto-finalizado (todos los partidos completados)`);

  // Consolidate player stats into persistent tables
  await consolidarEstadisticasTorneo(torneoId);

  return true;
}

// Check if a tournament already has a fixture (matches generated)
export async function tieneFixture(torneoId: string): Promise<{ tiene: boolean; cantidad: number; tieneJugados: boolean }> {
  const { data } = await restDirect<{ id: string; estado: string }[]>('partidos', {
    method: 'GET',
    select: 'id,estado',
    filters: { torneo_id: torneoId },
  });
  const cantidad = data?.length || 0;
  const tieneJugados = data?.some(p => p.estado === 'EN_CURSO' || p.estado === 'FINALIZADO') || false;
  return { tiene: cantidad > 0, cantidad, tieneJugados };
}

// ============================================
// Date helper functions (shared by fixture and copa services)
// ============================================

// Función auxiliar para formatear fecha como YYYY-MM-DD en timezone local (no UTC)
export function formatDateLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Función auxiliar para parsear fecha string como local (no UTC)
export function parseDateLocal(dateStr: string): Date {
  // Agregar T00:00:00 para que se interprete como medianoche local
  return new Date(dateStr + 'T00:00:00');
}

// Función auxiliar para encontrar el próximo día de la semana
export function getNextDayOfWeek(date: Date, dayOfWeek: number): Date {
  const result = new Date(date);
  const currentDay = result.getDay();
  const daysUntil = (dayOfWeek - currentDay + 7) % 7;
  result.setDate(result.getDate() + (daysUntil === 0 ? 0 : daysUntil));
  return result;
}

// Tipos de torneo
export const TIPOS_TORNEO = [
  { value: 'liga', label: 'Liga (todos contra todos)' },
  { value: 'copa', label: 'Copa (eliminación directa)' },
];

// ============================================
// Estadísticas Acumuladas
// ============================================

/**
 * Consolidate player stats for a finalized tournament.
 * Calls the SQL function that aggregates participaciones_partido
 * into estadisticas_torneo_jugador + estadisticas_acumuladas_jugador.
 */
export async function consolidarEstadisticasTorneo(torneoId: string): Promise<boolean> {
  try {
    const { error } = await callRpcDirect('consolidar_estadisticas_torneo', {
      p_torneo_id: torneoId,
    });
    if (error) {
      logger.error('Error consolidating tournament stats:', error);
      return false;
    }
    logger.debug(`📊 Estadísticas consolidadas para torneo ${torneoId}`);
    return true;
  } catch (err) {
    logger.error('Exception consolidating tournament stats:', err);
    return false;
  }
}
