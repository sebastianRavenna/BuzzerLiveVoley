import { useState } from 'react';
import { sanitizeForm } from '../../utils/sanitize';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import { restDirect } from '../../services/supabase';
import type { AdminTabProps, CategoriaLocal } from './types';

interface Props extends AdminTabProps {
  categorias: CategoriaLocal[];
}

const defaultRefuerzosForm = {
  permite_refuerzos: false,
  refuerzo_anio_desde: '',
  refuerzo_anio_hasta: '',
  max_refuerzos_lista: '3',
  max_refuerzos_partido: '3',
  max_refuerzos_set: '2',
  refuerzo_sets_consecutivos: true,
  max_sets_refuerzo: '',
};

const defaultLimitesForm = {
  max_jugadores_lista: '',
  max_jugadores_partido: '',
  jugadores_minimos: '',
};

export function CategoriasTab({ user, categorias, loadData, showSuccess, showError }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CategoriaLocal | null>(null);
  const [form, setForm] = useState({
    nombre: '',
    genero: '' as '' | 'masculino' | 'femenino' | 'mixto',
    anio_nacimiento_desde: '',
    anio_nacimiento_hasta: '',
    ...defaultLimitesForm,
    ...defaultRefuerzosForm,
  });
  const [error, setError] = useState<string | null>(null);
  const guard = useGuardedAction();

  const openCreate = () => {
    setEditing(null);
    setForm({
      nombre: '', genero: '', anio_nacimiento_desde: '', anio_nacimiento_hasta: '',
      ...defaultLimitesForm,
      ...defaultRefuerzosForm,
    });
    setError(null);
    setShowModal(true);
  };

  const openEdit = (c: CategoriaLocal) => {
    setEditing(c);
    setForm({
      nombre: c.nombre,
      genero: (c.genero || '') as '' | 'masculino' | 'femenino' | 'mixto',
      anio_nacimiento_desde: c.anio_nacimiento_desde?.toString() || '',
      anio_nacimiento_hasta: c.anio_nacimiento_hasta?.toString() || '',
      max_jugadores_lista: c.max_jugadores_lista?.toString() || '',
      max_jugadores_partido: c.max_jugadores_partido?.toString() || '',
      jugadores_minimos: c.jugadores_minimos?.toString() || '',
      permite_refuerzos: c.permite_refuerzos ?? false,
      refuerzo_anio_desde: c.refuerzo_anio_desde?.toString() || '',
      refuerzo_anio_hasta: c.refuerzo_anio_hasta?.toString() || '',
      max_refuerzos_lista: c.max_refuerzos_lista?.toString() || '3',
      max_refuerzos_partido: c.max_refuerzos_partido?.toString() || '3',
      max_refuerzos_set: c.max_refuerzos_set?.toString() || '2',
      refuerzo_sets_consecutivos: c.refuerzo_sets_consecutivos ?? true,
      max_sets_refuerzo: c.max_sets_refuerzo?.toString() || '',
    });
    setError(null);
    setShowModal(true);
  };

  const handleSave = () => guard(async () => {
    if (!user?.organizacion_id) return;
    setError(null);

    if (!form.nombre.trim()) {
      setError('El nombre es obligatorio');
      return;
    }

    const data = sanitizeForm({
      nombre: form.nombre.trim(),
      genero: form.genero || null,
      anio_nacimiento_desde: form.anio_nacimiento_desde ? parseInt(form.anio_nacimiento_desde) : null,
      anio_nacimiento_hasta: form.anio_nacimiento_hasta ? parseInt(form.anio_nacimiento_hasta) : null,
      // Límites de jugadores
      max_jugadores_lista: form.max_jugadores_lista ? parseInt(form.max_jugadores_lista) : null,
      max_jugadores_partido: form.max_jugadores_partido ? parseInt(form.max_jugadores_partido) : null,
      jugadores_minimos: form.jugadores_minimos ? parseInt(form.jugadores_minimos) : null,
      // Refuerzos
      permite_refuerzos: form.permite_refuerzos,
      refuerzo_anio_desde: form.permite_refuerzos && form.refuerzo_anio_desde ? parseInt(form.refuerzo_anio_desde) : null,
      refuerzo_anio_hasta: form.permite_refuerzos && form.refuerzo_anio_hasta ? parseInt(form.refuerzo_anio_hasta) : null,
      max_refuerzos_lista: form.permite_refuerzos ? (parseInt(form.max_refuerzos_lista) || 3) : null,
      max_refuerzos_partido: form.permite_refuerzos ? (parseInt(form.max_refuerzos_partido) || 3) : null,
      max_refuerzos_set: form.permite_refuerzos ? (parseInt(form.max_refuerzos_set) || 2) : null,
      refuerzo_sets_consecutivos: form.permite_refuerzos ? form.refuerzo_sets_consecutivos : null,
      max_sets_refuerzo: form.permite_refuerzos && form.max_sets_refuerzo ? parseInt(form.max_sets_refuerzo) : null,
    });

    // Validar que desde >= hasta (desde es el año más reciente)
    if (data.anio_nacimiento_desde && data.anio_nacimiento_hasta && data.anio_nacimiento_desde < data.anio_nacimiento_hasta) {
      setError('"Año desde" debe ser mayor o igual a "Año hasta" (desde = más jóvenes, hasta = más grandes)');
      return;
    }

    // Validar rango de refuerzos
    if (data.permite_refuerzos && data.refuerzo_anio_desde && data.refuerzo_anio_hasta && data.refuerzo_anio_desde < data.refuerzo_anio_hasta) {
      setError('Rango de refuerzos: "Año desde" debe ser mayor o igual a "Año hasta"');
      return;
    }

    let result;
    if (editing) {
      result = await restDirect('categorias', {
        method: 'PATCH',
        filters: { id: editing.id },
        body: data,
      });
    } else {
      result = await restDirect('categorias', {
        method: 'POST',
        body: { ...data, organizacion_id: user.organizacion_id, activa: true },
      });
    }

    if (result.error) {
      if (result.error.message?.includes('unique') || result.error.message?.includes('duplicate')) {
        setError('Ya existe una categoría con ese nombre');
      } else {
        setError(result.error.message || 'Error al guardar');
      }
      return;
    }

    setShowModal(false);
    showSuccess(editing ? 'Categoría actualizada' : 'Categoría creada');
    loadData();
  });

  const handleToggle = async (c: CategoriaLocal) => {
    await restDirect('categorias', {
      method: 'PATCH',
      filters: { id: c.id },
      body: { activa: !c.activa },
    });
    loadData();
  };

  const handleDelete = (c: CategoriaLocal) => guard(async () => {
    if (!confirm(`¿Eliminar definitivamente "${c.nombre}"?\n\nSi tiene jugadores o torneos asociados, use "Desactivar" en su lugar.`)) return;
    const result = await restDirect('categorias', {
      method: 'DELETE',
      filters: { id: c.id },
    });
    if (result.error) {
      showError('No se puede eliminar: tiene jugadores o torneos asociados. Use "Desactivar".');
    } else {
      showSuccess(`Categoría "${c.nombre}" eliminada`);
      loadData();
    }
  });

  const generoLabel = (g: string | null) => {
    if (g === 'masculino') return 'Masc';
    if (g === 'femenino') return 'Fem';
    if (g === 'mixto') return 'Mixto';
    return '';
  };

  const rangoLabel = (c: CategoriaLocal) => {
    if (c.anio_nacimiento_desde && c.anio_nacimiento_hasta) {
      return `Nacidos ${c.anio_nacimiento_hasta} - ${c.anio_nacimiento_desde}`;
    }
    if (c.anio_nacimiento_desde) return `Nacidos hasta ${c.anio_nacimiento_desde}`;
    if (c.anio_nacimiento_hasta) return `Nacidos desde ${c.anio_nacimiento_hasta}`;
    return 'Sin rango de edad';
  };

  const limitesLabel = (c: CategoriaLocal) => {
    const parts: string[] = [];
    if (c.max_jugadores_lista) parts.push(`Lista: ${c.max_jugadores_lista} jug.`);
    if (c.max_jugadores_partido) parts.push(`Partido: ${c.max_jugadores_partido} jug.`);
    return parts.length > 0 ? parts.join(' | ') : null;
  };

  const refuerzosLabel = (c: CategoriaLocal) => {
    if (!c.permite_refuerzos) return null;
    const parts: string[] = [];
    if (c.max_refuerzos_lista) parts.push(`Lista: ${c.max_refuerzos_lista}`);
    if (c.max_refuerzos_partido) parts.push(`Partido: ${c.max_refuerzos_partido}`);
    if (c.max_refuerzos_set) parts.push(`x Set: ${c.max_refuerzos_set}`);
    if (c.max_sets_refuerzo) parts.push(`Max sets: ${c.max_sets_refuerzo}`);
    return parts.join(' | ');
  };

  const currentYear = new Date().getFullYear();

  return (
    <>
      <div className="flex justify-between items-center mb-3 sm:mb-4">
        <p className="text-gray-400 text-xs sm:text-sm">Define las categorías con rangos de año de nacimiento</p>
        <button onClick={openCreate} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm sm:text-base font-medium">+ Categoría</button>
      </div>

      <div className="grid gap-2 sm:gap-3">
        {categorias.length === 0 && (
          <div className="text-center text-gray-500 py-8">
            No hay categorías creadas. Crea la primera para empezar.
          </div>
        )}
        {categorias.map(c => (
          <div key={c.id} className={`bg-[var(--color-header)] rounded-lg sm:rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-4 ${!c.activa ? 'opacity-60' : ''}`}>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-theme flex items-center gap-2 flex-wrap">
                <span>{c.nombre}</span>
                {c.genero && (
                  <span className={`px-2 py-0.5 rounded text-xs text-white ${
                    c.genero === 'femenino' ? 'bg-pink-600' :
                    c.genero === 'masculino' ? 'bg-blue-600' : 'bg-purple-600'
                  }`}>{generoLabel(c.genero)}</span>
                )}
                {c.permite_refuerzos && (
                  <span className="px-2 py-0.5 rounded text-xs text-white bg-orange-600">Refuerzos</span>
                )}
                {!c.activa && <span className="px-2 py-0.5 rounded text-xs text-white bg-gray-600">Inactiva</span>}
              </h3>
              <p className="text-gray-400 text-xs sm:text-sm">{rangoLabel(c)}</p>
              {limitesLabel(c) && (
                <p className="text-blue-400 text-xs mt-0.5">{limitesLabel(c)}</p>
              )}
              {c.permite_refuerzos && (
                <p className="text-orange-400 text-xs mt-0.5">{refuerzosLabel(c)}</p>
              )}
            </div>
            <div className="flex gap-1 sm:gap-2 self-end sm:self-auto">
              <button onClick={() => openEdit(c)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-gray-600 cursor-pointer text-white rounded text-xs sm:text-sm">Editar</button>
              <button onClick={() => handleToggle(c)} className={`px-2 sm:px-3 py-1 sm:py-1.5 cursor-pointer text-white rounded text-xs sm:text-sm ${c.activa ? 'bg-yellow-600' : 'bg-green-600'}`}>
                {c.activa ? 'Desactivar' : 'Activar'}
              </button>
              <button onClick={() => handleDelete(c)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-red-600 cursor-pointer text-white rounded text-xs sm:text-sm">Eliminar</button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal Crear/Editar Categoría */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full my-4">
            <h2 className="text-xl font-bold text-theme mb-4">{editing ? 'Editar' : 'Nueva'} Categoría</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Nombre *</label>
                <input
                  type="text"
                  value={form.nombre}
                  onChange={e => setForm({ ...form, nombre: e.target.value })}
                  placeholder="Ej: Mayor Femenina, U17 Masculino"
                  className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                  maxLength={100}
                />
              </div>

              <div>
                <label className="block text-gray-300 text-sm mb-1">Género</label>
                <select
                  value={form.genero}
                  onChange={e => setForm({ ...form, genero: e.target.value as typeof form.genero })}
                  className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                >
                  <option value="">Sin especificar</option>
                  <option value="femenino">Femenino</option>
                  <option value="masculino">Masculino</option>
                  <option value="mixto">Mixto</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Año nac. desde</label>
                  <input
                    type="number"
                    value={form.anio_nacimiento_desde}
                    onChange={e => setForm({ ...form, anio_nacimiento_desde: e.target.value })}
                    placeholder="Ej: 2013"
                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                    min={1940}
                    max={2030}
                  />
                  <p className="text-gray-500 text-xs mt-1">Más jóvenes</p>
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Año nac. hasta</label>
                  <input
                    type="number"
                    value={form.anio_nacimiento_hasta}
                    onChange={e => setForm({ ...form, anio_nacimiento_hasta: e.target.value })}
                    placeholder="Ej: 2005"
                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                    min={1940}
                    max={2030}
                  />
                  <p className="text-gray-500 text-xs mt-1">Más grandes</p>
                </div>
              </div>

              {form.anio_nacimiento_desde && form.anio_nacimiento_hasta && (
                <div className="bg-blue-900/30 border border-blue-700 rounded-lg p-3 text-sm text-blue-300">
                  Jugadores nacidos entre {form.anio_nacimiento_hasta} y {form.anio_nacimiento_desde} (
                  {currentYear - parseInt(form.anio_nacimiento_desde)} a {currentYear - parseInt(form.anio_nacimiento_hasta)} años aprox.)
                </div>
              )}

              {/* ========== Sección Límites de Jugadores ========== */}
              <div className="border-t border-gray-600 pt-4">
                <h3 className="text-blue-400 font-medium text-sm mb-3">Límites de jugadores</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-gray-300 text-xs mb-1">Máx. jugadores en lista</label>
                    <input
                      type="number"
                      value={form.max_jugadores_lista}
                      onChange={e => setForm({ ...form, max_jugadores_lista: e.target.value })}
                      placeholder="Sin límite"
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      min={1}
                      max={100}
                    />
                    <p className="text-gray-500 text-xs mt-1">Lista de buena fe</p>
                  </div>
                  <div>
                    <label className="block text-gray-300 text-xs mb-1">Máx. citados al partido</label>
                    <input
                      type="number"
                      value={form.max_jugadores_partido}
                      onChange={e => setForm({ ...form, max_jugadores_partido: e.target.value })}
                      placeholder="Sin límite (12)"
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      min={1}
                      max={15}
                    />
                    <p className="text-gray-500 text-xs mt-1">Según reglamento</p>
                  </div>
                </div>
                <div className="mt-3">
                  <div>
                    <label className="block text-gray-300 text-xs mb-1">Mín. jugadores para presentarse</label>
                    <input
                      type="number"
                      value={form.jugadores_minimos}
                      onChange={e => setForm({ ...form, jugadores_minimos: e.target.value })}
                      placeholder="Default: 5"
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      min={1}
                      max={15}
                    />
                    <p className="text-gray-500 text-xs mt-1">Alerta en planilla si un equipo trae menos</p>
                  </div>
                </div>
              </div>

              {/* ========== Sección Refuerzos ========== */}
              <div className="border-t border-gray-600 pt-4">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.permite_refuerzos}
                    onChange={e => setForm({ ...form, permite_refuerzos: e.target.checked })}
                    className="w-5 h-5 rounded accent-orange-500"
                  />
                  <span className="text-orange-400 font-medium">Permite refuerzos</span>
                </label>
              </div>

              {form.permite_refuerzos && (
                <div className="space-y-3 bg-orange-950/30 border border-orange-800/50 rounded-lg p-4">
                  {/* Rango de años para refuerzos */}
                  <div>
                    <label className="block text-orange-300 text-sm font-medium mb-2">Rango de años para refuerzos</label>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <input
                          type="number"
                          value={form.refuerzo_anio_desde}
                          onChange={e => setForm({ ...form, refuerzo_anio_desde: e.target.value })}
                          placeholder="Ej: 2015"
                          className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                          min={1940}
                          max={2030}
                        />
                        <p className="text-gray-500 text-xs mt-1">Más jóvenes</p>
                      </div>
                      <div>
                        <input
                          type="number"
                          value={form.refuerzo_anio_hasta}
                          onChange={e => setForm({ ...form, refuerzo_anio_hasta: e.target.value })}
                          placeholder="Ej: 2003"
                          className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                          min={1940}
                          max={2030}
                        />
                        <p className="text-gray-500 text-xs mt-1">Más grandes</p>
                      </div>
                    </div>
                    {form.refuerzo_anio_desde && form.refuerzo_anio_hasta && (
                      <p className="text-orange-400/70 text-xs mt-1">
                        Refuerzos: nacidos entre {form.refuerzo_anio_hasta} y {form.refuerzo_anio_desde} (
                        {currentYear - parseInt(form.refuerzo_anio_desde)} a {currentYear - parseInt(form.refuerzo_anio_hasta)} años aprox.)
                      </p>
                    )}
                  </div>

                  {/* Límites */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-gray-300 text-xs mb-1">Máx en lista de buena fe</label>
                      <input
                        type="number"
                        value={form.max_refuerzos_lista}
                        onChange={e => setForm({ ...form, max_refuerzos_lista: e.target.value })}
                        className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        min={0}
                        max={20}
                      />
                    </div>
                    <div>
                      <label className="block text-gray-300 text-xs mb-1">Máx citados al partido</label>
                      <input
                        type="number"
                        value={form.max_refuerzos_partido}
                        onChange={e => setForm({ ...form, max_refuerzos_partido: e.target.value })}
                        className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        min={0}
                        max={20}
                      />
                    </div>
                    <div>
                      <label className="block text-gray-300 text-xs mb-1">Máx en cancha por set</label>
                      <input
                        type="number"
                        value={form.max_refuerzos_set}
                        onChange={e => setForm({ ...form, max_refuerzos_set: e.target.value })}
                        className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        min={0}
                        max={5}
                      />
                    </div>
                    <div>
                      <label className="block text-gray-300 text-xs mb-1">Máx sets por partido</label>
                      <select
                        value={form.max_sets_refuerzo}
                        onChange={e => setForm({ ...form, max_sets_refuerzo: e.target.value })}
                        className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      >
                        <option value="">Sin límite</option>
                        <option value="1">1 set</option>
                        <option value="2">2 sets</option>
                        <option value="3">3 sets</option>
                        <option value="5">5 sets</option>
                      </select>
                    </div>
                  </div>

                  {/* Sets consecutivos */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.refuerzo_sets_consecutivos}
                      onChange={e => setForm({ ...form, refuerzo_sets_consecutivos: e.target.checked })}
                      className="w-4 h-4 rounded accent-orange-500"
                    />
                    <span className="text-gray-300 text-sm">Puede jugar sets consecutivos</span>
                  </label>
                </div>
              )}
            </div>

            {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}

            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
              <button onClick={handleSave} disabled={!form.nombre.trim()} className="flex-1 py-2 bg-[var(--color-primario)] cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">Guardar</button>
            </div>
          </div>
          </div>
        </div>
      )}
    </>
  );
}
