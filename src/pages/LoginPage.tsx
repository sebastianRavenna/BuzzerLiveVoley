import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { login, resetPassword, getRedirectPath } from '../services/auth.service';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Ingresá tu email');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('El formato del email no es válido');
      return;
    }
    if (!password) {
      setError('Ingresá tu contraseña');
      return;
    }

    setLoading(true);

    const { user, error: loginError } = await login(trimmedEmail, password);

    if (loginError) {
      setError(loginError);
      setLoading(false);
      return;
    }

    if (user) {
      // Usar window.location.href para forzar refresh completo y evitar desconexiones
      window.location.href = getRedirectPath(user);
    }
    setLoading(false);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Ingresá un email válido');
      return;
    }

    setLoading(true);

    const { error: resetError } = await resetPassword(trimmedEmail);

    if (resetError) {
      setError(resetError);
    } else {
      setResetSent(true);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-400 hover:text-white mb-4 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Volver
        </button>
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white mb-2">🏀 BuzzerLive</h1>
          <p className="text-gray-400">Sistema de Gestión de Partidos</p>
        </div>

        <div className="bg-[var(--color-header)] rounded-2xl p-8 shadow-xl">
          {showReset ? (
            <>
              <h2 className="text-xl font-bold text-white mb-6 text-center">Recuperar Contraseña</h2>
              {resetSent ? (
                <div className="text-center">
                  <div className="text-green-400 mb-4">✓ Se envió un email a <strong>{email}</strong></div>
                  <p className="text-gray-400 text-sm mb-6">Revisá tu bandeja de entrada.</p>
                  <button onClick={() => { setShowReset(false); setResetSent(false); }} className="text-[var(--color-primario)] hover:text-[var(--color-primario)]">Volver al login</button>
                </div>
              ) : (
                <form onSubmit={handleResetPassword}>
                  <div className="mb-4">
                    <label className="block text-gray-300 text-sm mb-2">Email</label>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-[var(--color-primario)]" placeholder="tu@email.com" />
                  </div>
                  {error && <div className="mb-4 p-3 bg-red-500/20 border border-red-500 rounded-lg text-red-400 text-sm">{error}</div>}
                  <button type="submit" disabled={loading} className="w-full py-3 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white font-bold rounded-lg mb-4">{loading ? 'Enviando...' : 'Enviar email de recuperación'}</button>
                  <button type="button" onClick={() => setShowReset(false)} className="w-full text-gray-400 hover:text-white text-sm">Volver al login</button>
                </form>
              )}
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold text-white mb-6 text-center">Iniciar Sesión</h2>
              <form onSubmit={handleLogin}>
                <div className="mb-4">
                  <label className="block text-gray-300 text-sm mb-2">Email</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-[var(--color-primario)]" placeholder="tu@email.com" />
                </div>
                <div className="mb-6">
                  <label className="block text-gray-300 text-sm mb-2">Contraseña</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-[var(--color-primario)]" placeholder="••••••••" />
                </div>
                {error && <div className="mb-4 p-3 bg-red-500/20 border border-red-500 rounded-lg text-red-400 text-sm">{error}</div>}
                <button type="submit" disabled={loading} className="w-full py-3 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white font-bold rounded-lg mb-4">{loading ? 'Ingresando...' : 'Ingresar'}</button>
                <button type="button" onClick={() => setShowReset(true)} className="w-full text-gray-400 hover:text-white text-sm">¿Olvidaste tu contraseña?</button>
              </form>
            </>
          )}
        </div>
        <div className="text-center mt-4 text-gray-500 text-xs leading-relaxed">
          Al iniciar sesion, aceptas nuestros{' '}
          <Link to="/terminos" className="text-[var(--color-primario)] hover:underline">Terminos y Condiciones</Link>
          {' '}y nuestra{' '}
          <Link to="/privacidad" className="text-[var(--color-primario)] hover:underline">Politica de Privacidad</Link>.
        </div>
        <div className="text-center mt-2 text-gray-500 text-sm">¿Problemas para acceder? Contactá al administrador.</div>
      </div>
    </div>
  );
}
