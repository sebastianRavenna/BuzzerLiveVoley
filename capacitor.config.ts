import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.buzzerlive.app',
  appName: 'BuzzerLive',
  webDir: 'dist',
  // DECISIÓN DE ARQUITECTURA:
  // server.url apunta a producción → la app Android carga la web desde el servidor.
  // Esto es INTENCIONAL porque:
  //   1. BuzzerLive SIEMPRE requiere internet (Supabase Realtime para partidos en vivo)
  //   2. Las actualizaciones web se despliegan al instante sin publicar nuevo APK
  //   3. El sistema de auto-update del Service Worker gestiona versiones en PWA y Capacitor
  // Trade-off: no hay modo offline. Si se necesitara offline, remover server.url
  // para que Capacitor use el bundle local de webDir ('dist').
  server: {
    url: 'https://www.buzzerlive.com.ar',
    cleartext: false,
    // allowNavigation: dominios que el WebView debe manejar internamente
    // en vez de abrir Chrome. Sin esto, cualquier redirect entre dominios
    // (ej: vercel.app → buzzerlive.com.ar) hace que Android abra Chrome.
    allowNavigation: [
      '*.buzzerlive.com.ar',
      'buzzer-live.vercel.app',
      // Dominios propios de asociaciones — agregar aquí cuando estén activos:
      // 'tbabasquet.com.ar',
      // 'eventsportarg.com.ar',
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#111827',
      showSpinner: false,
    },
  },
};

export default config;
