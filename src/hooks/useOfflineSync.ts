import { useState, useCallback, useRef, useEffect } from 'react';
import { logger } from '../utils/logger';
import {
  isOnline,
  onConnectionChange,
  getOfflineQueue,
  syncOfflineQueue
} from '../services/offlineQueue';

/**
 * Manages offline/online state, pending queue count, and sync logic.
 * @param onSyncSuccess - optional callback invoked after a successful sync (e.g. to refresh partido data)
 */
export function useOfflineSync(onSyncSuccess?: () => Promise<void>) {
  const [online, setOnline] = useState(isOnline());
  const [pendientes, setPendientes] = useState(getOfflineQueue().length);
  const [sincronizando, setSincronizando] = useState(false);

  // Use ref to avoid stale closure in the connection listener
  const sincronizandoRef = useRef(false);
  const onSyncSuccessRef = useRef(onSyncSuccess);
  onSyncSuccessRef.current = onSyncSuccess;

  // Track consecutive failures for exponential backoff (5s, 10s, 20s, 30s max)
  const consecutiveFailures = useRef(0);

  const handleSyncOffline = useCallback(async () => {
    if (sincronizandoRef.current) return;
    sincronizandoRef.current = true;
    setSincronizando(true);
    try {
      const result = await syncOfflineQueue();
      setPendientes(getOfflineQueue().length);

      if (result.networkError) {
        // Network error — increase backoff but keep retrying
        consecutiveFailures.current++;
        logger.warn(`[useOfflineSync] Network error, backoff level: ${consecutiveFailures.current}`);
      } else if (result.failed > 0 && result.success === 0) {
        // Server errors only, no progress — increase backoff
        consecutiveFailures.current++;
      } else {
        // At least some actions synced — reset backoff
        consecutiveFailures.current = 0;
      }

      if (result.success > 0 && onSyncSuccessRef.current) {
        await onSyncSuccessRef.current();
      }
    } catch (err) {
      consecutiveFailures.current++;
      logger.error('Error sincronizando:', err);
    } finally {
      sincronizandoRef.current = false;
      setSincronizando(false);
    }
  }, []);

  // Listen for connection changes — auto-sync on reconnect
  useEffect(() => {
    const unsubscribe = onConnectionChange((isOnlineNow) => {
      setOnline(isOnlineNow);
      if (isOnlineNow) {
        // Reset backoff on reconnect — fresh start
        consecutiveFailures.current = 0;
        if (getOfflineQueue().length > 0) {
          handleSyncOffline();
        }
      }
    });
    return unsubscribe;
  }, [handleSyncOffline]);

  // Auto-retry with exponential backoff: 5s → 10s → 20s → 30s max.
  // This handles actions queued due to server errors and retries after partial syncs.
  useEffect(() => {
    if (!online || pendientes === 0 || sincronizando) return;
    const backoffMs = Math.min(
      5000 * Math.pow(2, consecutiveFailures.current),
      30000
    );
    const timer = setTimeout(() => {
      if (isOnline() && getOfflineQueue().length > 0) {
        handleSyncOffline();
      }
    }, backoffMs);
    return () => clearTimeout(timer);
  }, [online, pendientes, sincronizando, handleSyncOffline]);

  // Helper to refresh pending count after adding to queue
  const updatePendientes = useCallback(() => {
    setPendientes(getOfflineQueue().length);
  }, []);

  return {
    online,
    pendientes,
    sincronizando,
    handleSyncOffline,
    updatePendientes,
    setSincronizando,
  };
}
