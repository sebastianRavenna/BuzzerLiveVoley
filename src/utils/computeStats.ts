/**
 * computeStats.ts — Motor de cómputo para vóley
 *
 * Deriva TODOS los stats del partido desde el array de acciones.
 * El array de acciones es la única fuente de verdad durante el partido.
 *
 * Computa por set:
 * - Puntos por set de cada equipo
 * - Sets ganados por cada equipo
 * - Tiempos solicitados por set
 * - Stats por jugador (aces, errores saque, stats avanzadas)
 * - Estado de sanciones (tarjetas, expulsiones)
 * - Rotación actual de cada equipo
 * - Estado del líbero
 */

import type { TipoAccion, TipoSancionPartido, PosicionCancha } from '../types';

// ── Tipo de acción local (usado por el motor de cómputo) ──

export interface AccionLocal {
  id: string;
  equipo_id: string;
  jugador_id: string | null;
  tipo: TipoAccion;
  numero_set: number;        // Número de set (1-5) — reemplaza "cuarto"
  valor: number;
  timestamp_local: string;
  anulada: boolean;

  // Marcador al momento de la acción
  puntos_local?: number | null;
  puntos_visitante?: number | null;
  sets_local?: number | null;
  sets_visitante?: number | null;

  // SUSTITUCION
  jugador_entra_id?: string | null;
  jugador_sale_id?: string | null;

  // LIBERO_ENTRA
  jugador_libero_par_id?: string | null;

  // ROTACION — JSON con array de 6 jugador_ids [I, II, III, IV, V, VI]
  posiciones_nuevas?: string | null;

  // SANCION
  tipo_sancion?: TipoSancionPartido | null;
  sancionado_tipo?: string | null;
  sancionado_id?: string | null;

  // INICIO_SET / FIN_SET
  hora_set?: string | null;
  equipo_saca_id?: string | null;

  // WO
  tipo_wo?: string | null;
  motivo_wo?: string | null;

  // TIEMPO_TECNICO
  punto_tecnico?: 8 | 16 | null;

  // Campos de display (joins de BD o provistos localmente)
  equipo_nombre?: string;
  jugador_numero?: number | null;
  jugador_apellido?: string | null;
  jugador_entra_numero?: number | null;
  jugador_entra_apellido?: string | null;
  jugador_sale_numero?: number | null;
  jugador_sale_apellido?: string | null;

  notas?: string | null;

  // Metadata del cliente
  _synced: boolean;
  _localId: string;
}

// ── Stats computadas por jugador ──

export interface PlayerComputedStats {
  participo: boolean;
  en_cancha: boolean;
  es_titular_set_actual: boolean;
  es_libero_activo: boolean;
  posicion_actual: PosicionCancha | null;

  // Disciplina
  tarjetas_amarillas: number;
  tarjetas_rojas: number;
  expulsado_set: boolean;      // amarilla+roja en el set actual
  descalificado: boolean;      // roja+roja: fuera del partido

  // Stats básicas (disponibles planilla básica y avanzada)
  aces: number;
  errores_saque: number;

  // Stats avanzadas (solo planilla avanzada)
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
}

// ── Estado del líbero ──

export interface LiberoComputedState {
  jugador_id: string;
  par_jugador_id: string | null;   // null hasta la primera entrada
  en_cancha: boolean;
  posicion_actual: PosicionCancha | null;
  ultimo_accion_salida_idx: number; // índice en el array de acciones de la última salida
}

// ── Estado completo computado del partido ──

export interface ComputedStats {
  // Marcador actual (set en curso)
  puntosLocal: number;
  puntosVisitante: number;
  // Sets ganados totales
  setsLocal: number;
  setsVisitante: number;
  // Puntos por set acumulados [set1, set2, ...]
  puntosPorSetLocal: number[];
  puntosPorSetVisitante: number[];
  // Tiempos solicitados en el set actual
  tiemposSolicitadosLocal: number;
  tiemposSolicitadosVisitante: number;
  // Set actual computado (1-5)
  setActual: number;
  // Rotación actual por equipo (array de 6 jugador_ids en posiciones I-VI)
  rotacionLocal: string[];      // [jugIdPosI, jugIdPosII, ..., jugIdPosVI]
  rotacionVisitante: string[];
  // Quién tiene el saque
  equipoSacaId: string | null;
  // Stats por jugador
  playerStats: Record<string, PlayerComputedStats>;
  // Estado del líbero por equipo (key: equipo_id)
  liberoEstado: Record<string, LiberoComputedState>;
}

