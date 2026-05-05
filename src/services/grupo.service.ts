import { logger } from '../utils/logger';
import { restDirect } from './supabase';
import {
  getTorneoEquipos,
  addEquipoToTorneo,
  removeEquipoFromTorneo,
  createTorneo,
  updateTorneo,
  getTorneo,
  tieneFixture,
  eliminarPartidosTorneo,
  getTablaPosiciones,
  generarEstructuraLiga,
  getEquipoDireccionMap,
  humanizarErrorPartidos,
  type TorneoConfig,
  type TorneoEquipo,
} from './torneo.service';
import type {
  EstadoTorneo,
  GrupoCategorias,
  GrupoCategoriaTorneo,
  TablaGeneralPosicion,
  CreateGrupoCategoriasForm,
} from '../types';
import { getConfigTorneo } from '../types';

// ============================================
// Constants
// ============================================

const EXCLUDED_CATEGORY_PATTERNS = ['mayores', 'senior'];

// ============================================
// Error humanization
// ============================================

function humanizarErrorGrupo(msg: string): string {
  if (!msg) return 'Ocurrió un error inesperado. Intentá de nuevo.';
  // RLS / permisos
  if (msg.includes('row-level security') || msg.includes('policy') || msg.includes('permission denied'))
    return 'No tenés permisos para realizar esta acción. Verificá que tu sesión esté activa y que tenés rol de administrador.';
  // Sesión / autenticación
  if (msg.includes('JWT') || msg.includes('token') || msg.includes('401') || msg.includes('Unauthorized'))
    return 'Tu sesión expiró. Volvé a iniciar sesión e intentá de nuevo.';
  // Duplicado
  if (msg.includes('duplicate key') || msg.includes('23505') || msg.includes('unique constraint'))
    return 'Ya existe un grupo con ese nombre. Usá un nombre diferente.';
  // Foreign key
  if (msg.includes('foreign key') || msg.includes('23503'))
    return 'Una de las categorías seleccionadas no existe o fue eliminada. Actualizá la página e intentá de nuevo.';
  // Timeout / red
  if (msg.includes('TIMEOUT') || msg.includes('timeout') || msg.includes('Network'))
    return 'La operación tardó demasiado. Verificá tu conexión e intentá de nuevo.';
  // If already a user-friendly message, keep it
  if (/^(No|Se |La |El |Ya |Debe|Error al|Límite|Seleccioná|Ocurrió)/.test(msg)) return msg;
  return `Error al guardar: ${msg}`;
}

// ============================================
// Validation helpers
// ============================================

/**
 * Checks if a category name is youth/formative.
 * Returns false for "Mayores", "Senior +35", "Senior +45", etc.
 */
export function isYouthCategory(nombre: string): boolean {
  const lower = nombre.toLowerCase();
  return !EXCLUDED_CATEGORY_PATTERNS.some(p => lower.includes(p));
}

/**
 * Checks if a category is youth based on birth year range.
 * Excludes categories that include players aged 22 or older (calculated from current year).
 * A category's anio_nacimiento_hasta is the oldest birth year allowed.
 * If anio_nacimiento_hasta <= currentYear - 22, the category includes 22+ year olds.
 */
export function isYouthCategoryByAge(
  nombre: string,
  anioNacimientoHasta: number | null | undefined
): boolean {
  // First check by name
  if (!isYouthCategory(nombre)) return false;
  // If birth year range is set, check age
  if (anioNacimientoHasta != null) {
    const currentYear = new Date().getFullYear();
    const maxAge = currentYear - anioNacimientoHasta;
    if (maxAge >= 22) return false;
  }
  return true;
}

// ============================================
// CRUD: grupo_categorias
// ============================================

/**
 * Get all groups for an organization.
 */
export async function getGrupos(organizacionId: string, skipAuth?: boolean): Promise<GrupoCategorias[]> {
  const { data, error } = await restDirect<GrupoCategorias[]>('grupo_categorias', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: organizacionId },
    order: { column: 'created_at', ascending: false },
    skipAuth,
  });

  if (error) {
    logger.error('Error fetching grupos:', error);
    return [];
  }

  return data || [];
}

