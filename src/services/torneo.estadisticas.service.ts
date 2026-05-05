import { restDirect } from './supabase';

export interface JugadorStatsTorneo {
  jugador_id: string;
  nombre: string;
  apellido: string;
  numero: number;
  foto_url: string | null;
  partidos_jugados: number;
  puntos: number;
  puntos_promedio: number;
  tl_convertidos: number;
  tl_intentados: number;
  tl_pct: number;
  t2_convertidos: number;
  t2_intentados: number;
  t2_pct: number;
  t3_convertidos: number;
  t3_intentados: number;
  t3_pct: number;
  rebotes: number;
  asistencias: number;
  robos: number;
  bloqueos: number;
  perdidas: number;
  faltas: number;
  faltas_recibidas: number;
  pir: number;
  pir_promedio: number;
}

export interface EquipoStatsTorneo {
  equipo_id: string;
  equipo_nombre: string;
  equipo_nombre_corto: string;
  equipo_escudo: string | null;
  partidos_jugados: number;
  victorias: number;
  derrotas: number;
  puntos_favor: number;
  puntos_contra: number;
  puntos_promedio: number;
  puntos_contra_promedio: number;
  // Totales de tiro
  tl_convertidos: number;
  tl_intentados: number;
  tl_pct: number;
  t2_convertidos: number;
  t2_intentados: number;
  t2_pct: number;
  t3_convertidos: number;
  t3_intentados: number;
  t3_pct: number;
  // Secundarias
  rebotes: number;
  asistencias: number;
  robos: number;
  bloqueos: number;
  perdidas: number;
  // Jugadores
  jugadores: JugadorStatsTorneo[];
  // Líderes
  liderPuntos: JugadorStatsTorneo | null;
  liderRebotes: JugadorStatsTorneo | null;
  liderAsistencias: JugadorStatsTorneo | null;
  liderPIR: JugadorStatsTorneo | null;
}

export interface TorneoLeader {
  jugador_id: string;
  nombre: string;
  apellido: string;
  numero: number;
  foto_url: string | null;
  equipo_nombre: string;
  equipo_nombre_corto: string;
  equipo_escudo: string | null;
  valor: number;
}

export interface TorneoLeaders {
  pir: TorneoLeader[];
  puntos: TorneoLeader[];
  t2_convertidos: TorneoLeader[];
  t3_convertidos: TorneoLeader[];
  rebotes: TorneoLeader[];
  asistencias: TorneoLeader[];
  robos: TorneoLeader[];
  bloqueos: TorneoLeader[];
}

export interface ClubGlobalStats {
  club_id: string;
  club_nombre: string;
  club_nombre_corto: string;
  club_escudo: string | null;
  partidos_jugados: number;
  victorias: number;
  derrotas: number;
  puntos_favor: number;
  puntos_contra: number;
  // Totales de tiro
  tl_convertidos: number;
  tl_intentados: number;
  tl_pct: number;
  t2_convertidos: number;
  t2_intentados: number;
  t2_pct: number;
  t3_convertidos: number;
  t3_intentados: number;
  t3_pct: number;
  // Secundarias
  rebotes: number;
  asistencias: number;
  robos: number;
  bloqueos: number;
  perdidas: number;
  // Jugadores
  jugadores: JugadorStatsTorneo[];
  // Líderes
  liderPuntos: JugadorStatsTorneo | null;
  liderRebotes: JugadorStatsTorneo | null;
  liderAsistencias: JugadorStatsTorneo | null;
  liderPIR: JugadorStatsTorneo | null;
}

// @deprecated - Usar categorías dinámicas de la tabla 'categorias' via categoria.service.ts
// Se mantiene como fallback hasta que todos los torneos tengan categoria_id
export const CATEGORIAS = [
  // Masculino
  'Masc U13',
  'Masc U15',
  'Masc U17',
  'Masc U19',
  'Masc U21',
  'Masc Mayores',
  'Masc Senior +35',
  'Masc Senior +45',
  // Femenino
  'Fem U13',
  'Fem U15',
  'Fem U17',
  'Fem U19',
  'Fem U21',
  'Fem Mayores',
  'Fem Senior +35',
  'Fem Senior +45',
];

