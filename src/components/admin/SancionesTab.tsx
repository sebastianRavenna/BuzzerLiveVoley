import { useState, useEffect } from 'react';
import { restDirect } from '../../services/supabase';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import {
  getSanciones, crearSancion, notificarSancion,
  resolverSancion, actualizarFechasSancion, marcarCumplida, anularSancion, editarSancion,
} from '../../services/sancion.service';
import {
  getInformesAdmin, crearInforme, notificarInforme, resolverInforme, editarInforme,
} from '../../services/informe.service';
import {
  confirmarResultadoEnRevision, modificarResultadoEnRevision,
} from '../../services/partido.service';
import type { SancionConDatos, EstadoSancion, InformeConDatos, EstadoInforme } from '../../types';
import type { AdminTabProps, ClubLocal, CategoriaLocal } from './types';
import type { Torneo } from '../../services/torneo.service';

interface Props extends AdminTabProps {
  clubes: ClubLocal[];
  torneos: Torneo[];
  categorias: CategoriaLocal[];
}

const ESTADO_LABELS: Record<EstadoSancion, string> = {
  PENDIENTE_REVISION: 'Pendiente', NOTIFICADA: 'Notificada', DESCARGO_PRESENTADO: 'Descargo',
  RESUELTA: 'Resuelta', CUMPLIDA: 'Cumplida', ANULADA: 'Anulada',
};
const ESTADO_COLORS: Record<EstadoSancion, string> = {
  PENDIENTE_REVISION: 'bg-yellow-600', NOTIFICADA: 'bg-blue-600', DESCARGO_PRESENTADO: 'bg-orange-600',
  RESUELTA: 'bg-red-600', CUMPLIDA: 'bg-green-600', ANULADA: 'bg-gray-600',
};
const INFORME_ESTADO_LABELS: Record<EstadoInforme, string> = {
  BORRADOR: 'Borrador', NOTIFICADO: 'Notificado', RESUELTO: 'Resuelto', ARCHIVADO: 'Archivado',
};
const INFORME_ESTADO_COLORS: Record<EstadoInforme, string> = {
  BORRADOR: 'bg-yellow-600', NOTIFICADO: 'bg-blue-600', RESUELTO: 'bg-green-600', ARCHIVADO: 'bg-gray-600',
};

