import { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';

const DISMISSED_KEY = 'buzzerlive_app_banner_dismissed';
// URL de la app en Play Store
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.buzzerlive.app';

function isAndroid(): boolean {
  return /android/i.test(navigator.userAgent);
}

function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in window.navigator && (window.navigator as { standalone?: boolean }).standalone === true)
  );
}

export function AppBanner() {
  const [visible, setVisible] = useState(false);
  const { canInstall, install } = useInstallPrompt();

  useEffect(() => {
    if (Capacitor.isNativePlatform() || isStandalone()) return;
    if (!isAndroid() && !isIOS()) return;
    if (sessionStorage.getItem(DISMISSED_KEY)) return;

    // Wait briefly for beforeinstallprompt to fire before deciding to show
    const timer = setTimeout(() => setVisible(true), 500);
    return () => clearTimeout(timer);
  }, []);

  const handleDismiss = () => {
    sessionStorage.setItem(DISMISSED_KEY, 'true');
    setVisible(false);
  };

  const handleInstall = async () => {
    if (canInstall) {
      const accepted = await install();
      if (accepted) handleDismiss();
    } else {
      // Fallback: abrir Play Store
      window.open(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
      handleDismiss();
    }
  };

  // If Chrome is already showing its native PWA install prompt, don't show ours
  if (!visible || canInstall) return null;

  const isIos = isIOS();

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50">
      <div className="bg-gray-900 border-t border-gray-700 shadow-2xl px-4 py-3 flex items-center gap-3">
        {/* Ícono */}
        <div className="w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-gray-800">
          <img src="/icons/icon-192x192.png" alt="BuzzerLive" className="w-full h-full object-cover" />
        </div>

        {/* Texto */}
        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-sm leading-tight">BuzzerLive</p>
          <p className="text-gray-400 text-xs">Marcadores en vivo · Gratis</p>
        </div>

        {/* Acciones */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleDismiss}
            className="p-1.5 text-gray-500 hover:text-gray-300"
            aria-label="Cerrar"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          {isIos ? (
            <button
              onClick={() => {
                handleDismiss();
                alert('En Safari: tocá el botón Compartir → "Agregar a pantalla de inicio"');
              }}
              className="px-4 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm rounded-xl transition-colors"
            >
              Instalar
            </button>
          ) : (
            <button
              onClick={handleInstall}
              className="px-4 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm rounded-xl transition-colors"
            >
              {canInstall ? 'Instalar' : 'Descargar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