export async function getEquipoStatsTorneo(
  torneoId: string | string[],
  equipoId: string,
  skipAuth?: boolean
): Promise<EquipoStatsTorneo | null> {
  // 1. Obtener datos del equipo
  const { data: equipo, error: errorEquipo } = await restDirect<{
    id: string;
    nombre: string;
    nombre_corto: string;
    escudo_url: string | null;
  }>('equipos', {
    method: 'GET',
    select: 'id, nombre, nombre_corto, escudo_url',
    filters: { id: equipoId },
    single: true,
    skipAuth,
  });

  if (errorEquipo || !equipo) return null;

  // 2. Obtener partidos del equipo en el torneo(s) (solo finalizados)
  const torneoIds = Array.isArray(torneoId) ? torneoId : [torneoId];
  const torneoFilter = [`torneo_id=in.(${torneoIds.join(',')})`];

  const { data: partidosLocal } = await restDirect<{
    id: string;
    sets_local: number;
    sets_visitante: number;
  }[]>('partidos', {
    method: 'GET',
    select: 'id, sets_local, sets_visitante',
    filters: { equipo_local_id: equipoId, estado: 'FINALIZADO' },
    rawFilters: torneoFilter,
    skipAuth,
  });

  const { data: partidosVisit } = await restDirect<{
    id: string;
    sets_local: number;
    sets_visitante: number;
  }[]>('partidos', {
    method: 'GET',
    select: 'id, sets_local, sets_visitante',
    filters: { equipo_visitante_id: equipoId, estado: 'FINALIZADO' },
    rawFilters: torneoFilter,
    skipAuth,
  });

  const partidos = [
    ...(partidosLocal || []).map(p => ({
      id: p.id,
      puntosFavor: p.sets_local,
      puntosContra: p.sets_visitante,
      victoria: p.sets_local > p.sets_visitante,
    })),
    ...(partidosVisit || []).map(p => ({
      id: p.id,
      puntosFavor: p.sets_visitante,
      puntosContra: p.sets_local,
      victoria: p.sets_visitante > p.sets_local,
    })),
  ];

  if (partidos.length === 0) {
    return {
      equipo_id: equipo.id,
      equipo_nombre: equipo.nombre,
      equipo_nombre_corto: equipo.nombre_corto || equipo.nombre,
      equipo_escudo: equipo.escudo_url,
      partidos_jugados: 0,
      victorias: 0,
      derrotas: 0,
      puntos_favor: 0,
      puntos_contra: 0,
      puntos_promedio: 0,
      puntos_contra_promedio: 0,
      tl_convertidos: 0, tl_intentados: 0, tl_pct: 0,
      t2_convertidos: 0, t2_intentados: 0, t2_pct: 0,
      t3_convertidos: 0, t3_intentados: 0, t3_pct: 0,
      rebotes: 0, asistencias: 0, robos: 0, bloqueos: 0, perdidas: 0,
      jugadores: [],
      liderPuntos: null, liderRebotes: null, liderAsistencias: null, liderPIR: null,
    };
  }

  const partidoIds = partidos.map(p => p.id);

  // 3. Obtener participaciones de jugadores del equipo en esos partidos
  const { data: participaciones } = await restDirect<{
    jugador_id: string;
    puntos: number;
    faltas: number;
    faltas_tecnicas: number;
    faltas_antideportivas: number;
    tiros_libres_intentados: number;
    tiros_libres_convertidos: number;
    tiros_2_intentados: number;
    tiros_2_convertidos: number;
    tiros_3_intentados: number;
    tiros_3_convertidos: number;
    rebotes: number;
    asistencias: number;
    robos: number;
    bloqueos: number;
    perdidas: number;
    faltas_recibidas: number;
  }[]>('participaciones_partido', {
    method: 'GET',
    select: `
      jugador_id, puntos, faltas, faltas_tecnicas, faltas_antideportivas,
      tiros_libres_intentados, tiros_libres_convertidos,
      tiros_2_intentados, tiros_2_convertidos,
      tiros_3_intentados, tiros_3_convertidos,
      rebotes, asistencias, robos, bloqueos, perdidas, faltas_recibidas
    `.replace(/\s+/g, ' ').trim(),
    filters: { equipo_id: equipoId, participo: true },
    rawFilters: [`partido_id=in.(${partidoIds.join(',')})`],
    skipAuth,
  });

  // 4. Obtener datos de jugadores
  const jugadorIds = [...new Set(participaciones?.map(p => p.jugador_id) || [])];
  const { data: jugadores } = jugadorIds.length > 0
    ? await restDirect<{
        id: string;
        nombre: string;
        apellido: string;
        numero_camiseta: number;
        foto_url: string | null;
      }[]>('jugadores', {
        method: 'GET',
        select: 'id, nombre, apellido, numero_camiseta, foto_url',
        rawFilters: [`id=in.(${jugadorIds.join(',')})`],
        skipAuth,
      })
    : { data: [] };

  const jugadoresMap = new Map(jugadores?.map(j => [j.id, j]) || []);

  // 5. Agregar stats por jugador
  const calcPct = (conv: number, int: number) => int === 0 ? 0 : Math.round((conv / int) * 1000) / 10;

  const jugadorStatsMap = new Map<string, JugadorStatsTorneo>();

  for (const p of participaciones || []) {
    const existing = jugadorStatsMap.get(p.jugador_id);
    const jug = jugadoresMap.get(p.jugador_id);
    const totalFaltas = (p.faltas || 0) + (p.faltas_tecnicas || 0) + (p.faltas_antideportivas || 0);
    const tirosFallados =
      ((p.tiros_libres_intentados || 0) - (p.tiros_libres_convertidos || 0)) +
      ((p.tiros_2_intentados || 0) - (p.tiros_2_convertidos || 0)) +
      ((p.tiros_3_intentados || 0) - (p.tiros_3_convertidos || 0));
    const pir = ((p.puntos || 0) + (p.rebotes || 0) + (p.asistencias || 0) + (p.robos || 0) +
      (p.bloqueos || 0) + (p.faltas_recibidas || 0)) - (tirosFallados + (p.perdidas || 0) + (p.faltas || 0));

    if (existing) {
      existing.partidos_jugados++;
      existing.puntos += p.puntos || 0;
      existing.tl_convertidos += p.tiros_libres_convertidos || 0;
      existing.tl_intentados += p.tiros_libres_intentados || 0;
      existing.t2_convertidos += p.tiros_2_convertidos || 0;
      existing.t2_intentados += p.tiros_2_intentados || 0;
      existing.t3_convertidos += p.tiros_3_convertidos || 0;
      existing.t3_intentados += p.tiros_3_intentados || 0;
      existing.rebotes += p.rebotes || 0;
      existing.asistencias += p.asistencias || 0;
      existing.robos += p.robos || 0;
      existing.bloqueos += p.bloqueos || 0;
      existing.perdidas += p.perdidas || 0;
      existing.faltas += totalFaltas;
      existing.faltas_recibidas += p.faltas_recibidas || 0;
      existing.pir += pir;
    } else {
      jugadorStatsMap.set(p.jugador_id, {
        jugador_id: p.jugador_id,
        nombre: jug?.nombre || '',
        apellido: jug?.apellido || '',
        numero: jug?.numero_camiseta || 0,
        foto_url: jug?.foto_url || null,
        partidos_jugados: 1,
        puntos: p.puntos || 0,
        puntos_promedio: 0,
        tl_convertidos: p.tiros_libres_convertidos || 0,
        tl_intentados: p.tiros_libres_intentados || 0,
        tl_pct: 0,
        t2_convertidos: p.tiros_2_convertidos || 0,
        t2_intentados: p.tiros_2_intentados || 0,
        t2_pct: 0,
        t3_convertidos: p.tiros_3_convertidos || 0,
        t3_intentados: p.tiros_3_intentados || 0,
        t3_pct: 0,
        rebotes: p.rebotes || 0,
        asistencias: p.asistencias || 0,
        robos: p.robos || 0,
        bloqueos: p.bloqueos || 0,
        perdidas: p.perdidas || 0,
        faltas: totalFaltas,
        faltas_recibidas: p.faltas_recibidas || 0,
        pir: pir,
        pir_promedio: 0,
      });
    }
  }

  // Calcular promedios y porcentajes
  const jugadoresStats = Array.from(jugadorStatsMap.values()).map(j => ({
    ...j,
    puntos_promedio: j.partidos_jugados > 0 ? Math.round((j.puntos / j.partidos_jugados) * 10) / 10 : 0,
    tl_pct: calcPct(j.tl_convertidos, j.tl_intentados),
    t2_pct: calcPct(j.t2_convertidos, j.t2_intentados),
    t3_pct: calcPct(j.t3_convertidos, j.t3_intentados),
    pir_promedio: j.partidos_jugados > 0 ? Math.round((j.pir / j.partidos_jugados) * 10) / 10 : 0,
  }));

  // Ordenar por PIR descendente
  jugadoresStats.sort((a, b) => b.pir - a.pir);

  // 6. Calcular totales del equipo
  const totales = {
    partidos_jugados: partidos.length,
    victorias: partidos.filter(p => p.victoria).length,
    derrotas: partidos.filter(p => !p.victoria).length,
    puntos_favor: partidos.reduce((s, p) => s + p.puntosFavor, 0),
    puntos_contra: partidos.reduce((s, p) => s + p.puntosContra, 0),
    tl_convertidos: jugadoresStats.reduce((s, j) => s + j.tl_convertidos, 0),
    tl_intentados: jugadoresStats.reduce((s, j) => s + j.tl_intentados, 0),
    t2_convertidos: jugadoresStats.reduce((s, j) => s + j.t2_convertidos, 0),
    t2_intentados: jugadoresStats.reduce((s, j) => s + j.t2_intentados, 0),
    t3_convertidos: jugadoresStats.reduce((s, j) => s + j.t3_convertidos, 0),
    t3_intentados: jugadoresStats.reduce((s, j) => s + j.t3_intentados, 0),
    rebotes: jugadoresStats.reduce((s, j) => s + j.rebotes, 0),
    asistencias: jugadoresStats.reduce((s, j) => s + j.asistencias, 0),
    robos: jugadoresStats.reduce((s, j) => s + j.robos, 0),
    bloqueos: jugadoresStats.reduce((s, j) => s + j.bloqueos, 0),
    perdidas: jugadoresStats.reduce((s, j) => s + j.perdidas, 0),
  };

  // 7. Encontrar líderes
  const liderPuntos = jugadoresStats.length > 0 ? jugadoresStats.reduce((max, j) => j.puntos > max.puntos ? j : max) : null;
  const liderRebotes = jugadoresStats.length > 0 ? jugadoresStats.reduce((max, j) => j.rebotes > max.rebotes ? j : max) : null;
  const liderAsistencias = jugadoresStats.length > 0 ? jugadoresStats.reduce((max, j) => j.asistencias > max.asistencias ? j : max) : null;
  const liderPIR = jugadoresStats.length > 0 ? jugadoresStats[0] : null; // ya está ordenado por PIR

  return {
    equipo_id: equipo.id,
    equipo_nombre: equipo.nombre,
    equipo_nombre_corto: equipo.nombre_corto || equipo.nombre,
    equipo_escudo: equipo.escudo_url,
    partidos_jugados: totales.partidos_jugados,
    victorias: totales.victorias,
    derrotas: totales.derrotas,
    puntos_favor: totales.puntos_favor,
    puntos_contra: totales.puntos_contra,
    puntos_promedio: totales.partidos_jugados > 0 ? Math.round((totales.puntos_favor / totales.partidos_jugados) * 10) / 10 : 0,
    puntos_contra_promedio: totales.partidos_jugados > 0 ? Math.round((totales.puntos_contra / totales.partidos_jugados) * 10) / 10 : 0,
    tl_convertidos: totales.tl_convertidos,
    tl_intentados: totales.tl_intentados,
    tl_pct: calcPct(totales.tl_convertidos, totales.tl_intentados),
    t2_convertidos: totales.t2_convertidos,
    t2_intentados: totales.t2_intentados,
    t2_pct: calcPct(totales.t2_convertidos, totales.t2_intentados),
    t3_convertidos: totales.t3_convertidos,
    t3_intentados: totales.t3_intentados,
    t3_pct: calcPct(totales.t3_convertidos, totales.t3_intentados),
    rebotes: totales.rebotes,
    asistencias: totales.asistencias,
    robos: totales.robos,
    bloqueos: totales.bloqueos,
    perdidas: totales.perdidas,
    jugadores: jugadoresStats,
    liderPuntos,
    liderRebotes,
    liderAsistencias,
    liderPIR,
  };
}

