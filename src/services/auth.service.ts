import { logger } from '../utils/logger';
import { supabase, restDirect, signInDirect, callRpcDirect, withTimeout } from './supabase';

export type UserRole = 'superadmin' | 'admin' | 'club';

export interface Usuario {
  id: string;
  auth_id: string;
  email: string;
  nombre: string;
  apellido: string | null;
  telefono: string | null;
  avatar_url: string | null;
  rol: UserRole;
  organizacion_id: string | null;
  club_id: string | null;
  activo: boolean;
  ultimo_acceso: string | null;
  created_at: string;
  organizacion?: {
    id: string;
    nombre: string;
    slug: string;
    logo_url: string | null;
    plan: string;
    limite_torneos: number;
    limite_clubes: number;
    limite_jugadores: number;
    torneos_count: number;
    clubes_count: number;
    jugadores_count: number;
    estadisticas_avanzadas_habilitadas: boolean;
  };
  club?: {
    id: string;
    nombre: string;
    nombre_corto: string;
    logo_url: string | null;
  };
}

let currentUser: Usuario | null = null;
let authListeners: ((user: Usuario | null) => void)[] = [];
let creatingUserCount = 0; // Counter to prevent onAuthStateChange from processing during user creation
let authStateUnsubscribe: (() => void) | null = null;

function notifyListeners() {
  authListeners.forEach(listener => listener(currentUser));
}

export function onAuthChange(callback: (user: Usuario | null) => void) {
  authListeners.push(callback);
  callback(currentUser);
  return () => {
    authListeners = authListeners.filter(l => l !== callback);
  };
}

export function getCurrentUser(): Usuario | null {
  return currentUser;
}

export function isAuthenticated(): boolean {
  return currentUser !== null;
}

export function hasRole(roles: UserRole | UserRole[]): boolean {
  if (!currentUser) return false;
  const roleArray = Array.isArray(roles) ? roles : [roles];
  return roleArray.includes(currentUser.rol);
}

async function loadUserData(authId: string, accessToken?: string): Promise<Usuario | null> {
  // Usa restDirect (fetch nativo) en lugar de supabase.from() para evitar
  // que la carga de usuario se cuelgue después de minimizar la app.
  // El cliente de Supabase puede tener el layer de auth trabado después
  // de volver de background, pero restDirect bypasea eso completamente.
  const { data, error } = await restDirect<Usuario>('usuarios', {
    method: 'GET',
    select: '*, organizacion:organizaciones(id, nombre, slug, plan, limite_torneos, limite_clubes, limite_jugadores, torneos_count, clubes_count, jugadores_count, estadisticas_avanzadas_habilitadas), club:equipos(id, nombre, nombre_corto)',
    filters: { auth_id: authId },
    single: true,
    accessToken, // Usa token explícito si está disponible (evita race condition post-login)
  });

  if (error || !data) {
    logger.error('Error loading user data:', error);
    return null;
  }

  return data as Usuario;
}

export async function initAuth(): Promise<Usuario | null> {
  // getSession() con timeout para evitar que se cuelgue si el GoTrueClient está trabado
  let session = null;
  try {
    const result = await Promise.race([
      supabase.auth.getSession(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('getSession timeout')), 5000)
      ),
    ]);
    session = result.data.session;
  } catch (err) {
    logger.warn('getSession() tardó demasiado o falló, continuando sin sesión:', err);
  }
  
  if (session?.user) {
    currentUser = await loadUserData(session.user.id);
    
    if (currentUser) {
      restDirect('usuarios', {
        method: 'PATCH',
        filters: { id: currentUser.id },
        body: { ultimo_acceso: new Date().toISOString() },
      }).catch(err => logger.warn('Error actualizando ultimo_acceso:', err));
    }
  }
  
  // Clean up previous listener to prevent duplicates on re-init
  if (authStateUnsubscribe) {
    authStateUnsubscribe();
    authStateUnsubscribe = null;
  }

  const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
    // Skip processing if we're in the middle of creating a user (admin creating another user)
    if (creatingUserCount > 0) {
      return;
    }

    if (event === 'SIGNED_IN' && session?.user) {
      currentUser = await loadUserData(session.user.id);
      notifyListeners();
    } else if (event === 'SIGNED_OUT') {
      currentUser = null;
      notifyListeners();
    }
  });
  authStateUnsubscribe = () => subscription.unsubscribe();

  return currentUser;
}

export async function login(email: string, password: string): Promise<{ user: Usuario | null; error: string | null }> {
  // Usa signInDirect (fetch nativo) en lugar de supabase.auth.signInWithPassword()
  // para evitar que el login se cuelgue si el GoTrueClient está trabado
  // después de minimizar la app.
  const { session, error } = await signInDirect(email, password);

  if (error || !session) {
    return { user: null, error: error || 'Error desconocido' };
  }

  if (session.user) {
    // Pasar access_token explícitamente porque setSession es fire-and-forget
    // y el token puede no estar en localStorage todavía
    currentUser = await loadUserData(session.user.id, session.access_token);

    if (!currentUser) {
      withTimeout(supabase.auth.signOut(), 5000, 'signOut').catch(() => {});
      return { user: null, error: 'Usuario no encontrado en el sistema. Contacte al administrador.' };
    }

    if (!currentUser.activo) {
      withTimeout(supabase.auth.signOut(), 5000, 'signOut').catch(() => {});
      currentUser = null;
      return { user: null, error: 'Usuario desactivado. Contacte al administrador.' };
    }

    restDirect('usuarios', {
      method: 'PATCH',
      filters: { id: currentUser.id },
      body: { ultimo_acceso: new Date().toISOString() },
    }).catch(err => logger.warn('Error actualizando ultimo_acceso:', err));

    notifyListeners();
    return { user: currentUser, error: null };
  }

  return { user: null, error: 'Error desconocido' };
}

