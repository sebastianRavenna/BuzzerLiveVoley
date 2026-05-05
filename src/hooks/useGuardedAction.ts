import { useRef, useCallback } from 'react';
import { logger } from '../utils/logger';

// Timeout máximo para una acción guardada (5s).
// Si la acción no termina en este tiempo, el guard se libera
// para evitar que los botones queden bloqueados permanentemente
// (ej: cuando el cliente Supabase se congela al minimizar la app).
const GUARD_TIMEOUT_MS = 5_000;

// Debounce: ignora invocaciones que ocurren dentro de este intervalo
// después de la última ejecución exitosa.
const DEBOUNCE_MS = 300;

/**
 * Wraps an async action so it cannot be triggered while already running.
 * Prevents double-clicks and rapid repeated submissions.
 * Includes a 300ms debounce after each completed action and a
 * safety timeout to auto-reset if the action hangs.
 */
export function useGuardedAction() {
  const runningRef = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastCompletedRef = useRef(0);

  const guard = useCallback(<T>(action: () => Promise<T>): Promise<T | undefined> => {
    if (runningRef.current) return Promise.resolve(undefined);

    // Debounce: reject if called within DEBOUNCE_MS of last completion
    if (Date.now() - lastCompletedRef.current < DEBOUNCE_MS) {
      return Promise.resolve(undefined);
    }

    runningRef.current = true;

    // Safety timeout: auto-reset guard if action hangs
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      if (runningRef.current) {
        logger.warn('[Guard] Timeout de 5s alcanzado - liberando guard');
        runningRef.current = false;
      }
    }, GUARD_TIMEOUT_MS);

    return action().finally(() => {
      clearTimeout(timeoutRef.current);
      runningRef.current = false;
      lastCompletedRef.current = Date.now();
    });
  }, []);

  return guard;
}