/**
 * Get a single group by ID with its category-tournaments expanded.
 */
export async function getGrupo(grupoId: string, skipAuth?: boolean): Promise<GrupoCategorias | null> {
  const { data, error } = await restDirect<GrupoCategorias>('grupo_categorias', {
    method: 'GET',
    select: '*',
    filters: { id: grupoId },
    single: true,
    skipAuth,
  });

  if (error) {
    logger.error('Error fetching grupo:', error);
    return null;
  }

  return data;
}

/**
 * Get category-tournaments for a group, with torneo and categoria expanded.
 */
export async function getGrupoTorneos(grupoId: string, skipAuth?: boolean): Promise<GrupoCategoriaTorneo[]> {
  const { data, error } = await restDirect<GrupoCategoriaTorneo[]>('grupo_categoria_torneos', {
    method: 'GET',
    select: '*, torneo:torneos(*), categoria:categorias(id, nombre)',
    filters: { grupo_id: grupoId },
    order: { column: 'orden', ascending: true },
    skipAuth,
  });

  if (error) {
    logger.error('Error fetching grupo torneos:', error);
    return [];
  }

  return data || [];
}

/**
 * Get all groups for an organization, with basic torneo info for display.
 */
export async function getGruposConTorneos(organizacionId: string, skipAuth?: boolean): Promise<(GrupoCategorias & { torneos: GrupoCategoriaTorneo[] })[]> {
  const grupos = await getGrupos(organizacionId, skipAuth);
  if (grupos.length === 0) return [];

  const result: (GrupoCategorias & { torneos: GrupoCategoriaTorneo[] })[] = [];

  for (const grupo of grupos) {
    const torneos = await getGrupoTorneos(grupo.id, skipAuth);
    result.push({ ...grupo, torneos });
  }

  return result;
}

// Default config
const DEFAULT_CONFIG: TorneoConfig = getConfigTorneo();

/**
 * Create a grouped tournament with sub-tournaments for each category.
 * Steps:
 * 1. Validate all categories are youth
 * 2. Insert grupo_categorias record
 * 3. Create one torneo per category with grupo_id set
 * 4. Insert grupo_categoria_torneos linking records
 */
