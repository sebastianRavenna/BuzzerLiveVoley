import { logger } from '../utils/logger';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Environment variables
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Validate environment variables — fail fast if missing
if (!supabaseUrl) {
  throw new Error('VITE_SUPABASE_URL es requerida. Creá un archivo .env con VITE_SUPABASE_URL=https://tu-proyecto.supabase.co');
}
if (!supabaseAnonKey) {
  throw new Error('VITE_SUPABASE_ANON_KEY es requerida. Creá un archivo .env con VITE_SUPABASE_ANON_KEY=tu-anon-key');
}

logger.debug('🚀 Inicializando cliente Supabase...');
logger.debug('📍 URL:', supabaseUrl);

// Custom fetch with keepalive to prevent connection drops when app is backgrounded.
// IMPORTANT: keepalive has a 64KB body size limit in browsers. Storage uploads
// (files/blobs) exceed this limit, causing "Failed to Fetch" errors.
// We detect storage requests by URL and skip keepalive for them.
const customFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof Request ? input.url : '';
  const isStorageRequest = url.includes('/storage/v1/');

  return fetch(input, {
    ...init,
    keepalive: !isStorageRequest, // Skip keepalive for storage uploads (64KB body limit)
    signal: init?.signal, // Preserve abort signal if provided
  });
};

// Create initial Supabase client
let _supabaseClient = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
    global: {
      fetch: customFetch,
    },
  }
);

logger.debug('✅ Cliente Supabase creado');
logger.debug('🔌 Estado inicial Realtime:', _supabaseClient.realtime.connectionState());

/**
 * Obtiene el cliente de Supabase actual.
 * IMPORTANTE: Siempre usa getSupabase() en lugar de importar 'supabase' directamente
 * para garantizar que se use el cliente más reciente después de reinicializaciones.
 */
export const getSupabase = () => _supabaseClient;

// Export backward compatible - uses Proxy pattern to always return current client
// This ensures all references use the latest client instance after reinit
export const supabase = new Proxy(_supabaseClient, {
  get(_target, prop: keyof SupabaseClient) {
    return _supabaseClient[prop];
  }
}) as SupabaseClient;

// Helper to check if Supabase is properly configured
export const isSupabaseConfigured = () => {
  return Boolean(supabaseUrl && supabaseAnonKey);
};

// Expose anon key for public pages that need to force anon access on Realtime channels.
// When an authenticated user views a public page, the Realtime connection uses their JWT,
// which makes postgres_changes respect the 'authenticated' role RLS policies.
// Public pages need to force the 'anon' role so RLS public policies apply.
export const getAnonKey = () => supabaseAnonKey;

/**
 * Obtiene el token de autenticación de localStorage sin usar el cliente congelado.
 */
function getAuthToken(): string | undefined {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.includes('auth-token')) {
        const sessionData = localStorage.getItem(key);
        if (sessionData) {
          const parsed = JSON.parse(sessionData);
          if (parsed?.access_token) {
            return parsed.access_token;
          }
        }
      }
    }
  } catch (err) {
    logger.warn('⚠️ Error leyendo token de localStorage:', err);
  }
  return undefined;
}

/**
 * Determina si la ruta actual es una página pública (no requiere auth).
 */
function isPublicPage(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname;
  if (path === '/' || path === '/posiciones' || path === '/privacidad' || path === '/terminos' || path === '/login') return true;
  if (/^\/[^/]+\/public$/.test(path)) return true;
  if (/^\/[^/]+\/inscripcion\/[^/]+$/.test(path)) return true;
  if (/^\/[^/]+\/partido\/[^/]+/.test(path)) return true;
  if (/^\/partido\/[^/]+/.test(path)) return true;
  return false;
}

/**
 * Ejecuta operaciones REST (SELECT, INSERT, UPDATE, DELETE) usando fetch directo.
 * Bypasea el cliente de Supabase congelado después de minimizar.
 *
 * @param table - Nombre de la tabla
 * @param options - Opciones de la operación
 * @returns Respuesta de la operación
 */
