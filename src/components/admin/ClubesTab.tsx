import { logger } from '../../utils/logger';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sanitizeForm } from '../../utils/sanitize';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import { restDirect } from '../../services/supabase';
import { uploadClubLogo } from '../../services/storage.service';
import {
  descargarPlantillaClubes, parsearExcelClubes, importarClubes,
  type ClubImport, type ImportResult
} from '../../services/excel.service';
import ImageUpload from '../common/ImageUpload';
import { StatsClubGlobalModal } from '../common/StatsClubGlobalModal';
import type { AdminTabProps, ClubLocal } from './types';

interface Props extends AdminTabProps {
  clubes: ClubLocal[];
}

export function ClubesTab({ user, orgSlug, clubes, loadData, showSuccess, showError }: Props) {
  const navigate = useNavigate();
  const [showClubModal, setShowClubModal] = useState(false);
  const [editingClub, setEditingClub] = useState<ClubLocal | null>(null);
  const [clubForm, setClubForm] = useState({ nombre: '', nombre_corto: '', escudo_url: '', direccion: '', maps_url: '', telefono: '', email: '' });
  const [statsClubId, setStatsClubId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const guard = useGuardedAction();

  // Import Excel Clubes
  const [importClubesModal, setImportClubesModal] = useState(false);
  const [importClubesPreview, setImportClubesPreview] = useState<ClubImport[]>([]);
  const [importingClubes, setImportingClubes] = useState(false);
  const [importClubesResult, setImportClubesResult] = useState<ImportResult | null>(null);

  const openCreateClub = () => { setEditingClub(null); setClubForm({ nombre: '', nombre_corto: '', escudo_url: '', direccion: '', maps_url: '', telefono: '', email: '' }); setShowClubModal(true); };
  const openEditClub = (c: ClubLocal) => { setEditingClub(c); setClubForm({ nombre: c.nombre, nombre_corto: c.nombre_corto || '', escudo_url: c.escudo_url || '', direccion: c.direccion || '', maps_url: c.maps_url || '', telefono: c.telefono || '', email: c.email || '' }); setShowClubModal(true); };
  const handleSaveClub = () => guard(async () => {
    if (!user?.organizacion_id) return; setError(null);
    // Auto-generate maps_url from direccion if not manually set
    let mapsUrl = clubForm.maps_url || null;
    if (!mapsUrl && clubForm.direccion) {
      mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clubForm.direccion)}`;
    }
    const data = sanitizeForm({ nombre: clubForm.nombre, nombre_corto: clubForm.nombre_corto, escudo_url: clubForm.escudo_url || null, direccion: clubForm.direccion || null, maps_url: mapsUrl, telefono: clubForm.telefono || null, email: clubForm.email || null });
    let result;
    if (editingClub) {
      result = await restDirect('equipos', {
        method: 'PATCH',
        filters: { id: editingClub.id },
        body: data
      });
    } else {
      result = await restDirect('equipos', {
        method: 'POST',
        body: { ...data, organizacion_id: user.organizacion_id, activo: true }
      });
    }
    if (result.error) {
      logger.error('Error completo:', result.error);
      setError(result.error.message + ' - ' + (result.error.details || '') + ' - ' + (result.error.hint || ''));
      return;
    }
    setShowClubModal(false); loadData();
  });
  const handleToggleClub = async (c: ClubLocal) => {
    await restDirect('equipos', {
      method: 'PATCH',
      filters: { id: c.id },
      body: { activo: !c.activo }
    });
    loadData();
  };
  const handleDeleteClub = (c: ClubLocal) => guard(async () => {
    if (!confirm(`¿Eliminar definitivamente "${c.nombre}"?\n\nEsta acción no se puede deshacer.`)) return;
    logger.debug('🗑️ Intentando eliminar club:', c.id, c.nombre);
    const result = await restDirect<any[]>('equipos', {
      method: 'DELETE',
      filters: { id: c.id }
    });
    logger.debug('🗑️ Resultado deleteClub:', result);
    if (result.error) {
      logger.error('❌ Error eliminando club:', result.error);
      showError('No se puede eliminar: tiene jugadores, entrenadores o partidos asociados. Use "Desactivar".');
    } else if (!result.data || (Array.isArray(result.data) && result.data.length === 0)) {
      logger.error('❌ Club no eliminado (RLS o no encontrado)');
      showError('No se pudo eliminar el club. Verifique permisos o use "Desactivar".');
    } else {
      logger.debug('✅ Club eliminado exitosamente');
      showSuccess(`Club "${c.nombre}" eliminado`);
    }
    loadData();
  });
  const handleUploadLogo = async (file: File) => {
    if (!editingClub) return { url: null, error: 'Guarda el club primero' };
    const result = await uploadClubLogo(file, editingClub.id);
    if (result.url) setClubForm({ ...clubForm, escudo_url: result.url });
    return result;
  };

  const handleClubesFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const clubes = await parsearExcelClubes(file);
      setImportClubesPreview(clubes);
    } catch {
      showError('Error al leer el archivo');
      setImportClubesPreview([]);
    }
  };
  const handleImportClubes = () => guard(async () => {
    if (!user?.organizacion_id || importClubesPreview.length === 0) return;
    setImportingClubes(true);
    const result = await importarClubes(user.organizacion_id, importClubesPreview);
    setImportClubesResult(result);
    setImportingClubes(false);
    if (result.success > 0) loadData();
  });

  return (
    <>
      <div className="mb-3 sm:mb-4 flex flex-wrap gap-2 sm:gap-4 items-center">
        <button onClick={openCreateClub} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">+ Club</button>
        <button onClick={() => setImportClubesModal(true)} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📥 <span className="hidden sm:inline">Importar</span> Excel</button>
        <button onClick={() => descargarPlantillaClubes()} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📄 Plantilla</button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4">{clubes.map(c => (
        <div key={c.id} className={`bg-[var(--color-header)] rounded-lg sm:rounded-xl p-3 sm:p-4 ${!c.activo && 'opacity-50'}`}>
          <div className="flex items-center gap-3 sm:gap-4">
            {c.escudo_url ? <img src={c.escudo_url} className="w-12 sm:w-16 h-12 sm:h-16 rounded-full object-cover flex-shrink-0" /> : <div className="w-12 sm:w-16 h-12 sm:h-16 rounded-full bg-gray-700 flex items-center justify-center text-xl sm:text-2xl flex-shrink-0">🏀</div>}
            <div className="flex-1 min-w-0">
              <h3 className="text-sm sm:text-lg font-bold text-theme truncate">{c.nombre}</h3>
              <p className="text-gray-400 text-xs sm:text-sm">{c.nombre_corto}</p>
            </div>
          </div>
          <div className="flex gap-1 sm:gap-2 mt-2 sm:mt-3 justify-end flex-wrap">
            <button onClick={() => navigate(`/${orgSlug}/club/${c.id}`)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-green-600 hover:bg-green-700 cursor-pointer text-white rounded text-xs sm:text-sm">🚀 Ingresar</button>
            <button onClick={() => openEditClub(c)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-gray-600 cursor-pointer text-white rounded text-xs sm:text-sm">Editar</button>
            <button onClick={() => handleToggleClub(c)} className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded text-xs sm:text-sm text-white ${c.activo ? 'bg-yellow-600' : 'bg-green-600'}`}>{c.activo ? 'Desact.' : 'Activar'}</button>
            <button onClick={() => setStatsClubId(c.id)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[var(--color-primario)] hover:brightness-90 text-white rounded text-xs sm:text-sm" title="Ver estadísticas">📊</button>
            <button onClick={() => handleDeleteClub(c)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs sm:text-sm" title="Eliminar definitivamente">🗑️</button>
          </div>
        </div>
      ))}</div>

      {/* Modal Club */}
      {showClubModal && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto"><div className="min-h-full flex items-center justify-center p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full my-4">
          <h2 className="text-xl font-bold text-theme mb-4">{editingClub ? 'Editar' : 'Nuevo'} Club</h2>
          <div className="space-y-4">
            {editingClub && <div className="flex justify-center"><ImageUpload currentUrl={clubForm.escudo_url} onUpload={handleUploadLogo} placeholder="🏀" label="Logo" size="lg" /></div>}
            <div><label className="block text-gray-300 text-sm mb-1">Nombre *</label><input type="text" value={clubForm.nombre} onChange={e => setClubForm({...clubForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div>
            <div><label className="block text-gray-300 text-sm mb-1">Nombre Corto *</label><input type="text" value={clubForm.nombre_corto} onChange={e => setClubForm({...clubForm, nombre_corto: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={10} /></div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Dirección</label>
              <input type="text" value={clubForm.direccion} onChange={e => setClubForm({...clubForm, direccion: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={200} placeholder="Av. Ejemplo 123" />
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Link Google Maps <span className="text-gray-500">(opcional, se auto-genera)</span></label>
              <input type="url" value={clubForm.maps_url} onChange={e => setClubForm({...clubForm, maps_url: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm" placeholder="https://maps.google.com/..." />
              {(clubForm.maps_url || clubForm.direccion) && (
                <a href={clubForm.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clubForm.direccion)}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 text-xs mt-1 inline-flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  Ver en Google Maps
                </a>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-gray-300 text-sm mb-1">Teléfono</label><input type="text" value={clubForm.telefono} onChange={e => setClubForm({...clubForm, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={20} /></div>
              <div><label className="block text-gray-300 text-sm mb-1">Email</label><input type="email" value={clubForm.email} onChange={e => setClubForm({...clubForm, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div>
            </div>
          </div>
          {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
          <div className="flex gap-3 mt-6"><button onClick={() => setShowClubModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button><button onClick={handleSaveClub} disabled={!clubForm.nombre || !clubForm.nombre_corto} className="flex-1 py-2 bg-[var(--color-primario)] cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">Guardar</button></div>
        </div></div></div>
      )}

      {/* Modal Import Clubes */}
      {importClubesModal && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-2xl w-full my-4">
            <h2 className="text-xl font-bold text-theme mb-4">📥 Importar Clubes desde Excel</h2>

            {!importClubesResult ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Archivo Excel (.xlsx)</label>
                  <input type="file" accept=".xlsx,.xls" onChange={handleClubesFileSelect} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>

                {importClubesPreview.length > 0 && (
                  <div>
                    <p className="text-gray-300 text-sm mb-2">Vista previa ({importClubesPreview.length} clubes):</p>
                    <div className="bg-gray-900 rounded-lg overflow-auto max-h-60">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-700">
                          <tr>
                            <th className="px-2 py-1 text-left text-gray-300">Nombre</th>
                            <th className="px-2 py-1 text-left text-gray-300">Corto</th>
                            <th className="px-2 py-1 text-left text-gray-300">Email</th>
                            <th className="px-2 py-1 text-left text-gray-300">Teléfono</th>
                          </tr>
                        </thead>
                        <tbody>
                          {importClubesPreview.map((c, i) => (
                            <tr key={i} className="border-t border-gray-700">
                              <td className="px-2 py-1 text-white">{c.nombre}</td>
                              <td className="px-2 py-1 text-gray-400">{c.nombre_corto || '-'}</td>
                              <td className="px-2 py-1 text-gray-400">{c.email || '-'}</td>
                              <td className="px-2 py-1 text-gray-400">{c.telefono || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="flex gap-3 mt-6">
                  <button onClick={() => { setImportClubesModal(false); setImportClubesPreview([]); setImportClubesResult(null); }} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
                  <button onClick={handleImportClubes} disabled={importClubesPreview.length === 0 || importingClubes} className="flex-1 py-2 bg-green-600 cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">
                    {importingClubes ? 'Importando...' : `Importar ${importClubesPreview.length} clubes`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg">
                  <p className="text-green-400 font-medium">✅ {importClubesResult.success} clubes importados correctamente</p>
                </div>

                {importClubesResult.errors.length > 0 && (
                  <div className="p-4 bg-red-900/30 border border-red-700 rounded-lg">
                    <p className="text-red-400 font-medium mb-2">❌ {importClubesResult.errors.length} errores:</p>
                    <ul className="text-red-300 text-sm space-y-1">
                      {importClubesResult.errors.map((e, i) => <li key={i}>Fila {e.row}: {e.error}</li>)}
                    </ul>
                  </div>
                )}

                <button onClick={() => { setImportClubesModal(false); setImportClubesPreview([]); setImportClubesResult(null); }} className="w-full py-2 bg-[var(--color-primario)] cursor-pointer text-white rounded-lg font-medium">Cerrar</button>
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* Modal Estadísticas Globales de Club */}
      {statsClubId && (
        <StatsClubGlobalModal
          clubId={statsClubId}
          onClose={() => setStatsClubId(null)}
        />
      )}
    </>
  );
}
