import { useState, useEffect, useCallback } from 'react';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import { sanitizeForm } from '../../utils/sanitize';
import { TIPOS_TORNEO, contarTorneosActivos, type TorneoEquipo } from '../../services/torneo.service';
import { restDirect } from '../../services/supabase';
import {
  getGruposConTorneos,
  getGrupoTorneos,
  getGrupoEquipos,
  createGrupo,
  updateGrupo,
  deleteGrupo,
  addClubToGrupo,
  removeClubFromGrupo,
  generarFixtureGrupo,
  eliminarFixtureGrupo,
  updateGrupoEstado,
  getTablaGeneral,
  isYouthCategoryByAge,
  type FixtureGrupoOptions,
} from '../../services/grupo.service';
import type { AdminTabProps, CategoriaLocal, ClubLocal } from './types';
import type {
  EstadoTorneo,
  TipoTorneo,
  GrupoCategorias,
  GrupoCategoriaTorneo,
  TablaGeneralPosicion,
  CreateGrupoCategoriasForm,
} from '../../types';

interface Props extends AdminTabProps {
  clubes: ClubLocal[];
  categorias: CategoriaLocal[];
}

interface GrupoConTorneos extends GrupoCategorias {
  torneos: GrupoCategoriaTorneo[];
}

const ESTADO_BADGE: Record<string, string> = {
  EN_CURSO: 'bg-green-600',
  FINALIZADO: 'bg-gray-600',
  PROGRAMADO: 'bg-blue-600',
  ARCHIVADO: 'bg-purple-600',
  CANCELADO: 'bg-red-600',
};