export async function restDirect<T = any>(
  table: string,
  options: {
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: any;
    filters?: Record<string, any>;
    rawFilters?: string[]; // Filtros raw como ['or=(col1.eq.val1,col2.eq.val2)']
    select?: string;
    single?: boolean;
    order?: { column: string; ascending?: boolean };
    limit?: number;
    upsert?: boolean;
    onConflict?: string;
    timeout?: number; // Timeout en ms (default: 8s para reads, 3s para writes)
    skipAuth?: boolean; // Forzar uso de anon key (para páginas públicas)
    accessToken?: string; // Token explícito (evita race condition con setSession fire-and-forget)
  }
): Promise<{ data: T | null; error: any }> {
  // Writes (POST/PATCH/DELETE) necesitan ser rápidos en juego en vivo.
  // Reads (GET) pueden tardar más con joins, in() filters, etc.
  const defaultTimeout = options.method === 'GET' ? 8000 : 3000;
  const timeoutMs = options.timeout ?? defaultTimeout;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Prioridad: token explícito > token de localStorage > anon key
    const accessToken = options.accessToken || (options.skipAuth ? undefined : getAuthToken());

    // Construir URL con filtros
    let url = `${supabaseUrl}/rest/v1/${table}`;
    const searchParams = new URLSearchParams();

    if (options.select) {
      searchParams.append('select', options.select);
    }

    if (options.filters) {
      for (const [key, value] of Object.entries(options.filters)) {
        searchParams.append(key, `eq.${value}`);
      }
    }

    // Soporte para filtros raw (OR, gt, lt, etc.)
    if (options.rawFilters) {
      for (const filter of options.rawFilters) {
        const [key, ...rest] = filter.split('=');
        searchParams.append(key, rest.join('='));
      }
    }

    if (options.order) {
      const direction = options.order.ascending === false ? 'desc' : 'asc';
      searchParams.append('order', `${options.order.column}.${direction}`);
    }

    if (options.limit) {
      searchParams.append('limit', String(options.limit));
    }

    const queryString = searchParams.toString();
    if (queryString) {
      url += `?${queryString}`;
    }

    // Headers
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'apikey': supabaseAnonKey || '',
      'Authorization': accessToken ? `Bearer ${accessToken}` : `Bearer ${supabaseAnonKey}`,
    };

    if (options.single) {
      headers['Accept'] = 'application/vnd.pgrst.object+json';
    }

    if (options.method === 'POST' || options.method === 'PATCH') {
      if (options.upsert && options.onConflict) {
        headers['Prefer'] = `resolution=merge-duplicates,return=representation`;
      } else {
        headers['Prefer'] = 'return=representation';
      }
    }

    // DELETE también necesita return=representation para saber si realmente borró algo
    if (options.method === 'DELETE') {
      headers['Prefer'] = 'return=representation';
    }

    // Ejecutar fetch
    let response = await fetch(url, {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      keepalive: true,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // 401 on public page with auth token → token probably expired, retry with anon key
    if (response.status === 401 && accessToken && isPublicPage()) {
      logger.warn('401 on public page with auth token — retrying with anon key');
      const retryController = new AbortController();
      const retryTimeoutId = setTimeout(() => retryController.abort(), timeoutMs);
      try {
        response = await fetch(url, {
          method: options.method,
          headers: { ...headers, 'Authorization': `Bearer ${supabaseAnonKey}` },
          body: options.body ? JSON.stringify(options.body) : undefined,
          keepalive: true,
          signal: retryController.signal,
        });
      } finally {
        clearTimeout(retryTimeoutId);
      }
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      let errorData: any = {};
      try {
        errorData = JSON.parse(errorText);
      } catch {
        errorData = { message: errorText };
      }

      // 401 Unauthorized: session expired — only redirect to login from protected pages
      if (response.status === 401 && !isPublicPage() && !options.skipAuth) {
        logger.warn('401 Unauthorized — session expired, redirecting to login');
        try { _supabaseClient.auth.signOut(); } catch { /* best effort */ }
        if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
          window.location.href = '/login';
        }
      } else if (response.status === 401) {
        logger.warn('401 Unauthorized on public page — not redirecting');
      }

      // Log detallado del error
      logger.error('=== REST ERROR ===');
      logger.error('URL:', url);
      logger.error('Method:', options.method);
      logger.error('Status:', response.status);
      logger.error('Error Response:', errorText);
      if (options.body && Array.isArray(options.body) && options.body.length > 0) {
        logger.error('Body sample (first item):', JSON.stringify(options.body[0], null, 2));
        logger.error('Body sample (last item):', JSON.stringify(options.body[options.body.length - 1], null, 2));
      }
      logger.error('=== END ERROR ===');

      return {
        data: null,
        error: {
          message: errorData.message || `HTTP ${response.status}`,
          details: errorData.details || response.statusText,
          code: errorData.code || String(response.status),
        }
      };
    }

    // DELETE y algunas operaciones devuelven 204 No Content sin body
    if (response.status === 204 || response.headers.get('content-length') === '0') {
      return { data: null, error: null };
    }

    // Intentar parsear JSON, si falla devolver null (respuesta vacía válida)
    const text = await response.text();
    if (!text || text.trim() === '') {
      return { data: null, error: null };
    }

    try {
      const data = JSON.parse(text);
      return { data, error: null };
    } catch {
      // Si no es JSON válido pero la respuesta fue OK, es éxito sin datos
      return { data: null, error: null };
    }

  } catch (err: any) {
    clearTimeout(timeoutId);
    const code = err.name === 'AbortError' ? 'TIMEOUT' : 'FETCH_ERROR';
    return {
      data: null,
      error: {
        message: err.message || 'Network error',
        details: err.toString(),
        code,
      }
    };
  }
}

