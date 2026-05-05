import { logger } from '../utils/logger';
import { restDirect } from './supabase';
import type { TorneoConfig } from '../types';
import { getConfigTorneo } from '../types';
import { getTorneo, getTorneoEquipos } from './torneo.crud.service';
import type { Torneo } from './torneo.crud.service';

const DEFAULT_CONFIG_STANDINGS: TorneoConfig = getConfigTorneo();

// Obtener partidos de un torneo
export async function getPartidosTorneo(torneoId: string, skipAuth?: boolean) {
  const { data, error } = await restDirect<any[]>('partidos', {
    method: 'GET',
    select: '*, equipo_local:equipos!equipo_local_id(id, nombre, nombre_corto, escudo_url), equipo_visitante:equipos!equipo_visitante_id(id, nombre, nombre_corto, escudo_url)',
    filters: { torneo_id: torneoId },
    order: { column: 'fecha', ascending: true },
    skipAuth,
  });

  if (error) {
    logger.error('Error fetching partidos:', error);
    return [];
  }

  return data || [];
}

// Sincronizar equipos del torneo desde partidos
// Si hay partidos pero no hay equipos en torneo_equipos, los agrega automáticamente
async function syncEquiposFromPartidos(torneoId: string, skipAuth?: boolean) {
  // Public/anon users should never write data - skip sync entirely
  if (skipAuth) return;

  // Obtener todos los partidos del torneo
  const partidos = await getPartidosTorneo(torneoId);
  if (partidos.length === 0) return;

  // Obtener equipos únicos de los partidos
  const equipoIds = new Set<string>();
  partidos.forEach((p: any) => {
    equipoIds.add(p.equipo_local_id);
    equipoIds.add(p.equipo_visitante_id);
  });

  // Verificar cuáles equipos ya están en torneo_equipos
  const { data: existentes } = await restDirect<{ equipo_id: string }[]>('torneo_equipos', {
    method: 'GET',
    select: 'equipo_id',
    filters: { torneo_id: torneoId },
  });

  const existentesIds = new Set(existentes?.map((e: any) => e.equipo_id) || []);

  // Agregar los equipos que faltan
  const equiposNuevos = Array.from(equipoIds).filter(id => !existentesIds.has(id));

  if (equiposNuevos.length > 0) {
    logger.debug(`🔄 Sincronizando ${equiposNuevos.length} equipos al torneo ${torneoId}`);
    await restDirect('torneo_equipos', {
      method: 'POST',
      body: equiposNuevos.map(equipo_id => ({
        torneo_id: torneoId,
        equipo_id: equipo_id,
        grupo: null
      })),
    });
  }
}

// Obtener tabla de posiciones
export async function getTablaPosiciones(torneoId: string, skipAuth?: boolean) {
  // Sincronizar equipos desde partidos si es necesario
  await syncEquiposFromPartidos(torneoId, skipAuth);

  const partidos = await getPartidosTorneo(torneoId, skipAuth);
  const equipos = await getTorneoEquipos(torneoId, skipAuth);
  const torneo = await getTorneo(torneoId, skipAuth);

  // Merge config with defaults to ensure all values are present
  const savedConfig = torneo?.config as Partial<TorneoConfig> || {};
  const config: TorneoConfig = {
    ...DEFAULT_CONFIG_STANDINGS,
    ...savedConfig,
  };

  // Inicializar tabla
  const tabla: Record<string, {
    equipo_id: string;
    nombre: string;
    nombre_corto: string;
    escudo_url: string | null;
    pj: number;
    pg: number;
    pe: number;
    pp: number;
    pf: number;
    pc: number;
    dif: number;
    pts: number;
  }> = {};

  equipos.forEach((te) => {
    if (te.equipo) {
      tabla[te.equipo_id] = {
        equipo_id: te.equipo_id,
        nombre: te.equipo.nombre,
        nombre_corto: te.equipo.nombre_corto,
        escudo_url: te.equipo.escudo_url,
        pj: 0,
        pg: 0,
        pe: 0,
        pp: 0,
        pf: 0,
        pc: 0,
        dif: 0,
        pts: 0,
      };
    }
  });

  // Puntos por resultado (con fallback por seguridad)
  const ptsVictoria = config.puntos_victoria ?? 2;
  const ptsDerrota = config.puntos_derrota ?? 1;
  const ptsNoPresentarse = config.puntos_nopresentarse ?? 0;

  // Calcular estadísticas
  partidos.forEach((p: any) => {
    // Aceptar tanto 'FINALIZADO' como 'finalizado'
    if (p.estado?.toUpperCase() !== 'FINALIZADO') return;

    const local = tabla[p.equipo_local_id];
    const visitante = tabla[p.equipo_visitante_id];

    if (!local || !visitante) return;

    // Partidos jugados
    local.pj++;
    visitante.pj++;

    // Puntos a favor/contra
    local.pf += p.sets_local || 0;
    local.pc += p.sets_visitante || 0;
    visitante.pf += p.sets_visitante || 0;
    visitante.pc += p.sets_local || 0;

    // Resultado
    if (p.sets_local > p.sets_visitante) {
      local.pg++;
      local.pts += ptsVictoria;
      visitante.pp++;
      // Walkover: el que no se presentó recibe puntos_nopresentarse en vez de puntos_derrota
      visitante.pts += p.walkover === 'visitante' ? ptsNoPresentarse : ptsDerrota;
    } else if (p.sets_local < p.sets_visitante) {
      visitante.pg++;
      visitante.pts += ptsVictoria;
      local.pp++;
      local.pts += p.walkover === 'local' ? ptsNoPresentarse : ptsDerrota;
    }
  });

  // Calcular diferencia y ordenar
  const resultado = Object.values(tabla).map((t) => ({
    ...t,
    dif: t.pf - t.pc,
  }));

  resultado.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.dif !== a.dif) return b.dif - a.dif;
    return b.pf - a.pf;
  });

  return resultado;
}

// Obtener equipos ordenados según posiciones de una liga (para playoffs)
export async function getEquiposSegunPosicionLiga(ligaId: string): Promise<{ equipoIds: string[]; posiciones: Map<string, number> }> {
  const tabla = await getTablaPosiciones(ligaId);

  if (!tabla || tabla.length === 0) {
    return { equipoIds: [], posiciones: new Map() };
  }

  const equipoIds = tabla.map(t => t.equipo_id);
  const posiciones = new Map<string, number>();
  tabla.forEach((t, index) => {
    posiciones.set(t.equipo_id, index + 1);
  });

  return { equipoIds, posiciones };
}

// Obtener ligas de la misma organización (para selector de playoffs)
export async function getLigasParaPlayoffs(organizacionId: string): Promise<Torneo[]> {
  const { data, error } = await restDirect<Torneo[]>('torneos', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: organizacionId, tipo: 'liga' },
    order: { column: 'fecha_inicio', ascending: false },
  });

  if (error) {
    logger.error('Error fetching ligas para playoffs:', error);
    return [];
  }

  // Solo retornar ligas con al menos algunos partidos jugados (no vacías)
  return data || [];
}
