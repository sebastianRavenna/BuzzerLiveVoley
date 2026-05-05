import { logger } from '../../utils/logger';
import { useState } from 'react';
import { sanitizeForm } from '../../utils/sanitize';
import { restDirect } from '../../services/supabase';
import {
  descargarPlantillaOficiales, parsearExcelOficiales, importarOficiales, exportarOficiales,
  type OficialMesaImport, type ImportResult
} from '../../services/excel.service';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import type { AdminTabProps } from './types';

export interface OficialLocal {
  id: string;
  nombre: string;
  apellido: string;
  dni: string | null;
  telefono: string | null;
  email: string | null;
  activo: boolean;
}

interface Props extends AdminTabProps {
  oficiales: OficialLocal[];
}

export function OficialesTab({ user, oficiales, loadData, showSuccess, showError }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<OficialLocal | null>(null);
  const [form, setForm] = useState({ nombre: '', apellido: '', dni: '', telefono: '', email: '' });
  const [error, setError] = useState<string | null>(null);
  const guard = useGuardedAction();

  // Import Excel
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreview, setImportPreview] = useState<OficialMesaImport[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const openCreate = () => { setEditing(null); setForm({ nombre: '', apellido: '', dni: '', telefono: '', email: '' }); setShowModal(true); };
  const openEdit = (o: OficialLocal) => { setEditing(o); setForm({ nombre: o.nombre, apellido: o.apellido, dni: o.dni || '', telefono: o.telefono || '', email: o.email || '' }); setShowModal(true); };

  const handleSave = () => guard(async () => {
    if (!user?.organizacion_id) return; setError(null);
    const data = sanitizeForm({ nombre: form.nombre, apellido: form.apellido, dni: form.dni || null, telefono: form.telefono || null, email: form.email || null });
    let result;
    if (editing) {
      result = await restDirect('oficiales_mesa', { method: 'PATCH', filters: { id: editing.id }, body: data });
    } else {
      result = await restDirect('oficiales_mesa', { method: 'POST', body: { ...data, organizacion_id: user.organizacion_id, activo: true } });
    }
    if (result.error) { logger.error('Error:', result.error); setError(result.error.message); return; }
    setShowModal(false); loadData();
  });

  const handleToggle = async (o: OficialLocal) => {
    await restDirect('oficiales_mesa', { method: 'PATCH', filters: { id: o.id }, body: { activo: !o.activo } });
    loadData();
  };

  const handleDelete = (o: OficialLocal) => guard(async () => {
    if (!confirm(`¿Eliminar definitivamente a "${o.apellido}, ${o.nombre}"?\n\nEsta acción no se puede deshacer.`)) return;
    const result = await restDirect<any[]>('oficiales_mesa', { method: 'DELETE', filters: { id: o.id } });
    if (result.error) {
      showError('No se pudo eliminar el oficial.');
    } else {
      showSuccess(`Oficial "${o.apellido}, ${o.nombre}" eliminado`);
    }
    loadData();
  });

  // IMPORT EXCEL
  const openImportModal = () => { setImportPreview([]); setImportResult(null); setShowImportModal(true); };
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await parsearExcelOficiales(file);
      setImportPreview(data);
    } catch {
      showError('Error al leer el archivo');
      setImportPreview([]);
    }
  };
  const handleImport = () => guard(async () => {
    if (!user?.organizacion_id || importPreview.length === 0) return;
    setImporting(true);
    const result = await importarOficiales(user.organizacion_id, importPreview);
    setImportResult(result);
    setImporting(false);
    if (result.success > 0) loadData();
  });

  return (
    <>
      <div className="mb-3 sm:mb-4 flex flex-wrap gap-2 sm:gap-4 items-center">
        <button onClick={openCreate} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">+ Oficial</button>
        <button onClick={openImportModal} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📥 <span className="hidden sm:inline">Importar</span> Excel</button>
        <button onClick={() => descargarPlantillaOficiales()} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📄 Plantilla</button>
        <button onClick={() => { if (user?.organizacion_id) exportarOficiales(user.organizacion_id); }} className="px-2 sm:px-3 py-1.5 sm:py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs sm:text-sm cursor-pointer">📤 <span className="hidden sm:inline">Exportar</span></button>
      </div>

      <div className="bg-[var(--color-header)] rounded-lg sm:rounded-xl overflow-x-auto">
        <table className="w-full min-w-[500px]">
          <thead className="bg-gray-700">
            <tr>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Nombre</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">DNI</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Tel.</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Email</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-right text-gray-300 text-xs sm:text-sm">Acc.</th>
            </tr>
          </thead>
          <tbody>{oficiales.map(o => (
            <tr key={o.id} className={`border-t border-gray-700 hover:bg-gray-700/50 ${!o.activo && 'opacity-50'}`}>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-white text-xs sm:text-base whitespace-nowrap">{o.apellido}, {o.nombre}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-400 text-xs sm:text-base">{o.dni || '-'}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-400 text-xs sm:text-base">{o.telefono || '-'}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-400 text-xs sm:text-base truncate max-w-[120px]">{o.email || '-'}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-right whitespace-nowrap">
                <button onClick={() => openEdit(o)} className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-gray-600 text-white rounded text-xs mr-0.5 sm:mr-1 cursor-pointer">✏️</button>
                <button onClick={() => handleToggle(o)} className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded text-xs text-white cursor-pointer mr-0.5 sm:mr-1 ${o.activo ? 'bg-yellow-600' : 'bg-green-600'}`}>{o.activo ? '⬇️' : '⬆️'}</button>
                <button onClick={() => handleDelete(o)} className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs cursor-pointer" title="Eliminar definitivamente">🗑️</button>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      {/* Modal Oficial */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full">
          <h2 className="text-xl font-bold text-theme mb-4">{editing ? 'Editar' : 'Nuevo'} Oficial de Mesa</h2>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-gray-300 text-sm mb-1">Nombre *</label><input type="text" value={form.nombre} onChange={e => setForm({...form, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={50} /></div>
              <div><label className="block text-gray-300 text-sm mb-1">Apellido *</label><input type="text" value={form.apellido} onChange={e => setForm({...form, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={50} /></div>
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
            <h2 className="text-xl font-bold text-theme mb-4">📥 Importar Oficiales desde Excel</h2>
            {!importResult ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Archivo Excel (.xlsx)</label>
                  <input type="file" accept=".xlsx,.xls" onChange={handleFileSelect} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>
                {importPreview.length > 0 && (
                  <div>
                    <p className="text-gray-300 text-sm mb-2">Vista previa ({importPreview.length} oficiales):</p>
                    <div className="bg-gray-900 rounded-lg overflow-auto max-h-60">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-700"><tr>
                          <th className="px-2 py-1 text-left text-gray-300">Nombre</th>
                          <th className="px-2 py-1 text-left text-gray-300">Apellido</th>
                          <th className="px-2 py-1 text-left text-gray-300">DNI</th>
                          <th className="px-2 py-1 text-left text-gray-300">Email</th>
                        </tr></thead>
                        <tbody>{importPreview.map((o, i) => (
                          <tr key={i} className="border-t border-gray-700">
                            <td className="px-2 py-1 text-white">{o.nombre}</td>
                            <td className="px-2 py-1 text-white">{o.apellido}</td>
                            <td className="px-2 py-1 text-gray-400">{o.dni || '-'}</td>
                            <td className="px-2 py-1 text-gray-400">{o.email || '-'}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </div>
                )}
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowImportModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
                  <button onClick={handleImport} disabled={importPreview.length === 0 || importing} className="flex-1 py-2 bg-green-600 cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">
                    {importing ? 'Importando...' : `Importar ${importPreview.length} oficiales`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg">
                  <p className="text-green-400 font-medium">✅ {importResult.success} oficiales importados correctamente</p>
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
    </>
  );
}