// ============================================
// Líderes del Torneo (Top 3 por rubro estadístico)
// ============================================

export async function getTorneoLeaders(
  torneoId: string | string[],
  skipAuth?: boolean
): Promise<TorneoLeaders | null> {
  // 1. Get all finalized matches in the torneo(s)
  const torneoIds = Array.isArray(torneoId) ? torneoId : [torneoId];
  const { data: allPartidos } = await restDirect<{ id: string }[]>('partidos', {
    method: 'GET',
    select: 'id',
    filters: { estado: 'FINALIZADO' },
    rawFilters: [`torneo_id=in.(${torneoIds.join(',')})`],
    skipAuth,
  });

  if (!allPartidos || allPartidos.length === 0) return null;

  const partidoIds = allPartidos.map(p => p.id);

  // 2. Get all participaciones for those matches
  const { data: participaciones } = await restDirect<{
    jugador_id: string;
    equipo_id: string;
    puntos: number;
    faltas: number;
    faltas_tecnicas: number;
    faltas_antideportivas: number;
    tiros_libres_intentados: number;
    tiros_libres_convertidos: number;
    tiros_2_intentados: number;
    tiros_2_convertidos: number;
    tiros_3_intentados: number;
    tiros_3_convertidos: number;
    rebotes: number;
    asistencias: number;
    robos: number;
    bloqueos: number;
    perdidas: number;
    faltas_recibidas: number;
  }[]>('participaciones_partido', {
    method: 'GET',
    select: `
      jugador_id, equipo_id, puntos, faltas, faltas_tecnicas, faltas_antideportivas,
      tiros_libres_intentados, tiros_libres_convertidos,
      tiros_2_intentados, tiros_2_convertidos,
      tiros_3_intentados, tiros_3_convertidos,
      rebotes, asistencias, robos, bloqueos, perdidas, faltas_recibidas
    `.replace(/\s+/g, ' ').trim(),
    filters: { participo: true },
    rawFilters: [`partido_id=in.(${partidoIds.join(',')})`],
    skipAuth,
  });

  if (!participaciones || participaciones.length === 0) return null;

  // 3. Aggregate stats by jugador_id
  const statsMap = new Map<string, {
    jugador_id: string;
    equipo_id: string;
    puntos: number;
    t2_convertidos: number;
    t3_convertidos: number;
    rebotes: number;
    asistencias: number;
    robos: number;
    bloqueos: number;
    perdidas: number;
    pir: number;
    tl_intentados: number;
    tl_convertidos: number;
    t2_intentados: number;
    t3_intentados: number;
    faltas: number;
    faltas_recibidas: number;
  }>();

  for (const p of participaciones) {
    const totalFaltas = (p.faltas || 0) + (p.faltas_tecnicas || 0) + (p.faltas_antideportivas || 0);
    const tirosFallados =
      ((p.tiros_libres_intentados || 0) - (p.tiros_libres_convertidos || 0)) +
      ((p.tiros_2_intentados || 0) - (p.tiros_2_convertidos || 0)) +
      ((p.tiros_3_intentados || 0) - (p.tiros_3_convertidos || 0));
    const pir = ((p.puntos || 0) + (p.rebotes || 0) + (p.asistencias || 0) + (p.robos || 0) +
      (p.bloqueos || 0) + (p.faltas_recibidas || 0)) - (tirosFallados + (p.perdidas || 0) + (p.faltas || 0));

    const existing = statsMap.get(p.jugador_id);
    if (existing) {
      existing.puntos += p.puntos || 0;
      existing.t2_convertidos += p.tiros_2_convertidos || 0;
      existing.t3_convertidos += p.tiros_3_convertidos || 0;
      existing.rebotes += p.rebotes || 0;
      existing.asistencias += p.asistencias || 0;
      existing.robos += p.robos || 0;
      existing.bloqueos += p.bloqueos || 0;
      existing.perdidas += p.perdidas || 0;
      existing.pir += pir;
      existing.tl_intentados += p.tiros_libres_intentados || 0;
      existing.tl_convertidos += p.tiros_libres_convertidos || 0;
      existing.t2_intentados += p.tiros_2_intentados || 0;
      existing.t3_intentados += p.tiros_3_intentados || 0;
      existing.faltas += totalFaltas;
      existing.faltas_recibidas += p.faltas_recibidas || 0;
    } else {
      statsMap.set(p.jugador_id, {
        jugador_id: p.jugador_id,
        equipo_id: p.equipo_id,
        puntos: p.puntos || 0,
        t2_convertidos: p.tiros_2_convertidos || 0,
        t3_convertidos: p.tiros_3_convertidos || 0,
        rebotes: p.rebotes || 0,
        asistencias: p.asistencias || 0,
        robos: p.robos || 0,
        bloqueos: p.bloqueos || 0,
        perdidas: p.perdidas || 0,
        pir: pir,
        tl_intentados: p.tiros_libres_intentados || 0,
        tl_convertidos: p.tiros_libres_convertidos || 0,
        t2_intentados: p.tiros_2_intentados || 0,
        t3_intentados: p.tiros_3_intentados || 0,
        faltas: totalFaltas,
        faltas_recibidas: p.faltas_recibidas || 0,
      });
    }
  }

  // 4. Fetch jugador and equipo data
  const jugadorIds = [...statsMap.keys()];
  const equipoIds = [...new Set([...statsMap.values()].map(s => s.equipo_id))];

  const [jugadoresResult, equiposResult] = await Promise.all([
    restDirect<{ id: string; nombre: string; apellido: string; numero_camiseta: number; foto_url: string | null }[]>('jugadores', {
      method: 'GET',
      select: 'id, nombre, apellido, numero_camiseta, foto_url',
      rawFilters: [`id=in.(${jugadorIds.join(',')})`],
      skipAuth,
    }),
    restDirect<{ id: string; nombre: string; nombre_corto: string; escudo_url: string | null }[]>('equipos', {
      method: 'GET',
      select: 'id, nombre, nombre_corto, escudo_url',
      rawFilters: [`id=in.(${equipoIds.join(',')})`],
      skipAuth,
    }),
  ]);

  const jugMap = new Map((jugadoresResult.data || []).map(j => [j.id, j]));
  const eqMap = new Map((equiposResult.data || []).map(e => [e.id, e]));

  // 5. Build leader entries
  const allStats = [...statsMap.values()];

  const buildTop3 = (sortFn: (a: typeof allStats[0]) => number): TorneoLeader[] => {
    return [...allStats]
      .sort((a, b) => sortFn(b) - sortFn(a))
      .slice(0, 3)
      .filter(s => sortFn(s) > 0)
      .map(s => {
        const jug = jugMap.get(s.jugador_id);
        const eq = eqMap.get(s.equipo_id);
        return {
          jugador_id: s.jugador_id,
          nombre: jug?.nombre || '',
          apellido: jug?.apellido || '',
          numero: jug?.numero_camiseta || 0,
          foto_url: jug?.foto_url || null,
          equipo_nombre: eq?.nombre || '',
          equipo_nombre_corto: eq?.nombre_corto || '',
          equipo_escudo: eq?.escudo_url || null,
          valor: sortFn(s),
        };
      });
  };

  return {
    pir: buildTop3(s => s.pir),
    puntos: buildTop3(s => s.puntos),
    t2_convertidos: buildTop3(s => s.t2_convertidos),
    t3_convertidos: buildTop3(s => s.t3_convertidos),
    rebotes: buildTop3(s => s.rebotes),
    asistencias: buildTop3(s => s.asistencias),
    robos: buildTop3(s => s.robos),
    bloqueos: buildTop3(s => s.bloqueos),
  };
}

