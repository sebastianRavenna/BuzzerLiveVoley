import { logger } from '../../utils/logger';
import { useState } from 'react';
import { sanitizeForm } from '../../utils/sanitize';
import { restDirect } from '../../services/supabase';
import {
  descargarPlantillaJueces, parsearExcelJueces, importarJueces, exportarJueces,
  type JuezImport, type ImportResult
} from '../../services/excel.service';
import { getHistorialLlegadasJuez } from '../../services/llegadas-jueces.service';
import type { LlegadaJuezConDatos, RolJuez } from '../../types';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import type { AdminTabProps } from './types';

export interface JuezLocal {
  id: string;
  nombre: string;
  apellido: string;
  dni: string | null;
  telefono: string | null;
  email: string | null;
  matricula: string | null;
  categoria: string | null;
  activo: boolean;
}

interface Props extends AdminTabProps {
  jueces: JuezLocal[];
}

export function JuecesTab({ user, jueces, loadData, showSuccess, showError }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<JuezLocal | null>(null);
  const [form, setForm] = useState({ nombre: '', apellido: '', dni: '', telefono: '', email: '', matricula: '', categoria: '' });
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [error, setError] = useState<string | null>(null);
  const guard = useGuardedAction();

  // Historial de llegadas
  const [showHistorial, setShowHistorial] = useState(false);
  const [historialJuez, setHistorialJuez] = useState<JuezLocal | null>(null);
  const [historialData, setHistorialData] = useState<LlegadaJuezConDatos[]>([]);
  const [historialLoading, setHistorialLoading] = useState(false);

  const openHistorial = async (j: JuezLocal) => {
    setHistorialJuez(j);
    setShowHistorial(true);
    setHistorialLoading(true);
    try {
      const data = await getHistorialLlegadasJuez(j.id);
      setHistorialData(data);
    } catch (err) {
      logger.error('Error loading historial:', err);
      setHistorialData([]);
    } finally {
      setHistorialLoading(false);
    }
  };

  // Import Excel
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreview, setImportPreview] = useState<JuezImport[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  // Get unique categories for filter
  const categorias = [...new Set(jueces.map(j => j.categoria).filter(Boolean))] as string[];
  const juecesFiltrados = jueces.filter(j => !filtroCategoria || j.categoria === filtroCategoria);

  const openCreate = () => { setEditing(null); setForm({ nombre: '', apellido: '', dni: '', telefono: '', email: '', matricula: '', categoria: '' }); setShowModal(true); };
  const openEdit = (j: JuezLocal) => { setEditing(j); setForm({ nombre: j.nombre, apellido: j.apellido, dni: j.dni || '', telefono: j.telefono || '', email: j.email || '', matricula: j.matricula || '', categoria: j.categoria || '' }); setShowModal(true); };

  const handleSave = () => guard(async () => {
    if (!user?.organizacion_id) return; setError(null);
    const data = sanitizeForm({ nombre: form.nombre, apellido: form.apellido, dni: form.dni || null, telefono: form.telefono || null, email: form.email || null, matricula: form.matricula || null, categoria: form.categoria || null });
    let result;
    if (editing) {
      result = await restDirect('jueces', { method: 'PATCH', filters: { id: editing.id }, body: data });
    } else {
      result = await restDirect('jueces', { method: 'POST', body: { ...data, organizacion_id: user.organizacion_id, activo: true } });
    }
    if (result.error) { logger.error('Error:', result.error); setError(result.error.message); return; }
    setShowModal(false); loadData();
  });

  const handleToggle = async (j: JuezLocal) => {
    await restDirect('jueces', { method: 'PATCH', filters: { id: j.id }, body: { activo: !j.activo } });
    loadData();
  };

  const handleDelete = (j: JuezLocal) => guard(async () => {
    if (!confirm(`¿Eliminar definitivamente a "${j.apellido}, ${j.nombre}"?\n\nEsta acción no se puede deshacer.`)) return;
    const result = await restDirect<any[]>('jueces', { method: 'DELETE', filters: { id: j.id } });
    if (result.error) {
      showError('No se pudo eliminar el juez.');
    } else {
      showSuccess(`Juez "${j.apellido}, ${j.nombre}" eliminado`);
    }
    loadData();
  });

  // IMPORT EXCEL
  const openImportModal = () => { setImportPreview([]); setImportResult(null); setShowImportModal(true); };
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await parsearExcelJueces(file);
      setImportPreview(data);
    } catch {
      showError('Error al leer el archivo');
      setImportPreview([]);
    }
  };
  const handleImport = () => guard(async () => {
    if (!user?.organizacion_id || importPreview.length === 0) return;
    setImporting(true);
    const result = await importarJueces(user.organizacion_id, importPreview);
    setImportResult(result);
    setImporting(false);
    if (result.success > 0) loadData();
  });

  return (
    <>
      <div className="mb-3 sm:mb-4 flex flex-wrap gap-2 sm:gap-4 items-center">
        <button onClick={openCreate} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">+ Juez</button>
        <button onClick={openImportModal} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📥 <span className="hidden sm:inline">Importar</span> Excel</button>
        <button onClick={() => descargarPlantillaJueces()} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📄 Plantilla</button>
        <button onClick={() => { if (user?.organizacion_id) exportarJueces(user.organizacion_id); }} className="px-2 sm:px-3 py-1.5 sm:py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs sm:text-sm cursor-pointer">📤 <span className="hidden sm:inline">Exportar</span></button>
        {categorias.length > 0 && (
          <select value={filtroCategoria} onChange={e => setFiltroCategoria(e.target.value)} className="p-1.5 sm:p-2 bg-gray-700 border border-gray-600 rounded text-white text-xs sm:text-base flex-1 sm:flex-none"><option value="">Todas las categorías</option>{categorias.map(c => <option key={c} value={c}>{c}</option>)}</select>
        )}
      </div>

      <div className="bg-[var(--color-header)] rounded-lg sm:rounded-xl overflow-x-auto">
        <table className="w-full min-w-[600px]">
          <thead className="bg-gray-700">
            <tr>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Nombre</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Matrícula</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Categoría</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">DNI</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Tel.</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-right text-gray-300 text-xs sm:text-sm">Acc.</th>
            </tr>
          </thead>
          <tbody>{juecesFiltrados.map(j => (
            <tr key={j.id} className={`border-t border-gray-700 hover:bg-gray-700/50 ${!j.activo && 'opacity-50'}`}>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-white text-xs sm:text-base whitespace-nowrap">{j.apellido}, {j.nombre}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-300 text-xs sm:text-base">{j.matricula || '-'}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-base">{j.categoria ? <span className="px-2 py-0.5 rounded text-xs font-medium bg-purple-600/30 text-purple-300">{j.categoria}</span> : <span className="text-gray-500">-</span>}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-400 text-xs sm:text-base">{j.dni || '-'}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-400 text-xs sm:text-base">{j.telefono || '-'}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-right whitespace-nowrap">
                <button onClick={() => openHistorial(j)} className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs mr-0.5 sm:mr-1 cursor-pointer" title="Historial de llegadas">&#128337;</button>
                <button onClick={() => openEdit(j)} className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-gray-600 text-white rounded text-xs mr-0.5 sm:mr-1 cursor-pointer">✏️</button>
                <button onClick={() => handleToggle(j)} className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded text-xs text-white cursor-pointer mr-0.5 sm:mr-1 ${j.activo ? 'bg-yellow-600' : 'bg-green-600'}`}>{j.activo ? '⬇️' : '⬆️'}</button>
                <button onClick={() => handleDelete(j)} className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs cursor-pointer" title="Eliminar definitivamente">🗑️</button>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      {/* Modal Juez */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full">
          <h2 className="text-xl font-bold text-theme mb-4">{editing ? 'Editar' : 'Nuevo'} Juez</h2>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-gray-300 text-sm mb-1">Nombre *</label><input type="text" value={form.nombre} onChange={e => setForm({...form, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={50} /></div>
              <div><label className="block text-gray-300 text-sm mb-1">Apellido *</label><input type="text" value={form.apellido} onChange={e => setForm({...form, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={50} /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-gray-300 text-sm mb-1">Matrícula</label><input type="text" value={form.matricula} onChange={e => setForm({...form, matricula: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={50} /></div>
              <div><label className="block text-gray-300 text-sm mb-1">Categoría</label><input type="text" value={form.categoria} onChange={e => setForm({...form, categoria: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={50} placeholder="Nacional, Regional..." /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-gray-300 text-sm mb-1">DNI</label><input type="text" value={form.dni} onChange={e => setForm({...form, dni: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={15} /></div>
              <div><label className="block text-gray-300 text-sm mb-1">Teléfono</label><input type="text" value={form.telefono} onChange={e => setForm({...form, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={20} /></div>
            </div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Email</label>
              <input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
            </div>
          </div>
          {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
          <div className="flex gap-3 mt-6">
            <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
            <button onClick={handleSave} disabled={!form.nombre || !form.apellido} className="flex-1 py-2 bg-[var(--color-primario)] cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">Guardar</button>
          </div>
        </div></div>
      )}

      {/* Modal Import Excel */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-2xl w-full max-h-[90vh] overflow-auto">
            <h2 className="text-xl font-bold text-theme mb-4">📥 Importar Jueces desde Excel</h2>
            {!importResult ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Archivo Excel (.xlsx)</label>
                  <input type="file" accept=".xlsx,.xls" onChange={handleFileSelect} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>
                {importPreview.length > 0 && (
                  <div>
                    <p className="text-gray-300 text-sm mb-2">Vista previa ({importPreview.length} jueces):</p>
                    <div className="bg-gray-900 rounded-lg overflow-auto max-h-60">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-700"><tr>
                          <th className="px-2 py-1 text-left text-gray-300">Nombre</th>
                          <th className="px-2 py-1 text-left text-gray-300">Apellido</th>
                          <th className="px-2 py-1 text-left text-gray-300">Matrícula</th>
                          <th className="px-2 py-1 text-left text-gray-300">Categoría</th>
                        </tr></thead>
                        <tbody>{importPreview.map((j, i) => (
                          <tr key={i} className="border-t border-gray-700">
                            <td className="px-2 py-1 text-white">{j.nombre}</td>
                            <td className="px-2 py-1 text-white">{j.apellido}</td>
                            <td className="px-2 py-1 text-gray-400">{j.matricula || '-'}</td>
                            <td className="px-2 py-1 text-gray-400">{j.categoria || '-'}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </div>
                )}
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowImportModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
                  <button onClick={handleImport} disabled={importPreview.length === 0 || importing} className="flex-1 py-2 bg-green-600 cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">
                    {importing ? 'Importando...' : `Importar ${importPreview.length} jueces`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg">
                  <p className="text-green-400 font-medium">✅ {importResult.success} jueces importados correctamente</p>
                </div>
                {importResult.errors.length > 0 && (
                  <div className="p-4 bg-red-900/30 border border-red-700 rounded-lg">
                    <p className="text-red-400 font-medium mb-2">❌ {importResult.errors.length} errores:</p>
                    <ul className="text-red-300 text-sm space-y-1">
                      {importResult.errors.map((e, i) => <li key={i}>Fila {e.row}: {e.error}</li>)}
                    </ul>
                  </div>
                )}
                <button onClick={() => setShowImportModal(false)} className="w-full py-2 bg-[var(--color-primario)] cursor-pointer text-white rounded-lg font-medium">Cerrar</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Historial de Llegadas */}
      {showHistorial && historialJuez && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-2xl w-full max-h-[90vh] overflow-auto">
            <h2 className="text-xl font-bold text-theme mb-1">Historial de Llegadas</h2>
            <p className="text-gray-400 text-sm mb-4">{historialJuez.apellido}, {historialJuez.nombre} {historialJuez.matricula ? `- Mat. ${historialJuez.matricula}` : ''}</p>

            {historialLoading ? (
              <p className="text-gray-400 text-sm text-center py-8">Cargando historial...</p>
            ) : historialData.length === 0 ? (
              <p className="text-gray-500 text-sm text-center py-8">No hay registros de llegada para este juez</p>
            ) : (
              <>
                {/* Summary stats */}
                {(() => {
                  const esLlegadaTarde = (l: LlegadaJuezConDatos) => {
                    const horaPartido = l.partido?.hora;
                    if (!horaPartido) return false;
                    try {
                      const llegada = new Date(l.hora_llegada);
                      const [hh, mm] = horaPartido.split(':').map(Number);
                      const programado = new Date(llegada);
                      programado.setHours(hh, mm, 0, 0);
                      return llegada.getTime() > programado.getTime();
                    } catch { return false; }
                  };
                  const aTiempoCount = historialData.filter(l => !esLlegadaTarde(l)).length;
                  const tardeCount = historialData.filter(l => esLlegadaTarde(l)).length;
                  return (
                    <>
                      <div className="grid grid-cols-3 gap-3 mb-4">
                        <div className="bg-gray-900/50 rounded-lg p-3 text-center">
                          <div className="text-2xl font-bold text-blue-400">{historialData.length}</div>
                          <div className="text-gray-400 text-xs">Partidos</div>
                        </div>
                        <div className="bg-gray-900/50 rounded-lg p-3 text-center">
                          <div className="text-2xl font-bold text-green-400">{aTiempoCount}</div>
                          <div className="text-gray-400 text-xs">A tiempo</div>
                        </div>
                        <div className="bg-gray-900/50 rounded-lg p-3 text-center">
                          <div className="text-2xl font-bold text-amber-400">{tardeCount}</div>
                          <div className="text-gray-400 text-xs">Tarde</div>
                        </div>
                      </div>
                    </>
                  );
                })()}

                {/* Puntualidad percentage */}
                {(() => {
                  const esLlegadaTarde = (l: LlegadaJuezConDatos) => {
                    const horaPartido = l.partido?.hora;
                    if (!horaPartido) return false;
                    try {
                      const llegada = new Date(l.hora_llegada);
                      const [hh, mm] = horaPartido.split(':').map(Number);
                      const programado = new Date(llegada);
                      programado.setHours(hh, mm, 0, 0);
                      return llegada.getTime() > programado.getTime();
                    } catch { return false; }
                  };
                  const total = historialData.length;
                  const aTiempo = historialData.filter(l => !esLlegadaTarde(l)).length;
                  const pct = total > 0 ? Math.round((aTiempo / total) * 100) : 0;
                  return (
                    <div className="mb-4 p-3 bg-gray-900/50 rounded-lg">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-gray-300 text-sm">Puntualidad</span>
                        <span className={`font-bold text-sm ${pct >= 80 ? 'text-green-400' : pct >= 50 ? 'text-amber-400' : 'text-red-400'}`}>{pct}%</span>
                      </div>
                      <div className="w-full h-2 bg-gray-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* History table */}
                <div className="bg-gray-900 rounded-lg overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-700">
                      <tr>
                        <th className="px-3 py-2 text-left text-gray-300">Fecha</th>
                        <th className="px-3 py-2 text-left text-gray-300">Partido</th>
                        <th className="px-3 py-2 text-left text-gray-300">Rol</th>
                        <th className="px-3 py-2 text-left text-gray-300">Hora Partido</th>
                        <th className="px-3 py-2 text-left text-gray-300">Llegada</th>
                        <th className="px-3 py-2 text-center text-gray-300">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historialData.map(l => {
                        const rolLabel: Record<RolJuez, string> = { principal: 'Principal', auxiliar_1: 'Auxiliar 1', auxiliar_2: 'Auxiliar 2' };
                        const fechaPartido = l.partido?.fecha ? new Date(l.partido.fecha).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) : '-';
                        const horaPartidoStr = l.partido?.hora ? l.partido.hora.substring(0, 5) : '-';
                        const horaLlegada = new Date(l.hora_llegada).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
                        const eqLocal = l.partido?.equipo_local?.nombre_corto || l.partido?.equipo_local?.nombre || '?';
                        const eqVisitante = l.partido?.equipo_visitante?.nombre_corto || l.partido?.equipo_visitante?.nombre || '?';

                        // Determine lateness by comparing times
                        let tarde = false;
                        if (l.partido?.hora) {
                          try {
                            const llegadaDate = new Date(l.hora_llegada);
                            const [hh, mm] = l.partido.hora.split(':').map(Number);
                            const programado = new Date(llegadaDate);
                            programado.setHours(hh, mm, 0, 0);
                            tarde = llegadaDate.getTime() > programado.getTime();
                          } catch { /* ignore */ }
                        }

                        return (
                          <tr key={l.id} className="border-t border-gray-700">
                            <td className="px-3 py-2 text-gray-300">{fechaPartido}</td>
                            <td className="px-3 py-2 text-white">{eqLocal} vs {eqVisitante}</td>
                            <td className="px-3 py-2 text-gray-300">{rolLabel[l.rol]}</td>
                            <td className="px-3 py-2 text-gray-400">{horaPartidoStr}</td>
                            <td className="px-3 py-2 text-white font-medium">{horaLlegada}</td>
                            <td className="px-3 py-2 text-center">
                              {tarde ? (
                                <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-600/30 text-amber-300">Tarde</span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-600/30 text-green-300">A tiempo</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <button
              onClick={() => setShowHistorial(false)}
              className="w-full py-2 mt-4 bg-gray-600 hover:bg-gray-500 cursor-pointer text-white rounded-lg font-medium"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
