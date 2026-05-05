// ============================================
// BuzzerLive - Informes Arbitrales Service
// ============================================

import { restDirect } from './supabase';
import { logger } from '../utils/logger';
import type { InformeConDatos } from '../types';

// ============================================
// Queries
// ============================================

const INFORME_SELECT = `
  *,
  partido:partidos!partido_id(id, fecha, sets_local, sets_visitante, resultado_en_revision, equipo_local:equipos!equipo_local_id(nombre_corto), equipo_visitante:equipos!equipo_visitante_id(nombre_corto)),
  equipo_1:equipos!equipo_1_id(nombre, nombre_corto),
  equipo_2:equipos!equipo_2_id(nombre, nombre_corto)
`;

// Get all informes for an org (admin view)
export async function getInformesAdmin(organizacionId: string): Promise<InformeConDatos[]> {
  const { data, error } = await restDirect<InformeConDatos[]>('informes_arbitrales', {
    method: 'GET',
    select: INFORME_SELECT,
    filters: { organizacion_id: organizacionId },
    order: { column: 'created_at', ascending: false },
  });

  if (error) {
    logger.error('Error loading informes:', error);
    throw error;
  }
  return data || [];
}

// Get informes for a specific club (club view)
export async function getInformesClub(clubId: string): Promise<InformeConDatos[]> {
  const { data, error } = await restDirect<InformeConDatos[]>('informes_arbitrales', {
    method: 'GET',
    select: INFORME_SELECT,
    rawFilters: [`or=(equipo_1_id.eq.${clubId},equipo_2_id.eq.${clubId})`],
    order: { column: 'created_at', ascending: false },
  });

  if (error) {
    logger.error('Error loading informes club:', error);
    throw error;
  }
  return data || [];
}

// Count informes needing admin attention (have descargos to review)
export async function contarInformesPendientesAdmin(organizacionId: string): Promise<number> {
  const { data, error } = await restDirect<any[]>('informes_arbitrales', {
    method: 'GET',
    select: 'id',
    filters: { organizacion_id: organizacionId, estado: 'NOTIFICADO' },
  });

  if (error) return 0;
  // Count those that have at least one descargo submitted
  return data?.length || 0;
}

// Count informes where club needs to submit descargo
export async function contarInformesPendientesClub(clubId: string): Promise<number> {
  const { data, error } = await restDirect<any[]>('informes_arbitrales', {
    method: 'GET',
    select: 'id, equipo_1_id, equipo_2_id, descargo_equipo_1, descargo_equipo_2',
    rawFilters: [
      `or=(equipo_1_id.eq.${clubId},equipo_2_id.eq.${clubId})`,
      `estado=eq.NOTIFICADO`,
    ],
  });

  if (error) return 0;
  // Count informes where this club hasn't submitted descargo yet
  return (data || []).filter(inf => {
    if (inf.equipo_1_id === clubId && !inf.descargo_equipo_1) return true;
    if (inf.equipo_2_id === clubId && !inf.descargo_equipo_2) return true;
    return false;
  }).length;
}

// ============================================
// Mutations
// ============================================