// ============================================
// Estadísticas Globales de Club (todos los torneos)
// ============================================

// Obtener las categorías en las que participa un club
export async function getCategoriasClub(clubId: string): Promise<string[]> {
  // 1. Obtener todos los torneos donde el club participa
  const { data: torneoEquipos } = await restDirect<{ torneo_id: string }[]>('torneo_equipos', {
    method: 'GET',
    select: 'torneo_id',
    filters: { equipo_id: clubId },
  });

  if (!torneoEquipos || torneoEquipos.length === 0) return [];

  const torneoIds = torneoEquipos.map(te => te.torneo_id);

  // 2. Obtener las categorías únicas de esos torneos
  const { data: torneos } = await restDirect<{ categoria: string | null }[]>('torneos', {
    method: 'GET',
    select: 'categoria',
    rawFilters: [`id=in.(${torneoIds.join(',')})`],
  });

  if (!torneos) return [];

  // Filtrar nulls y obtener categorías únicas
  const categorias = [...new Set(torneos.map(t => t.categoria).filter((c): c is string => c !== null))];

  // Ordenar alfabéticamente
  return categorias.sort();
}

export async function getClubGlobalStats(clubId: string, categoria?: string): Promise<ClubGlobalStats | null> {
  // 1. Obtener datos del club
  const { data: club, error: errorClub } = await restDirect<{
    id: string;
    nombre: string;
    nombre_corto: string;
    escudo_url: string | null;
  }>('equipos', {
    method: 'GET',
    select: 'id, nombre, nombre_corto, escudo_url',
    filters: { id: clubId },
    single: true,
  });

  if (errorClub || !club) return null;

  // 2. Si hay filtro de categoría, obtener los IDs de torneos de esa categoría
  let torneoFilter: string | undefined;
  if (categoria) {
    const { data: torneoEquipos } = await restDirect<{ torneo_id: string }[]>('torneo_equipos', {
      method: 'GET',
      select: 'torneo_id',
      filters: { equipo_id: clubId },
    });

    if (!torneoEquipos || torneoEquipos.length === 0) {
      return {
        club_id: club.id,
        club_nombre: club.nombre,
        club_nombre_corto: club.nombre_corto || club.nombre,
        club_escudo: club.escudo_url,
        partidos_jugados: 0, victorias: 0, derrotas: 0,
        puntos_favor: 0, puntos_contra: 0,
        tl_convertidos: 0, tl_intentados: 0, tl_pct: 0,
        t2_convertidos: 0, t2_intentados: 0, t2_pct: 0,
        t3_convertidos: 0, t3_intentados: 0, t3_pct: 0,
        rebotes: 0, asistencias: 0, robos: 0, bloqueos: 0, perdidas: 0,
        jugadores: [],
        liderPuntos: null, liderRebotes: null, liderAsistencias: null, liderPIR: null,
      };
    }

    const torneoIds = torneoEquipos.map(te => te.torneo_id);

    // Filtrar solo torneos de la categoría seleccionada
    const { data: torneos } = await restDirect<{ id: string }[]>('torneos', {
      method: 'GET',
      select: 'id',
      filters: { categoria },
      rawFilters: [`id=in.(${torneoIds.join(',')})`],
    });

    if (!torneos || torneos.length === 0) {
      return {
        club_id: club.id,
        club_nombre: club.nombre,
        club_nombre_corto: club.nombre_corto || club.nombre,
        club_escudo: club.escudo_url,
        partidos_jugados: 0, victorias: 0, derrotas: 0,
        puntos_favor: 0, puntos_contra: 0,
        tl_convertidos: 0, tl_intentados: 0, tl_pct: 0,
        t2_convertidos: 0, t2_intentados: 0, t2_pct: 0,
        t3_convertidos: 0, t3_intentados: 0, t3_pct: 0,
        rebotes: 0, asistencias: 0, robos: 0, bloqueos: 0, perdidas: 0,
        jugadores: [],
        liderPuntos: null, liderRebotes: null, liderAsistencias: null, liderPIR: null,
      };
    }

    torneoFilter = `torneo_id=in.(${torneos.map(t => t.id).join(',')})`;
  }

  // 3. Obtener partidos finalizados del club (como local o visitante)
  // Use exact match for enum type (ilike doesn't work with enums)
  const localFilters = { equipo_local_id: clubId, estado: 'FINALIZADO' };
  const localRawFilters = torneoFilter ? [torneoFilter] : undefined;

  const { data: partidosLocal } = await restDirect<{
    id: string;
    sets_local: number;
    sets_visitante: number;
  }[]>('partidos', {
    method: 'GET',
    select: 'id, sets_local, sets_visitante',
    filters: localFilters,
    rawFilters: localRawFilters,
  });

  const visitFilters = { equipo_visitante_id: clubId, estado: 'FINALIZADO' };
  const visitRawFilters = torneoFilter ? [torneoFilter] : undefined;

  const { data: partidosVisit } = await restDirect<{
    id: string;
    sets_local: number;
    sets_visitante: number;
  }[]>('partidos', {
    method: 'GET',
    select: 'id, sets_local, sets_visitante',
    filters: visitFilters,
    rawFilters: visitRawFilters,
  });

  const partidos = [
    ...(partidosLocal || []).map(p => ({
      id: p.id,
      puntosFavor: p.sets_local,
      puntosContra: p.sets_visitante,
      victoria: p.sets_local > p.sets_visitante,
    })),
    ...(partidosVisit || []).map(p => ({
      id: p.id,
      puntosFavor: p.sets_visitante,
      puntosContra: p.sets_local,
      victoria: p.sets_visitante > p.sets_local,
    })),
  ];

  if (partidos.length === 0) {
    return {
      club_id: club.id,
      club_nombre: club.nombre,
      club_nombre_corto: club.nombre_corto || club.nombre,
      club_escudo: club.escudo_url,
      partidos_jugados: 0,
      victorias: 0,
      derrotas: 0,
      puntos_favor: 0,
      puntos_contra: 0,
      tl_convertidos: 0, tl_intentados: 0, tl_pct: 0,
      t2_convertidos: 0, t2_intentados: 0, t2_pct: 0,
      t3_convertidos: 0, t3_intentados: 0, t3_pct: 0,
      rebotes: 0, asistencias: 0, robos: 0, bloqueos: 0, perdidas: 0,
      jugadores: [],
      liderPuntos: null, liderRebotes: null, liderAsistencias: null, liderPIR: null,
    };
  }

  const partidoIds = partidos.map(p => p.id);

  // 3. Obtener participaciones de jugadores del club en esos partidos
  const { data: participaciones } = await restDirect<{
    jugador_id: string;
    puntos: number;
    faltas: number;
    faltas_tecnicas: number;
    faltas_antideportivas: number;
    tiros_libres_intentados: number;
    tiros_libres_convertidos: number;
    tiros_2_intentados: number;
    tiros_2_convertidos: number;
    tiros_3_intentados: number;
    tiros_3_convertidos: number;
    rebotes: number;
    asistencias: number;
    robos: number;
    bloqueos: number;
    perdidas: number;
    faltas_recibidas: number;
  }[]>('participaciones_partido', {
    method: 'GET',
    select: `
      jugador_id, puntos, faltas, faltas_tecnicas, faltas_antideportivas,
      tiros_libres_intentados, tiros_libres_convertidos,
      tiros_2_intentados, tiros_2_convertidos,
      tiros_3_intentados, tiros_3_convertidos,
      rebotes, asistencias, robos, bloqueos, perdidas, faltas_recibidas
    `.replace(/\s+/g, ' ').trim(),
    filters: { equipo_id: clubId, participo: true },
    rawFilters: [`partido_id=in.(${partidoIds.join(',')})`],
  });

  // 4. Obtener datos de jugadores
  const jugadorIds = [...new Set(participaciones?.map(p => p.jugador_id) || [])];
  const { data: jugadores } = jugadorIds.length > 0
    ? await restDirect<{
        id: string;
        nombre: string;
        apellido: string;
        numero_camiseta: number;
        foto_url: string | null;
      }[]>('jugadores', {
        method: 'GET',
        select: 'id, nombre, apellido, numero_camiseta, foto_url',
        rawFilters: [`id=in.(${jugadorIds.join(',')})`],
      })
    : { data: [] };

  const jugadoresMap = new Map(jugadores?.map(j => [j.id, j]) || []);

  // 5. Agregar stats por jugador
  const calcPct = (conv: number, int: number) => int === 0 ? 0 : Math.round((conv / int) * 1000) / 10;

  const jugadorStatsMap = new Map<string, JugadorStatsTorneo>();

  for (const p of participaciones || []) {
    const existing = jugadorStatsMap.get(p.jugador_id);
    const jug = jugadoresMap.get(p.jugador_id);
    const totalFaltas = (p.faltas || 0) + (p.faltas_tecnicas || 0) + (p.faltas_antideportivas || 0);
    const tirosFallados =
      ((p.tiros_libres_intentados || 0) - (p.tiros_libres_convertidos || 0)) +
      ((p.tiros_2_intentados || 0) - (p.tiros_2_convertidos || 0)) +
      ((p.tiros_3_intentados || 0) - (p.tiros_3_convertidos || 0));
    const pir = ((p.puntos || 0) + (p.rebotes || 0) + (p.asistencias || 0) + (p.robos || 0) +
      (p.bloqueos || 0) + (p.faltas_recibidas || 0)) - (tirosFallados + (p.perdidas || 0) + (p.faltas || 0));

    if (existing) {
      existing.partidos_jugados++;
      existing.puntos += p.puntos || 0;
      existing.tl_convertidos += p.tiros_libres_convertidos || 0;
      existing.tl_intentados += p.tiros_libres_intentados || 0;
      existing.t2_convertidos += p.tiros_2_convertidos || 0;
      existing.t2_intentados += p.tiros_2_intentados || 0;
      existing.t3_convertidos += p.tiros_3_convertidos || 0;
      existing.t3_intentados += p.tiros_3_intentados || 0;
      existing.rebotes += p.rebotes || 0;
      existing.asistencias += p.asistencias || 0;
      existing.robos += p.robos || 0;
      existing.bloqueos += p.bloqueos || 0;
      existing.perdidas += p.perdidas || 0;
      existing.faltas += totalFaltas;
      existing.faltas_recibidas += p.faltas_recibidas || 0;
      existing.pir += pir;
    } else {
      jugadorStatsMap.set(p.jugador_id, {
        jugador_id: p.jugador_id,
        nombre: jug?.nombre || '',
        apellido: jug?.apellido || '',
        numero: jug?.numero_camiseta || 0,
        foto_url: jug?.foto_url || null,
        partidos_jugados: 1,
        puntos: p.puntos || 0,
        puntos_promedio: 0,
        tl_convertidos: p.tiros_libres_convertidos || 0,
        tl_intentados: p.tiros_libres_intentados || 0,
        tl_pct: 0,
        t2_convertidos: p.tiros_2_convertidos || 0,
        t2_intentados: p.tiros_2_intentados || 0,
        t2_pct: 0,
        t3_convertidos: p.tiros_3_convertidos || 0,
        t3_intentados: p.tiros_3_intentados || 0,
        t3_pct: 0,
        rebotes: p.rebotes || 0,
        asistencias: p.asistencias || 0,
        robos: p.robos || 0,
        bloqueos: p.bloqueos || 0,
        perdidas: p.perdidas || 0,
        faltas: totalFaltas,
        faltas_recibidas: p.faltas_recibidas || 0,
        pir: pir,
        pir_promedio: 0,
      });
    }
  }

  // Calcular promedios y porcentajes
  const jugadoresStats = Array.from(jugadorStatsMap.values()).map(j => ({
    ...j,
    puntos_promedio: j.partidos_jugados > 0 ? Math.round((j.puntos / j.partidos_jugados) * 10) / 10 : 0,
    tl_pct: calcPct(j.tl_convertidos, j.tl_intentados),
    t2_pct: calcPct(j.t2_convertidos, j.t2_intentados),
    t3_pct: calcPct(j.t3_convertidos, j.t3_intentados),
    pir_promedio: j.partidos_jugados > 0 ? Math.round((j.pir / j.partidos_jugados) * 10) / 10 : 0,
  }));

  // Ordenar por PIR descendente
  jugadoresStats.sort((a, b) => b.pir - a.pir);

  // 6. Calcular totales del club
  const totales = {
    partidos_jugados: partidos.length,
    victorias: partidos.filter(p => p.victoria).length,
    derrotas: partidos.filter(p => !p.victoria).length,
    puntos_favor: partidos.reduce((s, p) => s + p.puntosFavor, 0),
    puntos_contra: partidos.reduce((s, p) => s + p.puntosContra, 0),
    tl_convertidos: jugadoresStats.reduce((s, j) => s + j.tl_convertidos, 0),
    tl_intentados: jugadoresStats.reduce((s, j) => s + j.tl_intentados, 0),
    t2_convertidos: jugadoresStats.reduce((s, j) => s + j.t2_convertidos, 0),
    t2_intentados: jugadoresStats.reduce((s, j) => s + j.t2_intentados, 0),
    t3_convertidos: jugadoresStats.reduce((s, j) => s + j.t3_convertidos, 0),
    t3_intentados: jugadoresStats.reduce((s, j) => s + j.t3_intentados, 0),
    rebotes: jugadoresStats.reduce((s, j) => s + j.rebotes, 0),
    asistencias: jugadoresStats.reduce((s, j) => s + j.asistencias, 0),
    robos: jugadoresStats.reduce((s, j) => s + j.robos, 0),
    bloqueos: jugadoresStats.reduce((s, j) => s + j.bloqueos, 0),
    perdidas: jugadoresStats.reduce((s, j) => s + j.perdidas, 0),
  };

  // 7. Encontrar líderes
  const liderPuntos = jugadoresStats.length > 0 ? jugadoresStats.reduce((max, j) => j.puntos > max.puntos ? j : max) : null;
  const liderRebotes = jugadoresStats.length > 0 ? jugadoresStats.reduce((max, j) => j.rebotes > max.rebotes ? j : max) : null;
  const liderAsistencias = jugadoresStats.length > 0 ? jugadoresStats.reduce((max, j) => j.asistencias > max.asistencias ? j : max) : null;
  const liderPIR = jugadoresStats.length > 0 ? jugadoresStats[0] : null;

  return {
    club_id: club.id,
    club_nombre: club.nombre,
    club_nombre_corto: club.nombre_corto || club.nombre,
    club_escudo: club.escudo_url,
    partidos_jugados: totales.partidos_jugados,
    victorias: totales.victorias,
    derrotas: totales.derrotas,
    puntos_favor: totales.puntos_favor,
    puntos_contra: totales.puntos_contra,
    tl_convertidos: totales.tl_convertidos,
    tl_intentados: totales.tl_intentados,
    tl_pct: calcPct(totales.tl_convertidos, totales.tl_intentados),
    t2_convertidos: totales.t2_convertidos,
    t2_intentados: totales.t2_intentados,
    t2_pct: calcPct(totales.t2_convertidos, totales.t2_intentados),
    t3_convertidos: totales.t3_convertidos,
    t3_intentados: totales.t3_intentados,
    t3_pct: calcPct(totales.t3_convertidos, totales.t3_intentados),
    rebotes: totales.rebotes,
    asistencias: totales.asistencias,
    robos: totales.robos,
    bloqueos: totales.bloqueos,
    perdidas: totales.perdidas,
    jugadores: jugadoresStats,
    liderPuntos,
    liderRebotes,
    liderAsistencias,
    liderPIR,
  };
}
