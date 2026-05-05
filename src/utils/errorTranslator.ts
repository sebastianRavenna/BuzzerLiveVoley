/**
 * Maps common Supabase/PostgreSQL error messages to user-friendly Spanish messages.
 */

interface ErrorMapping {
  pattern: RegExp;
  message: string;
}

const errorMappings: ErrorMapping[] = [
  // PostgreSQL constraint violations
  { pattern: /duplicate key|23505|already exists/i, message: 'Este registro ya existe.' },
  { pattern: /violates foreign key|23503/i, message: 'No se puede realizar la operación: existen datos relacionados.' },
  { pattern: /violates check constraint/i, message: 'El valor ingresado no es válido.' },
  { pattern: /violates not-null constraint/i, message: 'Falta un campo obligatorio.' },
  { pattern: /value too long/i, message: 'El texto ingresado es demasiado largo.' },

  // Auth errors
  { pattern: /Invalid login credentials/i, message: 'Email o contraseña incorrectos.' },
  { pattern: /Email not confirmed/i, message: 'El email no ha sido confirmado.' },
  { pattern: /User already registered/i, message: 'Este email ya está registrado.' },
  { pattern: /Password should be at least/i, message: 'La contraseña debe tener al menos 6 caracteres.' },
  { pattern: /JWT expired|token.*expired/i, message: 'Tu sesión ha expirado. Iniciá sesión nuevamente.' },
  { pattern: /invalid.*token|Invalid Refresh Token/i, message: 'Sesión inválida. Iniciá sesión nuevamente.' },

  // RLS / permissions
  { pattern: /row-level security|new row violates row-level security/i, message: 'No tenés permisos para realizar esta acción.' },
  { pattern: /permission denied/i, message: 'No tenés permisos para realizar esta acción.' },

  // PostgREST errors
  { pattern: /PGRST116/i, message: 'No se encontró el registro solicitado.' },
  { pattern: /PGRST204/i, message: 'Columna no encontrada.' },
  { pattern: /42P01/i, message: 'Error interno: tabla no encontrada.' },

  // Network errors
  { pattern: /Failed to fetch|NetworkError|ERR_NETWORK/i, message: 'Error de conexión. Verificá tu conexión a internet.' },
  { pattern: /timeout|ETIMEDOUT|ECONNABORTED/i, message: 'La operación tardó demasiado. Intentá de nuevo.' },

  // Storage errors
  { pattern: /Payload too large|413/i, message: 'El archivo es demasiado grande.' },
  { pattern: /bucket.*not found/i, message: 'Error de almacenamiento. Contactá al administrador.' },

  // Rate limiting
  { pattern: /rate limit|429|too many requests/i, message: 'Demasiadas solicitudes. Esperá un momento e intentá de nuevo.' },
];

/**
 * Translates a Supabase/PostgreSQL error to a user-friendly Spanish message.
 * Returns the original message if no translation is found.
 */
export function translateError(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : String(error);

  for (const mapping of errorMappings) {
    if (mapping.pattern.test(message)) {
      return mapping.message;
    }
  }

  return message;
}