export async function logout(): Promise<void> {
  if (authStateUnsubscribe) {
    authStateUnsubscribe();
    authStateUnsubscribe = null;
  }
  try {
    await withTimeout(supabase.auth.signOut(), 5000, 'signOut');
  } catch {
    logger.warn('signOut tardó demasiado, continuando con logout local');
  }
  currentUser = null;
  notifyListeners();
}

export async function createAuthUser(
  email: string,
  password: string
): Promise<{ authId: string | null; error: string | null }> {
  // Guardar la sesión actual del admin antes de crear el nuevo usuario
  let adminSession;
  try {
    const { data: currentSession } = await withTimeout(
      supabase.auth.getSession(), 5000, 'getSession'
    );
    adminSession = currentSession?.session;
  } catch {
    logger.warn('getSession tardó demasiado al crear usuario');
    return { authId: null, error: 'No se pudo verificar la sesión actual. Intentá de nuevo.' };
  }

  // Increment counter to prevent onAuthStateChange from processing the new user's SIGNED_IN event
  creatingUserCount++;

  try {
    const { data, error } = await withTimeout(
      supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
        }
      }),
      10000, 'signUp'
    );

    if (error) {
      // Restaurar sesión del admin si falló
      if (adminSession) {
        await withTimeout(
          supabase.auth.setSession({
            access_token: adminSession.access_token,
            refresh_token: adminSession.refresh_token,
          }),
          5000, 'setSession'
        ).catch(() => {});
      }
      return { authId: null, error: error.message };
    }

    // Restaurar la sesión del admin después de crear el usuario
    if (adminSession) {
      await withTimeout(
        supabase.auth.setSession({
          access_token: adminSession.access_token,
          refresh_token: adminSession.refresh_token,
        }),
        5000, 'setSession'
      ).catch(() => {});
    }

    return { authId: data.user?.id || null, error: null };
  } catch (err: any) {
    // Timeout en signUp — intentar restaurar sesión del admin
    if (adminSession) {
      await withTimeout(
        supabase.auth.setSession({
          access_token: adminSession.access_token,
          refresh_token: adminSession.refresh_token,
        }),
        5000, 'setSession'
      ).catch(() => {});
    }
    return { authId: null, error: err.message || 'La operación tardó demasiado' };
  } finally {
    // Always decrement when done — only re-enables listener when all concurrent calls finish
    creatingUserCount--;
  }
}

export async function updateUser(
  userId: string,
  updates: Partial<{
    nombre: string;
    apellido: string;
    telefono: string;
    avatar_url: string;
    activo: boolean;
    club_id: string;
  }>
): Promise<{ success: boolean; error: string | null }> {
  const { error } = await restDirect('usuarios', {
    method: 'PATCH',
    filters: { id: userId },
    body: { ...updates, updated_at: new Date().toISOString() },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  if (currentUser && currentUser.id === userId) {
    currentUser = await loadUserData(currentUser.auth_id);
    notifyListeners();
  }

  return { success: true, error: null };
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; error: string | null }> {
  // Primero verificar la contraseña actual re-autenticando al usuario
  const user = getCurrentUser();
  if (!user?.email) {
    return { success: false, error: 'No hay usuario autenticado' };
  }

  // Verificar contraseña actual usando signInDirect (tiene timeout incluido)
  const { error: signInError } = await signInDirect(user.email, currentPassword);

  if (signInError) {
    return { success: false, error: 'La contraseña actual es incorrecta' };
  }

  // Si la verificación fue exitosa, cambiar la contraseña
  try {
    const { error } = await withTimeout(
      supabase.auth.updateUser({ password: newPassword }),
      10000, 'updateUser'
    );

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, error: null };
  } catch {
    return { success: false, error: 'La operación tardó demasiado. Intentá de nuevo.' };
  }
}

export async function resetPassword(email: string): Promise<{ success: boolean; error: string | null }> {
  try {
    const { error } = await withTimeout(
      supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      }),
      10000, 'resetPasswordForEmail'
    );

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, error: null };
  } catch {
    return { success: false, error: 'La operación tardó demasiado. Intentá de nuevo.' };
  }
}

export async function deleteAccount(password: string): Promise<{ success: boolean; error: string | null }> {
  const user = getCurrentUser();
  if (!user?.email) {
    return { success: false, error: 'No hay usuario autenticado' };
  }

  // Verificar contraseña usando signInDirect (tiene timeout incluido)
  const { error: signInError } = await signInDirect(user.email, password);

  if (signInError) {
    return { success: false, error: 'La contrasena es incorrecta' };
  }

  // Llamar RPC con callRpcDirect (tiene timeout incluido)
  const { error } = await callRpcDirect('eliminar_cuenta_usuario', {});

  if (error) {
    return { success: false, error: error.message };
  }

  // Clear local state
  currentUser = null;
  notifyListeners();
  try {
    await withTimeout(supabase.auth.signOut(), 5000, 'signOut');
  } catch {
    // La cuenta ya fue eliminada, no importa si signOut falla
  }

  return { success: true, error: null };
}

export function getRedirectPath(user: Usuario): string {
  switch (user.rol) {
    case 'superadmin':
      return '/superadmin';
    case 'admin':
      return `/${user.organizacion?.slug || 'admin'}`;
    case 'club':
      return `/${user.organizacion?.slug || 'club'}/mi-club`;
    default:
      return '/';
  }
}
