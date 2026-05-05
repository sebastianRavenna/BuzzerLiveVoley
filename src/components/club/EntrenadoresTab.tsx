import { useState } from 'react';
import { restDirect } from '../../services/supabase';
import { uploadEntrenadorFoto } from '../../services/storage.service';
import { sanitizeForm } from '../../utils/sanitize';
import ImageUpload from '../common/ImageUpload';
import type { Entrenador } from './types';

interface Props {
  entrenadores: Entrenador[];
  clubId: string;
  organizacionId: string;
  loadData: () => void;
}

export function EntrenadoresTab({ entrenadores, clubId, organizacionId, loadData }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Entrenador | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    nombre: '', apellido: '', dni: '', telefono: '', email: '',
    rol: 'principal', licencia_entrenador: '', certificado_medico_vencimiento: ''
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ nombre: '', apellido: '', dni: '', telefono: '', email: '', rol: 'principal', licencia_entrenador: '', certificado_medico_vencimiento: '' });
    setShowModal(true);
  };

  const openEdit = (e: Entrenador) => {
    setEditing(e);
    setForm({
      nombre: e.nombre, apellido: e.apellido, dni: e.dni || '', telefono: e.telefono || '',
      email: e.email || '', rol: e.rol, licencia_entrenador: e.licencia_entrenador || '',
      certificado_medico_vencimiento: e.certificado_medico_vencimiento || '',
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    setError(null);
    const data = sanitizeForm({
      nombre: form.nombre, apellido: form.apellido, dni: form.dni || null,
      telefono: form.telefono || null, email: form.email || null, rol: form.rol,
      licencia_entrenador: form.licencia_entrenador || null,
      certificado_medico_vencimiento: form.certificado_medico_vencimiento || null,
    });

    if (editing) {
      const { error: err } = await restDirect('entrenadores', { method: 'PATCH', filters: { id: editing.id }, body: data });
      if (err) { setError(err.message); return; }
    } else {
      const { error: err } = await restDirect('entrenadores', { method: 'POST', body: { ...data, equipo_id: clubId, organizacion_id: organizacionId, activo: true } });
      if (err) { setError(err.message); return; }
    }
    setShowModal(false);
    loadData();
  };

  const handleUploadFoto = async (file: File) => {
    if (!editing) return { url: null, error: 'Guarda el entrenador primero' };
    const result = await uploadEntrenadorFoto(file, editing.id);
    if (result.url) loadData();
    return result;
  };

  return (
    <>
      <div className="mb-3 sm:mb-4">
        <button onClick={openCreate} className="w-full sm:w-auto px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium text-sm sm:text-base">+ Nuevo Integrante</button>
      </div>
      <div className="grid gap-2 sm:gap-3">
        {entrenadores.map(e => (
          <div key={e.id} className={`bg-[var(--color-header)] rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-0 ${!e.activo && 'opacity-50'}`}>
            <div>
              <h3 className="text-base sm:text-lg font-medium text-theme">{e.apellido}, {e.nombre}</h3>
              <p className="text-gray-400 text-xs sm:text-sm capitalize">{e.rol.replace('_', ' ')}</p>
              {e.licencia_entrenador && <p className="text-gray-500 text-xs">Licencia: {e.licencia_entrenador}</p>}
            </div>
            <div className="flex gap-2">
              <button onClick={() => openEdit(e)} className="px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded text-xs sm:text-sm">Editar</button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full my-8">
            <h2 className="text-xl font-bold text-theme mb-4">{editing ? 'Editar Integrante' : 'Nuevo Integrante'}</h2>
            <div className="space-y-3">
              {editing && (
                <div className="flex justify-center mb-2">
                  <ImageUpload currentUrl={editing.foto_url} onUpload={handleUploadFoto} placeholder="👤" label="Foto" size="md" />
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Nombre *</label>
                  <input type="text" value={form.nombre} onChange={(e) => setForm({...form, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Apellido *</label>
                  <input type="text" value={form.apellido} onChange={(e) => setForm({...form, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} />
                </div>
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Rol</label>
                <select value={form.rol} onChange={(e) => setForm({...form, rol: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                  <option value="principal">Director Técnico</option>
                  <option value="asistente">Asistente</option>
                  <option value="preparador_fisico">Preparador Físico</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">DNI</label>
                  <input type="text" value={form.dni} onChange={(e) => setForm({...form, dni: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={15} />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Licencia</label>
                  <input type="text" value={form.licencia_entrenador} onChange={(e) => setForm({...form, licencia_entrenador: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={50} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Teléfono</label>
                  <input type="text" value={form.telefono} onChange={(e) => setForm({...form, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={20} />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({...form, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>
              </div>
            </div>
            {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg">Cancelar</button>
              <button onClick={handleSave} disabled={!form.nombre || !form.apellido} className="flex-1 py-2 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white rounded-lg font-medium">Guardar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
