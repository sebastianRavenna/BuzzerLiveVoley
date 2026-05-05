import { logger } from '../../utils/logger';
import { useState } from 'react';
import { sanitizeForm } from '../../utils/sanitize';
import { createAuthUser, resetPassword } from '../../services/auth.service';
import { restDirect } from '../../services/supabase';
import {
  descargarPlantillaUsuarios, parsearExcelUsuarios, importarUsuarios,
  type UsuarioImport, type ImportResultWithCredentials
} from '../../services/excel.service';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import type { AdminTabProps, ClubLocal, UsuarioLocal } from './types';

interface Props extends AdminTabProps {
  usuarios: UsuarioLocal[];
  clubes: ClubLocal[];
}

export function UsuariosTab({ user, usuarios, clubes, loadData, showSuccess, showError }: Props) {
  const [showUserModal, setShowUserModal] = useState(false);
  const [userForm, setUserForm] = useState({ email: '', password: '', nombre: '', apellido: '', club_id: '' });
  const [error, setError] = useState<string | null>(null);
  const guard = useGuardedAction();

  // Import Excel Usuarios
  const [importUsuariosModal, setImportUsuariosModal] = useState(false);
  const [importUsuariosPreview, setImportUsuariosPreview] = useState<UsuarioImport[]>([]);
  const [importingUsuarios, setImportingUsuarios] = useState(false);
  const [importUsuariosResult, setImportUsuariosResult] = useState<ImportResultWithCredentials | null>(null);

  // Reset password
  const [resetConfirmEmail, setResetConfirmEmail] = useState<string | null>(null);
  const [resettingPassword, setResettingPassword] = useState(false);

  const openCreateUser = () => { setUserForm({ email: '', password: '', nombre: '', apellido: '', club_id: '' }); setShowUserModal(true); };
  const handleCreateUser = () => guard(async () => {
    if (!user?.organizacion_id) return; setError(null);
    const { authId, error: authErr } = await createAuthUser(userForm.email, userForm.password);
    if (authErr || !authId) { setError(authErr || 'Error al crear auth'); return; }
    const result = await restDirect('usuarios', {
      method: 'POST',
      body: sanitizeForm({ auth_id: authId, email: userForm.email, nombre: userForm.nombre, apellido: userForm.apellido || null, rol: 'club', organizacion_id: user.organizacion_id, club_id: userForm.club_id || null, activo: true })
    });
    if (result.error) { logger.error('Error:', result.error); setError(result.error.message); return; }
    setShowUserModal(false); loadData(); showSuccess('Usuario creado');
  });
  const handleToggleUser = async (u: UsuarioLocal) => {
    await restDirect('usuarios', {
      method: 'PATCH',
      filters: { id: u.id },
      body: { activo: !u.activo }
    });
    loadData();
  };

  const handleUsuariosFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const usuarios = await parsearExcelUsuarios(file);
      setImportUsuariosPreview(usuarios);
    } catch {
      showError('Error al leer el archivo');
      setImportUsuariosPreview([]);
    }
  };
  const handleImportUsuarios = () => guard(async () => {
    if (!user?.organizacion_id || importUsuariosPreview.length === 0) return;
    setImportingUsuarios(true);
    const result = await importarUsuarios(user.organizacion_id, importUsuariosPreview);
    setImportUsuariosResult(result);
    setImportingUsuarios(false);
  });

  const handleCloseImportResults = () => {
    const hadSuccess = importUsuariosResult && importUsuariosResult.success > 0;
    setImportUsuariosModal(false);
    setImportUsuariosPreview([]);
    setImportUsuariosResult(null);
    if (hadSuccess) loadData();
  };

  const handleDownloadCSV = (credentials: { email: string; tempPassword: string }[]) => {
    const csvContent = 'Email,Contrasena temporal\n' +
      credentials.map(c => `${c.email},${c.tempPassword}`).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'credenciales_usuarios.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleResetPassword = async (email: string) => {
    setResettingPassword(true);
    const { success, error } = await resetPassword(email);
    setResettingPassword(false);
    setResetConfirmEmail(null);
    if (success) {
      showSuccess(`Se envio un email de recuperacion a ${email}`);
    } else {
      showError(error || 'Error al enviar email de recuperacion');
    }
  };

  return (
    <>
      <div className="mb-3 sm:mb-4 flex flex-wrap gap-2 sm:gap-4 items-center">
        <button onClick={openCreateUser} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">+ Usuario</button>
        <button onClick={() => setImportUsuariosModal(true)} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📥 <span className="hidden sm:inline">Importar</span> Excel</button>
        <button onClick={() => descargarPlantillaUsuarios()} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📄 Plantilla</button>
      </div>
      <p className="text-gray-400 text-xs mb-3">Al importar usuarios se genera una contrasena temporal unica para cada uno.</p>
      <div className="grid gap-2 sm:gap-3">{usuarios.map(u => (
        <div key={u.id} className={`bg-[var(--color-header)] rounded-lg sm:rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-4 ${!u.activo && 'opacity-50'}`}>
          <div>
            <h3 className="text-sm sm:text-lg font-medium text-theme">{u.nombre} {u.apellido}</h3>
            <p className="text-gray-400 text-xs sm:text-sm truncate max-w-[200px] sm:max-w-none">{u.email}</p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-xs ${u.rol === 'admin' ? 'bg-[var(--color-primario)]' : 'bg-green-600'} text-white`}>{u.rol}</span>
            {u.club && <span className="text-gray-400 text-xs sm:text-sm">{u.club.nombre_corto}</span>}
            <button onClick={() => setResetConfirmEmail(u.email)} className="px-2 sm:px-3 py-1 sm:py-1.5 rounded text-xs sm:text-sm text-white bg-blue-600 hover:bg-blue-700 cursor-pointer">Resetear clave</button>
            <button onClick={() => handleToggleUser(u)} className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded text-xs sm:text-sm text-white ml-auto sm:ml-0 cursor-pointer ${u.activo ? 'bg-yellow-600' : 'bg-green-600'}`}>{u.activo ? 'Desact.' : 'Activar'}</button>
          </div>
        </div>
      ))}</div>

      {/* Modal Crear Usuario */}
      {showUserModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full">
          <h2 className="text-xl font-bold text-theme mb-4">Nuevo Usuario Club</h2>
          <div className="space-y-4">
            <div><label className="block text-gray-300 text-sm mb-1">Email *</label><input type="email" value={userForm.email} onChange={e => setUserForm({...userForm, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div>
            <div><label className="block text-gray-300 text-sm mb-1">Contraseña *</label><input type="password" value={userForm.password} onChange={e => setUserForm({...userForm, password: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={72} /></div>
            <div className="grid grid-cols-2 gap-4"><div><label className="block text-gray-300 text-sm mb-1">Nombre *</label><input type="text" value={userForm.nombre} onChange={e => setUserForm({...userForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div><div><label className="block text-gray-300 text-sm mb-1">Apellido</label><input type="text" value={userForm.apellido} onChange={e => setUserForm({...userForm, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div></div>
            <div><label className="block text-gray-300 text-sm mb-1">Club</label><select value={userForm.club_id} onChange={e => setUserForm({...userForm, club_id: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="">Sin club</option>{clubes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></div>
          </div>
          {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
          <div className="flex gap-3 mt-6"><button onClick={() => setShowUserModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button><button onClick={handleCreateUser} disabled={!userForm.email || !userForm.password || !userForm.nombre} className="flex-1 py-2 bg-green-600 cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">Crear</button></div>
        </div></div>
      )}

      {/* Modal Import Usuarios */}
      {importUsuariosModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-2xl w-full max-h-[90vh] overflow-auto">
            <h2 className="text-xl font-bold text-theme mb-4">📥 Importar Usuarios desde Excel</h2>
            <p className="text-gray-400 text-sm mb-4">Se generara una contrasena temporal unica para cada usuario importado.</p>

            {!importUsuariosResult ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Archivo Excel (.xlsx)</label>
                  <input type="file" accept=".xlsx,.xls" onChange={handleUsuariosFileSelect} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>

                {importUsuariosPreview.length > 0 && (
                  <div>
                    <p className="text-gray-300 text-sm mb-2">Vista previa ({importUsuariosPreview.length} usuarios):</p>
                    <div className="bg-gray-900 rounded-lg overflow-auto max-h-60">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-700">
                          <tr>
                            <th className="px-2 py-1 text-left text-gray-300">Email</th>
                            <th className="px-2 py-1 text-left text-gray-300">Nombre</th>
                            <th className="px-2 py-1 text-left text-gray-300">Apellido</th>
                            <th className="px-2 py-1 text-left text-gray-300">Rol</th>
                            <th className="px-2 py-1 text-left text-gray-300">Club</th>
                          </tr>
                        </thead>
                        <tbody>
                          {importUsuariosPreview.map((u, i) => (
                            <tr key={i} className="border-t border-gray-700">
                              <td className="px-2 py-1 text-white">{u.email}</td>
                              <td className="px-2 py-1 text-white">{u.nombre}</td>
                              <td className="px-2 py-1 text-gray-400">{u.apellido || '-'}</td>
                              <td className="px-2 py-1"><span className={`px-2 py-0.5 rounded text-xs ${u.rol === 'admin' ? 'bg-[var(--color-primario)]' : 'bg-green-600'} text-white`}>{u.rol}</span></td>
                              <td className="px-2 py-1 text-gray-400">{u.club_nombre || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="flex gap-3 mt-6">
                  <button onClick={() => { setImportUsuariosModal(false); setImportUsuariosPreview([]); setImportUsuariosResult(null); }} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
                  <button onClick={handleImportUsuarios} disabled={importUsuariosPreview.length === 0 || importingUsuarios} className="flex-1 py-2 bg-green-600 cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">
                    {importingUsuarios ? 'Importando...' : `Importar ${importUsuariosPreview.length} usuarios`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {importUsuariosResult.success > 0 && (
                  <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg">
                    <p className="text-green-400 font-medium mb-3">✅ {importUsuariosResult.success} usuarios importados correctamente</p>

                    {importUsuariosResult.credentials.length > 0 && (
                      <>
                        <div className="flex flex-wrap gap-2 mb-3">
                          <button
                            onClick={() => {
                              const text = importUsuariosResult.credentials
                                .map(c => `${c.email} | ${c.tempPassword}`)
                                .join('\n');
                              navigator.clipboard.writeText(text);
                              showSuccess('Credenciales copiadas al portapapeles');
                            }}
                            className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-xs cursor-pointer"
                          >
                            📋 Copiar todo
                          </button>
                          <button
                            onClick={() => handleDownloadCSV(importUsuariosResult.credentials)}
                            className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-xs cursor-pointer"
                          >
                            📥 Descargar CSV
                          </button>
                        </div>
                        <p className="text-gray-400 text-xs mb-2">⚠️ Guarda estas credenciales. No se podran volver a ver.</p>
                        <div className="bg-gray-900 rounded-lg overflow-auto max-h-60">
                          <table className="w-full text-sm">
                            <thead className="bg-gray-700">
                              <tr>
                                <th className="px-3 py-1.5 text-left text-gray-300">Email</th>
                                <th className="px-3 py-1.5 text-left text-gray-300">Contrasena temporal</th>
                              </tr>
                            </thead>
                            <tbody>
                              {importUsuariosResult.credentials.map((c, i) => (
                                <tr key={i} className="border-t border-gray-700">
                                  <td className="px-3 py-1.5 text-white">{c.email}</td>
                                  <td className="px-3 py-1.5 text-yellow-400 font-mono">{c.tempPassword}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {importUsuariosResult.errors.length > 0 && (
                  <div className="p-4 bg-red-900/30 border border-red-700 rounded-lg">
                    <p className="text-red-400 font-medium mb-2">❌ {importUsuariosResult.errors.length} errores:</p>
                    <ul className="text-red-300 text-sm space-y-1">
                      {importUsuariosResult.errors.map((e, i) => <li key={i}>Fila {e.row}: {e.error}</li>)}
                    </ul>
                  </div>
                )}

                <button onClick={handleCloseImportResults} className="w-full py-2 bg-[var(--color-primario)] cursor-pointer text-white rounded-lg font-medium">Cerrar</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Confirmar Reset Password */}
      {resetConfirmEmail && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full">
            <h2 className="text-xl font-bold text-theme mb-4">Resetear contraseña</h2>
            <p className="text-gray-300 text-sm mb-4">
              Se enviara un email de recuperacion de contraseña a:
            </p>
            <p className="text-white font-medium mb-4">{resetConfirmEmail}</p>
            <p className="text-gray-400 text-xs mb-6">
              El usuario recibira un enlace para establecer una nueva contraseña.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setResetConfirmEmail(null)}
                className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg"
              >
                Cancelar
              </button>
              <button
                onClick={() => handleResetPassword(resetConfirmEmail)}
                disabled={resettingPassword}
                className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium"
              >
                {resettingPassword ? 'Enviando...' : 'Enviar email'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