// Admin: Create a manual informe
export async function crearInforme(informe: {
  organizacion_id: string;
  titulo: string;
  descripcion: string;
  equipo_1_id?: string;
  equipo_2_id?: string;
  partido_id?: string;
}): Promise<any> {
  const { data, error } = await restDirect('informes_arbitrales', {
    method: 'POST',
    body: {
      ...informe,
      origen: 'MANUAL',
      estado: 'BORRADOR',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    single: true,
  });

  if (error) {
    logger.error('Error creating informe:', error);
    throw error;
  }
  return data;
}

// Admin: Notify clubs (BORRADOR → NOTIFICADO)
export async function notificarInforme(
  informeId: string,
  plazoDescargo: string,
): Promise<void> {
  const { error } = await restDirect('informes_arbitrales', {
    method: 'PATCH',
    filters: { id: informeId },
    body: {
      estado: 'NOTIFICADO',
      fecha_notificacion: new Date().toISOString(),
      plazo_descargo: plazoDescargo,
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// Club: Submit descargo for their club
export async function presentarDescargoInforme(
  informeId: string,
  clubId: string,
  descargo: string,
  descargoExistente?: string | null,
): Promise<void> {
  // First, get the informe to determine if the club is equipo_1 or equipo_2
  const { data: informe, error: fetchError } = await restDirect<any>('informes_arbitrales', {
    method: 'GET',
    select: 'equipo_1_id, equipo_2_id',
    filters: { id: informeId },
    single: true,
  });

  if (fetchError || !informe) throw fetchError || new Error('Informe no encontrado');

  const nuevoDescargo = descargoExistente
    ? `${descargoExistente}\n\n--- Agregado ${new Date().toLocaleString('es-AR')} ---\n${descargo}`
    : descargo;

  const body: Record<string, any> = { updated_at: new Date().toISOString() };
  if (informe.equipo_1_id === clubId) {
    body.descargo_equipo_1 = nuevoDescargo;
    body.fecha_descargo_equipo_1 = new Date().toISOString();
  } else if (informe.equipo_2_id === clubId) {
    body.descargo_equipo_2 = nuevoDescargo;
    body.fecha_descargo_equipo_2 = new Date().toISOString();
  } else {
    throw new Error('El club no está involucrado en este informe');
  }

  const { error } = await restDirect('informes_arbitrales', {
    method: 'PATCH',
    filters: { id: informeId },
    body,
  });

  if (error) throw error;
}

// Admin: Edit informe details
export async function editarInforme(
  informeId: string,
  data: { titulo?: string; descripcion?: string; equipo_1_id?: string; equipo_2_id?: string },
): Promise<void> {
  const { error } = await restDirect('informes_arbitrales', {
    method: 'PATCH',
    filters: { id: informeId },
    body: { ...data, updated_at: new Date().toISOString() },
  });

  if (error) throw error;
}

// Admin: Resolve informe
export async function resolverInforme(
  informeId: string,
  resolucion: string,
): Promise<void> {
  const { error } = await restDirect('informes_arbitrales', {
    method: 'PATCH',
    filters: { id: informeId },
    body: {
      estado: 'RESUELTO',
      resolucion,
      fecha_resolucion: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// Admin: Archive informe
export async function archivarInforme(informeId: string): Promise<void> {
  const { error } = await restDirect('informes_arbitrales', {
    method: 'PATCH',
    filters: { id: informeId },
    body: {
      estado: 'ARCHIVADO',
      updated_at: new Date().toISOString(),
    },
  });

  if (error) throw error;
}

// ============================================
// Auto-create from match finalization
// ============================================

export async function crearInformeDesdePartido(
  partidoId: string,
  organizacionId: string,
  informeArbitral: string,
  bajoProtesta: string,
  equipoLocalId: string | null,
  equipoVisitanteId: string | null,
): Promise<void> {
  // Check idempotency: don't create if one already exists for this partido
  const { data: existing } = await restDirect<any[]>('informes_arbitrales', {
    method: 'GET',
    select: 'id',
    filters: { partido_id: partidoId },
  });
  if (existing && existing.length > 0) return;

  // Map tournament roster equipo IDs → parent club IDs
  const equipoIds = [equipoLocalId, equipoVisitanteId].filter(Boolean) as string[];
  let equipoMap = new Map<string, { clubId: string; nombre: string }>();

  if (equipoIds.length > 0) {
    const { data: equipos } = await restDirect<any[]>('equipos', {
      method: 'GET',
      select: 'id, club, nombre, nombre_corto',
      rawFilters: [`id=in.(${equipoIds.join(',')})`],
    });

    for (const eq of equipos || []) {
      equipoMap.set(eq.id, { clubId: eq.club || eq.id, nombre: eq.nombre_corto || eq.nombre || '' });
    }
  }

  const localInfo = equipoLocalId ? equipoMap.get(equipoLocalId) : null;
  const visitanteInfo = equipoVisitanteId ? equipoMap.get(equipoVisitanteId) : null;

  // Resolve referee name from partido's juez_1_id or arbitro_principal
  let arbitroNombre: string | null = null;
  const { data: partido } = await restDirect<any>('partidos', {
    method: 'GET',
    select: 'juez_1_id, arbitro_principal',
    filters: { id: partidoId },
    single: true,
  });
  if (partido?.juez_1_id) {
    const { data: juez } = await restDirect<any>('jueces', {
      method: 'GET',
      select: 'nombre, apellido',
      filters: { id: partido.juez_1_id },
      single: true,
    });
    if (juez) arbitroNombre = `${juez.apellido}, ${juez.nombre}`;
  }
  if (!arbitroNombre && partido?.arbitro_principal) {
    arbitroNombre = partido.arbitro_principal;
  }

  // Build title and description
  const titulo = `Informe arbitral - ${localInfo?.nombre || '?'} vs ${visitanteInfo?.nombre || '?'}`;
  let descripcion = '';
  if (informeArbitral.trim()) {
    descripcion += informeArbitral.trim();
  }
  if (bajoProtesta.trim()) {
    descripcion += `\n\n--- Bajo protesta ---\n${bajoProtesta.trim()}`;
  }

  // Get plazo descargo from org config (default 5 days)
  let plazoDias = 5;
  const { data: org } = await restDirect<any>('organizaciones', {
    method: 'GET',
    select: 'config',
    filters: { id: organizacionId },
    single: true,
  });
  if (org?.config?.plazo_descargo_dias) {
    plazoDias = org.config.plazo_descargo_dias;
  }

  const plazoDate = new Date();
  plazoDate.setDate(plazoDate.getDate() + plazoDias);

  const { error } = await restDirect('informes_arbitrales', {
    method: 'POST',
    body: {
      organizacion_id: organizacionId,
      partido_id: partidoId,
      origen: 'PLANILLA',
      titulo,
      descripcion: descripcion || 'Sin detalles',
      estado: 'NOTIFICADO', // Planilla informes go directly to clubs
      equipo_1_id: localInfo?.clubId || null,
      equipo_2_id: visitanteInfo?.clubId || null,
      arbitro_nombre: arbitroNombre,
      fecha_notificacion: new Date().toISOString(),
      plazo_descargo: plazoDate.toISOString().split('T')[0],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    single: true,
  });

  if (error) {
    logger.error(`[crearInformeDesdePartido] Error creating informe for partido ${partidoId}:`, error);
    throw error;
  }

  logger.debug(`[crearInformeDesdePartido] Created informe for partido ${partidoId}, equipo_1=${localInfo?.clubId}, equipo_2=${visitanteInfo?.clubId}, arbitro=${arbitroNombre}`);
}