export async function createGrupo(
  organizacionId: string,
  input: CreateGrupoCategoriasForm
): Promise<{ grupo: GrupoCategorias | null; error: string | null }> {
  // 1. Validate categories are youth by fetching their names
  const categoriaIds = input.categorias.map(c => c.categoria_id);
  const { data: categoriasData, error: catError } = await restDirect<{ id: string; nombre: string }[]>('categorias', {
    method: 'GET',
    select: 'id, nombre',
    rawFilters: [`id=in.(${categoriaIds.join(',')})`],
  });

  if (catError || !categoriasData) {
    return { grupo: null, error: 'Error al obtener categorías' };
  }

  for (const cat of categoriasData) {
    if (!isYouthCategory(cat.nombre)) {
      return { grupo: null, error: `La categoría "${cat.nombre}" no es formativa. Solo se permiten categorías U21 e inferiores.` };
    }
  }

  if (categoriasData.length !== categoriaIds.length) {
    return { grupo: null, error: 'Algunas categorías no fueron encontradas' };
  }

  // 2. Build config
  const config: TorneoConfig = { ...DEFAULT_CONFIG, ...input.config };

  // 3. Insert grupo_categorias
  const { data: grupoData, error: grupoError } = await restDirect<GrupoCategorias[]>('grupo_categorias', {
    method: 'POST',
    body: {
      organizacion_id: organizacionId,
      nombre: input.nombre,
      temporada: new Date().getFullYear().toString(),
      descripcion: input.descripcion || null,
      tipo: input.tipo,
      estado: 'PROGRAMADO',
      participacion_obligatoria: input.participacion_obligatoria,
      config,
      fecha_inicio: input.fecha_inicio || null,
      fecha_fin: input.fecha_fin || null,
    },
  });

  if (grupoError || !grupoData) {
    return { grupo: null, error: humanizarErrorGrupo(grupoError?.message || '') };
  }

  const grupo = Array.isArray(grupoData) ? grupoData[0] : grupoData;

  // 4. Create one torneo per category
  const catMap = new Map(categoriasData.map(c => [c.id, c.nombre]));

  for (const catInput of input.categorias) {
    const catNombre = catMap.get(catInput.categoria_id) || '';

    // Create sub-tournament
    const { torneo, error: torneoError } = await createTorneo(organizacionId, {
      nombre: `${input.nombre} - ${catNombre}`,
      tipo: input.tipo,
      categoria: catNombre,
      categoria_id: catInput.categoria_id,
      fecha_inicio: input.fecha_inicio,
      fecha_fin: input.fecha_fin,
      config,
    });

    if (torneoError || !torneo) {
      logger.error(`Error creating sub-torneo for ${catNombre}:`, torneoError);
      // Clean up: delete the grupo (CASCADE will handle sub-records)
      await deleteGrupo(grupo.id);
      return { grupo: null, error: `Error al crear torneo para ${catNombre}: ${torneoError}` };
    }

    // Set grupo_id on the torneo
    await updateTorneo(torneo.id, { grupo_id: grupo.id } as any);

    // Insert grupo_categoria_torneos link
    const { error: linkError } = await restDirect('grupo_categoria_torneos', {
      method: 'POST',
      body: {
        grupo_id: grupo.id,
        torneo_id: torneo.id,
        categoria_id: catInput.categoria_id,
        orden: catInput.orden,
        cuenta_para_general: catInput.cuenta_para_general,
        hora_inicio: catInput.hora_inicio || null,
      },
    });

    if (linkError) {
      logger.error(`Error linking torneo ${torneo.id} to grupo:`, linkError);
      await deleteGrupo(grupo.id);
      return { grupo: null, error: humanizarErrorGrupo(linkError.message) };
    }
  }

  return { grupo, error: null };
}

/**
 * Update a grupo's basic info.
 */
export async function updateGrupo(
  grupoId: string,
  updates: Partial<Pick<GrupoCategorias, 'nombre' | 'descripcion' | 'fecha_inicio' | 'fecha_fin' | 'participacion_obligatoria'>> & { config?: Partial<TorneoConfig> }
): Promise<{ success: boolean; error: string | null }> {
  // If config is provided, merge with existing config
  let body: Record<string, unknown> = { ...updates, updated_at: new Date().toISOString() };

  if (updates.config) {
    // Fetch existing config to merge
    const existing = await getGrupo(grupoId);
    if (existing) {
      body.config = { ...existing.config, ...updates.config };
    }

    // Also update config on all sub-tournaments
    const torneos = await getGrupoTorneos(grupoId);
    for (const gt of torneos) {
      await updateTorneo(gt.torneo_id, { config: body.config as TorneoConfig });
    }
  }

  const { error } = await restDirect('grupo_categorias', {
    method: 'PATCH',
    filters: { id: grupoId },
    body,
  });

  if (error) {
    return { success: false, error: humanizarErrorGrupo(error.message) };
  }

  return { success: true, error: null };
}

/**
 * Delete a grupo and all its sub-tournaments (CASCADE).
 */
