import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { sanitizeForm } from '../../utils/sanitize';
import { changePassword, deleteAccount } from '../../services/auth.service';
import { uploadOrgLogo } from '../../services/storage.service';
import { restDirect } from '../../services/supabase';
import { aplicarTema } from '../../services/theme.service';
import type { OrgConfig } from '../../services/organizacion.service';
import ImageUpload from '../common/ImageUpload';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import type { AdminTabProps } from './types';

interface Props extends AdminTabProps {
}

export function ConfiguracionTab({ user, showSuccess, showError }: Props) {
  const [configForm, setConfigForm] = useState({ nombre: '', apellido: '', email: '', currentPassword: '', newPassword: '', confirmPassword: '' });
  const [orgConfigForm, setOrgConfigForm] = useState({ nombre: '', logo_url: '', direccion: '', telefono: '', email: '' });
  const [orgVisualConfig, setOrgVisualConfig] = useState<OrgConfig>({
    color_primario: '#3b82f6',
    color_secundario: '#f97316',
    color_fondo: '#111827',
    color_header: '#1f2937',
    color_texto: '#ffffff',
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const guard = useGuardedAction();

  useEffect(() => {
    if (user) {
      setConfigForm({
        nombre: user.nombre || '',
        apellido: user.apellido || '',
        email: user.email || '',
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
      });
    }
    if (user?.organizacion_id) {
      const orgId = user.organizacion_id;
      restDirect<{ nombre: string; logo_url: string | null; direccion: string | null; telefono: string | null; email: string | null; config: OrgConfig | null }>('organizaciones', {
        method: 'GET',
        select: 'nombre, logo_url, direccion, telefono, email, config',
        filters: { id: orgId },
        single: true
      }).then(({ data: orgData }) => {
        if (orgData) {
          setOrgConfigForm({
            nombre: orgData.nombre || '',
            logo_url: orgData.logo_url || '',
            direccion: orgData.direccion || '',
            telefono: orgData.telefono || '',
            email: orgData.email || ''
          });
          if (orgData.config) {
            setOrgVisualConfig(prev => ({ ...prev, ...orgData.config }));
          }
        }
      });
    }
  }, [user]);

  const handleSaveProfile = () => guard(async () => {
    if (!user) return;
    setSavingConfig(true);
    try {
      const result = await restDirect('usuarios', {
        method: 'PATCH',
        filters: { id: user.id },
        body: sanitizeForm({ nombre: configForm.nombre, apellido: configForm.apellido || null })
      });
      if (result.error) throw new Error(result.error.message);
      showSuccess('Perfil actualizado');
    } catch (err: any) {
      showError(err.message || 'Error al guardar');
    } finally {
      setSavingConfig(false);
    }
  });

  const handleChangePassword = () => guard(async () => {
    if (!configForm.currentPassword) {
      showError('Ingresa tu contraseña actual');
      return;
    }
    if (!configForm.newPassword || configForm.newPassword.length < 6) {
      showError('La nueva contraseña debe tener al menos 6 caracteres');
      return;
    }
    if (configForm.newPassword !== configForm.confirmPassword) {
      showError('Las contraseñas no coinciden');
      return;
    }
    setSavingConfig(true);
    try {
      const result = await changePassword(configForm.currentPassword, configForm.newPassword);
      if (result.error) throw new Error(result.error);
      showSuccess('Contraseña actualizada correctamente');
      setConfigForm({ ...configForm, currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err: any) {
      showError(err.message || 'Error al cambiar contraseña');
    } finally {
      setSavingConfig(false);
    }
  });

  const handleSaveOrgConfig = () => guard(async () => {
    if (!user?.organizacion_id) return;
    setSavingConfig(true);
    try {
      const result = await restDirect('organizaciones', {
        method: 'PATCH',
        filters: { id: user.organizacion_id },
        body: sanitizeForm({
          nombre: orgConfigForm.nombre,
          logo_url: orgConfigForm.logo_url || null,
          direccion: orgConfigForm.direccion || null,
          telefono: orgConfigForm.telefono || null,
          email: orgConfigForm.email || null,
          config: orgVisualConfig
        })
      });
      if (result.error) throw new Error(result.error.message);
      // Aplicar tema en vivo después de guardar
      aplicarTema(orgVisualConfig);
      showSuccess('Datos de organización actualizados');
    } catch (err: any) {
      showError(err.message || 'Error al guardar');
    } finally {
      setSavingConfig(false);
    }
  });

  const handleUploadOrgLogoAdmin = async (file: File) => {
    if (!user?.organizacion_id) return { url: null, error: 'Sin organización' };
    const result = await uploadOrgLogo(file, user.organizacion_id);
    if (result.url) setOrgConfigForm({ ...orgConfigForm, logo_url: result.url });
    return result;
  };

  const handleDeleteAccount = () => guard(async () => {
    if (!deletePassword) { setDeleteError('Ingresa tu contrasena'); return; }
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteAccount(deletePassword);
      if (result.error) { setDeleteError(result.error); return; }
      localStorage.clear();
      window.location.href = '/login';
    } catch (err: any) {
      setDeleteError(err.message || 'Error al eliminar cuenta');
    } finally {
      setDeleting(false);
    }
  });

  return (
    <div className="grid md:grid-cols-2 gap-6">
      {/* Datos del perfil */}
      <div className="bg-[var(--color-header)] rounded-xl p-6">
        <h2 className="text-xl font-bold text-theme mb-4">👤 Mi Perfil</h2>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-gray-300 text-sm mb-1">Nombre</label>
              <input type="text" value={configForm.nombre} onChange={e => setConfigForm({...configForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Apellido</label>
              <input type="text" value={configForm.apellido} onChange={e => setConfigForm({...configForm, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
            </div>
          </div>
          <div>
            <label className="block text-gray-300 text-sm mb-1">Email</label>
            <input type="email" value={configForm.email} disabled className="w-full p-2 bg-gray-600 border border-gray-600 rounded text-gray-400 cursor-not-allowed" />
            <p className="text-gray-500 text-xs mt-1">El email no se puede cambiar</p>
          </div>
          <button onClick={handleSaveProfile} disabled={savingConfig} className="w-full py-2 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white rounded-lg font-medium">
            {savingConfig ? 'Guardando...' : 'Guardar Perfil'}
          </button>

          {/* Cambiar contraseña */}
          <div className="border-t border-gray-700 pt-4 mt-4">
            <h3 className="text-lg font-medium text-theme mb-3">🔑 Cambiar Contraseña</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Contraseña Actual</label>
                <input type="password" value={configForm.currentPassword} onChange={e => setConfigForm({...configForm, currentPassword: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Tu contraseña actual" />
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Nueva Contraseña</label>
                <input type="password" value={configForm.newPassword} onChange={e => setConfigForm({...configForm, newPassword: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Mínimo 6 caracteres" />
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Confirmar Nueva Contraseña</label>
                <input type="password" value={configForm.confirmPassword} onChange={e => setConfigForm({...configForm, confirmPassword: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Repetir nueva contraseña" />
              </div>
              <button onClick={handleChangePassword} disabled={savingConfig || !configForm.currentPassword || !configForm.newPassword || !configForm.confirmPassword} className="w-full py-2 bg-amber-600 hover:bg-amber-700 disabled:bg-gray-600 text-white rounded-lg font-medium">
                {savingConfig ? 'Cambiando...' : 'Cambiar Contraseña'}
              </button>
            </div>
          </div>

          {/* Links legales */}
          <div className="border-t border-gray-700 pt-4 mt-4">
            <div className="flex gap-4 text-sm">
              <Link to="/privacidad" className="text-[var(--color-primario)] hover:underline">Politica de Privacidad</Link>
              <Link to="/terminos" className="text-[var(--color-primario)] hover:underline">Terminos y Condiciones</Link>
            </div>
          </div>

          {/* Eliminar cuenta */}
          <div className="border-t border-gray-700 pt-4 mt-4">
            <h3 className="text-lg font-medium text-red-400 mb-2">Eliminar Cuenta</h3>
            <p className="text-gray-400 text-sm mb-3">Esta accion es permanente e irreversible. Se eliminaran todos tus datos personales.</p>
            <button onClick={() => { setShowDeleteModal(true); setDeletePassword(''); setDeleteError(null); }} className="w-full py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium">
              Eliminar mi cuenta
            </button>
          </div>
        </div>
      </div>

      {/* Datos de la organización */}
      <div className="bg-[var(--color-header)] rounded-xl p-6">
        <h2 className="text-xl font-bold text-theme mb-4">🏀 Mi Organización</h2>
        <div className="space-y-4">
          <div className="flex justify-center">
            <ImageUpload currentUrl={orgConfigForm.logo_url} onUpload={handleUploadOrgLogoAdmin} placeholder="🏀" label="Escudo" size="lg" />
          </div>
          <div>
            <label className="block text-gray-300 text-sm mb-1">Nombre</label>
            <input type="text" value={orgConfigForm.nombre} onChange={e => setOrgConfigForm({...orgConfigForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
          </div>
          <div>
            <label className="block text-gray-300 text-sm mb-1">Dirección</label>
            <input type="text" value={orgConfigForm.direccion} onChange={e => setOrgConfigForm({...orgConfigForm, direccion: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={200} placeholder="Av. del Deporte 123" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-gray-300 text-sm mb-1">Teléfono</label>
              <input type="text" value={orgConfigForm.telefono} onChange={e => setOrgConfigForm({...orgConfigForm, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={20} />
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Email</label>
              <input type="email" value={orgConfigForm.email} onChange={e => setOrgConfigForm({...orgConfigForm, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
            </div>
          </div>
          {/* Personalización Visual */}
          <div className="border-t border-gray-700 pt-4 mt-4">
            <h3 className="text-lg font-medium text-theme mb-3">🎨 Personalización Visual</h3>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Color Primario</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={orgVisualConfig.color_primario || '#3b82f6'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_primario: e.target.value})}
                    className="w-12 h-10 rounded cursor-pointer border-0"
                  />
                  <input
                    type="text"
                    value={orgVisualConfig.color_primario || '#3b82f6'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_primario: e.target.value})}
                    className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-300 text-sm mb-1">Color Secundario</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={orgVisualConfig.color_secundario || '#f97316'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_secundario: e.target.value})}
                    className="w-12 h-10 rounded cursor-pointer border-0"
                  />
                  <input
                    type="text"
                    value={orgVisualConfig.color_secundario || '#f97316'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_secundario: e.target.value})}
                    className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-300 text-sm mb-1">Color Fondo</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={orgVisualConfig.color_fondo || '#111827'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_fondo: e.target.value})}
                    className="w-12 h-10 rounded cursor-pointer border-0"
                  />
                  <input
                    type="text"
                    value={orgVisualConfig.color_fondo || '#111827'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_fondo: e.target.value})}
                    className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-300 text-sm mb-1">Color Header</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={orgVisualConfig.color_header || '#1f2937'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_header: e.target.value})}
                    className="w-12 h-10 rounded cursor-pointer border-0"
                  />
                  <input
                    type="text"
                    value={orgVisualConfig.color_header || '#1f2937'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_header: e.target.value})}
                    className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Color Texto</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={orgVisualConfig.color_texto || '#ffffff'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_texto: e.target.value})}
                    className="w-12 h-10 rounded cursor-pointer border-0"
                  />
                  <input
                    type="text"
                    value={orgVisualConfig.color_texto || '#ffffff'}
                    onChange={e => setOrgVisualConfig({...orgVisualConfig, color_texto: e.target.value})}
                    className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Preview de colores */}
            <div className="p-4 rounded-lg mb-4" style={{ backgroundColor: orgVisualConfig.color_fondo || '#111827' }}>
              <div className="p-3 rounded mb-2" style={{ backgroundColor: orgVisualConfig.color_header || '#1f2937' }}>
                <span className="text-sm" style={{ color: orgVisualConfig.color_texto || '#ffffff' }}>Preview Header</span>
              </div>
              <p className="text-sm mb-2" style={{ color: orgVisualConfig.color_texto || '#ffffff' }}>Texto de ejemplo</p>
              <button
                type="button"
                className="px-4 py-2 rounded mr-2"
                style={{ backgroundColor: orgVisualConfig.color_primario || '#3b82f6', color: orgVisualConfig.color_texto || '#ffffff' }}
              >
                Primario
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded"
                style={{ backgroundColor: orgVisualConfig.color_secundario || '#f97316', color: orgVisualConfig.color_texto || '#ffffff' }}
              >
                Secundario
              </button>
            </div>
          </div>

          <button onClick={handleSaveOrgConfig} disabled={savingConfig} className="w-full py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 text-white rounded-lg font-medium">
            {savingConfig ? 'Guardando...' : 'Guardar Organización'}
          </button>
        </div>
      </div>

      {/* Modal confirmar eliminacion de cuenta */}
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
    </div>
  );
}
