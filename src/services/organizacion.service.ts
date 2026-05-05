import { logger } from '../utils/logger';
import { supabase, restDirect } from './supabase';

export interface OrgConfig {
  color_primario?: string;
  color_secundario?: string;
  color_fondo?: string;
  color_header?: string;
  color_texto?: string;
  logo_url?: string;
  favicon_url?: string;
  mostrar_powered_by?: boolean;
}

export interface Organizacion {
  id: string;
  nombre: string;
  slug: string;
  subdominio: string | null;
  dominio_propio: string | null;
  logo_url: string | null;
  direccion: string | null;
  telefono: string | null;
  email: string | null;
  sitio_web: string | null;
  activa: boolean;
  limite_torneos: number;
  limite_clubes: number;
  limite_jugadores: number;
  limite_partidos_mes: number;
  plan: string;
  estadisticas_avanzadas_habilitadas: boolean;
  config: OrgConfig | null;
  torneos_count: number;
  clubes_count: number;
  jugadores_count: number;
  created_at: string;
  updated_at: string;
}

export interface OrganizacionInput {
  nombre: string;
  slug: string;
  subdominio?: string;
  dominio_propio?: string;
  logo_url?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  sitio_web?: string;
  activa?: boolean;
  limite_torneos?: number;
  limite_clubes?: number;
  limite_jugadores?: number;
  limite_partidos_mes?: number;
  plan?: string;
  estadisticas_avanzadas_habilitadas?: boolean;
  config?: OrgConfig;
}

// Obtener todas las organizaciones (solo superadmin)
// Usa restDirect para evitar congelamiento al volver de minimizar
export async function getOrganizaciones(): Promise<Organizacion[]> {
  const { data, error } = await restDirect<Organizacion[]>('organizaciones', {
    method: 'GET',
    select: '*',
    order: { column: 'nombre', ascending: true },
  });

  if (error) {
    logger.error('Error fetching organizaciones:', error);
    return [];
  }

  return data || [];
}

// Obtener una organización por ID
export async function getOrganizacion(id: string): Promise<Organizacion | null> {
  const { data, error } = await supabase
    .from('organizaciones')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    logger.error('Error fetching organizacion:', error);
    return null;
  }

  return data;
}

// Obtener una organización por slug
export async function getOrganizacionBySlug(slug: string): Promise<Organizacion | null> {
  const { data, error } = await supabase
    .from('organizaciones')
    .select('*')
    .eq('slug', slug)
    .single();

  if (error) {
    logger.error('Error fetching organizacion by slug:', error);
    return null;
  }

  return data;
}

// Crear nueva organización
export async function createOrganizacion(input: OrganizacionInput): Promise<{ org: Organizacion | null; error: string | null }> {
  // Validar slug único
  const { data: existing } = await supabase
    .from('organizaciones')
    .select('id')
    .eq('slug', input.slug)
    .single();

  if (existing) {
    return { org: null, error: 'El slug ya está en uso' };
  }

  const insertData: Record<string, any> = {
    nombre: input.nombre,
    slug: input.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    logo_url: input.logo_url || null,
    direccion: input.direccion || null,
    telefono: input.telefono || null,
    email: input.email || null,
    sitio_web: input.sitio_web || null,
    activa: input.activa ?? true,
    limite_torneos: input.limite_torneos ?? 5,
    limite_clubes: input.limite_clubes ?? 50,
    limite_jugadores: input.limite_jugadores ?? 500,
    limite_partidos_mes: input.limite_partidos_mes ?? 100,
    plan: input.plan ?? 'basico',
  };

  if (input.subdominio) insertData.subdominio = input.subdominio;
  if (input.config) insertData.config = input.config;

  const { data, error } = await supabase
    .from('organizaciones')
    .insert(insertData)
    .select()
    .single();

  if (error) {
    return { org: null, error: error.message };
  }

  return { org: data, error: null };
}

// Actualizar organización
export async function updateOrganizacion(
  id: string,
  updates: Partial<OrganizacionInput>
): Promise<{ success: boolean; error: string | null }> {
  // Si cambia el slug, verificar que sea único
  if (updates.slug) {
    const { data: existing } = await supabase
      .from('organizaciones')
      .select('id')
      .eq('slug', updates.slug)
      .neq('id', id)
      .single();

    if (existing) {
      return { success: false, error: 'El slug ya está en uso' };
    }
    updates.slug = updates.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  }

  const { error } = await supabase
    .from('organizaciones')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// Eliminar organización
export async function deleteOrganizacion(id: string): Promise<{ success: boolean; error: string | null }> {
  // Verificar que no tenga datos asociados
  const { data: torneos } = await supabase
    .from('torneos')
    .select('id')
    .eq('organizacion_id', id)
    .limit(1);

  if (torneos && torneos.length > 0) {
    return { success: false, error: 'No se puede eliminar: tiene torneos asociados' };
  }

  const { error } = await supabase
    .from('organizaciones')
    .delete()
    .eq('id', id);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, error: null };
}