export async function deleteGrupo(grupoId: string): Promise<{ success: boolean; error: string | null }> {
  // First delete all sub-tournaments (they have their own CASCADE for partidos, etc.)
  const torneos = await getGrupoTorneos(grupoId);
  for (const gt of torneos) {
    // Delete partidos first, then the torneo
    await eliminarPartidosTorneo(gt.torneo_id);
    await restDirect('torneos', {
      method: 'DELETE',
      filters: { id: gt.torneo_id },
    });
  }

  // Then delete the grupo (CASCADE handles grupo_categoria_torneos)
  const { error } = await restDirect('grupo_categorias', {
    method: 'DELETE',
    filters: { id: grupoId },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// ============================================
// Club registration in groups
// ============================================

/**
 * Add a club to a grupo. If participacion_obligatoria, adds to ALL sub-tournaments.
 * Otherwise, only adds to specified category tournaments.
 */
export async function addClubToGrupo(
  grupoId: string,
  equipoId: string,
  categoriaIds?: string[]
): Promise<{ success: boolean; error: string | null }> {
  const grupo = await getGrupo(grupoId);
  if (!grupo) {
    return { success: false, error: 'Grupo no encontrado' };
  }

  const grupoTorneos = await getGrupoTorneos(grupoId);
  if (grupoTorneos.length === 0) {
    return { success: false, error: 'El grupo no tiene categorías configuradas' };
  }

  // Determine which sub-tournaments to add the club to
  let torneosToAdd: GrupoCategoriaTorneo[];

  if (grupo.participacion_obligatoria) {
    // Must add to ALL
    torneosToAdd = grupoTorneos;
  } else if (categoriaIds && categoriaIds.length > 0) {
    // Add only to specified categories
    torneosToAdd = grupoTorneos.filter(gt => categoriaIds.includes(gt.categoria_id));
  } else {
    return { success: false, error: 'Debe especificar al menos una categoría' };
  }

  // Add to each sub-tournament
  for (const gt of torneosToAdd) {
    const result = await addEquipoToTorneo(gt.torneo_id, equipoId);
    if (!result.success) {
      // Skip if already added (duplicate key)
      if (result.error?.includes('ya está en el torneo')) continue;
      return { success: false, error: `Error al agregar a ${gt.categoria?.nombre || 'categoría'}: ${result.error}` };
    }
  }

  return { success: true, error: null };
}

/**
 * Remove a club from a grupo (all sub-tournaments).
 */
export async function removeClubFromGrupo(
  grupoId: string,
  equipoId: string
): Promise<{ success: boolean; error: string | null }> {
  const grupoTorneos = await getGrupoTorneos(grupoId);

  for (const gt of grupoTorneos) {
    const result = await removeEquipoFromTorneo(gt.torneo_id, equipoId);
    if (!result.success && !result.error?.includes('tiene partidos')) {
      // If the team wasn't in this tournament, that's fine
      continue;
    }
    if (!result.success) {
      return { success: false, error: `Error al quitar de ${gt.categoria?.nombre || 'categoría'}: ${result.error}` };
    }
  }

  return { success: true, error: null };
}

/**
 * Get clubs registered in a grupo (union of all sub-tournament equipos).
 */
export async function getGrupoEquipos(grupoId: string, skipAuth?: boolean): Promise<TorneoEquipo[]> {
  const grupoTorneos = await getGrupoTorneos(grupoId, skipAuth);
  if (grupoTorneos.length === 0) return [];

  // Get equipos from the first sub-tournament as reference
  // (with obligatory participation, all sub-tournaments have the same clubs)
  const firstTorneo = grupoTorneos[0];
  return getTorneoEquipos(firstTorneo.torneo_id, skipAuth);
}

// ============================================
// Fixture generation for groups
// ============================================

/**
 * Options for generating a grouped fixture.
 */
export interface FixtureGrupoOptions {
  idaVuelta: boolean;
  diaSemana: number | null;
  // Per-category time slots (keyed by categoria_id)
  horasPorCategoria?: Record<string, string>;
  // Fallback hora if not specified per category
  horaInicio?: string;
}

/**
 * Generate a shared fixture for all categories in a grupo.
 * Uses the circle method to generate match structure ONCE,
 * then creates partidos in each sub-tournament with the same matchups.
 */
export async function generarFixtureGrupo(
  grupoId: string,
  organizacionId: string,
  options: FixtureGrupoOptions
): Promise<{ partidos: number; error: string | null }> {
  const grupo = await getGrupo(grupoId);
  if (!grupo) {
    return { partidos: 0, error: 'Grupo no encontrado' };
  }

  const grupoTorneos = await getGrupoTorneos(grupoId);
  if (grupoTorneos.length === 0) {
    return { partidos: 0, error: 'El grupo no tiene categorías configuradas' };
  }

  // Check no sub-tournament already has a fixture
  for (const gt of grupoTorneos) {
    const fixture = await tieneFixture(gt.torneo_id);
    if (fixture.tiene) {
      return { partidos: 0, error: `La categoría ${gt.categoria?.nombre || ''} ya tiene fixture generado` };
    }
  }

  // Collect the union of all teams across ALL sub-tournaments.
  // This ensures the fixture structure and home/away optimization consider
  // every club that participates in at least one category, not just the first one.
  const equiposByTorneo = new Map<string, string[]>();
  const allEquipoIdsSet = new Set<string>();

  for (const gt of grupoTorneos) {
    const equipos = await getTorneoEquipos(gt.torneo_id);
    const ids = equipos.map(e => e.equipo_id);
    equiposByTorneo.set(gt.torneo_id, ids);
    ids.forEach(id => allEquipoIdsSet.add(id));
  }

  const allEquipoIds = [...allEquipoIdsSet];

  if (allEquipoIds.length < 2) {
    return { partidos: 0, error: 'Se necesitan al menos 2 equipos' };
  }

  // Generate fixture STRUCTURE once using the full union of teams.
  // Home/away optimization runs on the complete set → better balance across categories.
  const estructura = generarEstructuraLiga(allEquipoIds, { idaVuelta: options.idaVuelta });

  // Fetch club addresses for auto-filling lugar
  const equipoDireccion = await getEquipoDireccionMap(allEquipoIds);

  // Calculate dates
  const fechaBase = grupo.fecha_inicio ? parseDateLocal(grupo.fecha_inicio) : new Date();
  let fechaJornada: Date;
  if (options.diaSemana !== null) {
    fechaJornada = getNextDayOfWeek(fechaBase, options.diaSemana);
  } else {
    fechaJornada = new Date(fechaBase);
  }

  // Map jornada → fecha (same dates for all categories)
  const jornadaFechas = new Map<number, string>();
  const jornadasOrdenadas = [...new Set(estructura.map(m => m.jornada))].sort((a, b) => a - b);
  const tempFecha = new Date(fechaJornada);
  for (const jornada of jornadasOrdenadas) {
    jornadaFechas.set(jornada, formatDateLocal(tempFecha));
    tempFecha.setDate(tempFecha.getDate() + 7);
  }

  // Create partidos for EACH sub-tournament, filtering to only the teams in that category.
  // Dates and jornada numbers are shared across all categories (consistent calendar).
  let totalPartidos = 0;

  for (const gt of grupoTorneos) {
    const equiposEnCategoria = new Set(equiposByTorneo.get(gt.torneo_id) ?? []);

    // Determine hora for this category
    const hora = options.horasPorCategoria?.[gt.categoria_id]
      || gt.hora_inicio
      || options.horaInicio
      || '20:00';

    // Only include matches where both teams participate in this category
    const partidos = estructura
      .filter(m => !m.esDescanso && equiposEnCategoria.has(m.localId) && equiposEnCategoria.has(m.visitanteId))
      .map(m => {
        const localDir = equipoDireccion.get(m.localId);
        return {
          torneo_id: gt.torneo_id,
          organizacion_id: organizacionId,
          equipo_local_id: m.localId,
          equipo_visitante_id: m.visitanteId,
          fecha: jornadaFechas.get(m.jornada) || formatDateLocal(new Date()),
          hora,
          jornada: m.jornada,
          estado: 'PROGRAMADO',
          set_actual: 0,
          sets_local: 0,
          sets_visitante: 0,
          lugar: localDir?.lugar || null,
          maps_url: localDir?.maps_url || null,
        };
      });

    if (partidos.length === 0) continue;

    // Insert partidos for this sub-tournament
    const { error } = await restDirect('partidos', {
      method: 'POST',
      body: partidos,
    });

    if (error) {
      logger.error(`Error inserting partidos for torneo ${gt.torneo_id}:`, error);
      // Rollback: delete already-inserted partidos
      for (const prevGt of grupoTorneos) {
        if (prevGt.torneo_id === gt.torneo_id) break;
        await eliminarPartidosTorneo(prevGt.torneo_id);
      }
      return { partidos: 0, error: `Error al crear partidos para ${gt.categoria?.nombre || 'categoría'}: ${humanizarErrorPartidos(error.message || error.details || '')}` };
    }

    totalPartidos += partidos.length;
  }

  return { partidos: totalPartidos, error: null };
}

/**
 * Delete fixture from ALL sub-tournaments in a grupo.
 */
export async function eliminarFixtureGrupo(
  grupoId: string
): Promise<{ success: boolean; error: string | null }> {
  const grupoTorneos = await getGrupoTorneos(grupoId);

  for (const gt of grupoTorneos) {
    const fixture = await tieneFixture(gt.torneo_id);
    if (fixture.tieneJugados) {
      return { success: false, error: `La categoría ${gt.categoria?.nombre || ''} tiene partidos jugados. No se puede eliminar el fixture.` };
    }
  }

  // Delete all categories in parallel (each is an independent tournament)
  const results = await Promise.all(
    grupoTorneos.map(gt => eliminarPartidosTorneo(gt.torneo_id))
  );

  const failed = results.findIndex(r => !r.success);
  if (failed !== -1) {
    return { success: false, error: `Error al eliminar partidos de ${grupoTorneos[failed].categoria?.nombre || 'categoría'}: ${results[failed].error}` };
  }

  return { success: true, error: null };
}

// ============================================
// Standings: General table
// ============================================

/**
 * Compute the general standings for a grupo.
 * Aggregates points from all categories where cuenta_para_general = true.
 * Uses the application-level getTablaPosiciones (same as individual tournaments).
 */
export async function getTablaGeneral(
  grupoId: string,
  skipAuth?: boolean
): Promise<TablaGeneralPosicion[]> {
  const grupoTorneos = await getGrupoTorneos(grupoId, skipAuth);
  if (grupoTorneos.length === 0) return [];

  // Get per-category standings for categories that count toward general
  const porCategoria: {
    categoria_nombre: string;
    torneo_id: string;
    cuenta: boolean;
    tabla: Record<string, { pts: number; pj: number; pg: number; pp: number; pf: number; pc: number; nombre: string; nombre_corto: string; escudo_url: string | null }>;
  }[] = [];

  for (const gt of grupoTorneos) {
    const tabla = await getTablaPosiciones(gt.torneo_id, skipAuth);
    const tablaMap: typeof porCategoria[0]['tabla'] = {};

    for (const row of tabla) {
      tablaMap[row.equipo_id] = {
        pts: row.pts,
        pj: row.pj,
        pg: row.pg,
        pp: row.pp,
        pf: row.pf,
        pc: row.pc,
        nombre: row.nombre,
        nombre_corto: row.nombre_corto,
        escudo_url: row.escudo_url,
      };
    }

    porCategoria.push({
      categoria_nombre: gt.categoria?.nombre || '',
      torneo_id: gt.torneo_id,
      cuenta: gt.cuenta_para_general,
      tabla: tablaMap,
    });
  }

  // Aggregate by equipo_id across categories that count
  const general: Record<string, TablaGeneralPosicion> = {};

  for (const cat of porCategoria) {
    for (const [equipoId, stats] of Object.entries(cat.tabla)) {
      if (!general[equipoId]) {
        general[equipoId] = {
          grupo_id: grupoId,
          equipo_id: equipoId,
          equipo_nombre: stats.nombre,
          nombre_corto: stats.nombre_corto,
          escudo_url: stats.escudo_url,
          pj: 0,
          pg: 0,
          pp: 0,
          pf: 0,
          pc: 0,
          dif: 0,
          pts: 0,
          posicion: 0,
          por_categoria: [],
        };
      }

      // Always add to per-category breakdown
      general[equipoId].por_categoria!.push({
        categoria_nombre: cat.categoria_nombre,
        torneo_id: cat.torneo_id,
        pts: stats.pts,
        pj: stats.pj,
        pg: stats.pg,
        pp: stats.pp,
      });

      // Only sum to general if this category counts
      if (cat.cuenta) {
        general[equipoId].pj += stats.pj;
        general[equipoId].pg += stats.pg;
        general[equipoId].pp += stats.pp;
        general[equipoId].pf += stats.pf;
        general[equipoId].pc += stats.pc;
        general[equipoId].pts += stats.pts;
      }
    }
  }

  // Calculate dif, sort, and assign positions
  const resultado = Object.values(general).map(t => ({
    ...t,
    dif: t.pf - t.pc,
  }));

  resultado.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.dif !== a.dif) return b.dif - a.dif;
    return b.pf - a.pf;
  });

  resultado.forEach((t, i) => {
    t.posicion = i + 1;
  });

  return resultado;
}

