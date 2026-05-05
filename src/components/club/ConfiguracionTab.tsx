import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { restDirect } from '../../services/supabase';
import { changePassword, deleteAccount } from '../../services/auth.service';
import { uploadClubLogo } from '../../services/storage.service';
import { sanitizeForm } from '../../utils/sanitize';
import ImageUpload from '../common/ImageUpload';
import type { Club } from './types';
import type { Usuario as AuthUsuario } from '../../services/auth.service';

interface Props {
  club: Club;
  user: AuthUsuario;
  loadData: () => void;
}

export function ConfiguracionTab({ club, user, loadData }: Props) {
  const [clubForm, setClubForm] = useState({ nombre: '', nombre_corto: '', direccion: '', maps_url: '', telefono: '', email: '', escudo_url: '', color_primario: '', color_secundario: '' });
  const [savingClub, setSavingClub] = useState(false);
  const [clubMessage, setClubMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [profileForm, setProfileForm] = useState({ nombre: '', apellido: '', email: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setClubForm({
      nombre: club.nombre, nombre_corto: club.nombre_corto || '', direccion: club.direccion || '',
      maps_url: club.maps_url || '', telefono: club.telefono || '', email: club.email || '',
      escudo_url: club.escudo_url || '', color_primario: club.color_primario || '', color_secundario: club.color_secundario || '',
    });
  }, [club]);

  useEffect(() => {
    setProfileForm({ nombre: user.nombre || '', apellido: user.apellido || '', email: user.email || '' });
  }, [user]);

  const validateClubForm = (): string | null => {
    if (!clubForm.nombre.trim()) return 'El nombre del club es obligatorio.';
    if (!clubForm.nombre_corto.trim()) return 'El nombre corto es obligatorio.';
    if (clubForm.nombre_corto.trim().length > 10) return 'El nombre corto no puede tener más de 10 caracteres.';
    if (clubForm.color_primario && clubForm.color_primario.trim().length > 30) return 'El "Color de Local" es demasiado largo (máximo 30 caracteres).';
    if (clubForm.color_secundario && clubForm.color_secundario.trim().length > 30) return 'El "Color de Visitante" es demasiado largo (máximo 30 caracteres).';
    if (clubForm.email && clubForm.email.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(clubForm.email.trim())) return 'El email del club no tiene un formato válido. Ejemplo: contacto@miclub.com';
    }
    if (clubForm.telefono && clubForm.telefono.trim()) {
      const telLimpio = clubForm.telefono.replace(/[\s\-()]/g, '');
      if (!/^\+?\d{6,15}$/.test(telLimpio)) return 'El teléfono no tiene un formato válido. Ingresá solo números, puede empezar con + (ej: +5491112345678).';
    }
    return null;
  };

  const handleSaveClub = async () => {
    setClubMessage(null);

    const validationError = validateClubForm();
    if (validationError) {
      setClubMessage({ type: 'error', text: validationError });
      return;
    }

    setSavingClub(true);
    try {
      // Auto-generate maps_url from direccion if not manually set
      let mapsUrl = clubForm.maps_url || null;
      if (!mapsUrl && clubForm.direccion) {
        mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clubForm.direccion)}`;
      }
      const { error } = await restDirect('equipos', {
        method: 'PATCH', filters: { id: club.id },
        body: sanitizeForm({
          nombre: clubForm.nombre, nombre_corto: clubForm.nombre_corto,
          direccion: clubForm.direccion || null, maps_url: mapsUrl,
          telefono: clubForm.telefono || null, email: clubForm.email || null,
          color_primario: clubForm.color_primario || null, color_secundario: clubForm.color_secundario || null,
        })
      });
      if (error) {
        const msg = error.message || '';
        if (msg.includes('value too long') || msg.includes('character varying')) {
          // Detect which specific field caused the "too long" error
          const colorPrimLen = (clubForm.color_primario || '').trim().length;
          const colorSecLen = (clubForm.color_secundario || '').trim().length;
          if (colorPrimLen > 30) {
            setClubMessage({ type: 'error', text: `El "Color de Local" es demasiado largo (${colorPrimLen} caracteres, máximo 30).` });
          } else if (colorSecLen > 30) {
            setClubMessage({ type: 'error', text: `El "Color de Visitante" es demasiado largo (${colorSecLen} caracteres, máximo 30).` });
          } else {
            setClubMessage({ type: 'error', text: 'Uno de los campos es demasiado largo. Revisá el nombre corto y los colores de camiseta.' });
          }
        } else if (msg.includes('unique') || msg.includes('duplicate')) {
          setClubMessage({ type: 'error', text: 'Ya existe un equipo con ese nombre en el torneo.' });
        } else {
          setClubMessage({ type: 'error', text: `No se pudieron guardar los datos. ${msg}` });
        }
        return;
      }
      setClubMessage({ type: 'success', text: 'Datos del club guardados correctamente' });
      loadData();
    } catch (err: any) {
      setClubMessage({ type: 'error', text: 'Ocurrió un error al guardar. Verificá tu conexión e intentá de nuevo.' });
    } finally {
      setSavingClub(false);
    }
  };

  const handleUploadLogo = async (file: File) => {
    const result = await uploadClubLogo(file, club.id);
    if (result.url) { setClubForm({ ...clubForm, escudo_url: result.url }); loadData(); }
    return result;
  };

  const handleSaveProfile = async () => {
    setProfileMessage(null);
    if (!profileForm.nombre.trim()) {
      setProfileMessage({ type: 'error', text: 'El nombre es obligatorio.' });
      return;
    }
    setSavingProfile(true);
    try {
      const { error } = await restDirect('usuarios', {
        method: 'PATCH', filters: { id: user.id },
        body: sanitizeForm({ nombre: profileForm.nombre, apellido: profileForm.apellido || null })
      });
      if (error) throw new Error(error.message);
      setProfileMessage({ type: 'success', text: 'Perfil actualizado correctamente' });
    } catch {
      setProfileMessage({ type: 'error', text: 'No se pudo guardar el perfil. Verificá tu conexión e intentá de nuevo.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordMessage(null);
    if (!passwordForm.currentPassword) { setPasswordMessage({ type: 'error', text: 'Ingresá tu contraseña actual.' }); return; }
    if (!passwordForm.newPassword || passwordForm.newPassword.length < 6) { setPasswordMessage({ type: 'error', text: 'La nueva contraseña debe tener al menos 6 caracteres.' }); return; }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) { setPasswordMessage({ type: 'error', text: 'La nueva contraseña y la confirmación no coinciden.' }); return; }
    setSavingPassword(true);
    try {
      const result = await changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      if (result.error) {
        const msg = result.error.toLowerCase();
        if (msg.includes('invalid') || msg.includes('incorrect') || msg.includes('wrong')) {
          setPasswordMessage({ type: 'error', text: 'La contraseña actual es incorrecta.' });
        } else {
          setPasswordMessage({ type: 'error', text: 'No se pudo cambiar la contraseña. Intentá de nuevo.' });
        }
        return;
      }
      setPasswordMessage({ type: 'success', text: 'Contraseña actualizada correctamente.' });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch {
      setPasswordMessage({ type: 'error', text: 'No se pudo cambiar la contraseña. Verificá tu conexión e intentá de nuevo.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) { setDeleteError('Ingresá tu contraseña para confirmar.'); return; }
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteAccount(deletePassword);
      if (result.error) {
        const msg = (result.error || '').toLowerCase();
        if (msg.includes('invalid') || msg.includes('incorrect') || msg.includes('wrong')) {
          setDeleteError('La contraseña es incorrecta.');
        } else {
          setDeleteError('No se pudo eliminar la cuenta. Intentá de nuevo.');
        }
        setDeleting(false);
        return;
      }
      localStorage.clear();
      window.location.href = '/login';
    } catch {
      setDeleteError('Ocurrió un error. Verificá tu conexión e intentá de nuevo.');
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="grid md:grid-cols-2 gap-6">
        {/* Left column: Profile + Change Password */}
        <div className="bg-[var(--color-header)] rounded-xl p-4 sm:p-6">
          <h2 className="text-xl font-bold text-theme mb-4">👤 Mi Perfil</h2>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Nombre</label>
                <input type="text" value={profileForm.nombre} onChange={e => setProfileForm({...profileForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Apellido</label>
                <input type="text" value={profileForm.apellido} onChange={e => setProfileForm({...profileForm, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
              </div>
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Email</label>
              <input type="email" value={profileForm.email} disabled className="w-full p-2 bg-gray-600 border border-gray-600 rounded text-gray-400 cursor-not-allowed" />
              <p className="text-gray-500 text-xs mt-1">El email no se puede cambiar</p>
            </div>

            {profileMessage && (
              <div className={`p-3 rounded-lg text-sm ${profileMessage.type === 'success' ? 'bg-green-900/30 border border-green-700 text-green-400' : 'bg-red-900/30 border border-red-700 text-red-400'}`}>
                {profileMessage.type === 'success' ? '✅' : '❌'} {profileMessage.text}
              </div>
            )}

            <button onClick={handleSaveProfile} disabled={savingProfile} className="w-full py-2 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white rounded-lg font-medium">
              {savingProfile ? 'Guardando...' : 'Guardar Perfil'}
            </button>

            {/* Change Password */}
            <div className="border-t border-gray-700 pt-4 mt-4">
              <h3 className="text-lg font-medium text-theme mb-3">🔑 Cambiar Contraseña</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Contraseña Actual</label>
                  <input type="password" value={passwordForm.currentPassword} onChange={e => setPasswordForm({...passwordForm, currentPassword: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Tu contraseña actual" />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Nueva Contraseña</label>
                  <input type="password" value={passwordForm.newPassword} onChange={e => setPasswordForm({...passwordForm, newPassword: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Mínimo 6 caracteres" />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Confirmar Nueva Contraseña</label>
                  <input type="password" value={passwordForm.confirmPassword} onChange={e => setPasswordForm({...passwordForm, confirmPassword: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Repetir nueva contraseña" />
                </div>

                {passwordMessage && (
                  <div className={`p-3 rounded-lg text-sm ${passwordMessage.type === 'success' ? 'bg-green-900/30 border border-green-700 text-green-400' : 'bg-red-900/30 border border-red-700 text-red-400'}`}>
                    {passwordMessage.type === 'success' ? '✅' : '❌'} {passwordMessage.text}
                  </div>
                )}

                <button onClick={handleChangePassword} disabled={savingPassword || !passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword} className="w-full py-2 bg-amber-600 hover:bg-amber-700 disabled:bg-gray-600 text-white rounded-lg font-medium">
                  {savingPassword ? 'Cambiando...' : 'Cambiar Contraseña'}
                </button>
              </div>
            </div>

            {/* Legal links */}
            <div className="border-t border-gray-700 pt-4 mt-4">
              <div className="flex gap-4 text-sm">
                <Link to="/privacidad" className="text-[var(--color-primario)] hover:underline">Politica de Privacidad</Link>
                <Link to="/terminos" className="text-[var(--color-primario)] hover:underline">Terminos y Condiciones</Link>
              </div>
            </div>

            {/* Delete account */}
            <div className="border-t border-gray-700 pt-4 mt-4">
              <h3 className="text-lg font-medium text-red-400 mb-2">Eliminar Cuenta</h3>
              <p className="text-gray-400 text-sm mb-3">Esta accion es permanente e irreversible. Se eliminaran todos tus datos personales.</p>
              <button onClick={() => { setShowDeleteModal(true); setDeletePassword(''); setDeleteError(null); }} className="w-full py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium">
                Eliminar mi cuenta
              </button>
            </div>
          </div>
        </div>

        {/* Right column: Club settings */}
        <div className="bg-[var(--color-header)] rounded-xl p-4 sm:p-6">
          <h2 className="text-xl font-bold text-theme mb-4">🏀 Mi Club</h2>
          <div className="space-y-4">
            <div className="flex justify-center">
              <ImageUpload currentUrl={clubForm.escudo_url} onUpload={handleUploadLogo} placeholder="🏀" label="Escudo" size="lg" />
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Nombre</label>
              <input type="text" value={clubForm.nombre} onChange={e => setClubForm({...clubForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Nombre Corto</label>
              <input type="text" value={clubForm.nombre_corto} onChange={e => setClubForm({...clubForm, nombre_corto: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={10} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Color de Local</label>
                <input type="text" value={clubForm.color_primario} onChange={e => setClubForm({...clubForm, color_primario: e.target.value})} className={`w-full p-2 bg-gray-700 border rounded text-white ${clubForm.color_primario.length > 30 ? 'border-red-500' : 'border-gray-600'}`} placeholder="Ej: Azul" maxLength={30} />
                {clubForm.color_primario.length > 30 && (
                  <p className="text-red-400 text-xs mt-0.5">Máximo 30 caracteres ({clubForm.color_primario.length}/30)</p>
                )}
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Color de Visitante</label>
                <input type="text" value={clubForm.color_secundario} onChange={e => setClubForm({...clubForm, color_secundario: e.target.value})} className={`w-full p-2 bg-gray-700 border rounded text-white ${clubForm.color_secundario.length > 30 ? 'border-red-500' : 'border-gray-600'}`} placeholder="Ej: Blanco" maxLength={30} />
                {clubForm.color_secundario.length > 30 && (
                  <p className="text-red-400 text-xs mt-0.5">Máximo 30 caracteres ({clubForm.color_secundario.length}/30)</p>
                )}
              </div>
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Dirección</label>
              <input type="text" value={clubForm.direccion} onChange={e => setClubForm({...clubForm, direccion: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={200} />
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Link Google Maps <span className="text-gray-500 text-xs">(opcional)</span></label>
              <input type="url" value={clubForm.maps_url} onChange={e => setClubForm({...clubForm, maps_url: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm" placeholder="Se genera automáticamente desde la dirección" />
              {(clubForm.maps_url || clubForm.direccion) && (
                <a href={clubForm.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clubForm.direccion)}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 text-xs mt-1 inline-flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  Ver en Google Maps
                </a>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Teléfono</label>
                <input type="tel" value={clubForm.telefono} onChange={e => setClubForm({...clubForm, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={20} placeholder="+5491112345678" />
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Email</label>
                <input type="email" value={clubForm.email} onChange={e => setClubForm({...clubForm, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="contacto@miclub.com" />
              </div>
            </div>

            {clubMessage && (
              <div className={`p-3 rounded-lg text-sm ${clubMessage.type === 'success' ? 'bg-green-900/30 border border-green-700 text-green-400' : 'bg-red-900/30 border border-red-700 text-red-400'}`}>
                {clubMessage.type === 'success' ? '✅' : '❌'} {clubMessage.text}
              </div>
            )}

            <button onClick={handleSaveClub} disabled={savingClub || !clubForm.nombre || !clubForm.nombre_corto} className="w-full py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 text-white rounded-lg font-medium">
              {savingClub ? 'Guardando...' : 'Guardar Club'}
            </button>
          </div>
        </div>
      </div>

      {/* Delete account confirmation modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full">
            <h2 className="text-xl font-bold text-red-400 mb-2">Eliminar Cuenta</h2>
            <p className="text-gray-300 text-sm mb-4">
              Esta accion eliminara permanentemente tu cuenta y todos tus datos personales. Esta accion no se puede deshacer.
            </p>
            <div className="mb-4">
              <label className="block text-gray-300 text-sm mb-1">Confirma tu contrasena</label>
              <input type="password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Tu contrasena actual" />
            </div>
            {deleteError && <div className="mb-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{deleteError}</div>}
            <div className="flex gap-3">
              <button onClick={() => setShowDeleteModal(false)} className="flex-1 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg">Cancelar</button>
              <button onClick={handleDeleteAccount} disabled={deleting || !deletePassword} className="flex-1 py-2 bg-red-600 hover:bg-red-700 disabled:bg-gray-600 text-white rounded-lg font-medium">
                {deleting ? 'Eliminando...' : 'Eliminar definitivamente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
