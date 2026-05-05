import { logger } from '../../utils/logger';
import { useState } from 'react';
import { sanitizeForm } from '../../utils/sanitize';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import { restDirect } from '../../services/supabase';
import { getTorneoEquipos, addEquipoToTorneo, removeEquipoFromTorneo, generarFixture, generarFixtureCopa, getTablaPosiciones, getLigasParaPlayoffs, updateTorneo, deleteTorneo, createTorneo, contarTorneosActivos, eliminarPartidosTorneo, tieneFixture, TIPOS_TORNEO, type Torneo, type TorneoEquipo, type FixtureOptions, type FixtureCopaOptions } from '../../services/torneo.service';
import { StatsEquipoTorneoModal } from '../common/StatsEquipoTorneoModal';
import type { AdminTabProps, ClubLocal, CategoriaLocal } from './types';
import type { EstadoTorneo } from '../../types';

type TorneoTipo = 'liga' | 'copa';

interface Props extends AdminTabProps {
  torneos: Torneo[];
  clubes: ClubLocal[];
  categorias: CategoriaLocal[];
}

export function TorneosTab({ user, torneos, clubes, categorias, loadData, showSuccess, showError, showWarning }: Props) {
  const [showTorneoModal, setShowTorneoModal] = useState(false);
  const [editingTorneo, setEditingTorneo] = useState<Torneo | null>(null);
  const [torneoForm, setTorneoForm] = useState({ nombre: '', tipo: 'liga' as TorneoTipo, categoria: '', categoria_id: '', fecha_inicio: '', fecha_fin: '', fecha_limite_inscripcion: '', estado: 'PROGRAMADO' as EstadoTorneo, estadisticas_avanzadas: false, puntos_victoria: 2, puntos_derrota: 1, puntos_nopresentarse: 0, score_nopresentarse_sets: 20, libero_activo: false, cantidad_liberos: 1 as 1 | 2, sets_para_ganar: 2 as 2 | 3, puntos_set_regular: 25, puntos_set_decisivo: 15, diferencia_minima: 2 as 1 | 2, tiempos_solicitados_por_set: 2, sustituciones_max_por_set: 6 });

  const guard = useGuardedAction();

  const [showEquiposModal, setShowEquiposModal] = useState(false);
  const [selectedTorneo, setSelectedTorneo] = useState<Torneo | null>(null);
  const [torneoEquipos, setTorneoEquipos] = useState<TorneoEquipo[]>([]);
  const [tablaPosiciones, setTablaPosiciones] = useState<any[]>([]);
  const [statsEquipoId, setStatsEquipoId] = useState<string | null>(null);

  const [fixtureExiste, setFixtureExiste] = useState(false);
  const [loadingEliminarFixture, setLoadingEliminarFixture] = useState(false);
  const [showFixtureModal, setShowFixtureModal] = useState(false);
  const [fixtureOptions, setFixtureOptions] = useState<FixtureOptions>({ idaVuelta: true, diaSemana: null, horaInicio: '20:00' });
  const [fixtureCopaOptions, setFixtureCopaOptions] = useState<FixtureCopaOptions>({ modoCruce: 'sorteo', diaSemana: null, horaInicio: '20:00' });
  const [equiposOrdenadosCopa, setEquiposOrdenadosCopa] = useState<string[]>([]);
  const [draggedEquipo, setDraggedEquipo] = useState<string | null>(null);
  const [ligasParaPlayoffs, setLigasParaPlayoffs] = useState<Torneo[]>([]);

  const [error, setError] = useState<string | null>(null);

  // TORNEOS handlers
  const openCreateTorneo = () => { setEditingTorneo(null); setTorneoForm({ nombre: '', tipo: 'liga', categoria: '', categoria_id: '', fecha_inicio: '', fecha_fin: '', fecha_limite_inscripcion: '', estado: 'PROGRAMADO', estadisticas_avanzadas: false, puntos_victoria: 2, puntos_derrota: 1, puntos_nopresentarse: 0, score_nopresentarse_sets: 20, libero_activo: false, cantidad_liberos: 1, sets_para_ganar: 2, puntos_set_regular: 25, puntos_set_decisivo: 15, diferencia_minima: 2, tiempos_solicitados_por_set: 2, sustituciones_max_por_set: 6 }); setShowTorneoModal(true); };
  const openEditTorneo = (t: Torneo) => { setEditingTorneo(t); setTorneoForm({ nombre: t.nombre, tipo: t.tipo, categoria: t.categoria || '', categoria_id: t.categoria_id || '', fecha_inicio: t.fecha_inicio || '', fecha_fin: t.fecha_fin || '', fecha_limite_inscripcion: t.fecha_limite_inscripcion || '', estado: t.estado, estadisticas_avanzadas: t.config?.estadisticas_avanzadas || false, puntos_victoria: t.config?.puntos_victoria ?? 2, puntos_derrota: t.config?.puntos_derrota ?? 1, puntos_nopresentarse: t.config?.puntos_nopresentarse ?? 0, score_nopresentarse_sets: t.config?.score_nopresentarse_sets ?? 20, libero_activo: t.config?.libero_activo ?? false, cantidad_liberos: t.config?.cantidad_liberos ?? 1, sets_para_ganar: t.config?.sets_para_ganar ?? 2, puntos_set_regular: t.config?.puntos_set_regular ?? 25, puntos_set_decisivo: t.config?.puntos_set_decisivo ?? 15, diferencia_minima: t.config?.diferencia_minima ?? 2, tiempos_solicitados_por_set: t.config?.tiempos_solicitados_por_set ?? 2, sustituciones_max_por_set: t.config?.sustituciones_max_por_set ?? 6 }); setShowTorneoModal(true); };
  // Confirmation modal state for cancel/finalize
  const [showConfirmModal, setShowConfirmModal] = useState<{ tipo: 'cancelar' | 'finalizar'; torneo: Torneo; partidosPendientes: number } | null>(null);

  const handleSaveTorneo = () => guard(async () => {
    if (!user?.organizacion_id) return; setError(null);
    // Resolver nombre de categoría desde categoria_id si está seleccionada
    const catSeleccionada = categorias.find(c => c.id === torneoForm.categoria_id);
    const input = sanitizeForm({
      nombre: torneoForm.nombre,
      tipo: torneoForm.tipo,
      categoria: catSeleccionada ? catSeleccionada.nombre : torneoForm.categoria,
      categoria_id: torneoForm.categoria_id || undefined,
      fecha_inicio: torneoForm.fecha_inicio,
      fecha_fin: torneoForm.fecha_fin,
      fecha_limite_inscripcion: torneoForm.fecha_limite_inscripcion || undefined,
      config: { estadisticas_avanzadas: torneoForm.estadisticas_avanzadas, puntos_victoria: torneoForm.puntos_victoria, puntos_derrota: torneoForm.puntos_derrota, puntos_nopresentarse: torneoForm.puntos_nopresentarse, score_nopresentarse_sets: torneoForm.score_nopresentarse_sets, libero_activo: torneoForm.libero_activo, cantidad_liberos: torneoForm.cantidad_liberos, sets_para_ganar: torneoForm.sets_para_ganar, puntos_set_regular: torneoForm.puntos_set_regular, puntos_set_decisivo: torneoForm.puntos_set_decisivo, diferencia_minima: torneoForm.diferencia_minima, tiempos_solicitados_por_set: torneoForm.tiempos_solicitados_por_set, sustituciones_max_por_set: torneoForm.sustituciones_max_por_set }
    });

    // Validate state transitions when editing
    if (editingTorneo && torneoForm.estado !== editingTorneo.estado) {
      // Changing to EN_CURSO: check plan limits
      if (torneoForm.estado === 'EN_CURSO') {
        const torneosActivos = await contarTorneosActivos(user.organizacion_id);
        const { data: org } = await restDirect<{ limite_torneos: number }>('organizaciones', {
          method: 'GET', select: 'limite_torneos', filters: { id: user.organizacion_id }, single: true,
        });
        if (org && torneosActivos >= org.limite_torneos) {
          setError(`Límite de torneos activos alcanzado (${org.limite_torneos}). Finalizá o cancelá un torneo existente, o contactá al administrador para ampliar tu plan.`);
          return;
        }
      }

      // Changing to FINALIZADO: check no pending matches
      if (torneoForm.estado === 'FINALIZADO') {
        const { data: pendientes } = await restDirect<{ id: string }[]>('partidos', {
          method: 'GET', select: 'id', filters: { torneo_id: editingTorneo.id },
          rawFilters: ['estado=in.(PROGRAMADO,EN_CURSO)'],
        });
        if (pendientes && pendientes.length > 0) {
          setError(`No se puede finalizar. Hay ${pendientes.length} partido(s) pendientes. Finalizalos o cancelalos primero.`);
          return;
        }
      }

      // Changing to ARCHIVADO: only allowed from FINALIZADO
      if (torneoForm.estado === 'ARCHIVADO') {
        if (editingTorneo.estado !== 'FINALIZADO') {
          setError('Solo se puede archivar un torneo que esté finalizado.');
          return;
        }
      }

      // Changing to CANCELADO: check for pending matches and confirm
      if (torneoForm.estado === 'CANCELADO') {
        const { data: pendientes } = await restDirect<{ id: string }[]>('partidos', {
          method: 'GET', select: 'id', filters: { torneo_id: editingTorneo.id },
          rawFilters: ['estado=in.(PROGRAMADO,EN_CURSO)'],
        });
        if (pendientes && pendientes.length > 0) {
          setShowConfirmModal({ tipo: 'cancelar', torneo: editingTorneo, partidosPendientes: pendientes.length });
          return;
        }
      }
    }

    const result = editingTorneo
      ? await updateTorneo(editingTorneo.id, { ...input, estado: torneoForm.estado })
      : await createTorneo(user.organizacion_id, input);
    if (result.error) { setError(result.error); return; }
    setShowTorneoModal(false); loadData();
  });

  const handleConfirmCancelarTorneo = () => guard(async () => {
    if (!showConfirmModal) return;
    const t = showConfirmModal.torneo;
    // Cancel all pending matches
    const { data: pendientes } = await restDirect<{ id: string }[]>('partidos', {
      method: 'GET', select: 'id', filters: { torneo_id: t.id },
      rawFilters: ['estado=in.(PROGRAMADO,EN_CURSO)'],
    });
    if (pendientes) {
      for (const p of pendientes) {
        await restDirect('partidos', { method: 'PATCH', filters: { id: p.id }, body: { estado: 'CANCELADO' } });
      }
    }
    await updateTorneo(t.id, { estado: 'CANCELADO' });
    showSuccess(`Torneo "${t.nombre}" cancelado. ${pendientes?.length || 0} partido(s) cancelados.`);
    setShowConfirmModal(null); setShowTorneoModal(false); loadData();
  });
  const handleDeleteTorneo = async (t: Torneo) => {
    if (t.estado === 'CANCELADO') {
      showWarning('Este torneo ya está cancelado y no puede ser eliminado.');
      return;
    }
    if (t.estado === 'ARCHIVADO') {
      showWarning('Este torneo está archivado y no puede ser eliminado.');
      return;
    }
    if (!confirm(`¿Eliminar "${t.nombre}"?`)) return;
    logger.debug('🗑️ Intentando eliminar torneo:', t.id, t.nombre);
    const result = await deleteTorneo(t.id);
    logger.debug('🗑️ Resultado deleteTorneo:', result);
    if (!result.success) {
      logger.error('❌ Error eliminando torneo:', result.error);
      showError(result.error || 'No se pudo eliminar el torneo');
      const cambiarACancelado = confirm(`${result.error}\n\n¿Desea CANCELAR el torneo en su lugar?`);
      if (cambiarACancelado) {
        await handleCancelarTorneo(t);
      }
    } else {
      logger.debug('✅ Torneo eliminado exitosamente');
      showSuccess(`Torneo "${t.nombre}" eliminado`);
      loadData();
    }
  };
  const handleCancelarTorneo = async (t: Torneo) => {
    if (t.estado === 'CANCELADO') {
      showWarning('Este torneo ya está cancelado.');
      return;
    }
    if (t.estado === 'ARCHIVADO') {
      showWarning('Este torneo está archivado y no puede ser cancelado.');
      return;
    }
    // Check for pending matches
    const { data: pendientes } = await restDirect<{ id: string }[]>('partidos', {
      method: 'GET', select: 'id', filters: { torneo_id: t.id },
      rawFilters: ['estado=in.(PROGRAMADO,EN_CURSO)'],
    });
    if (pendientes && pendientes.length > 0) {
      setShowConfirmModal({ tipo: 'cancelar', torneo: t, partidosPendientes: pendientes.length });
      return;
    }
    // No pending matches, confirm simply
    if (!confirm(`¿Cancelar el torneo "${t.nombre}"? Esta acción no se puede deshacer.`)) return;
    await updateTorneo(t.id, { estado: 'CANCELADO' });
    showSuccess(`Torneo "${t.nombre}" cancelado`);
    loadData();
  };
  const openTorneoEquipos = async (t: Torneo) => {
    setSelectedTorneo(t);
    setTorneoEquipos(await getTorneoEquipos(t.id));
    setTablaPosiciones(await getTablaPosiciones(t.id));
    const fixture = await tieneFixture(t.id);
    setFixtureExiste(fixture.tiene);
    setShowEquiposModal(true);
  };
  const handleAddEquipo = async (equipoId: string) => { if (!selectedTorneo) return; await addEquipoToTorneo(selectedTorneo.id, equipoId); setTorneoEquipos(await getTorneoEquipos(selectedTorneo.id)); };
  const handleRemoveEquipo = async (equipoId: string) => { if (!selectedTorneo) return; await removeEquipoFromTorneo(selectedTorneo.id, equipoId); setTorneoEquipos(await getTorneoEquipos(selectedTorneo.id)); };
  const handleEliminarFixture = () => guard(async () => {
    if (!selectedTorneo) return;
    const fixture = await tieneFixture(selectedTorneo.id);
    if (fixture.tieneJugados) { showError('No se puede eliminar: hay partidos ya jugados.'); return; }
    if (!confirm(`¿Eliminar el fixture de "${selectedTorneo.nombre}"? Se eliminarán ${fixture.cantidad} partido(s).`)) return;
    setLoadingEliminarFixture(true);
    try {
      const result = await eliminarPartidosTorneo(selectedTorneo.id);
      if (!result.success) { showError(result.error || 'Error al eliminar fixture'); return; }
      showSuccess(`Fixture eliminado (${fixture.cantidad} partidos)`);
      setFixtureExiste(false);
      setTablaPosiciones(await getTablaPosiciones(selectedTorneo.id));
      loadData();
    } finally {
      setLoadingEliminarFixture(false);
    }
  });
  // Helper: get round names for N teams (for per-round series config)
  const getRoundNames = (numEquipos: number): string[] => {
    const bracketSize = Math.pow(2, Math.ceil(Math.log2(numEquipos)));
    const rounds: string[] = [];
    let size = bracketSize;
    while (size >= 2) {
      const name = size === 2 ? 'Final' : size === 4 ? 'Semifinal' : size === 8 ? 'Cuartos de Final' : size === 16 ? 'Octavos de Final' : `Ronda de ${size}`;
      rounds.push(name);
      size = size / 2;
    }
    return rounds;
  };

  const openFixtureModal = async () => {
    setFixtureOptions({ idaVuelta: true, diaSemana: null, horaInicio: '20:00' });
    setFixtureCopaOptions({
      modoCruce: 'sorteo',
      diaSemana: null,
      horaInicio: '20:00',
    });
    setEquiposOrdenadosCopa(torneoEquipos.map(te => te.equipo_id));
    if (selectedTorneo?.tipo === 'copa' && user?.organizacion_id) {
      const ligas = await getLigasParaPlayoffs(user.organizacion_id);
      setLigasParaPlayoffs(ligas);
    }
    setShowFixtureModal(true);
  };

  // Fixture regeneration confirmation modal
  const [showRegenerarModal, setShowRegenerarModal] = useState<{ cantidad: number; mode: 'liga' | 'copa' } | null>(null);

  const ejecutarGenerarFixture = async (forzar: boolean = false) => {
    if (!selectedTorneo || !user?.organizacion_id) return;

    // If forcing, delete existing matches first
    if (forzar) {
      const result = await eliminarPartidosTorneo(selectedTorneo.id);
      if (!result.success) { showError(result.error || 'Error al eliminar fixture anterior'); return; }
    }

    const isCopa = selectedTorneo.tipo === 'copa';
    if (isCopa) {
      const options: FixtureCopaOptions = {
        ...fixtureCopaOptions,
        equiposOrdenados: fixtureCopaOptions.modoCruce === 'manual' ? equiposOrdenadosCopa : undefined,
      };
      const { partidos: n, error } = await generarFixtureCopa(selectedTorneo.id, options);
      if (error && error !== 'FIXTURE_EXISTS') showError(error);
      else if (error === 'FIXTURE_EXISTS') return; // handled below
      else { showSuccess(`${n} partidos de copa creados`); loadData(); setShowFixtureModal(false); setShowEquiposModal(false); setShowRegenerarModal(null); }
    } else {
      const { partidos: n, error } = await generarFixture(selectedTorneo.id, user.organizacion_id, fixtureOptions);
      if (error && error !== 'FIXTURE_EXISTS') showError(error);
      else if (error === 'FIXTURE_EXISTS') return; // handled below
      else { showSuccess(`${n} partidos creados`); loadData(); setShowFixtureModal(false); setShowEquiposModal(false); setShowRegenerarModal(null); }
    }
  };

  const handleGenerarFixture = () => guard(async () => {
    if (!selectedTorneo || !user?.organizacion_id) return;

    // Check if fixture already exists
    const fixture = await tieneFixture(selectedTorneo.id);
    const isCopa = selectedTorneo.tipo === 'copa';

    if (fixture.tiene) {
      if (fixture.tieneJugados) {
        showError(`No se puede regenerar el fixture porque el torneo ya tiene partidos jugados.`);
        return;
      }
      if (selectedTorneo.estado === 'EN_CURSO') {
        showError(`No se puede regenerar el fixture porque el torneo está en curso.`);
        return;
      }
      setShowRegenerarModal({ cantidad: fixture.cantidad, mode: isCopa ? 'copa' : 'liga' });
      return;
    }

    await ejecutarGenerarFixture();
  });

  const handleDragStart = (equipoId: string) => setDraggedEquipo(equipoId);
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = (targetEquipoId: string) => {
    if (!draggedEquipo || draggedEquipo === targetEquipoId) return;
    const newOrder = [...equiposOrdenadosCopa];
    const dragIdx = newOrder.indexOf(draggedEquipo);
    const targetIdx = newOrder.indexOf(targetEquipoId);
    newOrder.splice(dragIdx, 1);
    newOrder.splice(targetIdx, 0, draggedEquipo);
    setEquiposOrdenadosCopa(newOrder);
    setDraggedEquipo(null);
  };

  // Filter out sub-tournaments that belong to a grupo (managed in GruposTab)
  const standaloneTorneos = torneos.filter(t => !t.grupo_id);

  return (
    <>
      <button onClick={openCreateTorneo} className="mb-3 sm:mb-4 px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm sm:text-base font-medium">+ Torneo</button>
      <div className="grid gap-2 sm:gap-4">{standaloneTorneos.map(t => (
        <div key={t.id} className={`bg-[var(--color-header)] rounded-lg sm:rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-4 ${t.estado === 'CANCELADO' || t.estado === 'ARCHIVADO' ? 'opacity-60' : ''}`}>
          <div>
            <h3 className="text-base sm:text-xl font-bold text-theme flex flex-wrap items-center gap-2">
              <span>{t.nombre}</span>
              <span className={`px-2 py-0.5 rounded text-xs text-white ${
                t.estado === 'EN_CURSO' ? 'bg-green-600' :
                t.estado === 'FINALIZADO' ? 'bg-gray-600' :
                t.estado === 'PROGRAMADO' ? 'bg-blue-600' :
                t.estado === 'ARCHIVADO' ? 'bg-purple-600' :
                t.estado === 'CANCELADO' ? 'bg-red-600' : 'bg-blue-600'
              }`}>{t.estado}</span>
            </h3>
            <p className="text-gray-400 text-xs sm:text-sm">{t.categoria} {t.fecha_inicio && `· ${new Date(t.fecha_inicio).toLocaleDateString()}`}</p>
          </div>
          <div className="flex gap-1 sm:gap-2 self-end sm:self-auto">
            {t.estado !== 'CANCELADO' && t.estado !== 'ARCHIVADO' && (
              <>
                <button onClick={() => openTorneoEquipos(t)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[var(--color-primario)] cursor-pointer text-white rounded text-xs sm:text-sm">⚙️ <span className="hidden sm:inline">Gestionar</span></button>
                <button onClick={() => openEditTorneo(t)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-gray-600 cursor-pointer text-white rounded text-xs sm:text-sm">✏️ <span className="hidden sm:inline">Editar</span></button>
                <button onClick={() => handleDeleteTorneo(t)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-red-600 cursor-pointer text-white rounded text-xs sm:text-sm">🗑️</button>
              </>
            )}
            {t.estado === 'ARCHIVADO' && (
              <span className="text-gray-500 text-xs sm:text-sm italic">Torneo archivado</span>
            )}
            {t.estado === 'CANCELADO' && (
              <span className="text-gray-500 text-xs sm:text-sm italic">Torneo cancelado</span>
            )}
          </div>
        </div>
      ))}</div>

      {/* Modal Torneo */}
      {showTorneoModal && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto"><div className="min-h-full flex items-center justify-center p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full my-4">
          <h2 className="text-xl font-bold text-theme mb-4">{editingTorneo ? 'Editar' : 'Nuevo'} Torneo</h2>
          <div className="space-y-4">
            <div><label className="block text-gray-300 text-sm mb-1">Nombre *</label><input type="text" value={torneoForm.nombre} onChange={e => setTorneoForm({...torneoForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-gray-300 text-sm mb-1">Tipo</label><select value={torneoForm.tipo} onChange={e => setTorneoForm({...torneoForm, tipo: e.target.value as TorneoTipo})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">{TIPOS_TORNEO.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></div>
              <div><label className="block text-gray-300 text-sm mb-1">Categoría</label>
                {categorias.length > 0 ? (
                  <select value={torneoForm.categoria_id} onChange={e => { const cat = categorias.find(c => c.id === e.target.value); setTorneoForm({...torneoForm, categoria_id: e.target.value, categoria: cat?.nombre || ''}); }} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                    <option value="">-</option>
                    {categorias.filter(c => c.activa).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                ) : (
                  <div className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-gray-400 text-sm">Sin categorías. Crealas en la pestaña Categorías.</div>
                )}
              </div>
            </div>
            <div><label className="block text-gray-300 text-sm mb-1">Estado</label><select value={torneoForm.estado} onChange={e => setTorneoForm({...torneoForm, estado: e.target.value as EstadoTorneo})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="PROGRAMADO">Programado</option><option value="EN_CURSO">En Curso</option><option value="FINALIZADO">Finalizado</option><option value="ARCHIVADO">Archivado</option><option value="CANCELADO">Cancelado</option></select></div>
            <div className="grid grid-cols-2 gap-4"><div><label className="block text-gray-300 text-sm mb-1">Inicio</label><input type="date" value={torneoForm.fecha_inicio} onChange={e => setTorneoForm({...torneoForm, fecha_inicio: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div><div><label className="block text-gray-300 text-sm mb-1">Fin</label><input type="date" value={torneoForm.fecha_fin} onChange={e => setTorneoForm({...torneoForm, fecha_fin: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div></div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Límite inscripción</label>
              <input type="date" value={torneoForm.fecha_limite_inscripcion} onChange={e => setTorneoForm({...torneoForm, fecha_limite_inscripcion: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
            </div>
            <div className="pt-2 border-t border-gray-700">
              <label className="block text-gray-300 text-sm mb-2">Puntos por resultado</label>
              <div className="grid grid-cols-3 gap-3">
                <div><label className="block text-gray-400 text-xs mb-1">Victoria</label><input type="number" min={0} max={10} value={torneoForm.puntos_victoria} onChange={e => setTorneoForm({...torneoForm, puntos_victoria: parseInt(e.target.value) || 0})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                <div><label className="block text-gray-400 text-xs mb-1">Derrota</label><input type="number" min={0} max={10} value={torneoForm.puntos_derrota} onChange={e => setTorneoForm({...torneoForm, puntos_derrota: parseInt(e.target.value) || 0})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                <div><label className="block text-gray-400 text-xs mb-1">No present.</label><input type="number" min={0} max={10} value={torneoForm.puntos_nopresentarse} onChange={e => setTorneoForm({...torneoForm, puntos_nopresentarse: parseInt(e.target.value) || 0})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
              </div>
              <div className="mt-2"><label className="block text-gray-400 text-xs mb-1">Marcado No present. (ej: 20-0)</label><input type="number" min={0} max={100} value={torneoForm.score_nopresentarse_sets} onChange={e => setTorneoForm({...torneoForm, score_nopresentarse_sets: parseInt(e.target.value) || 0})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-gray-700">
              <input type="checkbox" id="estadisticasAvanzadas" checked={torneoForm.estadisticas_avanzadas} onChange={e => setTorneoForm({...torneoForm, estadisticas_avanzadas: e.target.checked})} className="w-4 h-4 rounded" />
              <label htmlFor="estadisticasAvanzadas" className="text-gray-300 text-sm cursor-pointer">
                📊 Planilla avanzada (scorer + estadístico — ataque, recepción, bloqueo)
              </label>
            </div>
            <div className="pt-2 border-t border-gray-700">
              <label className="block text-gray-300 text-sm mb-3 font-medium">🏐 Reglamento Vóley</label>
              <div className="space-y-3">
                <div>
                  <label className="block text-gray-400 text-xs mb-1">Sets para ganar</label>
                  <div className="flex gap-2">
                    {([2, 3] as const).map(v => (
                      <button key={v} type="button" onClick={() => setTorneoForm({...torneoForm, sets_para_ganar: v})} className={`px-3 py-1.5 rounded text-sm font-medium border ${torneoForm.sets_para_ganar === v ? 'bg-[var(--color-primario)] border-[var(--color-primario)] text-white' : 'bg-gray-700 border-gray-600 text-gray-300'}`}>{v === 2 ? '2 de 3' : '3 de 5'}</button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-gray-400 text-xs mb-1">Puntos set regular</label><input type="number" min={1} max={99} value={torneoForm.puntos_set_regular} onChange={e => setTorneoForm({...torneoForm, puntos_set_regular: parseInt(e.target.value) || 25})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                  <div><label className="block text-gray-400 text-xs mb-1">Puntos set decisivo</label><input type="number" min={1} max={99} value={torneoForm.puntos_set_decisivo} onChange={e => setTorneoForm({...torneoForm, puntos_set_decisivo: parseInt(e.target.value) || 15})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                </div>
                <div>
                  <label className="block text-gray-400 text-xs mb-1">Diferencia mínima para ganar</label>
                  <div className="flex gap-2">
                    {([1, 2] as const).map(v => (
                      <button key={v} type="button" onClick={() => setTorneoForm({...torneoForm, diferencia_minima: v})} className={`px-3 py-1.5 rounded text-sm font-medium border ${torneoForm.diferencia_minima === v ? 'bg-[var(--color-primario)] border-[var(--color-primario)] text-white' : 'bg-gray-700 border-gray-600 text-gray-300'}`}>{v} punto{v > 1 ? 's' : ''}</button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-gray-400 text-xs mb-1">Tiempos por equipo/set</label><input type="number" min={0} max={10} value={torneoForm.tiempos_solicitados_por_set} onChange={e => setTorneoForm({...torneoForm, tiempos_solicitados_por_set: parseInt(e.target.value) || 0})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                  <div><label className="block text-gray-400 text-xs mb-1">Sustituciones máx. por set</label><input type="number" min={0} max={20} value={torneoForm.sustituciones_max_por_set} onChange={e => setTorneoForm({...torneoForm, sustituciones_max_por_set: parseInt(e.target.value) || 0})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white text-center" /></div>
                </div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="liberoActivo" checked={torneoForm.libero_activo} onChange={e => setTorneoForm({...torneoForm, libero_activo: e.target.checked})} className="w-4 h-4 rounded" />
                  <label htmlFor="liberoActivo" className="text-gray-300 text-sm cursor-pointer">¿Se juega con Líbero?</label>
                </div>
                {torneoForm.libero_activo && (
                  <div>
                    <label className="block text-gray-400 text-xs mb-1">¿Cuántos líberos?</label>
                    <div className="flex gap-2">
                      {([1, 2] as const).map(v => (
                        <button key={v} type="button" onClick={() => setTorneoForm({...torneoForm, cantidad_liberos: v})} className={`px-3 py-1.5 rounded text-sm font-medium border ${torneoForm.cantidad_liberos === v ? 'bg-[var(--color-primario)] border-[var(--color-primario)] text-white' : 'bg-gray-700 border-gray-600 text-gray-300'}`}>{v}</button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
          <div className="flex gap-3 mt-6"><button onClick={() => setShowTorneoModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button><button onClick={handleSaveTorneo} disabled={!torneoForm.nombre} className="flex-1 py-2 bg-[var(--color-primario)] cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">Guardar</button></div>
        </div></div></div>
      )}

      {/* Modal Equipos del Torneo */}
      {showEquiposModal && selectedTorneo && (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto"><div className="min-h-full flex items-center justify-center p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-4xl w-full my-4">
          <h2 className="text-xl font-bold text-theme mb-4">{selectedTorneo.nombre} - Equipos</h2>
          <div className="grid grid-cols-2 gap-6">
            <div><h3 className="text-lg font-medium text-theme mb-3">En Torneo ({torneoEquipos.length})</h3><div className="space-y-2 max-h-60 overflow-y-auto">{torneoEquipos.map(te => (<div key={te.id} className="flex justify-between items-center bg-gray-700 rounded-lg p-2"><span className="text-white">{te.equipo?.nombre}</span><button onClick={() => handleRemoveEquipo(te.equipo_id)} className="px-2 py-1 bg-red-600 cursor-pointer text-white rounded text-xs">Quitar</button></div>))}</div>
              {torneoEquipos.length >= 2 || selectedTorneo?.tipo === 'copa' ? (
                <div className="mt-4 flex gap-2">
                  <button onClick={() => openFixtureModal()} className="flex-1 py-2 bg-green-600 cursor-pointer text-white rounded-lg font-medium">🗓️ Generar Fixture</button>
                  {fixtureExiste && (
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
              ) : null}
            </div>
            <div><h3 className="text-lg font-medium text-theme mb-3">Disponibles</h3><div className="space-y-2 max-h-60 overflow-y-auto">{clubes.filter(c => c.activo && !torneoEquipos.find(te => te.equipo_id === c.id)).map(c => (<div key={c.id} className="flex justify-between items-center bg-gray-700 rounded-lg p-2"><span className="text-white">{c.nombre}</span><button onClick={() => handleAddEquipo(c.id)} className="px-2 py-1 bg-[var(--color-primario)] cursor-pointer text-white rounded text-xs">Agregar</button></div>))}</div></div>
          </div>
          {tablaPosiciones.length > 0 && (<div className="mt-6"><h3 className="text-lg font-medium text-theme mb-3">Tabla <span className="text-xs text-gray-400 font-normal">(click en equipo para ver stats)</span></h3><div className="bg-gray-700 rounded-lg overflow-hidden"><table className="w-full text-sm"><thead className="bg-gray-600"><tr><th className="px-3 py-2 text-left text-gray-300">#</th><th className="px-3 py-2 text-left text-gray-300">Equipo</th><th className="px-3 py-2 text-center text-gray-300">PJ</th><th className="px-3 py-2 text-center text-gray-300">G</th><th className="px-3 py-2 text-center text-gray-300">P</th><th className="px-3 py-2 text-center text-gray-300">DIF</th><th className="px-3 py-2 text-center text-gray-300 font-bold">PTS</th></tr></thead><tbody>{tablaPosiciones.map((t, i) => (<tr key={t.equipo_id} onClick={() => setStatsEquipoId(t.equipo_id)} className="border-t border-gray-600 cursor-pointer hover:bg-gray-600 transition-colors"><td className="px-3 py-2 text-white font-bold">{i+1}</td><td className="px-3 py-2 text-white">{t.nombre_corto}</td><td className="px-3 py-2 text-center text-gray-300">{t.pj}</td><td className="px-3 py-2 text-center text-green-400">{t.pg}</td><td className="px-3 py-2 text-center text-red-400">{t.pp}</td><td className="px-3 py-2 text-center text-gray-300">{t.dif > 0 ? '+' : ''}{t.dif}</td><td className="px-3 py-2 text-center text-yellow-400 font-bold">{t.pts}</td></tr>))}</tbody></table></div></div>)}
          <button onClick={() => setShowEquiposModal(false)} className="mt-6 w-full py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cerrar</button>
        </div></div></div>
      )}

      {/* Modal Opciones Fixture */}
      {showFixtureModal && selectedTorneo && (() => {
        const showCopa = selectedTorneo.tipo === 'copa';
        const roundNames = getRoundNames(torneoEquipos.length);
        return (
        <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className={`bg-[var(--color-header)] rounded-2xl p-6 w-full my-4 ${showCopa && fixtureCopaOptions.modoCruce === 'manual' ? 'max-w-2xl' : 'max-w-md'}`}>
            <h2 className="text-xl font-bold text-theme mb-4">
              {showCopa ? '🏆 Generar Fixture Copa' : '🗓️ Generar Fixture Liga'}
            </h2>
            <p className="text-gray-400 mb-4">{selectedTorneo.nombre} - {torneoEquipos.length} equipos</p>

            {/* COPA OPTIONS */}
            {showCopa ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-2">Modo de armado de llaves</label>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="modoCruce" value="sorteo" checked={fixtureCopaOptions.modoCruce === 'sorteo'} onChange={() => setFixtureCopaOptions({...fixtureCopaOptions, modoCruce: 'sorteo', ligaOrigenId: undefined, cantidadClasificados: undefined})} className="w-4 h-4" />
                      <span className="text-white">Sorteo aleatorio</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="modoCruce" value="manual" checked={fixtureCopaOptions.modoCruce === 'manual'} onChange={() => setFixtureCopaOptions({...fixtureCopaOptions, modoCruce: 'manual', ligaOrigenId: undefined, cantidadClasificados: undefined})} className="w-4 h-4" />
                      <span className="text-white">Manual</span>
                    </label>
                    {ligasParaPlayoffs.length > 0 && (
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" name="modoCruce" value="desde_liga" checked={fixtureCopaOptions.modoCruce === 'desde_liga'} onChange={() => setFixtureCopaOptions({...fixtureCopaOptions, modoCruce: 'desde_liga', ligaOrigenId: ligasParaPlayoffs[0]?.id})} className="w-4 h-4" />
                        <span className="text-white">Clasificados desde un torneo</span>
                      </label>
                    )}
                  </div>
                  <p className="text-gray-500 text-xs mt-1">
                    {fixtureCopaOptions.modoCruce === 'sorteo'
                      ? 'Los cruces se armarán aleatoriamente'
                      : fixtureCopaOptions.modoCruce === 'desde_liga'
                      ? 'Los cruces se arman según posiciones de la tabla de la liga seleccionada (1° vs último, 2° vs penúltimo, etc.)'
                      : 'Ordena los equipos del mejor al peor. El 1° vs último, 2° vs penúltimo, etc.'
                    }
                  </p>
                </div>

                {fixtureCopaOptions.modoCruce === 'desde_liga' && (
                  <>
                    <div>
                      <label className="block text-gray-300 text-sm mb-2">Torneo de origen</label>
                      <select value={fixtureCopaOptions.ligaOrigenId || ''} onChange={e => setFixtureCopaOptions({...fixtureCopaOptions, ligaOrigenId: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                        {ligasParaPlayoffs.map(liga => (
                          <option key={liga.id} value={liga.id}>{liga.nombre} {liga.categoria ? `(${liga.categoria})` : ''} - {liga.temporada}</option>
                        ))}
                      </select>
                      <p className="text-gray-500 text-xs mt-1">Se usará la tabla de posiciones de este torneo para armar el bracket</p>
                    </div>
                    <div>
                      <label className="block text-gray-300 text-sm mb-2">Cantidad de clasificados</label>
                      <input
                        type="number"
                        min={2}
                        max={64}
                        value={fixtureCopaOptions.cantidadClasificados || ''}
                        onChange={e => setFixtureCopaOptions({...fixtureCopaOptions, cantidadClasificados: e.target.value ? parseInt(e.target.value) : undefined})}
                        placeholder="Todos los equipos"
                        className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                      />
                      <p className="text-gray-500 text-xs mt-1">
                        {fixtureCopaOptions.cantidadClasificados
                          ? `Los primeros ${fixtureCopaOptions.cantidadClasificados} de la tabla pasan a la copa`
                          : 'Si se deja vacío, clasifican todos los equipos del torneo'}
                      </p>
                    </div>
                  </>
                )}

                {fixtureCopaOptions.modoCruce === 'manual' && (
                  <div>
                    <label className="block text-gray-300 text-sm mb-2">Orden de equipos (arrastra para reordenar)</label>
                    <div className="bg-gray-700 rounded-lg p-2 max-h-60 overflow-y-auto">
                      {equiposOrdenadosCopa.map((equipoId, index) => {
                        const equipo = torneoEquipos.find(te => te.equipo_id === equipoId)?.equipo;
                        return (
                          <div
                            key={equipoId}
                            draggable
                            onDragStart={() => handleDragStart(equipoId)}
                            onDragOver={handleDragOver}
                            onDrop={() => handleDrop(equipoId)}
                            className={`flex items-center gap-3 p-2 mb-1 rounded cursor-move ${
                              draggedEquipo === equipoId ? 'bg-blue-600' : 'bg-gray-600 hover:bg-gray-500'
                            }`}
                          >
                            <span className="text-yellow-400 font-bold w-6">{index + 1}°</span>
                            <span className="text-white flex-1">{equipo?.nombre || 'Equipo desconocido'}</span>
                            <span className="text-gray-400 text-xs">⠿</span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-gray-500 text-xs mt-1">Los cruces serán: 1° vs {equiposOrdenadosCopa.length}°, 2° vs {equiposOrdenadosCopa.length - 1}°, etc.</p>
                  </div>
                )}

                <div>
                  <label className="block text-gray-300 text-sm mb-2">Día de juego</label>
                  <select value={fixtureCopaOptions.diaSemana === null ? '' : fixtureCopaOptions.diaSemana} onChange={e => setFixtureCopaOptions({...fixtureCopaOptions, diaSemana: e.target.value === '' ? null : parseInt(e.target.value)})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                    <option value="">Desde fecha de inicio</option>
                    <option value="0">Domingo</option><option value="1">Lunes</option><option value="2">Martes</option><option value="3">Miércoles</option><option value="4">Jueves</option><option value="5">Viernes</option><option value="6">Sábado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 text-sm mb-2">Hora de inicio</label>
                  <input type="time" value={fixtureCopaOptions.horaInicio || '20:00'} onChange={e => setFixtureCopaOptions({...fixtureCopaOptions, horaInicio: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>

                <div>
                  <label className="block text-gray-300 text-sm mb-2">Formato de eliminación</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="formatoSerie" value="eliminacion_simple" checked={fixtureCopaOptions.formatoSerie !== 'series'} onChange={() => setFixtureCopaOptions({...fixtureCopaOptions, formatoSerie: 'eliminacion_simple', partidosPorSerie: 1, partidosPorRonda: undefined})} className="w-4 h-4" />
                      <span className="text-white">Partido único</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="formatoSerie" value="series" checked={fixtureCopaOptions.formatoSerie === 'series'} onChange={() => setFixtureCopaOptions({...fixtureCopaOptions, formatoSerie: 'series', partidosPorSerie: 3})} className="w-4 h-4" />
                      <span className="text-white">Series (al mejor de X)</span>
                    </label>
                  </div>
                </div>

                {fixtureCopaOptions.formatoSerie === 'series' && (
                  <div className="space-y-3">
                    <label className="block text-gray-300 text-sm mb-1">Partidos por fase</label>
                    <div className="bg-gray-700 rounded-lg p-3 space-y-3">
                      {roundNames.map(roundName => {
                        const perRound = fixtureCopaOptions.partidosPorRonda || {};
                        const currentValue = perRound[roundName] || fixtureCopaOptions.partidosPorSerie || 3;
                        return (
                          <div key={roundName} className="flex items-center justify-between gap-3">
                            <span className="text-white text-sm font-medium min-w-[140px]">{roundName}</span>
                            <div className="flex gap-2">
                              {([3, 5, 7] as const).map(n => (
                                <label key={n} className="flex items-center gap-1 cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`serie-${roundName}`}
                                    checked={currentValue === n}
                                    onChange={() => {
                                      const newPerRound = { ...perRound, [roundName]: n };
                                      setFixtureCopaOptions({...fixtureCopaOptions, partidosPorRonda: newPerRound});
                                    }}
                                    className="w-3 h-3"
                                  />
                                  <span className="text-gray-300 text-xs">Mejor de {n}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-gray-500 text-xs">
                      Cuando un equipo alcance las victorias necesarias, los partidos restantes se cancelan automáticamente.
                    </p>
                  </div>
                )}

                <div className="bg-yellow-900/30 border border-yellow-700 rounded-lg p-3 text-sm">
                  {fixtureCopaOptions.modoCruce === 'desde_liga' ? (
                    <p className="text-yellow-300">
                      Se generará un bracket con los {fixtureCopaOptions.cantidadClasificados ? `primeros ${fixtureCopaOptions.cantidadClasificados}` : ''} clasificados del torneo seleccionado.
                      Los equipos se agregarán automáticamente a esta copa.
                    </p>
                  ) : (
                    <p className="text-yellow-300">
                      Se generará un bracket de eliminación directa con <strong>{Math.ceil(Math.log2(torneoEquipos.length))}</strong> rondas.
                      {torneoEquipos.length > 0 && Math.pow(2, Math.ceil(Math.log2(torneoEquipos.length))) !== torneoEquipos.length && (
                        <span> ({Math.pow(2, Math.ceil(Math.log2(torneoEquipos.length))) - torneoEquipos.length} equipo(s) pasarán directo por BYE)</span>
                      )}
                    </p>
                  )}
                  {fixtureCopaOptions.modoCruce === 'desde_liga' && fixtureCopaOptions.ligaOrigenId && (
                    <p className="text-green-300 mt-2">
                      Los cruces se armarán según posiciones: 1° vs último, 2° vs penúltimo, etc.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              /* LIGA OPTIONS */
              <div className="space-y-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-2">Día de juego</label>
                  <select value={fixtureOptions.diaSemana === null ? '' : fixtureOptions.diaSemana} onChange={e => setFixtureOptions({...fixtureOptions, diaSemana: e.target.value === '' ? null : parseInt(e.target.value)})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                    <option value="">Desde fecha de inicio (editar después)</option>
                    <option value="0">Domingo</option><option value="1">Lunes</option><option value="2">Martes</option><option value="3">Miércoles</option><option value="4">Jueves</option><option value="5">Viernes</option><option value="6">Sábado</option>
                  </select>
                  <p className="text-gray-500 text-xs mt-1">
                    {fixtureOptions.diaSemana !== null
                      ? `Los partidos se programarán cada ${['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][fixtureOptions.diaSemana]} desde la fecha de inicio del torneo`
                      : 'Se usará la fecha de inicio del torneo y avanzará semanalmente. Podrás editar cada partido después.'
                    }
                  </p>
                </div>

                <div>
                  <label className="block text-gray-300 text-sm mb-2">Hora de inicio</label>
                  <input type="time" value={fixtureOptions.horaInicio || '20:00'} onChange={e => setFixtureOptions({...fixtureOptions, horaInicio: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>

                <div className="flex items-center gap-2">
                  <input type="checkbox" id="idaVuelta" checked={fixtureOptions.idaVuelta} onChange={e => setFixtureOptions({...fixtureOptions, idaVuelta: e.target.checked})} className="w-4 h-4" />
                  <label htmlFor="idaVuelta" className="text-gray-300">Partidos de ida y vuelta</label>
                </div>

                <div className="bg-blue-900/30 border border-blue-700 rounded-lg p-3 text-sm">
                  <p className="text-blue-300">
                    Se generarán <strong>{fixtureOptions.idaVuelta ? (torneoEquipos.length - 1) * 2 : torneoEquipos.length - 1}</strong> jornadas
                    con aproximadamente <strong>{Math.floor(torneoEquipos.length / 2)}</strong> partidos cada una.
                  </p>
                </div>
              </div>
            )}

            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowFixtureModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
              <button onClick={handleGenerarFixture} className="flex-1 py-2 bg-green-600 cursor-pointer text-white rounded-lg font-medium">Generar</button>
            </div>
          </div>
          </div>
        </div>
        );
      })()}

      {/* Modal Estadísticas de Equipo en Torneo */}
      {statsEquipoId && selectedTorneo && (
        <StatsEquipoTorneoModal
          torneoId={selectedTorneo.id}
          equipoId={statsEquipoId}
          torneoNombre={selectedTorneo.nombre}
          onClose={() => setStatsEquipoId(null)}
        />
      )}

      {/* Modal Confirmación Regenerar Fixture */}
      {showRegenerarModal && (
        <div className="fixed inset-0 bg-black/70 z-[60] overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full my-4">
            <h2 className="text-xl font-bold text-yellow-400 mb-3">Fixture existente</h2>
            <p className="text-gray-300 mb-4">
              Este torneo ya tiene un fixture generado con <strong className="text-white">{showRegenerarModal.cantidad}</strong> partido(s).
              ¿Querés eliminar el fixture actual y generar uno nuevo?
            </p>
            <div className="bg-yellow-900/30 border border-yellow-700 rounded-lg p-3 mb-4">
              <p className="text-yellow-300 text-sm">Se eliminarán todos los partidos y sus datos asociados.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowRegenerarModal(null)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">
                Cancelar
              </button>
              <button onClick={() => guard(() => ejecutarGenerarFixture(true))} className="flex-1 py-2 bg-yellow-600 cursor-pointer text-white rounded-lg font-medium">
                Eliminar y regenerar
              </button>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Modal Confirmación Cancelar Torneo con partidos pendientes */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-black/70 z-[60] overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full my-4">
            <h2 className="text-xl font-bold text-red-400 mb-3">
              {showConfirmModal.tipo === 'cancelar' ? 'Cancelar torneo' : 'Finalizar torneo'}
            </h2>
            <p className="text-gray-300 mb-2">
              El torneo <strong className="text-white">"{showConfirmModal.torneo.nombre}"</strong> tiene{' '}
              <strong className="text-yellow-400">{showConfirmModal.partidosPendientes}</strong> partido(s) pendientes (programados o en curso).
            </p>
            <p className="text-gray-300 mb-4">
              Al cancelar el torneo, todos los partidos pendientes serán cancelados automáticamente.
            </p>
            <div className="bg-red-900/30 border border-red-700 rounded-lg p-3 mb-4">
              <p className="text-red-300 text-sm">Esta acción no se puede deshacer.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowConfirmModal(null)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">
                Volver
              </button>
              <button onClick={handleConfirmCancelarTorneo} className="flex-1 py-2 bg-red-600 cursor-pointer text-white rounded-lg font-medium">
                Cancelar torneo y partidos
              </button>
            </div>
          </div>
          </div>
        </div>
      )}
    </>
  );
}
