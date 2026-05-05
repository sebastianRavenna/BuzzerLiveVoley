import { logger } from '../utils/logger';
import { supabase } from '../services/supabase';
import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';

interface VisibilityContextType {
  // Contador que se incrementa cada vez que la app vuelve de estar minimizada
  refreshTrigger: number;
  // Función para suscribirse a cambios de visibilidad
  subscribeToRefresh: (callback: () => void) => () => void;
}

const VisibilityContext = createContext<VisibilityContextType | null>(null);

export function VisibilityProvider({ children }: { children: ReactNode }) {
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [subscribers] = useState<Set<() => void>>(() => new Set());
  const subscribeToRefresh = useCallback((callback: () => void) => {
    subscribers.add(callback);
    return () => {
      subscribers.delete(callback);
    };
  }, [subscribers]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // App va a segundo plano: detener el auto-refresh del token de auth.
        // Esto evita que el GoTrueClient quede en un estado inconsistente
        // cuando el browser congela los timers y requests en background.
        supabase.auth.stopAutoRefresh();
        return;
      }

      // App vuelve a primer plano: reiniciar el auto-refresh del token de auth.
      // Esto es la solución oficial de Supabase para apps móviles/PWA.
      // Sin esto, el GoTrueClient puede quedar con locks internos trabados
      // y TODAS las operaciones a través del cliente (supabase.from(), supabase.auth.*)
      // se cuelgan indefinidamente.
      supabase.auth.startAutoRefresh();

      setRefreshTrigger(t => t + 1);
      // Notificar a todos los suscriptores
      subscribers.forEach(callback => {
        try {
          callback();
        } catch (err) {
          logger.error('Error en callback de visibilidad:', err);
        }
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [subscribers]);

  return (
    <VisibilityContext.Provider value={{ refreshTrigger, subscribeToRefresh }}>
      {children}
    </VisibilityContext.Provider>
  );
}

// Hook para recargar datos cuando la app vuelve a ser visible
export function useRefreshOnVisible(loadData: () => void, deps: any[] = []) {
  const context = useContext(VisibilityContext);

  useEffect(() => {
    if (!context) return;

    // Suscribirse a cambios de visibilidad
    const unsubscribe = context.subscribeToRefresh(() => {
      logger.debug('🔄 [useRefreshOnVisible] Recargando datos...');
      loadData();
    });

    return unsubscribe;
  }, [context, loadData, ...deps]);
}

// Hook simple que devuelve el trigger (para casos donde se necesite más control)
export function useVisibility() {
  const context = useContext(VisibilityContext);
  if (!context) {
    throw new Error('useVisibility debe usarse dentro de VisibilityProvider');
  }
  return context;
}
