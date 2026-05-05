/**
 * offlineQueue.ts — Cola de acciones offline para BuzzerLive Vóley
 *
 * Regla de oro (Sección 10 del spec):
 * Cada evento se guarda localmente primero y se sincroniza con el servidor después.
 * Nunca al revés.
 *
 * Composites soportadas para vóley:
 * - FIN_SET_SISTEMA: cierra el set actual
 * - INICIO_SET_SISTEMA: inicia el siguiente set
 * - FINALIZAR_PARTIDO: finaliza el partido
 * - ANULAR_ACCION: anula una acción por ID
 */

import { callRpcDirect, restDirect } from './supabase';
import { logger } from '../utils/logger';

// ── Tipos de operaciones compuestas (vóley) ──

type OperacionCompuesta =
  | 'FIN_SET_SISTEMA'
  | 'INICIO_SET_SISTEMA'
  | 'FINALIZAR_PARTIDO'
  | 'ANULAR_ACCION';

// ── Acción pendiente en la cola ──

interface AccionPendiente {
  id: string;
  partidoId: string;
  equipoId: string;
  jugadorId: string | null;
  tipo: string;
  numeroSet: number;
  timestamp: string;
  intentos: number;

  // Marcador al momento de la acción
  puntosLocal?: number | null;
  puntosVisitante?: number | null;
  setsLocal?: number | null;
  setsVisitante?: number | null;

  // SUSTITUCION
  jugadorEntraId?: string | null;
  jugadorSaleId?: string | null;

  // LIBERO_ENTRA
  jugadorLiberoParId?: string | null;

  // ROTACION
  posicionesNuevas?: string | null;  // JSON: [jugId_I, ..., jugId_VI]

  // SANCION
  tipoSancion?: string | null;
  sancionadoTipo?: string | null;
  sancionadoId?: string | null;

  // INICIO_SET / FIN_SET
  horaSet?: string | null;
  equipoSacaId?: string | null;

  // WO
  tipoWo?: string | null;
  motivoWo?: string | null;

  // TIEMPO_TECNICO
  puntoTecnico?: 8 | 16 | null;

  // Operación compuesta
  compuesta?: OperacionCompuesta;
  accionIdAnular?: string;

  // FINALIZAR_PARTIDO
  informeArbitral?: string;
  bajoProtesta?: string;
  equipoVisitanteId?: string;

  // INICIO_SET_SISTEMA
  titularesLocalIds?: string[];
  titularesVisitanteIds?: string[];
  alineacionLocalJson?: string;    // JSON de AlineacionSet local
  alineacionVisitanteJson?: string;
}

const STORAGE_KEY = 'buzzervoley_offline_queue';
const DEAD_LETTER_KEY = 'buzzervoley_dead_letters';
const MAX_INTENTOS_SERVIDOR = 50;
const MAX_INTENTOS_NO_RECUPERABLE = 10;

function isNetworkError(err: any): boolean {
  if (!err) return false;
  const code = err?.code;
  return code === 'FETCH_ERROR' || code === 'TIMEOUT';
}

function isNonRetryableError(err: any): boolean {
  if (!err) return false;
  const raw = err?.status || err?.code;
  const status = typeof raw === 'string' ? parseInt(raw, 10) : raw;
  return status === 400 || status === 409 || status === 422 || raw === '23505';
}

// ── CRUD de la cola ──

