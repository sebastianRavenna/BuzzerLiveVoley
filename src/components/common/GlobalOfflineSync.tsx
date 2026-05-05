import { useEffect, useRef, useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import {
  isOnline,
  onConnectionChange,
  getOfflineQueue,
  syncOfflineQueue,
  clearOfflineQueue,
  getDeadLetterQueue,
  isGamePageActive,
} from '../../services/offlineQueue';

/**
 * Global offline sync component — mounted at the App level.
 *
 * Automatically syncs the offline queue when the app opens (regardless of
 * which page the user is on), and whenever the device reconnects.
 *
 * This ensures that game data syncs even if the user never re-enters
 * the PartidoLivePage after playing offline.
 *
 * The existing useOfflineSync hook in PartidoLivePage still handles
 * real-time sync during live gameplay — this component is complementary.
 */
export function GlobalOfflineSync() {
  const [pendientes, setPendientes] = useState(getOfflineQueue().length);
  const [deadLetters, setDeadLetters] = useState(getDeadLetterQueue().length);
  const [sincronizando, setSincronizando] = useState(false);
  const [syncResult, setSyncResult] = useState<'success' | 'partial' | 'error' | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const sincronizandoRef = useRef(false);
  const consecutiveFailures = useRef(0);

  const handleClearQueue = useCallback(() => {
    clearOfflineQueue();
    setPendientes(0);
    setSyncResult(null);
    setShowClearConfirm(false);
    consecutiveFailures.current = 0;
  }, []);

  const handleSync = useCallback(async () => {
    if (sincronizandoRef.current) return;
    // Defer to useOfflineSync when game page is active (avoids lock contention)
    if (isGamePageActive()) return;

    const queue = getOfflineQueue();
    if (queue.length === 0) return;

    sincronizandoRef.current = true;
    setSincronizando(true);
    setSyncResult(null);
    logger.info(`[GlobalSync] Iniciando sincronización de ${queue.length} acciones pendientes`);

    try {
      const result = await syncOfflineQueue();
      const remaining = getOfflineQueue().length;
      setPendientes(remaining);

      if (result.networkError) {
        consecutiveFailures.current++;
        setSyncResult('error');
        logger.warn(`[GlobalSync] Error de red, backoff: ${consecutiveFailures.current}`);
      } else if (result.failed > 0 && result.success === 0) {
        consecutiveFailures.current++;
        setSyncResult('error');
      } else if (remaining > 0) {
        consecutiveFailures.current = 0;
        setSyncResult('partial');
      } else {
        consecutiveFailures.current = 0;
        setSyncResult('success');
        logger.info(`[GlobalSync] Sincronización completa: ${result.success} acciones`);
      }
    } catch (err) {
      consecutiveFailures.current++;
      setSyncResult('error');
      logger.error('[GlobalSync] Error sincronizando:', err);
    } finally {
      sincronizandoRef.current = false;
      setSincronizando(false);
      setDeadLetters(getDeadLetterQueue().length);
    }
  }, []);

  // On mount: sync immediately if online and there are pending actions
  useEffect(() => {
    if (isOnline() && getOfflineQueue().length > 0) {
      handleSync();
    }
  }, [handleSync]);

  // Listen for connection changes — auto-sync on reconnect
  useEffect(() => {
    const unsubscribe = onConnectionChange((isOnlineNow) => {
      if (isOnlineNow) {
        consecutiveFailures.current = 0;
        if (getOfflineQueue().length > 0) {
          handleSync();
        }
      }
    });
    return unsubscribe;
  }, [handleSync]);

  // Auto-retry with exponential backoff: 5s -> 10s -> 20s -> 30s max
  useEffect(() => {
    const currentPendientes = getOfflineQueue().length;
    if (!isOnline() || currentPendientes === 0 || sincronizando) return;

    const backoffMs = Math.min(
      5000 * Math.pow(2, consecutiveFailures.current),
      30000
    );
    const timer = setTimeout(() => {
      if (isOnline() && getOfflineQueue().length > 0) {
        handleSync();
      }
    }, backoffMs);
    return () => clearTimeout(timer);
  }, [pendientes, sincronizando, handleSync]);

  // Auto-dismiss success notification after 5 seconds
  useEffect(() => {
    if (syncResult === 'success') {
      const timer = setTimeout(() => setSyncResult(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [syncResult]);

  // Periodically check for new pending actions (e.g. from other tabs)
  useEffect(() => {
    const interval = setInterval(() => {
      const current = getOfflineQueue().length;
      if (current !== pendientes) {
        setPendientes(current);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [pendientes]);

  // Don't render notifications while the game page is active (silent offline during match)
  // Also don't render if there's nothing to show
  if (isGamePageActive()) return null;
  if (pendientes === 0 && !sincronizando && !syncResult && deadLetters === 0) return null;

  return (
    <div className="fixed bottom-4 left-4 z-[90] animate-slide-up">
      {sincronizando && (
        <div className="bg-blue-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 min-w-[280px]">
          <div className="animate-spin h-5 w-5 border-2 border-white border-t-transparent rounded-full" />
          <div>
            <div className="font-bold text-sm">Sincronizando datos</div>
            <div className="text-xs text-blue-100">
              {pendientes} {pendientes === 1 ? 'accion pendiente' : 'acciones pendientes'}
            </div>
          </div>
        </div>
      )}

      {!sincronizando && syncResult === 'success' && (
        <div className="bg-green-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 min-w-[280px]">
          <span className="text-xl">&#10003;</span>
          <div>
            <div className="font-bold text-sm">Datos sincronizados</div>
            <div className="text-xs text-green-100">Toda la informacion fue guardada</div>
          </div>
        </div>
      )}

      {!sincronizando && syncResult === 'error' && pendientes > 0 && (
        <div className="bg-yellow-500 text-black px-4 py-3 rounded-xl shadow-lg min-w-[280px]">
          <div className="flex items-center gap-3">
            <span className="text-xl">&#9888;</span>
            <div className="flex-1">
              <div className="font-bold text-sm">Sincronizacion pendiente</div>
              <div className="text-xs">
                {pendientes} {pendientes === 1 ? 'accion' : 'acciones'} sin sincronizar. Reintentando...
              </div>
            </div>
          </div>
          {consecutiveFailures.current >= 3 && (
            <div className="mt-2 pt-2 border-t border-yellow-600/30">
              {!showClearConfirm ? (
                <button
                  onClick={() => setShowClearConfirm(true)}
                  className="text-xs underline opacity-80 hover:opacity-100"
                >
                  Limpiar cola (datos de partidos anteriores)
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs">Descartar {pendientes} acciones?</span>
                  <button
                    onClick={handleClearQueue}
                    className="text-xs bg-red-600 text-white px-2 py-1 rounded font-bold"
                  >
                    Si, limpiar
                  </button>
                  <button
                    onClick={() => setShowClearConfirm(false)}
                    className="text-xs bg-gray-700 text-white px-2 py-1 rounded"
                  >
                    No
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!sincronizando && !syncResult && pendientes > 0 && (
        <div className="bg-gray-700 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 min-w-[280px]">
          <span className="text-xl">&#9201;</span>
          <div>
            <div className="font-bold text-sm">Datos pendientes</div>
            <div className="text-xs text-gray-300">
              {pendientes} {pendientes === 1 ? 'accion' : 'acciones'} esperando conexion
            </div>
          </div>
        </div>
      )}

      {deadLetters > 0 && (
        <div className="bg-red-700 text-white px-4 py-3 rounded-xl shadow-lg min-w-[280px] mt-2">
          <div className="flex items-center gap-3">
            <span className="text-xl">&#9888;</span>
            <div>
              <div className="font-bold text-sm">Acciones con error</div>
              <div className="text-xs text-red-200">
                {deadLetters} {deadLetters === 1 ? 'accion no pudo sincronizarse' : 'acciones no pudieron sincronizarse'}.
                Los datos estan guardados localmente.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
