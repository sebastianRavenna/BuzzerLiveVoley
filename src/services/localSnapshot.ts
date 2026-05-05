import { logger } from '../utils/logger';
import type { Partido, JugadorEnPartido } from '../types';
import type { AccionLocal } from '../utils/computeStats';

interface PartidoSnapshot {
  partido: Partido;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  acciones?: AccionLocal[];
  timestamp: string;
}

const SNAPSHOT_PREFIX = 'buzzer_partido_snapshot_';

/**
 * Guarda un snapshot completo del estado del partido en localStorage.
 * Se usa para preservar el estado local cuando hay acciones offline pendientes.
 * Incluye el array completo de acciones para recuperación ante crash/reload.
 */
export function savePartidoSnapshot(
  partidoId: string,
  partido: Partido,
  jugadoresLocal: JugadorEnPartido[],
  jugadoresVisitante: JugadorEnPartido[],
  acciones?: AccionLocal[]
): void {
  try {
    const snapshot: PartidoSnapshot = {
      partido,
      jugadoresLocal,
      jugadoresVisitante,
      acciones,
      timestamp: new Date().toISOString(),
    };
    localStorage.setItem(`${SNAPSHOT_PREFIX}${partidoId}`, JSON.stringify(snapshot));
  } catch {
    logger.warn('No se pudo guardar snapshot local del partido');
  }
}

/**
 * Carga el snapshot local del partido desde localStorage.
 * Retorna null si no existe o no se puede leer.
 */
export function loadPartidoSnapshot(partidoId: string): PartidoSnapshot | null {
  try {
    const data = localStorage.getItem(`${SNAPSHOT_PREFIX}${partidoId}`);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

/**
 * Elimina el snapshot local del partido.
 * Se llama cuando el partido finaliza o ya no es necesario.
 */
export function clearPartidoSnapshot(partidoId: string): void {
  try {
    localStorage.removeItem(`${SNAPSHOT_PREFIX}${partidoId}`);
  } catch {
    // ignore
  }
}

// ============================================
// Jersey number overrides per partido
// ============================================

const JERSEY_OVERRIDES_PREFIX = 'buzzer_jersey_overrides_';

type JerseyOverrides = Record<string, number>; // { [jugadorId]: numero_camiseta }

/**
 * Guarda un override de número de camiseta para un jugador en un partido específico.
 * Se usa para preservar los cambios de número hechos antes o durante el partido.
 */
export function saveJerseyOverride(
  partidoId: string,
  jugadorId: string,
  numeroCamiseta: number
): void {
  try {
    const key = `${JERSEY_OVERRIDES_PREFIX}${partidoId}`;
    const existing = localStorage.getItem(key);
    const overrides: JerseyOverrides = existing ? JSON.parse(existing) : {};
    overrides[jugadorId] = numeroCamiseta;
    localStorage.setItem(key, JSON.stringify(overrides));
  } catch {
    logger.warn('No se pudo guardar override de número de camiseta');
  }
}

/**
 * Carga todos los overrides de número de camiseta para un partido.
 * Retorna un objeto vacío si no hay overrides.
 */
export function loadJerseyOverrides(partidoId: string): JerseyOverrides {
  try {
    const data = localStorage.getItem(`${JERSEY_OVERRIDES_PREFIX}${partidoId}`);
    return data ? JSON.parse(data) : {};
  } catch {
    return {};
  }
}

/**
 * Aplica los overrides de número de camiseta guardados a un array de jugadores.
 * Retorna un nuevo array con los números actualizados.
 */
export function applyJerseyOverrides<T extends { id: string; numero_camiseta: number }>(
  jugadores: T[],
  overrides: JerseyOverrides
): T[] {
  if (Object.keys(overrides).length === 0) return jugadores;
  return jugadores.map(j =>
    overrides[j.id] !== undefined ? { ...j, numero_camiseta: overrides[j.id] } : j
  );
}

/**
 * Elimina los overrides de número de camiseta de un partido.
 * Se llama cuando el partido finaliza.
 */
export function clearJerseyOverrides(partidoId: string): void {
  try {
    localStorage.removeItem(`${JERSEY_OVERRIDES_PREFIX}${partidoId}`);
  } catch {
    // ignore
  }
}