export function getOfflineQueue(): AccionPendiente[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(queue: AccionPendiente[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

// Campos opcionales para addToOfflineQueue
export interface OfflineQueueExtras {
  puntosLocal?: number | null;
  puntosVisitante?: number | null;
  setsLocal?: number | null;
  setsVisitante?: number | null;
  jugadorEntraId?: string | null;
  jugadorSaleId?: string | null;
  jugadorLiberoParId?: string | null;
  posicionesNuevas?: string | null;
  tipoSancion?: string | null;
  sancionadoTipo?: string | null;
  sancionadoId?: string | null;
  horaSet?: string | null;
  equipoSacaId?: string | null;
  tipoWo?: string | null;
  motivoWo?: string | null;
  puntoTecnico?: 8 | 16 | null;
  compuesta?: OperacionCompuesta;
  accionIdAnular?: string;
  informeArbitral?: string;
  bajoProtesta?: string;
  equipoVisitanteId?: string;
  titularesLocalIds?: string[];
  titularesVisitanteIds?: string[];
  alineacionLocalJson?: string;
  alineacionVisitanteJson?: string;
}

export function addToOfflineQueue(
  partidoId: string,
  equipoId: string,
  jugadorId: string | null,
  tipo: string,
  numeroSet: number,
  extras?: OfflineQueueExtras,
): AccionPendiente {
  const accion: AccionPendiente = {
    id: `offline_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    partidoId,
    equipoId,
    jugadorId,
    tipo,
    numeroSet,
    timestamp: new Date().toISOString(),
    intentos: 0,
    ...extras,
  };

  const queue = getOfflineQueue();
  queue.push(accion);
  saveOfflineQueue(queue);

  return accion;
}

export function removeFromOfflineQueue(accionId: string): void {
  const queue = getOfflineQueue();
  saveOfflineQueue(queue.filter(a => a.id !== accionId));
}

/**
 * Remueve una acción por contenido (tipo + partidoId + timestamp cercano).
 * Usado al anular una acción antes de que sincronice.
 */
export function removeFromOfflineQueueByMatch(
  partidoId: string,
  tipo: string,
  timestampLocal: string,
): boolean {
  const queue = getOfflineQueue();
  const targetTime = new Date(timestampLocal).getTime();

  let bestIdx = -1;
  let bestDiff = Infinity;

  for (let i = 0; i < queue.length; i++) {
    const a = queue[i];
    if (a.partidoId === partidoId && a.tipo === tipo && !a.compuesta) {
      const diff = Math.abs(new Date(a.timestamp).getTime() - targetTime);
      if (diff < bestDiff && diff < 5000) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
  }

  if (bestIdx >= 0) {
    queue.splice(bestIdx, 1);
    saveOfflineQueue(queue);
    return true;
  }
  return false;
}

// ── Sync lock ──

let _syncLock = false;
let _syncLockTime = 0;
const SYNC_LOCK_TIMEOUT_MS = 60000;

let _gamePageActive = false;
export function setGamePageActive(active: boolean): void { _gamePageActive = active; }
export function isGamePageActive(): boolean { return _gamePageActive; }

export async function syncOfflineQueue(
  onProgress?: (synced: number, total: number) => void
): Promise<{ success: number; failed: number; networkError: boolean }> {
  if (_syncLock) {
    if (Date.now() - _syncLockTime > SYNC_LOCK_TIMEOUT_MS) {
      logger.warn('[Sync] Forzando liberación de lock vencido (>60s)');
      _syncLock = false;
    } else {
      return { success: 0, failed: 0, networkError: false };
    }
  }
  _syncLock = true;
  _syncLockTime = Date.now();

  try {
    return await _syncInternal(onProgress);
  } finally {
    _syncLock = false;
  }
}

async function _syncInternal(
  onProgress?: (synced: number, total: number) => void
): Promise<{ success: number; failed: number; networkError: boolean }> {
  const queue = getOfflineQueue();

  if (queue.length === 0) return { success: 0, failed: 0, networkError: false };

  let success = 0;
  let failed = 0;
  const syncedIds = new Set<string>();
  const deadLetterIds = new Set<string>();

  const flushQueue = () => {
    if (syncedIds.size === 0 && deadLetterIds.size === 0) return;
    const current = getOfflineQueue();
    saveOfflineQueue(current.filter(a => !syncedIds.has(a.id) && !deadLetterIds.has(a.id)));
  };

  for (let i = 0; i < queue.length; i++) {
    const accion = queue[i];

    try {
      if (accion.compuesta === 'FIN_SET_SISTEMA') {
        await syncFinSetSistema(accion);
      } else if (accion.compuesta === 'INICIO_SET_SISTEMA') {
        await syncInicioSetSistema(accion);
      } else if (accion.compuesta === 'FINALIZAR_PARTIDO') {
        await syncFinalizarPartidoOp(accion);
      } else if (accion.compuesta === 'ANULAR_ACCION') {
        await syncAnularAccion(accion);
      } else {
        await syncAccionGenerica(accion);
      }

      syncedIds.add(accion.id);
      success++;
    } catch (err: any) {
      if (isNetworkError(err)) {
        logger.warn(`[Sync] Error de red en ${accion.id} (${accion.tipo}), deteniendo sync`);
        flushQueue();
        return { success, failed: queue.length - i, networkError: true };
      }

      const nonRetryable = isNonRetryableError(err);
      const maxIntentos = nonRetryable ? MAX_INTENTOS_NO_RECUPERABLE : MAX_INTENTOS_SERVIDOR;

      accion.intentos++;
      logger.warn(`[Sync] Error (${err?.status || err?.code}) en ${accion.id} (${accion.tipo}), intento ${accion.intentos}/${maxIntentos}:`, err);

      if (accion.intentos >= maxIntentos) {
        moveToDeadLetterQueue(accion, err);
        deadLetterIds.add(accion.id);
        failed++;
      } else if (nonRetryable) {
        failed++;
        onProgress?.(i + 1, queue.length);
        continue;
      } else {
        flushQueue();
        const currentQueue = getOfflineQueue();
        const idx = currentQueue.findIndex(a => a.id === accion.id);
        if (idx !== -1) {
          currentQueue[idx].intentos = accion.intentos;
          saveOfflineQueue(currentQueue);
        }
        return { success, failed: queue.length - i, networkError: false };
      }
    }

    onProgress?.(i + 1, queue.length);
  }

  flushQueue();

  if (failed > 0) {
    const currentQueue = getOfflineQueue();
    let updated = false;
    for (const item of queue) {
      if (item.intentos > 0 && !syncedIds.has(item.id) && !deadLetterIds.has(item.id)) {
        const idx = currentQueue.findIndex(a => a.id === item.id);
        if (idx !== -1 && currentQueue[idx].intentos !== item.intentos) {
          currentQueue[idx].intentos = item.intentos;
          updated = true;
        }
      }
    }
    if (updated) saveOfflineQueue(currentQueue);
  }

  return { success, failed, networkError: false };
}

// ── Sync de acción genérica (PUNTO, SANCION, SUSTITUCION, etc.) ──

async function syncAccionGenerica(accion: AccionPendiente): Promise<void> {
  const { error } = await callRpcDirect('registrar_accion_voley', {
    p_partido_id: accion.partidoId,
    p_equipo_id: accion.equipoId,
    p_jugador_id: accion.jugadorId,
    p_tipo: accion.tipo,
    p_numero_set: accion.numeroSet,
    p_timestamp_local: accion.timestamp,
    p_cliente_id: getClienteId(),
    p_puntos_local: accion.puntosLocal ?? null,
    p_puntos_visitante: accion.puntosVisitante ?? null,
    p_sets_local: accion.setsLocal ?? null,
    p_sets_visitante: accion.setsVisitante ?? null,
    p_jugador_entra_id: accion.jugadorEntraId ?? null,
    p_jugador_sale_id: accion.jugadorSaleId ?? null,
    p_jugador_libero_par_id: accion.jugadorLiberoParId ?? null,
    p_posiciones_nuevas: accion.posicionesNuevas ?? null,
    p_tipo_sancion: accion.tipoSancion ?? null,
    p_sancionado_tipo: accion.sancionadoTipo ?? null,
    p_sancionado_id: accion.sancionadoId ?? null,
    p_hora_set: accion.horaSet ?? null,
    p_equipo_saca_id: accion.equipoSacaId ?? null,
    p_tipo_wo: accion.tipoWo ?? null,
    p_motivo_wo: accion.motivoWo ?? null,
    p_punto_tecnico: accion.puntoTecnico ?? null,
  });

  if (error) throw error;
}

// ── Operaciones compuestas ──

async function syncFinSetSistema(accion: AccionPendiente): Promise<void> {
  // Registrar FIN_SET (crítico)
  await syncAccionGenerica({ ...accion, tipo: 'FIN_SET' });
}

async function syncInicioSetSistema(accion: AccionPendiente): Promise<void> {
  // Avanzar número de set en la tabla partidos (crítico)
  const { error: errorSet } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: accion.partidoId },
    body: {
      set_actual: accion.numeroSet,
      updated_at: new Date().toISOString(),
    },
  });
  if (errorSet) throw errorSet;

  // Registrar INICIO_SET (crítico)
  await syncAccionGenerica({ ...accion, tipo: 'INICIO_SET' });

  // Guardar alineaciones del set (best-effort)
  if (accion.alineacionLocalJson) {
    try {
      const alin = JSON.parse(accion.alineacionLocalJson);
      await restDirect('alineaciones_set', {
        method: 'POST',
        body: alin,
      });
    } catch (err) {
      logger.warn('[Sync] Error guardando alineación local (best-effort):', err);
    }
  }
  if (accion.alineacionVisitanteJson) {
    try {
      const alin = JSON.parse(accion.alineacionVisitanteJson);
      await restDirect('alineaciones_set', {
        method: 'POST',
        body: alin,
      });
    } catch (err) {
      logger.warn('[Sync] Error guardando alineación visitante (best-effort):', err);
    }
  }
}

async function syncFinalizarPartidoOp(accion: AccionPendiente): Promise<void> {
  // Guardar informe arbitral / bajo protesta (best-effort)
  if (accion.informeArbitral?.trim() || accion.bajoProtesta?.trim()) {
    try {
      const updates: Record<string, string> = {};
      if (accion.informeArbitral?.trim()) updates.informe_arbitral = accion.informeArbitral.trim();
      if (accion.bajoProtesta?.trim()) updates.bajo_protesta = accion.bajoProtesta.trim();
      await restDirect('partidos', {
        method: 'PATCH',
        filters: { id: accion.partidoId },
        body: updates,
      });
    } catch (err) {
      logger.warn('[Sync] Error guardando informe arbitral (finalizar):', err);
    }
  }

  // Finalizar partido (crítico)
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { id: accion.partidoId },
    body: {
      estado: 'FINALIZADO',
      updated_at: new Date().toISOString(),
    },
  });
  if (error) throw error;
}

async function syncAnularAccion(accion: AccionPendiente): Promise<void> {
  if (!accion.accionIdAnular) throw new Error('Falta accionIdAnular');
  const { error } = await restDirect('acciones', {
    method: 'PATCH',
    filters: { id: accion.accionIdAnular },
    body: { anulada: true },
  });
  if (error) throw error;
}

// ── Dead Letter Queue ──

interface DeadLetter {
  accion: AccionPendiente;
  error: string;
  movedAt: string;
}

function moveToDeadLetterQueue(accion: AccionPendiente, err: unknown): void {
  try {
    const deadLetters = getDeadLetterQueue();
    deadLetters.push({
      accion,
      error: err instanceof Error ? err.message : String(err),
      movedAt: new Date().toISOString(),
    });
    localStorage.setItem(DEAD_LETTER_KEY, JSON.stringify(deadLetters));
  } catch {
    // localStorage lleno — no podemos hacer nada
  }
}

export function getDeadLetterQueue(): DeadLetter[] {
  try {
    const data = localStorage.getItem(DEAD_LETTER_KEY);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function clearDeadLetterQueue(): void {
  localStorage.removeItem(DEAD_LETTER_KEY);
}

export function clearOfflineQueue(): void {
  localStorage.removeItem(STORAGE_KEY);
}

// ── Conexión ──

export function isOnline(): boolean {
  return navigator.onLine;
}

const DEBOUNCE_OFFLINE_MS = 1000;
const DEBOUNCE_ONLINE_MS = 3000;

export function onConnectionChange(callback: (online: boolean) => void): () => void {
  let onlineTimer: ReturnType<typeof setTimeout> | null = null;
  let offlineTimer: ReturnType<typeof setTimeout> | null = null;

  const handleOnline = () => {
    if (offlineTimer) { clearTimeout(offlineTimer); offlineTimer = null; }
    if (!onlineTimer) {
      onlineTimer = setTimeout(() => {
        onlineTimer = null;
        if (navigator.onLine) callback(true);
      }, DEBOUNCE_ONLINE_MS);
    }
  };

  const handleOffline = () => {
    if (onlineTimer) { clearTimeout(onlineTimer); onlineTimer = null; }
    if (!offlineTimer) {
      offlineTimer = setTimeout(() => {
        offlineTimer = null;
        if (!navigator.onLine) callback(false);
      }, DEBOUNCE_OFFLINE_MS);
    }
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  return () => {
    if (onlineTimer) clearTimeout(onlineTimer);
    if (offlineTimer) clearTimeout(offlineTimer);
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}

// ── Cliente ID ──

function getClienteId(): string {
  let clienteId = localStorage.getItem('buzzervoley_cliente_id');
  if (!clienteId) {
    clienteId = `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    localStorage.setItem('buzzervoley_cliente_id', clienteId);
  }
  return clienteId;
}