/**
 * Llama una función RPC de Supabase usando fetch() nativo en lugar del cliente.
 * Esto bypasea el cliente de Supabase que puede tener problemas después de minimizar.
 *
 * @param functionName - Nombre de la función RPC (ej: 'registrar_accion')
 * @param params - Parámetros de la función
 * @returns Respuesta de la RPC
 */
export async function callRpcDirect<T = any>(
  functionName: string,
  params: Record<string, any>
): Promise<{ data: T | null; error: any }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    logger.debug(`⏰ [RPC Direct] Timeout de 5s alcanzado para ${functionName}`);
    controller.abort();
  }, 5000); // 5s timeout — 2s was too aggressive for mobile connections

  try {
    logger.debug(`🎯 [RPC Direct] Llamando ${functionName}`);
    logger.debug(`📦 [RPC Direct] Parámetros:`, params);

    // 1. Obtener token de auth de localStorage
    logger.debug('🔑 [RPC Direct] Obteniendo token de localStorage...');
    const accessToken = getAuthToken();

    if (accessToken) {
      logger.debug('✅ [RPC Direct] Token obtenido de localStorage');
    } else {
      logger.warn('⚠️ [RPC Direct] Sin token - usando anon key');
    }

    // 2. Construir URL del endpoint RPC
    const rpcUrl = `${supabaseUrl}/rest/v1/rpc/${functionName}`;
    logger.debug(`🌐 [RPC Direct] URL:`, rpcUrl);

    // 3. Hacer la llamada con fetch nativo + keepalive + timeout
    logger.debug('📡 [RPC Direct] Ejecutando fetch...');
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': supabaseAnonKey || '',
        'Authorization': accessToken ? `Bearer ${accessToken}` : `Bearer ${supabaseAnonKey}`,
        'Prefer': 'return=representation',
      },
      body: JSON.stringify(params),
      keepalive: true,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    logger.debug(`📥 [RPC Direct] Respuesta recibida - Status: ${response.status}`);

    // 4. Parsear respuesta
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      logger.error(`❌ [RPC Direct] Error ${response.status}:`, errorData);

      // 401 Unauthorized: session expired — only redirect from protected pages
      if (response.status === 401 && !isPublicPage()) {
        logger.warn('401 Unauthorized on RPC — session expired, redirecting to login');
        try { _supabaseClient.auth.signOut(); } catch { /* best effort */ }
        if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
          window.location.href = '/login';
        }
      } else if (response.status === 401) {
        logger.warn('401 Unauthorized on RPC (public page) — not redirecting');
      }

      return {
        data: null,
        error: {
          message: errorData.message || `HTTP ${response.status}`,
          details: errorData.details || response.statusText,
          hint: errorData.hint || '',
          code: errorData.code || String(response.status),
        }
      };
    }

    const data = await response.json();
    logger.debug(`✅ [RPC Direct] ${functionName} exitoso`);

    return { data, error: null };

  } catch (err: any) {
    clearTimeout(timeoutId);

    if (err.name === 'AbortError') {
      logger.error(`❌ [RPC Direct] Timeout en ${functionName} después de 10s`);
      return {
        data: null,
        error: {
          message: 'Timeout: La operación tardó demasiado',
          details: 'El servidor no respondió en 10 segundos',
          hint: 'Verifica tu conexión',
          code: 'TIMEOUT',
        }
      };
    }

    logger.error(`❌ [RPC Direct] Exception en ${functionName}:`, err);
    return {
      data: null,
      error: {
        message: err.message || 'Network error',
        details: err.toString(),
        hint: '',
        code: 'FETCH_ERROR',
      }
    };
  }
}