// ============================================
// State management
// ============================================

/**
 * Update grupo estado and cascade to all sub-tournaments.
 */
export async function updateGrupoEstado(
  grupoId: string,
  estado: EstadoTorneo
): Promise<{ success: boolean; error: string | null }> {
  // Update grupo
  const { error: grupoError } = await restDirect('grupo_categorias', {
    method: 'PATCH',
    filters: { id: grupoId },
    body: { estado, updated_at: new Date().toISOString() },
  });

  if (grupoError) {
    return { success: false, error: humanizarErrorGrupo(grupoError.message) };
  }

  // Cascade to sub-tournaments
  const grupoTorneos = await getGrupoTorneos(grupoId);
  for (const gt of grupoTorneos) {
    const result = await updateTorneo(gt.torneo_id, { estado });
    if (!result.success) {
      logger.error(`Error updating torneo ${gt.torneo_id} estado:`, result.error);
    }
  }

  return { success: true, error: null };
}

/**
 * Toggle whether a category counts for the general standings table.
 */
export async function updateCategoriaCuentaGeneral(
  grupoCategoriaTorneoId: string,
  cuentaParaGeneral: boolean
): Promise<{ success: boolean; error: string | null }> {
  const { error } = await restDirect('grupo_categoria_torneos', {
    method: 'PATCH',
    filters: { id: grupoCategoriaTorneoId },
    body: { cuenta_para_general: cuentaParaGeneral },
  });

  if (error) {
    return { success: false, error: humanizarErrorGrupo(error.message) };
  }

  return { success: true, error: null };
}

