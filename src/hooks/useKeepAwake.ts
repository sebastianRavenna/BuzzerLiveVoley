import { logger } from '../utils/logger';
import { useEffect, useRef } from 'react';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Capacitor } from '@capacitor/core';

/**
 * Hook para mantener la pantalla activa y evitar el apagado automático.
 * Útil para páginas como el marcador en vivo o el registro de partidos.
 *
 * Solo funciona en plataformas nativas (Android/iOS).
 * En web se ignora silenciosamente.
 *
 * @param enabled - Si true, mantiene la pantalla activa. Si false, permite el apagado normal.
 *
 * @example
 * // Mantener pantalla activa siempre que el componente esté montado
 * useKeepAwake(true);
 *
 * @example
 * // Mantener pantalla activa solo cuando el partido está en juego
 * useKeepAwake(fase === 'en-juego');
 */
export function useKeepAwake(enabled: boolean = true): void {
  const isNative = Capacitor.isNativePlatform();
  const wasEnabled = useRef(false);

  useEffect(() => {
    if (!isNative) return;

    const updateKeepAwake = async () => {
      try {
        if (enabled && !wasEnabled.current) {
          await KeepAwake.keepAwake();
          wasEnabled.current = true;
        } else if (!enabled && wasEnabled.current) {
          await KeepAwake.allowSleep();
          wasEnabled.current = false;
        }
      } catch (error) {
        logger.warn('Error al controlar keep-awake:', error);
      }
    };

    updateKeepAwake();

    // Cleanup: permitir que la pantalla se apague al desmontar
    return () => {
      if (wasEnabled.current) {
        KeepAwake.allowSleep().catch(() => {
          // Ignorar errores en cleanup
        });
        wasEnabled.current = false;
      }
    };
  }, [enabled, isNative]);
}