/**
 * Reconecta Supabase después de minimizar la app.
 * SIEMPRE reinicializa el cliente porque el layer HTTP queda congelado
 * después de minimizar con un usuario logueado.
 */
export async function reconnectSupabase(): Promise<void> {
  logger.debug('🔄 Reconectando Supabase después de minimizar...');

  try {
    // 1. Verificar conectividad con restDirect (usa fetch nativo, no se congela)
    logger.debug('💓 Verificando conectividad con restDirect()...');
    const { error } = await restDirect('partidos', {
      method: 'GET',
      select: 'id',
      limit: 1,
    });

    if (error) {
      logger.warn('⚠️ Sin conectividad:', error.message);
    } else {
      logger.debug('✅ Conectividad OK');
    }

    // 2. SIEMPRE reinicializar el cliente Supabase
    // El layer HTTP del cliente queda congelado después de minimize,
    // aunque restDirect funcione (porque usa fetch nativo)
    logger.debug('🔄 Reinicializando cliente Supabase...');
    reinitializeSupabaseClient();
    logger.debug('✅ Cliente reinicializado');

    logger.debug('✅ Reconexión completada');
  } catch (err) {
    logger.error('❌ Error en reconnectSupabase:', err);

    // Último recurso: reinicializar el cliente de todas formas
    try {
      logger.debug('🔄 Reinicializando cliente como fallback...');
      reinitializeSupabaseClient();
      logger.debug('✅ Cliente reinicializado');
    } catch (reinitErr) {
      logger.error('❌ Error reinicializando cliente:', reinitErr);
    }
  }
}

/**
 * Reinicializa completamente el cliente de Supabase.
 * Cierra todas las conexiones existentes y crea un nuevo cliente.
 * IMPORTANTE: Solo actualiza la referencia interna, los imports existentes
 * seguirán usando el cliente antiguo gracias al Proxy pattern.
 */
export function reinitializeSupabaseClient(): SupabaseClient {
  logger.debug('🔄 REINICIALIZANDO CLIENTE SUPABASE...');
  logger.debug('📊 Estado antes de reinicializar:');
  logger.debug('  - Realtime:', _supabaseClient.realtime.connectionState());
  logger.debug('  - Canales activos:', _supabaseClient.getChannels().length);

  const oldClient = _supabaseClient;

  try {
    // 1. Remover todos los canales and disconnect old realtime transport
    logger.debug('🧹 Limpiando canales de Realtime...');
    const channels = oldClient.getChannels();
    for (const ch of channels) {
      oldClient.removeChannel(ch);
    }
    oldClient.realtime.disconnect();
    logger.debug('✅ Canales limpiados y realtime desconectado');

    // 2. Crear nuevo cliente con customFetch para keepalive
    logger.debug('🆕 Creando nuevo cliente...');
    const newClient = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
        global: {
          fetch: customFetch, // Usar customFetch con keepalive
        },
      }
    );

    _supabaseClient = newClient;
    logger.debug('✅ Nuevo cliente creado');
    logger.debug('🔌 Nuevo estado Realtime:', newClient.realtime.connectionState());

    return newClient;
  } catch (err) {
    logger.error('❌ Error reinicializando cliente Supabase:', err);
    throw err;
  }
}

/**
 * Prueba la conexión HTTP del cliente actual con timeout.
 * Prueba tanto auth como una query simple para validar que RPC funciona.
 * Útil para diagnosticar problemas de conexión después de minimizar.
 */
export async function testSupabaseConnection(timeoutMs: number = 5000): Promise<boolean> {
  logger.debug('🧪 Probando conexión HTTP de Supabase...');
  logger.debug('⏱️ Timeout:', timeoutMs, 'ms');

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        logger.debug('⏰ Timeout alcanzado');
        reject(new Error('Connection test timeout'));
      }, timeoutMs);
    });

    // Probar tanto auth como una query simple para validar conexión completa
    const testPromise = Promise.all([
      _supabaseClient.auth.getSession(),
      _supabaseClient.from('partidos').select('id').limit(1)
    ]);

    const [authResult, queryResult] = await Promise.race([testPromise, timeoutPromise]);

    const authOk = !!authResult.data.session;
    const queryOk = !queryResult.error;

    logger.debug('✅ Conexión HTTP OK - Auth:', authOk, 'Query:', queryOk);
    return authOk || queryOk; // Al menos una debe funcionar
  } catch (err) {
    logger.error('❌ Conexión HTTP FALLO:', err);
    return false;
  }
}

