import { useState, useEffect } from 'react';
import { supabase, withTimeout } from '../services/supabase';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setReady(true);
      }
    });

    // Check if session already exists (event may have fired before mount)
    withTimeout(supabase.auth.getSession(), 5000, 'getSession').then(({ data: { session } }) => {
      if (session) setReady(true);
    }).catch(() => { /* timeout — esperamos el evento PASSWORD_RECOVERY */ });

    return () => subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres');
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await withTimeout(
        supabase.auth.updateUser({ password }),
        10000, 'updateUser'
      );
      setLoading(false);

      if (updateError) {
        setError(updateError.message);
      } else {
        setSuccess(true);
        await withTimeout(supabase.auth.signOut(), 5000, 'signOut').catch(() => {});
      }
    } catch {
      setLoading(false);
      setError('La operación tardó demasiado. Intentá de nuevo.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white mb-2">🏀 BuzzerLive</h1>
          <p className="text-gray-400">Restablecer contraseña</p>
        </div>

        <div className="bg-[var(--color-header)] rounded-2xl p-8 shadow-xl">
          {success ? (
            <div className="text-center">
              <div className="text-green-400 text-lg mb-4">✓ Contraseña actualizada</div>
              <p className="text-gray-400 text-sm mb-6">Ya podes iniciar sesion con tu nueva contraseña.</p>
              <a href="/login" className="px-6 py-2 bg-[var(--color-primario)] text-white rounded-lg hover:brightness-90 inline-block">Ir al login</a>
            </div>
          ) : !ready ? (
            <div className="text-center">
              <p className="text-gray-400">Verificando enlace de recuperacion...</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <h2 className="text-xl font-bold text-white mb-6 text-center">Nueva contraseña</h2>
              <div className="mb-4">
                <label className="block text-gray-300 text-sm mb-2">Nueva contraseña</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-[var(--color-primario)]"
                  placeholder="••••••••"
                />
              </div>
              <div className="mb-6">
                <label className="block text-gray-300 text-sm mb-2">Confirmar contraseña</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-[var(--color-primario)]"
                  placeholder="••••••••"
                />
              </div>
              {error && <div className="mb-4 p-3 bg-red-500/20 border border-red-500 rounded-lg text-red-400 text-sm">{error}</div>}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white font-bold rounded-lg"
              >
                {loading ? 'Guardando...' : 'Guardar nueva contraseña'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