/**
 * Check if all sub-tournaments in a grupo are finalized.
 * If so, auto-finalize the grupo.
 */
export async function verificarAutoFinalizarGrupo(grupoId: string): Promise<boolean> {
  const grupoTorneos = await getGrupoTorneos(grupoId);
  if (grupoTorneos.length === 0) return false;

  for (const gt of grupoTorneos) {
    const torneo = await getTorneo(gt.torneo_id);
    if (!torneo || torneo.estado !== 'FINALIZADO') {
      return false;
    }
  }

  // All sub-tournaments finalized
  await restDirect('grupo_categorias', {
    method: 'PATCH',
    filters: { id: grupoId },
    body: { estado: 'FINALIZADO', updated_at: new Date().toISOString() },
  });

  logger.debug(`🏆 Grupo ${grupoId} auto-finalizado (todas las categorías completadas)`);
  return true;
}

/**
 * Get the grupo_id for a torneo, if it belongs to a group.
 */
export async function getGrupoIdForTorneo(torneoId: string, skipAuth?: boolean): Promise<string | null> {
  const { data, error } = await restDirect<{ grupo_id: string | null }>('torneos', {
    method: 'GET',
    select: 'grupo_id',
    filters: { id: torneoId },
    single: true,
    skipAuth,
  });

  if (error || !data) return null;
  return data.grupo_id;
}

// ============================================
// Private helpers
// ============================================

function formatDateLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateLocal(dateStr: string): Date {
  return new Date(dateStr + 'T00:00:00');
}

function getNextDayOfWeek(date: Date, dayOfWeek: number): Date {
  const result = new Date(date);
  const currentDay = result.getDay();
  const daysUntil = (dayOfWeek - currentDay + 7) % 7;
  result.setDate(result.getDate() + (daysUntil === 0 ? 0 : daysUntil));
  return result;
}