/**
 * Hace un warm-up del endpoint de RPC después de reconectar.
 * Los endpoints RPC de Supabase pueden necesitar una primera llamada para "despertarse"
 * después de que la app estuvo en background.
 */
export async function warmupRpcConnection(): Promise<boolean> {
  logger.debug('🔥 Haciendo warm-up de conexión RPC...');

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        logger.debug('⏰ Warm-up RPC timeout');
        reject(new Error('RPC warmup timeout'));
      }, 5000);
    });

    // Hacer una query simple usando select para warm-up
    // No usamos RPC directamente porque no tenemos una función dummy
    const warmupPromise = _supabaseClient
      .from('partidos')
      .select('id, estado')
      .limit(1)
      .single();

    await Promise.race([warmupPromise, timeoutPromise]);

    logger.debug('✅ Warm-up RPC completado');
    return true;
  } catch (err) {
    logger.warn('⚠️ Warm-up RPC falló (no crítico):', err);
    return false;
  }
}

/**
 * Crea un usuario en Supabase Auth usando fetch directo.
 * Bypasea el cliente de Supabase que puede congelarse después de minimizar.
 *
 * @param email - Email del usuario
 * @param password - Contraseña del usuario
 * @returns authId del usuario creado o error
 */
export async function signUpDirect(
  email: string,
  password: string
): Promise<{ authId: string | null; error: string | null }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout para auth

  try {
    const authUrl = `${supabaseUrl}/auth/v1/signup`;

    const response = await fetch(authUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': supabaseAnonKey || '',
      },
      body: JSON.stringify({
        email,
        password,
        data: {},
        gotrue_meta_security: {},
      }),
      keepalive: true,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await response.json();

    if (!response.ok) {
      return {
        authId: null,
        error: data.error_description || data.msg || data.message || `HTTP ${response.status}`,
      };
    }

    // Supabase auth devuelve el usuario en data.id o data.user.id dependiendo de la versión
    const authId = data.id || data.user?.id || null;

    if (!authId) {
      return {
        authId: null,
        error: 'No se pudo obtener el ID del usuario creado',
      };
    }

    return { authId, error: null };

  } catch (err: any) {
    clearTimeout(timeoutId);

    if (err.name === 'AbortError') {
      return {
        authId: null,
        error: 'Timeout: La creación del usuario tardó demasiado',
      };
    }

    return {
      authId: null,
      error: err.message || 'Error de red al crear usuario',
    };
  }
}

/**
 * Inicia sesión usando fetch directo al endpoint de GoTrue.
 * Bypasea el GoTrueClient que puede quedar trabado después de minimizar la app.
 * Después de un login exitoso, sincroniza la sesión con el GoTrueClient.
 */
export async function signInDirect(
  email: string,
  password: string
): Promise<{ session: { access_token: string; refresh_token: string; user: any } | null; error: string | null }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': supabaseAnonKey || '',
      },
      body: JSON.stringify({ email, password }),
      keepalive: true,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await response.json();

    if (!response.ok) {
      return {
        session: null,
        error: data.error_description || data.msg || data.message || `HTTP ${response.status}`,
      };
    }

    if (!data.access_token || !data.refresh_token) {
      return { session: null, error: 'Respuesta de autenticación inválida' };
    }

    // Sincronizar la sesión con el GoTrueClient (best effort, no bloquear)
    _supabaseClient.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    }).catch(err => logger.warn('Error sincronizando sesión con GoTrueClient:', err));

    return {
      session: {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        user: data.user,
      },
      error: null,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);

    if (err.name === 'AbortError') {
      return { session: null, error: 'Timeout: El inicio de sesión tardó demasiado' };
    }

    return { session: null, error: err.message || 'Error de red al iniciar sesión' };
  }
}

/**
 * Envuelve una promesa con un timeout.
 * Si la promesa no se resuelve en el tiempo dado, lanza un error.
 * Útil para proteger llamadas a supabase.auth.* que pueden colgarse
 * después de minimizar la app.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number = 5000, label?: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout: ${label || 'operación'} tardó más de ${ms / 1000}s`)), ms)
    ),
  ]);
}

// Export types for Supabase
export type { User, Session } from '@supabase/supabase-js';