// ── Defaults ──

const EMPTY_PLAYER_STATS: PlayerComputedStats = {
  participo: false,
  en_cancha: false,
  es_titular_set_actual: false,
  es_libero_activo: false,
  posicion_actual: null,
  tarjetas_amarillas: 0,
  tarjetas_rojas: 0,
  expulsado_set: false,
  descalificado: false,
  aces: 0,
  errores_saque: 0,
  ataques: 0,
  ataques_positivos: 0,
  errores_ataque: 0,
  bloqueos: 0,
  errores_bloqueo: 0,
  recepciones: 0,
  recepciones_excelente: 0,
  recepciones_positivas: 0,
  recepciones_error: 0,
  defensas: 0,
  colocaciones: 0,
};

function getPlayerStats(map: Record<string, PlayerComputedStats>, jugadorId: string): PlayerComputedStats {
  if (!map[jugadorId]) {
    map[jugadorId] = { ...EMPTY_PLAYER_STATS };
  }
  return map[jugadorId];
}

// ── Función principal de cómputo ──

export function computeStatsFromAcciones(
  acciones: AccionLocal[],
  equipoLocalId: string,
  equipoVisitanteId: string,
  setActualOverride?: number,
): ComputedStats {
  const active = acciones
    .filter(a => !a.anulada)
    .sort((a, b) => new Date(a.timestamp_local).getTime() - new Date(b.timestamp_local).getTime());

  // Estado acumulado
  const playerStats: Record<string, PlayerComputedStats> = {};
  const liberoEstado: Record<string, LiberoComputedState> = {};

  // Marcador
  const puntosPorSetLocal: number[] = [];
  const puntosPorSetVisitante: number[] = [];
  let setsLocal = 0;
  let setsVisitante = 0;
  let setActual = 1;
  let puntosSetActualLocal = 0;
  let puntosSetActualVisitante = 0;

  // Tiempos solicitados en el set actual
  let tiemposSolicitadosLocal = 0;
  let tiemposSolicitadosVisitante = 0;

  // Rotación actual (array de 6 jugador_ids; vacío hasta el primer INICIO_SET)
  let rotacionLocal: string[] = [];
  let rotacionVisitante: string[] = [];

  // Quién tiene el saque
  let equipoSacaId: string | null = null;

  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    const esLocal = a.equipo_id === equipoLocalId;

    switch (a.tipo) {

      // ── Inicio de set ──
      case 'INICIO_SET': {
        setActual = Math.max(1, a.numero_set);
        puntosSetActualLocal = 0;
        puntosSetActualVisitante = 0;
        tiemposSolicitadosLocal = 0;
        tiemposSolicitadosVisitante = 0;
        if (a.equipo_saca_id) {
          equipoSacaId = a.equipo_saca_id;
        }
        // Reset expulsado_set para todos los jugadores (empieza un nuevo set)
        for (const ps of Object.values(playerStats)) {
          ps.expulsado_set = false;
          ps.en_cancha = false;
          ps.es_titular_set_actual = false;
          ps.posicion_actual = null;
        }
        // Resetear estado del líbero (no está en cancha al inicio del set)
        for (const le of Object.values(liberoEstado)) {
          le.en_cancha = false;
          le.posicion_actual = null;
        }
        break;
      }

      // ── Fin de set ──
      case 'FIN_SET': {
        puntosPorSetLocal.push(puntosSetActualLocal);
        puntosPorSetVisitante.push(puntosSetActualVisitante);
        if (puntosSetActualLocal > puntosSetActualVisitante) {
          setsLocal += 1;
        } else {
          setsVisitante += 1;
        }
        break;
      }

      // ── Punto ──
      case 'PUNTO': {
        const prevSacaId: string | null = equipoSacaId;
        if (esLocal) {
          puntosSetActualLocal += 1;
          // Si el local recuperó el saque → rota
          if (prevSacaId !== equipoLocalId) {
            equipoSacaId = equipoLocalId;
            // La rotación se genera como acción ROTACION separada automáticamente
          }
        } else {
          puntosSetActualVisitante += 1;
          if (prevSacaId !== equipoVisitanteId) {
            equipoSacaId = equipoVisitanteId;
          }
        }
        if (a.jugador_id) {
          getPlayerStats(playerStats, a.jugador_id).participo = true;
        }
        break;
      }

      // ── Rotación ──
      case 'ROTACION': {
        if (a.posiciones_nuevas) {
          try {
            const posArr = JSON.parse(a.posiciones_nuevas) as string[];
            if (esLocal) rotacionLocal = posArr;
            else rotacionVisitante = posArr;
            // Actualizar posición de cada jugador
            const posiciones: PosicionCancha[] = ['I', 'II', 'III', 'IV', 'V', 'VI'];
            posArr.forEach((jugId, idx) => {
              if (jugId) {
                const ps = getPlayerStats(playerStats, jugId);
                ps.posicion_actual = posiciones[idx];
                ps.en_cancha = true;
              }
            });
          } catch {
            // JSON inválido — ignorar
          }
        }
        break;
      }

      // ── Sustitución ──
      case 'SUSTITUCION': {
        const sale = a.jugador_sale_id;
        const entra = a.jugador_entra_id;
        if (sale) {
          const psSale = getPlayerStats(playerStats, sale);
          psSale.en_cancha = false;
          psSale.posicion_actual = null;
          psSale.participo = true;
        }
        if (entra) {
          const psEntra = getPlayerStats(playerStats, entra);
          psEntra.en_cancha = true;
          psEntra.participo = true;
          // Hereda posición del que sale
          if (sale && playerStats[sale]) {
            psEntra.posicion_actual = playerStats[sale].posicion_actual;
          }
        }
        break;
      }

      // ── Líbero entra ──
      case 'LIBERO_ENTRA': {
        const libJugId = a.jugador_id;
        if (libJugId) {
          const psLib = getPlayerStats(playerStats, libJugId);
          psLib.en_cancha = true;
          psLib.es_libero_activo = true;
          psLib.participo = true;

          // Actualizar estado del líbero del equipo
          if (!liberoEstado[a.equipo_id]) {
            liberoEstado[a.equipo_id] = {
              jugador_id: libJugId,
              par_jugador_id: a.jugador_libero_par_id ?? null,
              en_cancha: true,
              posicion_actual: null,
              ultimo_accion_salida_idx: -1,
            };
          } else {
            liberoEstado[a.equipo_id].en_cancha = true;
            liberoEstado[a.equipo_id].jugador_id = libJugId;
            // Fijar par en la primera entrada
            if (!liberoEstado[a.equipo_id].par_jugador_id && a.jugador_libero_par_id) {
              liberoEstado[a.equipo_id].par_jugador_id = a.jugador_libero_par_id;
            }
          }

          // El jugador par sale temporalmente
          if (a.jugador_libero_par_id) {
            const psPar = getPlayerStats(playerStats, a.jugador_libero_par_id);
            psPar.en_cancha = false;
            psPar.participo = true;
          }
        }
        break;
      }

      // ── Líbero sale ──
      case 'LIBERO_SALE': {
        const libJugId = a.jugador_id;
        if (libJugId) {
          const psLib = getPlayerStats(playerStats, libJugId);
          psLib.en_cancha = false;
          psLib.posicion_actual = null;
          if (liberoEstado[a.equipo_id]) {
            liberoEstado[a.equipo_id].en_cancha = false;
            liberoEstado[a.equipo_id].posicion_actual = null;
            liberoEstado[a.equipo_id].ultimo_accion_salida_idx = i;
          }
          // El par vuelve a la cancha
          const parId = liberoEstado[a.equipo_id]?.par_jugador_id;
          if (parId) {
            const psPar = getPlayerStats(playerStats, parId);
            psPar.en_cancha = true;
            if (psLib.posicion_actual) {
              psPar.posicion_actual = psLib.posicion_actual;
            }
          }
        }
        break;
      }

      // ── Sanción ──
      case 'SANCION': {
        const sancId = a.sancionado_id;
        if (sancId && a.sancionado_tipo === 'jugador') {
          const ps = getPlayerStats(playerStats, sancId);
          ps.participo = true;
          switch (a.tipo_sancion) {
            case 'AMARILLA':
              ps.tarjetas_amarillas += 1;
              break;
            case 'ROJA':
              ps.tarjetas_rojas += 1;
              break;
            case 'AMARILLA_ROJA':
              ps.expulsado_set = true;
              break;
            case 'ROJA_ROJA':
              ps.descalificado = true;
              ps.en_cancha = false;
              break;
          }
        }
        break;
      }

      // ── Tiempo solicitado ──
      case 'TIEMPO_SOLICITADO': {
        if (a.numero_set === setActual) {
          if (esLocal) tiemposSolicitadosLocal += 1;
          else tiemposSolicitadosVisitante += 1;
        }
        break;
      }

      // ── Stats avanzadas (solo planilla avanzada) ──
      case 'STAT_ACE': {
        if (a.jugador_id) getPlayerStats(playerStats, a.jugador_id).aces += 1;
        break;
      }
      case 'STAT_ERROR_SAQUE': {
        if (a.jugador_id) getPlayerStats(playerStats, a.jugador_id).errores_saque += 1;
        break;
      }
      case 'STAT_ATAQUE': {
        if (a.jugador_id) getPlayerStats(playerStats, a.jugador_id).ataques += 1;
        break;
      }
      case 'STAT_ATAQUE_POSITIVO': {
        if (a.jugador_id) {
          const ps = getPlayerStats(playerStats, a.jugador_id);
          ps.ataques += 1;
          ps.ataques_positivos += 1;
        }
        break;
      }
      case 'STAT_ERROR_ATAQUE': {
        if (a.jugador_id) getPlayerStats(playerStats, a.jugador_id).errores_ataque += 1;
        break;
      }
      case 'STAT_BLOQUEO': {
        if (a.jugador_id) getPlayerStats(playerStats, a.jugador_id).bloqueos += 1;
        break;
      }
      case 'STAT_ERROR_BLOQUEO': {
        if (a.jugador_id) getPlayerStats(playerStats, a.jugador_id).errores_bloqueo += 1;
        break;
      }
      case 'STAT_RECEPCION': {
        if (a.jugador_id) getPlayerStats(playerStats, a.jugador_id).recepciones += 1;
        break;
      }
      case 'STAT_RECEPCION_EXCELENTE': {
        if (a.jugador_id) {
          const ps = getPlayerStats(playerStats, a.jugador_id);
          ps.recepciones += 1;
          ps.recepciones_excelente += 1;
        }
        break;
      }

    } // end switch
  } // end for

  return {
    puntosLocal: puntosSetActualLocal,
    puntosVisitante: puntosSetActualVisitante,
    setsLocal,
    setsVisitante,
    puntosPorSetLocal,
    puntosPorSetVisitante,
    tiemposSolicitadosLocal,
    tiemposSolicitadosVisitante,
    setActual: Math.max(1, setActualOverride ?? setActual),
    rotacionLocal,
    rotacionVisitante,
    equipoSacaId,
    playerStats,
    liberoEstado,
  };
}

/**
 * Devuelve stats de jugador vacías — útil para inicializar.
 */
export function getEmptyPlayerStats(): PlayerComputedStats {
  return { ...EMPTY_PLAYER_STATS };
}

/**
 * Computa los tiempos solicitados de un equipo en un set específico.
 */
export function computeTiemposSolicitados(
  acciones: AccionLocal[],
  equipoId: string,
  numeroSet: number,
): number {
  return acciones.filter(a =>
    !a.anulada &&
    a.tipo === 'TIEMPO_SOLICITADO' &&
    a.equipo_id === equipoId &&
    a.numero_set === numeroSet
  ).length;
}

/**
 * Computa las sustituciones usadas por un equipo en un set.
 */
export function computeSustitucionesUsadas(
  acciones: AccionLocal[],
  equipoId: string,
  numeroSet: number,
): number {
  return acciones.filter(a =>
    !a.anulada &&
    a.tipo === 'SUSTITUCION' &&
    a.equipo_id === equipoId &&
    a.numero_set === numeroSet
  ).length;
}