// Obtener estadísticas de una organización
// Usa restDirect para evitar congelamiento al volver de minimizar
export async function getOrganizacionStats(id: string): Promise<{
  torneos: number;
  clubes: number;
  jugadores: number;
  partidosEsteMes: number;
  partidosTotal: number;
  usuarios: number;
} | null> {
  const [torneos, clubes, jugadores, partidos, usuarios] = await Promise.all([
    restDirect<{ id: string; grupo_id: string | null }[]>('torneos', { method: 'GET', select: 'id, grupo_id', filters: { organizacion_id: id } }),
    restDirect<{ id: string }[]>('equipos', { method: 'GET', select: 'id', filters: { organizacion_id: id } }),
    restDirect<{ id: string }[]>('jugadores', { method: 'GET', select: 'id', filters: { organizacion_id: id } }),
    // partidos no tiene organizacion_id, filtrar via torneo
    // Usamos fecha (fecha programada) en lugar de created_at
    restDirect<{ id: string; fecha: string }[]>('partidos', {
      method: 'GET',
      select: 'id,fecha,torneo:torneos!inner(organizacion_id)',
      rawFilters: [`torneo.organizacion_id=eq.${id}`],
    }),
    restDirect<{ id: string }[]>('usuarios', { method: 'GET', select: 'id', filters: { organizacion_id: id } }),
  ]);

  // Calcular partidos programados para este mes (por fecha de partido, no de creación)
  const ahora = new Date();
  const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const finMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0);

  const partidosEsteMes = partidos.data?.filter(p => {
    if (!p.fecha) return false;
    const fechaPartido = new Date(p.fecha + 'T00:00:00');
    return fechaPartido >= inicioMes && fechaPartido <= finMes;
  }).length || 0;

  // Count tournaments using grouped logic: each grupo counts as ceil(categories / 2)
  let torneosCount = 0;
  if (torneos.data) {
    const standalone = torneos.data.filter(t => !t.grupo_id).length;
    const grupoMap = new Map<string, number>();
    for (const t of torneos.data) {
      if (t.grupo_id) {
        grupoMap.set(t.grupo_id, (grupoMap.get(t.grupo_id) || 0) + 1);
      }
    }
    let grouped = 0;
    for (const count of grupoMap.values()) {
      grouped += Math.ceil(count / 2);
    }
    torneosCount = standalone + grouped;
  }

  return {
    torneos: torneosCount,
    clubes: clubes.data?.length || 0,
    jugadores: jugadores.data?.length || 0,
    partidosEsteMes,
    partidosTotal: partidos.data?.length || 0,
    usuarios: usuarios.data?.length || 0,
  };
}

// Obtener usuarios de una organización
// Usa restDirect para evitar congelamiento al volver de minimizar
export async function getUsuariosOrganizacion(orgId: string) {
  const { data, error } = await restDirect<any[]>('usuarios', {
    method: 'GET',
    select: '*,club:equipos(id,nombre,nombre_corto)',
    filters: { organizacion_id: orgId },
    order: { column: 'rol', ascending: true },
  });

  if (error) {
    logger.error('Error fetching usuarios:', error);
    return [];
  }

  // Secondary sort by nombre (restDirect only supports single order column)
  return (data || []).sort((a, b) => {
    if (a.rol !== b.rol) return a.rol.localeCompare(b.rol);
    return (a.nombre || '').localeCompare(b.nombre || '');
  });
}

// Planes disponibles
// limite_torneos: máx torneos activos (EN_CURSO) simultáneos
// limite_clubes: pool total de inscripciones equipo-torneo en torneos activos
// limite_jugadores y limite_partidos_mes: se mantienen en DB pero no se validan actualmente
export const PLANES = {
  basico: {
    nombre: 'Básico',
    limite_torneos: 5,
    limite_clubes: 50,
    limite_jugadores: 500,
    limite_partidos_mes: 100,
  },
  profesional: {
    nombre: 'Profesional',
    limite_torneos: 20,
    limite_clubes: 300,
    limite_jugadores: 1500,
    limite_partidos_mes: 300,
  },
  premium: {
    nombre: 'Premium',
    limite_torneos: 40,
    limite_clubes: 800,
    limite_jugadores: 5000,
    limite_partidos_mes: 1000,
  },
  ilimitado: {
    nombre: 'Ilimitado',
    limite_torneos: 99999,
    limite_clubes: 99999,
    limite_jugadores: 99999,
    limite_partidos_mes: 99999,
  },
};