export function GruposTab({ user, clubes, categorias, loadData, showSuccess, showError, showWarning }: Props) {
  const guard = useGuardedAction();

  // Data
  const [grupos, setGrupos] = useState<GrupoConTorneos[]>([]);
  const [loadingGrupos, setLoadingGrupos] = useState(true);

  // Create/Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editingGrupo, setEditingGrupo] = useState<GrupoConTorneos | null>(null);
  const [form, setForm] = useState({
    nombre: '',
    tipo: 'liga' as TipoTorneo,
    descripcion: '',
    participacion_obligatoria: true,
    fecha_inicio: '',
    fecha_fin: '',
    estado: 'PROGRAMADO' as EstadoTorneo,
    puntos_victoria: 2,
    puntos_derrota: 1,
    puntos_nopresentarse: 0,
    score_nopresentarse_sets: 20,
    selectedCategorias: [] as { categoria_id: string; cuenta_para_general: boolean; orden: number; hora_inicio: string }[],
  });
  const [formError, setFormError] = useState<string | null>(null);

  // Manage modal (equipos, fixture, standings)
  const [showManageModal, setShowManageModal] = useState(false);
  const [selectedGrupo, setSelectedGrupo] = useState<GrupoConTorneos | null>(null);
  const [grupoTorneos, setGrupoTorneos] = useState<GrupoCategoriaTorneo[]>([]);
  const [grupoEquipos, setGrupoEquipos] = useState<TorneoEquipo[]>([]);
  const [tablaGeneral, setTablaGeneral] = useState<TablaGeneralPosicion[]>([]);
  const [expandedEquipo, setExpandedEquipo] = useState<string | null>(null);

  // Fixture modal
  const [showFixtureModal, setShowFixtureModal] = useState(false);
  const [loadingEliminarFixture, setLoadingEliminarFixture] = useState(false);
  const [fixtureOptions, setFixtureOptions] = useState<FixtureGrupoOptions>({
    idaVuelta: true,
    diaSemana: null,
    horaInicio: '20:00',
    horasPorCategoria: {},
  });

  // Load grupos
  const loadGrupos = useCallback(async () => {
    if (!user?.organizacion_id) return;
    setLoadingGrupos(true);
    const data = await getGruposConTorneos(user.organizacion_id);
    setGrupos(data);
    setLoadingGrupos(false);
  }, [user?.organizacion_id]);

  useEffect(() => { loadGrupos(); }, [loadGrupos]);

  // Youth categories available for new groups
  const youthCategories = categorias.filter(c => c.activa && isYouthCategoryByAge(c.nombre, c.anio_nacimiento_hasta));

  // ---------- Create / Edit ----------

  const openCreate = () => {
    setEditingGrupo(null);
    setForm({
      nombre: '',
      tipo: 'liga',
      descripcion: '',
      participacion_obligatoria: true,
      fecha_inicio: '',
      fecha_fin: '',
      estado: 'PROGRAMADO',
      puntos_victoria: 2,
      puntos_derrota: 1,
      puntos_nopresentarse: 0,
      score_nopresentarse_sets: 20,
      selectedCategorias: [],
    });
    setFormError(null);
    setShowModal(true);
  };

  const openEdit = (g: GrupoConTorneos) => {
    setEditingGrupo(g);
    setForm({
      nombre: g.nombre,
      tipo: g.tipo,
      descripcion: g.descripcion || '',
      participacion_obligatoria: g.participacion_obligatoria,
      fecha_inicio: g.fecha_inicio || '',
      fecha_fin: g.fecha_fin || '',
      estado: g.estado,
      puntos_victoria: g.config?.puntos_victoria ?? 2,
      puntos_derrota: g.config?.puntos_derrota ?? 1,
      puntos_nopresentarse: g.config?.puntos_nopresentarse ?? 0,
      score_nopresentarse_sets: g.config?.score_nopresentarse_sets ?? 20,
      selectedCategorias: g.torneos.map(t => ({
        categoria_id: t.categoria_id,
        cuenta_para_general: t.cuenta_para_general,
        orden: t.orden,
        hora_inicio: t.hora_inicio || '',
      })),
    });
    setFormError(null);
    setShowModal(true);
  };

  const toggleCategoria = (catId: string) => {
    const existing = form.selectedCategorias.find(c => c.categoria_id === catId);
    if (existing) {
      setForm({ ...form, selectedCategorias: form.selectedCategorias.filter(c => c.categoria_id !== catId) });
    } else {
      setForm({
        ...form,
        selectedCategorias: [...form.selectedCategorias, {
          categoria_id: catId,
          cuenta_para_general: true,
          orden: form.selectedCategorias.length + 1,
          hora_inicio: '',
        }],
      });
    }
  };

  const updateCategoriaHora = (catId: string, hora: string) => {
    setForm({
      ...form,
      selectedCategorias: form.selectedCategorias.map(c =>
        c.categoria_id === catId ? { ...c, hora_inicio: hora } : c
      ),
    });
  };

  const toggleCuentaGeneral = (catId: string) => {
    setForm({
      ...form,
      selectedCategorias: form.selectedCategorias.map(c =>
        c.categoria_id === catId ? { ...c, cuenta_para_general: !c.cuenta_para_general } : c
      ),
    });
  };

  const handleSave = () => guard(async () => {
    if (!user?.organizacion_id) return;
    setFormError(null);

    const input = sanitizeForm({
      nombre: form.nombre,
      tipo: form.tipo,
      descripcion: form.descripcion || undefined,
      participacion_obligatoria: form.participacion_obligatoria,
      fecha_inicio: form.fecha_inicio || undefined,
      fecha_fin: form.fecha_fin || undefined,
    });

    if (editingGrupo) {
      // Update basic info + config
      const result = await updateGrupo(editingGrupo.id, {
        nombre: input.nombre,
        descripcion: input.descripcion,
        fecha_inicio: input.fecha_inicio,
        fecha_fin: input.fecha_fin,
        participacion_obligatoria: input.participacion_obligatoria,
        config: {
          puntos_victoria: form.puntos_victoria,
          puntos_derrota: form.puntos_derrota,
          puntos_nopresentarse: form.puntos_nopresentarse,
          score_nopresentarse_sets: form.score_nopresentarse_sets,
        },
      });
      if (result.error) { setFormError(result.error); return; }

      // Handle estado change
      if (form.estado !== editingGrupo.estado) {
        // Check tournament limit when changing to EN_CURSO
        if (form.estado === 'EN_CURSO' && user?.organizacion_id) {
          const torneosActivos = await contarTorneosActivos(user.organizacion_id);
          const { data: org } = await restDirect<{ limite_torneos: number }>('organizaciones', {
            method: 'GET', select: 'limite_torneos', filters: { id: user.organizacion_id }, single: true,
          });
          if (org && torneosActivos >= org.limite_torneos) {
            setFormError(`Límite de torneos activos alcanzado (${org.limite_torneos}). Finalizá o cancelá un torneo existente, o contactá al administrador para ampliar tu plan.`);
            return;
          }
        }
        const estadoResult = await updateGrupoEstado(editingGrupo.id, form.estado);
        if (!estadoResult.success) { setFormError(estadoResult.error || 'Error al cambiar estado'); return; }
      }

      showSuccess('Torneo actualizado');
    } else {
      // Create new group
      if (form.selectedCategorias.length < 2) {
        setFormError('Selecciona al menos 2 categorías formativas');
        return;
      }

      const createInput: CreateGrupoCategoriasForm = {
        nombre: input.nombre,
        tipo: input.tipo,
        descripcion: input.descripcion,
        participacion_obligatoria: input.participacion_obligatoria,
        fecha_inicio: input.fecha_inicio,
        fecha_fin: input.fecha_fin,
        config: {
          puntos_victoria: form.puntos_victoria,
          puntos_derrota: form.puntos_derrota,
          puntos_nopresentarse: form.puntos_nopresentarse,
          score_nopresentarse_sets: form.score_nopresentarse_sets,
        },
        categorias: form.selectedCategorias.map((c, i) => ({
          categoria_id: c.categoria_id,
          cuenta_para_general: c.cuenta_para_general,
          orden: i + 1,
          hora_inicio: c.hora_inicio || undefined,
        })),
      };

      const result = await createGrupo(user.organizacion_id, createInput);
      if (result.error) { setFormError(result.error); return; }
      showSuccess('Grupo creado con sus sub-torneos');
    }

    setShowModal(false);
    loadGrupos();
    loadData();
  });

  const handleDelete = async (g: GrupoConTorneos) => {
    if (g.estado === 'EN_CURSO') {
      showWarning('No se puede eliminar un grupo en curso. Cancelalo primero.');
      return;
    }
    if (g.estado === 'ARCHIVADO') {
      showWarning('No se puede eliminar un grupo archivado.');
      return;
    }
    if (!confirm(`¿Eliminar el grupo "${g.nombre}" y todos sus torneos? Esta acción no se puede deshacer.`)) return;
    const result = await deleteGrupo(g.id);
    if (result.error) { showError(result.error); return; }
    showSuccess(`Grupo "${g.nombre}" eliminado`);
    loadGrupos();
    loadData();
  };

  // ---------- Manage: Equipos, Fixture, Tabla ----------

  const openManage = async (g: GrupoConTorneos) => {
    setSelectedGrupo(g);
    setExpandedEquipo(null);
    const [torneos, equipos, tabla] = await Promise.all([
      getGrupoTorneos(g.id),
      getGrupoEquipos(g.id),
      getTablaGeneral(g.id),
    ]);
    setGrupoTorneos(torneos);
    setGrupoEquipos(equipos);
    setTablaGeneral(tabla);
    setShowManageModal(true);
  };

  const handleAddEquipo = async (equipoId: string) => {
    if (!selectedGrupo) return;
    // Pass all category IDs so it works for both obligatory and free participation
    const categoriaIds = grupoTorneos.map(gt => gt.categoria_id);
    const result = await addClubToGrupo(selectedGrupo.id, equipoId, categoriaIds);
    if (!result.success) { showError(result.error || 'Error al agregar equipo'); return; }
    setGrupoEquipos(await getGrupoEquipos(selectedGrupo.id));
  };

  const handleRemoveEquipo = async (equipoId: string) => {
    if (!selectedGrupo) return;
    const result = await removeClubFromGrupo(selectedGrupo.id, equipoId);
    if (!result.success) { showError(result.error || 'Error al quitar equipo'); return; }
    setGrupoEquipos(await getGrupoEquipos(selectedGrupo.id));
  };

  // ---------- Fixture ----------

  const openFixtureModal = () => {
    const horasPorCategoria: Record<string, string> = {};
    for (const gt of grupoTorneos) {
      if (gt.hora_inicio) horasPorCategoria[gt.categoria_id] = gt.hora_inicio;
    }
    setFixtureOptions({ idaVuelta: true, diaSemana: null, horaInicio: '20:00', horasPorCategoria });
    setShowFixtureModal(true);
  };

  const handleGenerarFixture = () => guard(async () => {
    if (!selectedGrupo || !user?.organizacion_id) return;
    const result = await generarFixtureGrupo(selectedGrupo.id, user.organizacion_id, fixtureOptions);
    if (result.error) { showError(result.error); return; }
    showSuccess(`${result.partidos} partidos creados en ${grupoTorneos.length} categorías`);
    setShowFixtureModal(false);
    setShowManageModal(false);
    loadGrupos();
    loadData();
  });

  const handleEliminarFixture = async () => {
    if (!selectedGrupo) return;
    if (!confirm('¿Eliminar el fixture de TODAS las categorías del grupo?')) return;
    setLoadingEliminarFixture(true);
    try {
      const result = await eliminarFixtureGrupo(selectedGrupo.id);
      if (!result.success) { showError(result.error || 'Error al eliminar fixture'); return; }
      showSuccess('Fixture eliminado de todas las categorías');
      const tabla = await getTablaGeneral(selectedGrupo.id);
      setTablaGeneral(tabla);
      loadData();
    } finally {
      setLoadingEliminarFixture(false);
    }
  };

  // ---------- Render ----------

  if (loadingGrupos) return <div className="text-gray-400 text-center py-8">Cargando grupos...</div>;

  return (
    <>
      <div className="flex items-center justify-between mb-3 sm:mb-4">
        <button onClick={openCreate} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm sm:text-base font-medium cursor-pointer">+ Torneo</button>
        {youthCategories.length === 0 && (
          <span className="text-yellow-400 text-xs sm:text-sm">Necesitas categorías formativas activas para crear grupos</span>
        )}
      </div>

      {grupos.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-400 text-lg mb-2">No hay grupos de categorías formativas</p>
          <p className="text-gray-500 text-sm">Crea un grupo para vincular varias categorías juveniles con fixture compartido y tabla general.</p>
        </div>
      ) : (
        <div className="grid gap-2 sm:gap-4">
          {grupos.map(g => (
            <div key={g.id} className={`bg-[var(--color-header)] rounded-lg sm:rounded-xl p-3 sm:p-4 ${g.estado === 'CANCELADO' || g.estado === 'ARCHIVADO' ? 'opacity-60' : ''}`}>
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-4">
                <div>
                  <h3 className="text-base sm:text-xl font-bold text-theme flex flex-wrap items-center gap-2">
                    <span>{g.nombre}</span>
                    <span className={`px-2 py-0.5 rounded text-xs text-white ${ESTADO_BADGE[g.estado] || 'bg-blue-600'}`}>{g.estado}</span>
                  </h3>
                  <p className="text-gray-400 text-xs sm:text-sm">
                    {g.torneos.map(t => t.categoria?.nombre).filter(Boolean).join(', ')}
                    {g.fecha_inicio && ` · ${new Date(g.fecha_inicio + 'T00:00:00').toLocaleDateString()}`}
                  </p>
                  <p className="text-gray-500 text-xs mt-0.5">
                    {g.tipo === 'liga' ? 'Liga' : g.tipo === 'copa' ? 'Copa' : 'Liga + Copa'}
                    {g.participacion_obligatoria ? ' · Participación obligatoria' : ' · Participación libre'}
                  </p>
                </div>
                <div className="flex gap-1 sm:gap-2 self-end sm:self-auto">
                  {g.estado !== 'CANCELADO' && g.estado !== 'ARCHIVADO' && (
                    <>
                      <button onClick={() => openManage(g)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[var(--color-primario)] cursor-pointer text-white rounded text-xs sm:text-sm">⚙️ <span className="hidden sm:inline">Gestionar</span></button>
                      <button onClick={() => openEdit(g)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-gray-600 cursor-pointer text-white rounded text-xs sm:text-sm">✏️ <span className="hidden sm:inline">Editar</span></button>
                      <button onClick={() => handleDelete(g)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-red-600 cursor-pointer text-white rounded text-xs sm:text-sm">🗑️</button>
                    </>
                  )}
                  {g.estado === 'ARCHIVADO' && (
                    <span className="text-gray-500 text-xs sm:text-sm italic">Grupo archivado</span>
                  )}
                  {g.estado === 'CANCELADO' && (
                    <span className="text-gray-500 text-xs sm:text-sm italic">Grupo cancelado</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Crear / Editar Grupo */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full my-4">
            <h2 className="text-xl font-bold text-theme mb-4">{editingGrupo ? 'Editar' : 'Nuevo'} Torneo Formativas</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Nombre *</label>
                <input type="text" value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} placeholder="Ej: Formativas 2026" />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Tipo</label>
                  <select value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value as TipoTorneo })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" disabled={!!editingGrupo}>
                    {TIPOS_TORNEO.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Participación</label>
                  <select value={form.participacion_obligatoria ? 'obligatoria' : 'libre'} onChange={e => setForm({ ...form, participacion_obligatoria: e.target.value === 'obligatoria' })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                    <option value="obligatoria">Obligatoria (todos en todas)</option>
                    <option value="libre">Libre (elige categorías)</option>
                  </select>
                </div>
              </div>

              {editingGrupo && (
                <div><label className="block text-gray-300 text-sm mb-1">Estado</label><select value={form.estado} onChange={e => setForm({ ...form, estado: e.target.value as EstadoTorneo })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="PROGRAMADO">Programado</option><option value="EN_CURSO">En Curso</option><option value="FINALIZADO">Finalizado</option><option value="ARCHIVADO">Archivado</option><option value="CANCELADO">Cancelado</option></select></div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-gray-300 text-sm mb-1">Inicio</label><input type="date" value={form.fecha_inicio} onChange={e => setForm({ ...form, fecha_inicio: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div>
                <div><label className="block text-gray-300 text-sm mb-1">Fin</label><input type="date" value={form.fecha_fin} onChange={e => setForm({ ...form, fecha_fin: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div>
              </div>

              <div>
                <label className="block text-gray-300 text-sm mb-1">Descripción</label>
                <input type="text" value={form.descripcion} onChange={e => setForm({ ...form, descripcion: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={200} />
              </div>

              {/* Category selection */}
              <div>
                <label className="block text-gray-300 text-sm mb-2">Categorías formativas {!editingGrupo && '*'}</label>
                {!editingGrupo && youthCategories.length === 0 ? (
                  <p className="text-yellow-400 text-sm">No hay categorías formativas activas. Crea categorías primero.</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto bg-gray-700/50 rounded-lg p-2">
                    {(editingGrupo
                      ? form.selectedCategorias.map(sc => categorias.find(c => c.id === sc.categoria_id)).filter(Boolean) as CategoriaLocal[]
                      : youthCategories
                    ).map(cat => {
                      const selected = form.selectedCategorias.find(c => c.categoria_id === cat.id);
                      return (
                        <div key={cat.id} className={`rounded-lg p-2 ${selected ? 'bg-gray-600' : 'bg-gray-700/50'}`}>
                          <div className="flex items-center gap-2">
                            {!editingGrupo && (
                              <input
                                type="checkbox"
                                checked={!!selected}
                                onChange={() => toggleCategoria(cat.id)}
                                className="w-4 h-4 rounded"
                              />
                            )}
                            <span className="text-white text-sm flex-1">{cat.nombre}</span>
                            {selected && (
                              <>
                                <input
                                  type="time"
                                  value={selected.hora_inicio}
                                  onChange={e => updateCategoriaHora(cat.id, e.target.value)}
                                  className="w-24 p-1 bg-gray-700 border border-gray-600 rounded text-white text-xs"
                                  title="Hora de inicio para esta categoría"
                                  disabled={!!editingGrupo}
                                />
                                <label className="flex items-center gap-1 text-xs text-gray-400 cursor-pointer" title="Cuenta para tabla general">
                                  <input
                                    type="checkbox"
                                    checked={selected.cuenta_para_general}
                                    onChange={() => toggleCuentaGeneral(cat.id)}
                                    className="w-3 h-3"
                                    disabled={!!editingGrupo}
                                  />
                                  General
                                </label>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {!editingGrupo && <p className="text-gray-500 text-xs mt-1">Selecciona al menos 2 categorías. Cada una generará un sub-torneo.</p>}
                {editingGrupo && <p className="text-gray-500 text-xs mt-1">Las categorías no se pueden modificar después de la creación.</p>}
              </div>

              {/* Config points */}
              <div className="pt-2 border-t border-gray-700">
                <label className="block text-gray-300 text-sm mb-2">Puntos por resultado</label>
                <div className="grid grid-cols-3 gap-3">
                  <div><label className="block text-gray-400 text-xs mb-1">Victoria</label><input type="number" min={0} max={10} value={form.puntos_victoria} onChange={e => setForm({ ...form, puntos_victoria: parseInt(e.target.value) || 0 })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                  <div><label className="block text-gray-400 text-xs mb-1">Derrota</label><input type="number" min={0} max={10} value={form.puntos_derrota} onChange={e => setForm({ ...form, puntos_derrota: parseInt(e.target.value) || 0 })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                  <div><label className="block text-gray-400 text-xs mb-1">No present.</label><input type="number" min={0} max={10} value={form.puntos_nopresentarse} onChange={e => setForm({ ...form, puntos_nopresentarse: parseInt(e.target.value) || 0 })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                </div>
                <div className="mt-2"><label className="block text-gray-400 text-xs mb-1">Marcado No present.</label><input type="number" min={0} max={100} value={form.score_nopresentarse_sets} onChange={e => setForm({ ...form, score_nopresentarse_sets: parseInt(e.target.value) || 0 })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
              </div>
            </div>

            {formError && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{formError}</div>}
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
              <button onClick={handleSave} disabled={!form.nombre} className="flex-1 py-2 bg-[var(--color-primario)] cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">Guardar</button>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Modal: Gestionar Grupo (equipos + fixture + tabla) */}
      {showManageModal && selectedGrupo && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-4xl w-full my-4">
            <h2 className="text-xl font-bold text-theme mb-1">{selectedGrupo.nombre}</h2>
            <p className="text-gray-400 text-sm mb-4">
              {grupoTorneos.map(t => t.categoria?.nombre).filter(Boolean).join(' · ')}
            </p>

            {/* Equipos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
              <div>
                <h3 className="text-lg font-medium text-theme mb-3">Clubes inscriptos ({grupoEquipos.length})</h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {grupoEquipos.length === 0 && <p className="text-gray-500 text-sm">No hay clubes inscriptos</p>}
                  {grupoEquipos.map(te => (
                    <div key={te.id} className="flex justify-between items-center bg-gray-700 rounded-lg p-2">
                      <span className="text-white text-sm">{te.equipo?.nombre}</span>
                      <button onClick={() => handleRemoveEquipo(te.equipo_id)} className="px-2 py-1 bg-red-600 cursor-pointer text-white rounded text-xs">Quitar</button>
                    </div>
                  ))}
                </div>
                {grupoEquipos.length >= 2 && (
                  <div className="mt-3 flex gap-2">
                    <button onClick={openFixtureModal} className="flex-1 py-2 bg-green-600 cursor-pointer text-white rounded-lg font-medium text-sm">Generar Fixture</button>
                    {tablaGeneral.length > 0 && (
                      <button
                        onClick={handleEliminarFixture}
                        disabled={loadingEliminarFixture}
                        className="py-2 px-3 bg-red-600/80 text-white rounded-lg text-sm flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {loadingEliminarFixture ? (
                          <>
                            <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 22 6.477 22 12h-4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                            </svg>
                            Eliminando...
                          </>
                        ) : 'Eliminar Fixture'}
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div>
                <h3 className="text-lg font-medium text-theme mb-3">Disponibles</h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {clubes.filter(c => c.activo && !grupoEquipos.find(te => te.equipo_id === c.id)).map(c => (
                    <div key={c.id} className="flex justify-between items-center bg-gray-700 rounded-lg p-2">
                      <span className="text-white text-sm">{c.nombre}</span>
                      <button onClick={() => handleAddEquipo(c.id)} className="px-2 py-1 bg-[var(--color-primario)] cursor-pointer text-white rounded text-xs">Agregar</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Tabla General */}
            {tablaGeneral.length > 0 && (
              <div>
                <h3 className="text-lg font-medium text-theme mb-3">Tabla General</h3>
                <div className="bg-gray-700 rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-600">
                      <tr>
                        <th className="px-3 py-2 text-left text-gray-300">#</th>
                        <th className="px-3 py-2 text-left text-gray-300">Club</th>
                        <th className="px-3 py-2 text-center text-gray-300">PJ</th>
                        <th className="px-3 py-2 text-center text-gray-300">G</th>
                        <th className="px-3 py-2 text-center text-gray-300">P</th>
                        <th className="px-3 py-2 text-center text-gray-300">DIF</th>
                        <th className="px-3 py-2 text-center text-gray-300 font-bold">PTS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tablaGeneral.map(t => (
                        <>
                          <tr
                            key={t.equipo_id}
                            onClick={() => setExpandedEquipo(expandedEquipo === t.equipo_id ? null : t.equipo_id)}
                            className="border-t border-gray-600 cursor-pointer hover:bg-gray-600 transition-colors"
                          >
                            <td className="px-3 py-2 text-white font-bold">{t.posicion}</td>
                            <td className="px-3 py-2 text-white">{t.nombre_corto}</td>
                            <td className="px-3 py-2 text-center text-gray-300">{t.pj}</td>
                            <td className="px-3 py-2 text-center text-green-400">{t.pg}</td>
                            <td className="px-3 py-2 text-center text-red-400">{t.pp}</td>
                            <td className="px-3 py-2 text-center text-gray-300">{t.dif > 0 ? '+' : ''}{t.dif}</td>
                            <td className="px-3 py-2 text-center text-yellow-400 font-bold">{t.pts}</td>
                          </tr>
                          {expandedEquipo === t.equipo_id && t.por_categoria && t.por_categoria.length > 0 && (
                            <tr key={`${t.equipo_id}-detail`} className="bg-gray-800">
                              <td colSpan={7} className="px-4 py-2">
                                <div className="text-xs text-gray-400 space-y-1">
                                  {t.por_categoria.map(cat => (
                                    <div key={cat.torneo_id} className="flex justify-between">
                                      <span>{cat.categoria_nombre}</span>
                                      <span>PJ:{cat.pj} G:{cat.pg} P:{cat.pp} PTS:{cat.pts}</span>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-gray-500 text-xs mt-1">Click en un club para ver detalle por categoría</p>
              </div>
            )}

            <button onClick={() => setShowManageModal(false)} className="mt-6 w-full py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cerrar</button>
          </div>
          </div>
        </div>
      )}

      {/* Modal: Fixture options */}
      {showFixtureModal && selectedGrupo && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full my-4">
            <h2 className="text-xl font-bold text-theme mb-4">Generar Fixture Grupo</h2>
            <p className="text-gray-400 mb-4">{selectedGrupo.nombre} - {grupoEquipos.length} clubes, {grupoTorneos.length} categorías</p>

            <div className="space-y-4">
              <div>
                <label className="block text-gray-300 text-sm mb-2">Día de juego</label>
                <select value={fixtureOptions.diaSemana === null ? '' : fixtureOptions.diaSemana} onChange={e => setFixtureOptions({ ...fixtureOptions, diaSemana: e.target.value === '' ? null : parseInt(e.target.value) })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                  <option value="">Desde fecha de inicio</option>
                  <option value="0">Domingo</option><option value="1">Lunes</option><option value="2">Martes</option><option value="3">Miércoles</option><option value="4">Jueves</option><option value="5">Viernes</option><option value="6">Sábado</option>
                </select>
              </div>

              <div>
                <label className="block text-gray-300 text-sm mb-2">Hora por defecto</label>
                <input type="time" value={fixtureOptions.horaInicio || '20:00'} onChange={e => setFixtureOptions({ ...fixtureOptions, horaInicio: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
              </div>

              {/* Per-category times */}
              <div>
                <label className="block text-gray-300 text-sm mb-2">Hora por categoría</label>
                <div className="space-y-2 bg-gray-700/50 rounded-lg p-2">
                  {grupoTorneos.map(gt => (
                    <div key={gt.id} className="flex items-center gap-2">
                      <span className="text-white text-sm flex-1">{gt.categoria?.nombre}</span>
                      <input
                        type="time"
                        value={fixtureOptions.horasPorCategoria?.[gt.categoria_id] || ''}
                        onChange={e => setFixtureOptions({
                          ...fixtureOptions,
                          horasPorCategoria: { ...fixtureOptions.horasPorCategoria, [gt.categoria_id]: e.target.value },
                        })}
                        className="w-28 p-1 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        placeholder={fixtureOptions.horaInicio || '20:00'}
                      />
                    </div>
                  ))}
                </div>
                <p className="text-gray-500 text-xs mt-1">Si no se especifica, se usa la hora por defecto.</p>
              </div>

              <div className="flex items-center gap-2">
                <input type="checkbox" id="grupoIdaVuelta" checked={fixtureOptions.idaVuelta} onChange={e => setFixtureOptions({ ...fixtureOptions, idaVuelta: e.target.checked })} className="w-4 h-4" />
                <label htmlFor="grupoIdaVuelta" className="text-gray-300">Ida y vuelta</label>
              </div>

              <div className="bg-blue-900/30 border border-blue-700 rounded-lg p-3 text-sm">
                <p className="text-blue-300">
                  Se generarán <strong>{fixtureOptions.idaVuelta ? (grupoEquipos.length - 1) * 2 : grupoEquipos.length - 1}</strong> jornadas
                  con el mismo fixture para las <strong>{grupoTorneos.length}</strong> categorías.
                </p>
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowFixtureModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
              <button onClick={handleGenerarFixture} className="flex-1 py-2 bg-green-600 cursor-pointer text-white rounded-lg font-medium">Generar</button>
            </div>
          </div>
          </div>
        </div>
      )}
    </>
  );
}