export function SancionesTab({ user, clubes, torneos, categorias, showSuccess, showError }: Props) {
  const [sanciones, setSanciones] = useState<SancionConDatos[]>([]);
  const [informes, setInformes] = useState<InformeConDatos[]>([]);
  const [loading, setLoading] = useState(true);
  const [tablaMissing, setTablaMissing] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState<string>('todas');
  const [showModal, setShowModal] = useState(false);
  const [selectedSancion, setSelectedSancion] = useState<SancionConDatos | null>(null);
  const [modalMode, setModalMode] = useState<'crear' | 'notificar' | 'resolver' | 'detalle' | 'editar_fechas' | 'editar_sancion' | 'crear_informe' | 'detalle_informe' | 'notificar_informe' | 'resolver_informe' | 'editar_informe'>('crear');
  const [selectedInforme, setSelectedInforme] = useState<InformeConDatos | null>(null);
  const [seccion, setSeccion] = useState<'sanciones' | 'informes'>('sanciones');
  const guard = useGuardedAction();

  // Config
  const [plazoDescargoDias, setPlazoDescargoDias] = useState(5);
  const [showConfig, setShowConfig] = useState(false);

  // Sancion create form
  const [crearForm, setCrearForm] = useState({
    equipo_id: '', jugador_id: '', entrenador_id: '', tipo_persona: 'jugador' as 'jugador' | 'entrenador',
    tipo: 'SUSPENSION' as 'SUSPENSION' | 'DEDUCCION_PUNTOS',
    motivo: '', partidos_sancion: 1, puntos_sancion: 1, torneo_id: '', categoria_id: '', partido_id: '',
  });
  const [jugadoresClub, setJugadoresClub] = useState<any[]>([]);
  const [entrenadoresClub, setEntrenadoresClub] = useState<any[]>([]);
  const [busquedaJugador, setBusquedaJugador] = useState('');
  // Equipos filtered by torneo — used for DEDUCCION_PUNTOS club selector
  const [equiposTorneo, setEquiposTorneo] = useState<{ id: string; nombre: string }[]>([]);

  const loadEquiposTorneo = async (torneoId: string) => {
    if (!torneoId) { setEquiposTorneo([]); return; }
    const { data } = await restDirect<any[]>('equipos', {
      method: 'GET',
      select: 'id, nombre',
      filters: { torneo_id: torneoId },
      order: { column: 'nombre', ascending: true },
    });
    setEquiposTorneo(data || []);
  };

  // Sancion notify/resolve forms
  const [notifyForm, setNotifyForm] = useState({ texto: '', plazo: '', partidos: 1 });
  const [resolveForm, setResolveForm] = useState({ resolucion: '', partidos: 1, anular: false });
  const [editFechas, setEditFechas] = useState(1);

  // Sancion edit form
  const [editSancionForm, setEditSancionForm] = useState({ motivo: '', partidos_sancion: 1, notificacion_texto: '' });

  // Informe create form
  const [informeForm, setInformeForm] = useState({ titulo: '', descripcion: '', equipo_1_id: '', equipo_2_id: '' });
  // Informe edit form
  const [editInformeForm, setEditInformeForm] = useState({ titulo: '', descripcion: '', equipo_1_id: '', equipo_2_id: '' });
  // Informe resolve form
  const [informeResolucion, setInformeResolucion] = useState('');
  // Result-under-review resolution (when informe.partido.resultado_en_revision = true)
  const [resultadoAccion, setResultadoAccion] = useState<'confirmar' | 'modificar' | null>(null);
  const [resultadoModificado, setResultadoModificado] = useState({ local: 0, visitante: 0 });
  // True when the linked partido has resultado_en_revision (fetched separately as fallback)
  const [informePartidoEnRevision, setInformePartidoEnRevision] = useState(false);

  // Only parent clubs (not tournament rosters)
  const parentClubes = clubes.filter(c => c.activo && !c.club);

  useEffect(() => { loadAll(); }, []);

  const loadAll = async () => {
    if (!user?.organizacion_id) return;
    setLoading(true);
    await Promise.all([loadSanciones(), loadInformes(), loadConfig()]);
    setLoading(false);
  };

  const loadSanciones = async () => {
    if (!user?.organizacion_id) return;
    try {
      const data = await getSanciones(user.organizacion_id);
      setSanciones(data);
      setTablaMissing(false);
    } catch (err: any) {
      if (err?.code === '404' || err?.message?.includes('404')) {
        setTablaMissing(true);
      } else {
        showError('Error cargando sanciones');
      }
    }
  };

  const loadInformes = async () => {
    if (!user?.organizacion_id) return;
    try {
      const data = await getInformesAdmin(user.organizacion_id);
      setInformes(data);
    } catch (err: any) {
      console.error('Error cargando informes:', err);
    }
  };

  const loadConfig = async () => {
    if (!user?.organizacion_id) return;
    const { data } = await restDirect<any>('organizaciones', {
      method: 'GET', select: 'config', filters: { id: user.organizacion_id }, single: true,
    });
    if (data?.config?.plazo_descargo_dias) setPlazoDescargoDias(data.config.plazo_descargo_dias);
  };

  const saveConfig = () => guard(async () => {
    if (!user?.organizacion_id) return;
    const { data: org } = await restDirect<any>('organizaciones', {
      method: 'GET', select: 'config', filters: { id: user.organizacion_id }, single: true,
    });
    const config = { ...(org?.config || {}), plazo_descargo_dias: plazoDescargoDias };
    await restDirect('organizaciones', {
      method: 'PATCH', filters: { id: user.organizacion_id },
      body: { config, updated_at: new Date().toISOString() },
    });
    showSuccess('Configuración guardada');
    setShowConfig(false);
  });

  // Load players/coaches when club or category changes
  const loadPersonasClub = async (clubId: string, categoriaId?: string) => {
    const jugFilters: Record<string, any> = { equipo_id: clubId, activo: true };
    if (categoriaId) jugFilters.categoria_id = categoriaId;
    const [jugRes, entRes] = await Promise.all([
      restDirect<any[]>('jugadores', { method: 'GET', select: 'id, nombre, apellido, numero_camiseta, categoria_id', filters: jugFilters, order: { column: 'apellido', ascending: true } }),
      restDirect<any[]>('entrenadores', { method: 'GET', select: 'id, nombre, apellido', filters: { equipo_id: clubId, activo: true }, order: { column: 'apellido', ascending: true } }),
    ]);
    setJugadoresClub(jugRes.data || []);
    setEntrenadoresClub(entRes.data || []);
    setBusquedaJugador('');
  };

  // ========== Sancion handlers ==========

  const handleCrear = () => guard(async () => {
    if (!user?.organizacion_id) return;
    const f = crearForm;
    if (!f.equipo_id || !f.motivo) { showError('Complete los campos obligatorios'); return; }
    if (f.tipo === 'SUSPENSION') {
      if (f.tipo_persona === 'jugador' && !f.jugador_id) { showError('Seleccione un jugador'); return; }
      if (f.tipo_persona === 'entrenador' && !f.entrenador_id) { showError('Seleccione un entrenador'); return; }
    }
    await crearSancion({
      organizacion_id: user.organizacion_id, equipo_id: f.equipo_id,
      tipo: f.tipo,
      jugador_id: f.tipo === 'SUSPENSION' && f.tipo_persona === 'jugador' ? f.jugador_id : undefined,
      entrenador_id: f.tipo === 'SUSPENSION' && f.tipo_persona === 'entrenador' ? f.entrenador_id : undefined,
      torneo_id: f.torneo_id || undefined, categoria_id: f.categoria_id || undefined,
      partido_id: f.partido_id || undefined, motivo: f.motivo, origen: 'MANUAL',
      partidos_sancion: f.tipo === 'DEDUCCION_PUNTOS' ? 0 : f.partidos_sancion,
      puntos_sancion: f.tipo === 'DEDUCCION_PUNTOS' ? f.puntos_sancion : undefined,
      estado: 'PENDIENTE_REVISION',
    });
    showSuccess('Sanción creada');
    setShowModal(false);
    loadSanciones();
  });

  const handleNotificar = () => guard(async () => {
    if (!selectedSancion) return;
    if (!notifyForm.texto) { showError('Escriba el texto de notificación'); return; }
    await notificarSancion(selectedSancion.id, notifyForm.texto, notifyForm.plazo || null, notifyForm.partidos);
    showSuccess('Club notificado');
    setShowModal(false); loadSanciones();
  });

  const handleResolver = () => guard(async () => {
    if (!selectedSancion) return;
    if (!resolveForm.resolucion) { showError('Escriba la resolución'); return; }
    await resolverSancion(selectedSancion.id, resolveForm.resolucion, resolveForm.partidos, resolveForm.anular);
    showSuccess(resolveForm.anular ? 'Sanción anulada' : 'Sanción resuelta');
    setShowModal(false); loadSanciones();
  });

  const handleEditFechas = () => guard(async () => {
    if (!selectedSancion) return;
    await actualizarFechasSancion(selectedSancion.id, editFechas);
    showSuccess('Fechas actualizadas');
    setShowModal(false); loadSanciones();
  });

  const handleMarcarCumplida = (s: SancionConDatos) => guard(async () => {
    await marcarCumplida(s.id); showSuccess('Sanción marcada como cumplida'); loadSanciones();
  });

  const handleAnular = (s: SancionConDatos) => guard(async () => {
    if (!confirm('¿Anular esta sanción?')) return;
    await anularSancion(s.id); showSuccess('Sanción anulada'); loadSanciones();
  });

  const handleEditarSancion = () => guard(async () => {
    if (!selectedSancion) return;
    if (!editSancionForm.motivo) { showError('El motivo es obligatorio'); return; }
    await editarSancion(selectedSancion.id, {
      motivo: editSancionForm.motivo,
      partidos_sancion: editSancionForm.partidos_sancion,
      notificacion_texto: editSancionForm.notificacion_texto || undefined,
    });
    showSuccess('Sanción actualizada');
    setShowModal(false); loadSanciones();
  });

  // ========== Informe handlers ==========

  const handleCrearInforme = () => guard(async () => {
    if (!user?.organizacion_id) return;
    if (!informeForm.titulo || !informeForm.descripcion) { showError('Complete título y descripción'); return; }
    if (!informeForm.equipo_1_id) { showError('Seleccione al menos un club'); return; }
    await crearInforme({
      organizacion_id: user.organizacion_id,
      titulo: informeForm.titulo, descripcion: informeForm.descripcion,
      equipo_1_id: informeForm.equipo_1_id || undefined,
      equipo_2_id: informeForm.equipo_2_id || undefined,
    });
    showSuccess('Informe creado');
    setShowModal(false); loadInformes();
  });

  const handleNotificarInforme = () => guard(async () => {
    if (!selectedInforme) return;
    const plazoDate = new Date(); plazoDate.setDate(plazoDate.getDate() + plazoDescargoDias);
    await notificarInforme(selectedInforme.id, plazoDate.toISOString().split('T')[0]);
    showSuccess('Clubes notificados');
    setShowModal(false); loadInformes();
  });

  const handleResolverInforme = () => guard(async () => {
    if (!selectedInforme) return;
    if (!informeResolucion) { showError('Escriba la resolución'); return; }
    const tieneResultadoEnRevision = informePartidoEnRevision;
    if (tieneResultadoEnRevision && !resultadoAccion) { showError('Seleccione qué hacer con el resultado del partido'); return; }
    await resolverInforme(selectedInforme.id, informeResolucion);
    if (tieneResultadoEnRevision && selectedInforme.partido_id) {
      if (resultadoAccion === 'confirmar') {
        await confirmarResultadoEnRevision(selectedInforme.partido_id);
      } else if (resultadoAccion === 'modificar') {
        await modificarResultadoEnRevision(selectedInforme.partido_id, resultadoModificado.local, resultadoModificado.visitante);
      }
    }
    showSuccess('Informe resuelto');
    setShowModal(false); loadInformes();
  });

  const handleEditarInforme = () => guard(async () => {
    if (!selectedInforme) return;
    if (!editInformeForm.titulo || !editInformeForm.descripcion) { showError('Complete título y descripción'); return; }
    await editarInforme(selectedInforme.id, {
      titulo: editInformeForm.titulo,
      descripcion: editInformeForm.descripcion,
      equipo_1_id: editInformeForm.equipo_1_id || undefined,
      equipo_2_id: editInformeForm.equipo_2_id || undefined,
    });
    showSuccess('Informe actualizado');
    setShowModal(false); loadInformes();
  });

  // ========== Open modal helpers ==========

  const openCrearSancion = (fromInforme?: InformeConDatos) => {
    const defaults = { equipo_id: '', jugador_id: '', entrenador_id: '', tipo_persona: 'jugador' as const, tipo: 'SUSPENSION' as const, motivo: '', partidos_sancion: 1, puntos_sancion: 1, torneo_id: '', categoria_id: '', partido_id: '' };
    if (fromInforme) {
      defaults.motivo = `Informe: ${fromInforme.titulo}\n${fromInforme.descripcion}`;
      defaults.partido_id = fromInforme.partido_id || '';
    }
    setCrearForm(defaults);
    setJugadoresClub([]); setEntrenadoresClub([]); setBusquedaJugador('');
    setModalMode('crear'); setShowModal(true);
  };

  const openNotificar = (s: SancionConDatos) => {
    setSelectedSancion(s);
    const plazoDate = new Date(); plazoDate.setDate(plazoDate.getDate() + plazoDescargoDias);
    setNotifyForm({ texto: '', plazo: plazoDate.toISOString().split('T')[0], partidos: s.partidos_sancion });
    setModalMode('notificar'); setShowModal(true);
  };

  const openResolver = (s: SancionConDatos) => {
    setSelectedSancion(s);
    setResolveForm({ resolucion: '', partidos: s.partidos_sancion, anular: false });
    setModalMode('resolver'); setShowModal(true);
  };

  const openDetalle = (s: SancionConDatos) => { setSelectedSancion(s); setModalMode('detalle'); setShowModal(true); };
  const openEditFechas = (s: SancionConDatos) => { setSelectedSancion(s); setEditFechas(s.partidos_sancion); setModalMode('editar_fechas'); setShowModal(true); };
  const openEditarSancion = (s: SancionConDatos) => {
    setSelectedSancion(s);
    setEditSancionForm({ motivo: s.motivo, partidos_sancion: s.partidos_sancion, notificacion_texto: s.notificacion_texto || '' });
    setModalMode('editar_sancion'); setShowModal(true);
  };

  const openCrearInforme = () => {
    setInformeForm({ titulo: '', descripcion: '', equipo_1_id: '', equipo_2_id: '' });
    setModalMode('crear_informe'); setShowModal(true);
  };

  const openDetalleInforme = (inf: InformeConDatos) => { setSelectedInforme(inf); setModalMode('detalle_informe'); setShowModal(true); };
  const openNotificarInforme = (inf: InformeConDatos) => { setSelectedInforme(inf); setModalMode('notificar_informe'); setShowModal(true); };
  const openResolverInforme = async (inf: InformeConDatos) => {
    setSelectedInforme(inf);
    setInformeResolucion('');
    setResultadoAccion(null);
    setResultadoModificado({ local: inf.partido?.sets_local ?? 0, visitante: inf.partido?.sets_visitante ?? 0 });
    // The partido join in INFORME_SELECT may not carry resultado_en_revision if the
    // PostgREST schema cache hasn't been reloaded after the column was added.
    // Fetch the partido directly as a reliable fallback.
    let enRevision = inf.partido?.resultado_en_revision ?? false;
    if (inf.partido_id) {
      const { data } = await restDirect<any>('partidos', {
        method: 'GET',
        select: 'resultado_en_revision, sets_local, sets_visitante',
        filters: { id: inf.partido_id },
        single: true,
      });
      if (data) {
        enRevision = data.resultado_en_revision ?? false;
        if (!inf.partido) {
          setResultadoModificado({ local: data.sets_local ?? 0, visitante: data.sets_visitante ?? 0 });
        }
      }
    }
    setInformePartidoEnRevision(enRevision);
    setModalMode('resolver_informe');
    setShowModal(true);
  };
  const openEditarInforme = (inf: InformeConDatos) => {
    setSelectedInforme(inf);
    setEditInformeForm({ titulo: inf.titulo, descripcion: inf.descripcion, equipo_1_id: inf.equipo_1_id || '', equipo_2_id: inf.equipo_2_id || '' });
    setModalMode('editar_informe'); setShowModal(true);
  };

  // ========== Computed ==========

  const sancionesFiltradas = filtroEstado === 'todas' ? sanciones : sanciones.filter(s => s.estado === filtroEstado);
  const contadorDescargos = sanciones.filter(s => s.estado === 'DESCARGO_PRESENTADO').length;

  const nombrePersona = (s: SancionConDatos) =>
    s.jugador ? `${s.jugador.apellido}, ${s.jugador.nombre}${s.jugador.numero_camiseta ? ` (#${s.jugador.numero_camiseta})` : ''}` :
    s.entrenador ? `${s.entrenador.apellido}, ${s.entrenador.nombre} (DT)` :
    s.tipo === 'DEDUCCION_PUNTOS' ? '—' : 'Desconocido';

  // Filter players by search text
  const jugadoresFiltrados = busquedaJugador
    ? jugadoresClub.filter(j => `${j.apellido} ${j.nombre} ${j.numero_camiseta}`.toLowerCase().includes(busquedaJugador.toLowerCase()))
    : jugadoresClub;

  const nombreClub = (id: string | undefined) => {
    if (!id) return '';
    const c = clubes.find(cl => cl.id === id);
    return c?.nombre_corto || c?.nombre || '';
  };

  // ========== Render ==========

  if (loading) return <div className="text-gray-400 text-center py-8">Cargando...</div>;

  if (tablaMissing) {
    return (
      <div className="bg-yellow-900/30 border border-yellow-600/50 rounded-lg p-4">
        <p className="text-yellow-400 font-medium mb-2">Las tablas de sanciones e informes aún no existen en la base de datos.</p>
        <p className="text-gray-300 text-sm">
          Ejecutá la migración <code className="bg-gray-700 px-1 rounded text-xs">supabase/migrations/20260218_sanciones_y_maps.sql</code> en el editor SQL de Supabase.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Section toggle */}
      <div className="mb-3 sm:mb-4 flex gap-2">
        <button onClick={() => setSeccion('sanciones')}
          className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium ${seccion === 'sanciones' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
          Sanciones
        </button>
        <button onClick={() => setSeccion('informes')}
          className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium ${seccion === 'informes' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
          Informes Arbitrales{informes.length > 0 ? ` (${informes.length})` : ''}
        </button>
      </div>

      {/* ==================== SANCIONES SECTION ==================== */}
      {seccion === 'sanciones' && (
        <>
          <div className="mb-3 sm:mb-4 flex flex-wrap gap-2 sm:gap-3 items-center justify-between">
            <div className="flex flex-wrap gap-2 items-center">
              <button onClick={() => openCrearSancion()} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">+ Sanción</button>
            </div>
            <div className="flex gap-1 flex-wrap">
              {['todas', 'PENDIENTE_REVISION', 'NOTIFICADA', 'DESCARGO_PRESENTADO', 'RESUELTA', 'CUMPLIDA', 'ANULADA'].map(e => (
                <button key={e} onClick={() => setFiltroEstado(e)}
                  className={`px-2 py-1 rounded text-xs font-medium ${filtroEstado === e ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300'}`}>
                  {e === 'todas' ? 'Todas' : ESTADO_LABELS[e as EstadoSancion]}
                  {e === 'DESCARGO_PRESENTADO' && contadorDescargos > 0 && <span className="ml-1 bg-red-500 text-white rounded-full px-1.5 text-xs">{contadorDescargos}</span>}
                </button>
              ))}
            </div>
          </div>

          {sancionesFiltradas.length === 0 ? (
            <div className="text-gray-400 text-center py-8">No hay sanciones{filtroEstado !== 'todas' ? ' con este filtro' : ''}</div>
          ) : (
            <div className="space-y-2 sm:space-y-3">
              {sancionesFiltradas.map(s => (
                <div key={s.id} className="bg-[var(--color-header)] rounded-lg p-3 sm:p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${ESTADO_COLORS[s.estado]}`}>{ESTADO_LABELS[s.estado]}</span>
                        {s.origen === 'AUTOMATICA' && <span className="px-2 py-0.5 rounded text-xs bg-purple-600 text-white">Auto</span>}
                        {s.tipo === 'DEDUCCION_PUNTOS'
                          ? <span className="text-gray-400 text-xs">−{s.puntos_sancion} pts</span>
                          : <span className="text-gray-400 text-xs">{s.partidos_cumplidos}/{s.partidos_sancion} fechas</span>}
                      </div>
                      <p className="text-white font-medium text-sm sm:text-base truncate">{nombrePersona(s)}</p>
                      <p className="text-gray-400 text-xs truncate">
                        {s.equipo?.nombre_corto || s.equipo?.nombre}
                        {s.categoria && ` - ${s.categoria.nombre}`}
                        {s.partido && ` | ${s.partido.equipo_local?.nombre_corto} vs ${s.partido.equipo_visitante?.nombre_corto} (${s.partido.fecha})`}
                      </p>
                      <p className="text-gray-300 text-xs mt-1 truncate">{s.motivo}</p>
                    </div>
                    <div className="flex flex-col gap-1 flex-shrink-0">
                      <button onClick={() => openDetalle(s)} className="px-2 py-1 bg-gray-600 text-white rounded text-xs cursor-pointer">Ver</button>
                      {s.estado !== 'CUMPLIDA' && s.estado !== 'ANULADA' && (
                        <button onClick={() => openEditarSancion(s)} className="px-2 py-1 bg-gray-500 text-white rounded text-xs cursor-pointer">Editar</button>
                      )}
                      {(s.estado === 'PENDIENTE_REVISION' || s.estado === 'RESUELTA') && (
                        <button onClick={() => openNotificar(s)} className="px-2 py-1 bg-blue-600 text-white rounded text-xs cursor-pointer">Notificar</button>
                      )}
                      {(s.estado === 'DESCARGO_PRESENTADO' || s.estado === 'NOTIFICADA') && (
                        <button onClick={() => openResolver(s)} className="px-2 py-1 bg-green-600 text-white rounded text-xs cursor-pointer">Resolver</button>
                      )}
                      {s.estado === 'RESUELTA' && (
                        <>
                          <button onClick={() => openEditFechas(s)} className="px-2 py-1 bg-yellow-600 text-white rounded text-xs cursor-pointer">Fechas</button>
                          <button onClick={() => handleMarcarCumplida(s)} className="px-2 py-1 bg-green-700 text-white rounded text-xs cursor-pointer">Cumplir</button>
                        </>
                      )}
                      {s.estado !== 'CUMPLIDA' && s.estado !== 'ANULADA' && (
                        <button onClick={() => handleAnular(s)} className="px-2 py-1 bg-red-700 text-white rounded text-xs cursor-pointer">Anular</button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ==================== INFORMES SECTION ==================== */}
      {seccion === 'informes' && (
        <>
          <div className="mb-3 sm:mb-4 flex gap-2 items-center">
            <button onClick={openCrearInforme} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">+ Armar Informe</button>
            <button onClick={() => setShowConfig(!showConfig)} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-base cursor-pointer">Config</button>
          </div>

          {showConfig && (
            <div className="bg-gray-800 rounded-lg p-4 mb-4">
              <h3 className="text-white font-medium mb-3">Configuración de Informes</h3>
              <div className="flex items-center gap-3">
                <label className="text-gray-300 text-sm">Plazo descargo (días):</label>
                <input type="number" min={1} max={30} value={plazoDescargoDias} onChange={e => setPlazoDescargoDias(Number(e.target.value))}
                  className="w-20 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm" />
                <button onClick={saveConfig} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-sm cursor-pointer">Guardar</button>
              </div>
            </div>
          )}

          {informes.length === 0 ? (
            <div className="text-gray-400 text-center py-8">No hay informes arbitrales</div>
          ) : (
            <div className="space-y-2 sm:space-y-3">
              {informes.map(inf => (
                <div key={inf.id} className="bg-[var(--color-header)] rounded-lg p-3 sm:p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${INFORME_ESTADO_COLORS[inf.estado]}`}>
                          {INFORME_ESTADO_LABELS[inf.estado]}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-xs text-white ${inf.origen === 'PLANILLA' ? 'bg-purple-600' : 'bg-cyan-600'}`}>
                          {inf.origen === 'PLANILLA' ? 'Planilla' : 'Manual'}
                        </span>
                        {(inf.descargo_equipo_1 || inf.descargo_equipo_2) && (
                          <span className="px-2 py-0.5 rounded text-xs bg-orange-600 text-white">Descargo recibido</span>
                        )}
                      </div>
                      <p className="text-white font-medium text-sm sm:text-base truncate">{inf.titulo}</p>
                      <p className="text-gray-400 text-xs truncate">
                        {inf.equipo_1?.nombre_corto || inf.equipo_1?.nombre || ''}{inf.equipo_2 ? ` / ${inf.equipo_2.nombre_corto || inf.equipo_2.nombre}` : ''}
                        {inf.partido && ` | ${inf.partido.equipo_local?.nombre_corto} vs ${inf.partido.equipo_visitante?.nombre_corto} (${inf.partido.fecha})`}
                      </p>
                      {inf.arbitro_nombre && <p className="text-gray-500 text-xs truncate">Juez: {inf.arbitro_nombre}</p>}
                      <p className="text-gray-300 text-xs mt-1 truncate">{inf.descripcion.substring(0, 120)}{inf.descripcion.length > 120 ? '...' : ''}</p>
                      {inf.plazo_descargo && inf.estado === 'NOTIFICADO' && (
                        <p className="text-yellow-400 text-xs mt-1">Plazo descargo: {inf.plazo_descargo}</p>
                      )}
                    </div>
                    <div className="flex flex-col gap-1 flex-shrink-0">
                      <button onClick={() => openDetalleInforme(inf)} className="px-2 py-1 bg-gray-600 text-white rounded text-xs cursor-pointer">Ver</button>
                      {(inf.estado === 'BORRADOR' || inf.estado === 'NOTIFICADO') && (
                        <button onClick={() => openEditarInforme(inf)} className="px-2 py-1 bg-gray-500 text-white rounded text-xs cursor-pointer">Editar</button>
                      )}
                      {inf.estado === 'BORRADOR' && (
                        <button onClick={() => openNotificarInforme(inf)} className="px-2 py-1 bg-blue-600 text-white rounded text-xs cursor-pointer">Notificar</button>
                      )}
                      {inf.estado === 'NOTIFICADO' && (
                        <button onClick={() => openResolverInforme(inf)} className="px-2 py-1 bg-green-600 text-white rounded text-xs cursor-pointer">Resolver</button>
                      )}
                      {inf.estado === 'RESUELTO' && (
                        <button onClick={() => openCrearSancion(inf)} className="px-2 py-1 bg-red-600 text-white rounded text-xs cursor-pointer">Sancionar</button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ==================== MODALS ==================== */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full max-h-[90vh] overflow-auto">

            {/* === CREAR SANCION === */}
            {modalMode === 'crear' && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Nueva Sanción</h2>
                <div className="space-y-3">
                  {/* Tipo de sanción */}
                  <div className="flex gap-3">
                    <label className="flex items-center gap-2 text-gray-300 text-sm cursor-pointer">
                      <input type="radio" checked={crearForm.tipo === 'SUSPENSION'} onChange={() => setCrearForm({...crearForm, tipo: 'SUSPENSION', equipo_id: '', jugador_id: '', entrenador_id: ''})} /> Suspensión
                    </label>
                    <label className="flex items-center gap-2 text-gray-300 text-sm cursor-pointer">
                      <input type="radio" checked={crearForm.tipo === 'DEDUCCION_PUNTOS'} onChange={() => setCrearForm({...crearForm, tipo: 'DEDUCCION_PUNTOS', equipo_id: '', jugador_id: '', entrenador_id: ''})} /> Deducción de puntos
                    </label>
                  </div>

                  {/* DEDUCCION_PUNTOS: torneo first, then equipo from that torneo */}
                  {crearForm.tipo === 'DEDUCCION_PUNTOS' && (
                    <div>
                      <label className="block text-gray-300 text-sm mb-1">Torneo *</label>
                      <select value={crearForm.torneo_id} onChange={e => {
                        const tid = e.target.value;
                        setCrearForm({...crearForm, torneo_id: tid, equipo_id: ''});
                        loadEquiposTorneo(tid);
                      }} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                        <option value="">Seleccionar torneo...</option>
                        {torneos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Club *</label>
                    <select value={crearForm.equipo_id} onChange={e => {
                      setCrearForm({...crearForm, equipo_id: e.target.value, jugador_id: '', entrenador_id: ''});
                      if (e.target.value && crearForm.tipo === 'SUSPENSION') loadPersonasClub(e.target.value, crearForm.categoria_id || undefined);
                    }} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                      disabled={crearForm.tipo === 'DEDUCCION_PUNTOS' && !crearForm.torneo_id}>
                      <option value="">{crearForm.tipo === 'DEDUCCION_PUNTOS' && !crearForm.torneo_id ? 'Seleccioná un torneo primero' : 'Seleccionar...'}</option>
                      {crearForm.tipo === 'DEDUCCION_PUNTOS'
                        ? equiposTorneo.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)
                        : parentClubes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)
                      }
                    </select>
                  </div>
                  {crearForm.tipo === 'SUSPENSION' && (
                    <div>
                      <label className="block text-gray-300 text-sm mb-1">Categoría</label>
                      <select value={crearForm.categoria_id} onChange={e => {
                        const catId = e.target.value;
                        setCrearForm({...crearForm, categoria_id: catId, jugador_id: '', entrenador_id: ''});
                        if (crearForm.equipo_id) loadPersonasClub(crearForm.equipo_id, catId || undefined);
                      }} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                        <option value="">Todas</option>
                        {categorias.filter(c => c.activa).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                      </select>
                    </div>
                  )}

                  {/* Persona selector — only for suspensions */}
                  {crearForm.tipo === 'SUSPENSION' && (<>
                    <div className="flex gap-3">
                      <label className="flex items-center gap-2 text-gray-300 text-sm cursor-pointer">
                        <input type="radio" checked={crearForm.tipo_persona === 'jugador'} onChange={() => setCrearForm({...crearForm, tipo_persona: 'jugador', entrenador_id: ''})} /> Jugador
                      </label>
                      <label className="flex items-center gap-2 text-gray-300 text-sm cursor-pointer">
                        <input type="radio" checked={crearForm.tipo_persona === 'entrenador'} onChange={() => setCrearForm({...crearForm, tipo_persona: 'entrenador', jugador_id: ''})} /> Entrenador
                      </label>
                    </div>
                    {crearForm.tipo_persona === 'jugador' && (
                      <div>
                        <label className="block text-gray-300 text-sm mb-1">Jugador * {jugadoresClub.length > 0 && `(${jugadoresFiltrados.length}/${jugadoresClub.length})`}</label>
                        {jugadoresClub.length > 10 && (
                          <input type="text" placeholder="Buscar por nombre..." value={busquedaJugador} onChange={e => setBusquedaJugador(e.target.value)}
                            className="w-full p-2 mb-1 bg-gray-700 border border-gray-600 rounded text-white text-sm" />
                        )}
                        <select value={crearForm.jugador_id} onChange={e => setCrearForm({...crearForm, jugador_id: e.target.value})}
                          className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                          <option value="">Seleccionar...</option>
                          {jugadoresFiltrados.map(j => <option key={j.id} value={j.id}>{j.apellido}, {j.nombre} #{j.numero_camiseta}</option>)}
                        </select>
                      </div>
                    )}
                    {crearForm.tipo_persona === 'entrenador' && (
                      <div>
                        <label className="block text-gray-300 text-sm mb-1">Entrenador *</label>
                        <select value={crearForm.entrenador_id} onChange={e => setCrearForm({...crearForm, entrenador_id: e.target.value})}
                          className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                          <option value="">Seleccionar...</option>
                          {entrenadoresClub.map(ent => <option key={ent.id} value={ent.id}>{ent.apellido}, {ent.nombre}</option>)}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-gray-300 text-sm mb-1">Fechas de suspensión</label>
                      <input type="number" min={0} max={99} value={crearForm.partidos_sancion} onChange={e => setCrearForm({...crearForm, partidos_sancion: Number(e.target.value)})}
                        className="w-24 p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                    </div>
                  </>)}

                  {/* Puntos a deducir — only for DEDUCCION_PUNTOS */}
                  {crearForm.tipo === 'DEDUCCION_PUNTOS' && (
                    <div>
                      <label className="block text-gray-300 text-sm mb-1">Puntos a deducir *</label>
                      <input type="number" min={1} max={99} value={crearForm.puntos_sancion} onChange={e => setCrearForm({...crearForm, puntos_sancion: Number(e.target.value)})}
                        className="w-24 p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                      <p className="text-gray-500 text-xs mt-1">Se descontarán de los puntos de tabla del equipo al notificar la sanción.</p>
                    </div>
                  )}

                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Motivo *</label>
                    <textarea value={crearForm.motivo} onChange={e => setCrearForm({...crearForm, motivo: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={3} maxLength={500} />
                  </div>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleCrear} className="flex-1 py-2 bg-red-600 text-white rounded-lg font-medium cursor-pointer">Crear Sanción</button>
                </div>
              </>
            )}

            {/* === NOTIFICAR SANCION === */}
            {modalMode === 'notificar' && selectedSancion && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Notificar al Club</h2>
                <div className="bg-gray-800 rounded-lg p-3 mb-4">
                  <p className="text-white font-medium">{nombrePersona(selectedSancion)}</p>
                  <p className="text-gray-400 text-sm">{selectedSancion.equipo?.nombre} - {selectedSancion.motivo}</p>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Fechas de suspensión</label>
                    <input type="number" min={1} max={99} value={notifyForm.partidos} onChange={e => setNotifyForm({...notifyForm, partidos: Number(e.target.value)})}
                      className="w-24 p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Texto de imputación *</label>
                    <textarea value={notifyForm.texto} onChange={e => setNotifyForm({...notifyForm, texto: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={4} maxLength={1000}
                      placeholder="Describa la imputación que se notifica al club..." />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Plazo para descargo</label>
                    <input type="date" value={notifyForm.plazo} onChange={e => setNotifyForm({...notifyForm, plazo: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                  </div>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleNotificar} className="flex-1 py-2 bg-blue-600 text-white rounded-lg font-medium cursor-pointer">Notificar</button>
                </div>
              </>
            )}

            {/* === RESOLVER SANCION === */}
            {modalMode === 'resolver' && selectedSancion && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Resolver Sanción</h2>
                <div className="bg-gray-800 rounded-lg p-3 mb-4">
                  <p className="text-white font-medium">{nombrePersona(selectedSancion)}</p>
                  <p className="text-gray-400 text-sm">{selectedSancion.motivo}</p>
                  {selectedSancion.descargo && (
                    <div className="mt-2 p-2 bg-gray-700 rounded">
                      <p className="text-gray-300 text-xs font-medium mb-1">Descargo del club:</p>
                      <p className="text-gray-200 text-sm">{selectedSancion.descargo}</p>
                    </div>
                  )}
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Fechas de suspensión</label>
                    <input type="number" min={0} max={99} value={resolveForm.partidos} onChange={e => setResolveForm({...resolveForm, partidos: Number(e.target.value)})}
                      className="w-24 p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Resolución *</label>
                    <textarea value={resolveForm.resolucion} onChange={e => setResolveForm({...resolveForm, resolucion: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={4} maxLength={1000} placeholder="Describa la resolución..." />
                  </div>
                  <label className="flex items-center gap-2 text-gray-300 text-sm cursor-pointer">
                    <input type="checkbox" checked={resolveForm.anular} onChange={e => setResolveForm({...resolveForm, anular: e.target.checked})} />
                    Absolver / Anular sanción
                  </label>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleResolver} className={`flex-1 py-2 ${resolveForm.anular ? 'bg-gray-500' : 'bg-green-600'} text-white rounded-lg font-medium cursor-pointer`}>
                    {resolveForm.anular ? 'Anular' : 'Confirmar'}
                  </button>
                </div>
              </>
            )}

            {/* === EDITAR FECHAS === */}
            {modalMode === 'editar_fechas' && selectedSancion && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Editar Fechas de Suspensión</h2>
                <div className="bg-gray-800 rounded-lg p-3 mb-4">
                  <p className="text-white font-medium">{nombrePersona(selectedSancion)}</p>
                  <p className="text-gray-400 text-sm">Cumplidas: {selectedSancion.partidos_cumplidos} / Actual: {selectedSancion.partidos_sancion}</p>
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Nuevas fechas de suspensión</label>
                  <input type="number" min={selectedSancion.partidos_cumplidos} max={99} value={editFechas} onChange={e => setEditFechas(Number(e.target.value))}
                    className="w-24 p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                  <p className="text-gray-500 text-xs mt-1">Mínimo: {selectedSancion.partidos_cumplidos} (ya cumplidos)</p>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleEditFechas} className="flex-1 py-2 bg-yellow-600 text-white rounded-lg font-medium cursor-pointer">Actualizar</button>
                </div>
              </>
            )}

            {/* === DETALLE SANCION === */}
            {modalMode === 'detalle' && selectedSancion && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Detalle de Sanción</h2>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-gray-400">Estado:</span><span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${ESTADO_COLORS[selectedSancion.estado]}`}>{ESTADO_LABELS[selectedSancion.estado]}</span></div>
                  {selectedSancion.tipo !== 'DEDUCCION_PUNTOS' && (
                    <div className="flex justify-between"><span className="text-gray-400">Persona:</span><span className="text-white">{nombrePersona(selectedSancion)}</span></div>
                  )}
                  <div className="flex justify-between"><span className="text-gray-400">Club:</span><span className="text-white">{selectedSancion.equipo?.nombre || '—'}</span></div>
                  {selectedSancion.categoria && <div className="flex justify-between"><span className="text-gray-400">Categoría:</span><span className="text-white">{selectedSancion.categoria.nombre}</span></div>}
                  <div className="flex justify-between"><span className="text-gray-400">Origen:</span><span className="text-white">{selectedSancion.origen === 'AUTOMATICA' ? 'Automática (descalificante)' : 'Manual'}</span></div>
                  {selectedSancion.tipo === 'DEDUCCION_PUNTOS'
                    ? <div className="flex justify-between"><span className="text-gray-400">Puntos deducidos:</span><span className="text-white">{selectedSancion.puntos_sancion}</span></div>
                    : <div className="flex justify-between"><span className="text-gray-400">Fechas:</span><span className="text-white">{selectedSancion.partidos_cumplidos} / {selectedSancion.partidos_sancion}</span></div>}
                  <div><span className="text-gray-400">Motivo:</span><p className="text-white mt-1">{selectedSancion.motivo}</p></div>
                  {selectedSancion.notificacion_texto && <div><span className="text-gray-400">Notificación:</span><p className="text-white mt-1">{selectedSancion.notificacion_texto}</p></div>}
                  {selectedSancion.descargo && <div><span className="text-gray-400">Descargo:</span><p className="text-white mt-1">{selectedSancion.descargo}</p></div>}
                  {selectedSancion.resolucion && <div><span className="text-gray-400">Resolución:</span><p className="text-white mt-1">{selectedSancion.resolucion}</p></div>}
                  {selectedSancion.partido && (
                    <div className="flex justify-between"><span className="text-gray-400">Partido:</span><span className="text-white">{selectedSancion.partido.equipo_local?.nombre_corto} vs {selectedSancion.partido.equipo_visitante?.nombre_corto} ({selectedSancion.partido.fecha})</span></div>
                  )}
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cerrar</button>
                </div>
              </>
            )}

            {/* === EDITAR SANCION === */}
            {modalMode === 'editar_sancion' && selectedSancion && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Editar Sanción</h2>
                <div className="space-y-3">
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Motivo *</label>
                    <textarea value={editSancionForm.motivo} onChange={e => setEditSancionForm({...editSancionForm, motivo: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={3} maxLength={500} />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Fechas de suspensión</label>
                    <input type="number" min={0} max={99} value={editSancionForm.partidos_sancion} onChange={e => setEditSancionForm({...editSancionForm, partidos_sancion: Number(e.target.value)})}
                      className="w-24 p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Texto de notificación</label>
                    <textarea value={editSancionForm.notificacion_texto} onChange={e => setEditSancionForm({...editSancionForm, notificacion_texto: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={3} maxLength={1000}
                      placeholder="Texto de la imputación..." />
                  </div>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleEditarSancion} className="flex-1 py-2 bg-blue-600 text-white rounded-lg font-medium cursor-pointer">Guardar</button>
                </div>
              </>
            )}

            {/* === CREAR INFORME === */}
            {modalMode === 'crear_informe' && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Armar Informe</h2>
                <div className="space-y-3">
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Título *</label>
                    <input type="text" value={informeForm.titulo} onChange={e => setInformeForm({...informeForm, titulo: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={200}
                      placeholder="Ej: Incidentes en partido River vs Boca" />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Descripción *</label>
                    <textarea value={informeForm.descripcion} onChange={e => setInformeForm({...informeForm, descripcion: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={5} maxLength={2000}
                      placeholder="Detalle del informe..." />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Club 1 *</label>
                    <select value={informeForm.equipo_1_id} onChange={e => setInformeForm({...informeForm, equipo_1_id: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                      <option value="">Seleccionar...</option>
                      {parentClubes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Club 2 (opcional)</label>
                    <select value={informeForm.equipo_2_id} onChange={e => setInformeForm({...informeForm, equipo_2_id: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                      <option value="">Ninguno</option>
                      {parentClubes.filter(c => c.id !== informeForm.equipo_1_id).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                  </div>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleCrearInforme} className="flex-1 py-2 bg-yellow-600 text-white rounded-lg font-medium cursor-pointer">Crear Informe</button>
                </div>
              </>
            )}

            {/* === DETALLE INFORME === */}
            {modalMode === 'detalle_informe' && selectedInforme && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Detalle de Informe</h2>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-gray-400">Estado:</span><span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${INFORME_ESTADO_COLORS[selectedInforme.estado]}`}>{INFORME_ESTADO_LABELS[selectedInforme.estado]}</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Origen:</span><span className="text-white">{selectedInforme.origen === 'PLANILLA' ? 'Planilla' : 'Manual'}</span></div>
                  {selectedInforme.arbitro_nombre && <div className="flex justify-between"><span className="text-gray-400">Juez:</span><span className="text-white">{selectedInforme.arbitro_nombre}</span></div>}
                  <div><span className="text-gray-400">Título:</span><p className="text-white font-medium mt-1">{selectedInforme.titulo}</p></div>
                  <div><span className="text-gray-400">Descripción:</span><p className="text-white mt-1 whitespace-pre-wrap">{selectedInforme.descripcion}</p></div>
                  {selectedInforme.equipo_1 && <div className="flex justify-between"><span className="text-gray-400">Club 1:</span><span className="text-white">{nombreClub(selectedInforme.equipo_1_id)}</span></div>}
                  {selectedInforme.equipo_2 && <div className="flex justify-between"><span className="text-gray-400">Club 2:</span><span className="text-white">{nombreClub(selectedInforme.equipo_2_id)}</span></div>}
                  {selectedInforme.partido && (
                    <div className="flex justify-between"><span className="text-gray-400">Partido:</span><span className="text-white">{selectedInforme.partido.equipo_local?.nombre_corto} vs {selectedInforme.partido.equipo_visitante?.nombre_corto} ({selectedInforme.partido.fecha})</span></div>
                  )}
                  {selectedInforme.plazo_descargo && <div className="flex justify-between"><span className="text-gray-400">Plazo descargo:</span><span className="text-white">{selectedInforme.plazo_descargo}</span></div>}

                  {selectedInforme.descargo_equipo_1 && (
                    <div className="p-3 bg-orange-900/30 border border-orange-700 rounded">
                      <p className="text-orange-300 text-xs font-medium">Descargo {nombreClub(selectedInforme.equipo_1_id)}:</p>
                      <p className="text-white mt-1">{selectedInforme.descargo_equipo_1}</p>
                    </div>
                  )}
                  {selectedInforme.descargo_equipo_2 && (
                    <div className="p-3 bg-orange-900/30 border border-orange-700 rounded">
                      <p className="text-orange-300 text-xs font-medium">Descargo {nombreClub(selectedInforme.equipo_2_id)}:</p>
                      <p className="text-white mt-1">{selectedInforme.descargo_equipo_2}</p>
                    </div>
                  )}
                  {selectedInforme.resolucion && (
                    <div className="p-3 bg-green-900/30 border border-green-700 rounded">
                      <p className="text-green-300 text-xs font-medium">Resolución:</p>
                      <p className="text-white mt-1">{selectedInforme.resolucion}</p>
                    </div>
                  )}
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cerrar</button>
                  {selectedInforme.estado === 'RESUELTO' && (
                    <button onClick={() => { setShowModal(false); setTimeout(() => openCrearSancion(selectedInforme), 100); }} className="flex-1 py-2 bg-red-600 text-white rounded-lg font-medium cursor-pointer">Crear Sanción</button>
                  )}
                </div>
              </>
            )}

            {/* === NOTIFICAR INFORME === */}
            {modalMode === 'notificar_informe' && selectedInforme && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Notificar Informe a Clubes</h2>
                <div className="bg-gray-800 rounded-lg p-3 mb-4">
                  <p className="text-white font-medium">{selectedInforme.titulo}</p>
                  <p className="text-gray-400 text-sm mt-1">
                    {nombreClub(selectedInforme.equipo_1_id)}{selectedInforme.equipo_2_id ? ` / ${nombreClub(selectedInforme.equipo_2_id)}` : ''}
                  </p>
                </div>
                <p className="text-gray-300 text-sm mb-4">
                  Se notificará a los clubes involucrados. Tendrán <strong className="text-white">{plazoDescargoDias} días</strong> para presentar descargo.
                </p>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleNotificarInforme} className="flex-1 py-2 bg-blue-600 text-white rounded-lg font-medium cursor-pointer">Notificar</button>
                </div>
              </>
            )}

            {/* === EDITAR INFORME === */}
            {modalMode === 'editar_informe' && selectedInforme && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Editar Informe</h2>
                <div className="space-y-3">
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Título *</label>
                    <input type="text" value={editInformeForm.titulo} onChange={e => setEditInformeForm({...editInformeForm, titulo: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={200} />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Descripción *</label>
                    <textarea value={editInformeForm.descripcion} onChange={e => setEditInformeForm({...editInformeForm, descripcion: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={5} maxLength={2000} />
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Club 1</label>
                    <select value={editInformeForm.equipo_1_id} onChange={e => setEditInformeForm({...editInformeForm, equipo_1_id: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                      <option value="">Seleccionar...</option>
                      {parentClubes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Club 2 (opcional)</label>
                    <select value={editInformeForm.equipo_2_id} onChange={e => setEditInformeForm({...editInformeForm, equipo_2_id: e.target.value})}
                      className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                      <option value="">Ninguno</option>
                      {parentClubes.filter(c => c.id !== editInformeForm.equipo_1_id).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                  </div>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleEditarInforme} className="flex-1 py-2 bg-blue-600 text-white rounded-lg font-medium cursor-pointer">Guardar</button>
                </div>
              </>
            )}

            {/* === RESOLVER INFORME === */}
            {modalMode === 'resolver_informe' && selectedInforme && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Resolver Informe</h2>
                <div className="bg-gray-800 rounded-lg p-3 mb-4">
                  <p className="text-white font-medium">{selectedInforme.titulo}</p>
                  {selectedInforme.descargo_equipo_1 && (
                    <div className="mt-2 p-2 bg-gray-700 rounded">
                      <p className="text-orange-300 text-xs font-medium">Descargo {nombreClub(selectedInforme.equipo_1_id)}:</p>
                      <p className="text-gray-200 text-sm">{selectedInforme.descargo_equipo_1}</p>
                    </div>
                  )}
                  {selectedInforme.descargo_equipo_2 && (
                    <div className="mt-2 p-2 bg-gray-700 rounded">
                      <p className="text-orange-300 text-xs font-medium">Descargo {nombreClub(selectedInforme.equipo_2_id)}:</p>
                      <p className="text-gray-200 text-sm">{selectedInforme.descargo_equipo_2}</p>
                    </div>
                  )}
                </div>
                {informePartidoEnRevision && (
                  <div className="bg-yellow-900/30 border border-yellow-600/50 rounded-lg p-3 mb-4">
                    <p className="text-yellow-300 text-sm font-medium mb-1">⚖️ Partido jugado bajo protesta</p>
                    <p className="text-gray-300 text-xs mb-3">
                      Resultado actual: <span className="text-white font-medium">{selectedInforme.partido?.equipo_local?.nombre_corto} {selectedInforme.partido?.sets_local ?? resultadoModificado.local} - {selectedInforme.partido?.sets_visitante ?? resultadoModificado.visitante} {selectedInforme.partido?.equipo_visitante?.nombre_corto}</span>
                    </p>
                    <div className="flex gap-2 mb-2">
                      <button
                        onClick={() => setResultadoAccion('confirmar')}
                        className={`flex-1 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${resultadoAccion === 'confirmar' ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
                        ✓ Confirmar resultado
                      </button>
                      <button
                        onClick={() => setResultadoAccion('modificar')}
                        className={`flex-1 py-2 rounded text-sm font-medium cursor-pointer transition-colors ${resultadoAccion === 'modificar' ? 'bg-orange-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
                        ✏️ Modificar resultado
                      </button>
                    </div>
                    {resultadoAccion === 'modificar' && (
                      <div className="flex items-center gap-2 mt-2">
                        <input type="number" min={0} value={resultadoModificado.local}
                          onChange={e => setResultadoModificado(p => ({ ...p, local: parseInt(e.target.value) || 0 }))}
                          className="w-16 p-1.5 bg-gray-700 border border-gray-600 rounded text-white text-center" />
                        <span className="text-gray-400 font-bold">-</span>
                        <input type="number" min={0} value={resultadoModificado.visitante}
                          onChange={e => setResultadoModificado(p => ({ ...p, visitante: parseInt(e.target.value) || 0 }))}
                          className="w-16 p-1.5 bg-gray-700 border border-gray-600 rounded text-white text-center" />
                        {resultadoModificado.local > 0 && resultadoModificado.visitante === 0 && (
                          <span className="text-xs text-orange-300 ml-1">→ WO visitante</span>
                        )}
                        {resultadoModificado.visitante > 0 && resultadoModificado.local === 0 && (
                          <span className="text-xs text-orange-300 ml-1">→ WO local</span>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Resolución *</label>
                  <textarea value={informeResolucion} onChange={e => setInformeResolucion(e.target.value)}
                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" rows={4} maxLength={2000}
                    placeholder="Describa la resolución del informe..." />
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleResolverInforme} className="flex-1 py-2 bg-green-600 text-white rounded-lg font-medium cursor-pointer">Resolver</button>
                </div>
              </>
            )}

          </div>
        </div>
      )}
    </>
  );
}
