import { logger } from '../../utils/logger';
import { useState, useEffect } from 'react';
import { sanitizeText } from '../../utils/sanitize';
import { useNavigate } from 'react-router-dom';
import { restDirect } from '../../services/supabase';

import { regenerarClavePlanilla, marcarNoPresentado } from '../../services/partido.service';
import { getTorneo, type TorneoConfig } from '../../services/torneo.service';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import type { AdminTabProps, ClubLocal, PartidoLocal, Torneo } from './types';

// Helper to copy PIN to clipboard
const copiarPIN = (pin: string, showSuccess: (msg: string) => void) => {
  navigator.clipboard.writeText(pin);
  showSuccess(`PIN ${pin} copiado`);
};

// PIN display component with copy and regenerate
const PINDisplay = ({ partido, onRegenerate, showSuccess }: {
  partido: PartidoLocal;
  onRegenerate: (id: string) => void;
  showSuccess: (msg: string) => void;
}) => {
  const [showMenu, setShowMenu] = useState(false);

  if (!partido.clave_planilla || (partido.estado !== 'PROGRAMADO' && partido.estado !== 'EN_CURSO')) {
    return null;
  }

  return (
    <div className="relative">
      <button
        onClick={() => setShowMenu(!showMenu)}
        className="px-2 py-0.5 bg-amber-600/20 border border-amber-500/50 text-amber-400 rounded text-xs font-mono hover:bg-amber-600/30 cursor-pointer"
        title="PIN para planillar"
      >
        🔑 {partido.clave_planilla}
      </button>
      {showMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
          <div className="absolute right-0 top-full mt-1 bg-gray-700 rounded-lg shadow-xl z-50 overflow-hidden min-w-[140px]">
            <button
              onClick={() => {
                copiarPIN(partido.clave_planilla!, showSuccess);
                setShowMenu(false);
              }}
              className="w-full px-3 py-2 text-left text-sm text-white hover:bg-gray-600 flex items-center gap-2"
            >
              📋 Copiar PIN
            </button>
            <button
              onClick={() => {
                onRegenerate(partido.id);
                setShowMenu(false);
              }}
              className="w-full px-3 py-2 text-left text-sm text-amber-400 hover:bg-gray-600 flex items-center gap-2"
            >
              🔄 Regenerar PIN
            </button>
          </div>
        </>
      )}
    </div>
  );
};

interface Props extends AdminTabProps {
  partidos: PartidoLocal[];
  setPartidos: React.Dispatch<React.SetStateAction<PartidoLocal[]>>;
  torneos: Torneo[];
  clubes: ClubLocal[];
}

export function PartidosTab({ user, orgSlug, partidos, setPartidos, torneos, clubes, loadData, showSuccess, showError, showWarning }: Props) {
  const navigate = useNavigate();
  const [filtroTorneo, setFiltroTorneo] = useState('');
  const [showPartidoModal, setShowPartidoModal] = useState(false);
  const [editingPartido, setEditingPartido] = useState<PartidoLocal | null>(null);
  const [partidoForm, setPartidoForm] = useState({ torneo_id: '', equipo_local_id: '', equipo_visitante_id: '', fecha: '', hora: '20:00', lugar: '', maps_url: '' });
  const [error, setError] = useState<string | null>(null);
  const [walkoverPartido, setWalkoverPartido] = useState<PartidoLocal | null>(null);
  // Per-torneo fetch: when a torneo is selected, load ALL its partidos directly
  // (the global partidos prop has a limit that can cut off large tournaments)
  const [partidosTorneo, setPartidosTorneo] = useState<PartidoLocal[] | null>(null);
  const [loadingPartidosTorneo, setLoadingPartidosTorneo] = useState(false);
  const guard = useGuardedAction();

  useEffect(() => {
    if (!filtroTorneo) {
      setPartidosTorneo(null);
      return;
    }
    setLoadingPartidosTorneo(true);
    restDirect<PartidoLocal[]>('partidos', {
      method: 'GET',
      select: '*, clave_planilla, equipo_local:equipos!equipo_local_id(nombre_corto), equipo_visitante:equipos!equipo_visitante_id(nombre_corto), torneo:torneos!inner(nombre, organizacion_id)',
      filters: { torneo_id: filtroTorneo },
      order: { column: 'jornada', ascending: true },
    }).then(({ data, error: fetchError }) => {
      if (fetchError) logger.error('Error fetching partidos for torneo:', fetchError);
      setPartidosTorneo(data || []);
      setLoadingPartidosTorneo(false);
    });
  }, [filtroTorneo]);

  // Use per-torneo data when a torneo filter is active (avoids the global 100-row limit)
  const partidosBase = filtroTorneo ? (partidosTorneo ?? partidos) : partidos;

  // Prioridad: EN_CURSO > PROGRAMADO/SUSPENDIDO > FINALIZADO
  const estadoPrioridad: Record<string, number> = { 'EN_CURSO': 0, 'PROGRAMADO': 1, 'SUSPENDIDO': 1, 'FINALIZADO': 2 };

  const partidosFiltrados = partidosBase
    .filter(p => !filtroTorneo || p.torneo_id === filtroTorneo)
    .sort((a, b) => {
      // Primero por estado
      const prioA = estadoPrioridad[a.estado] ?? 9;
      const prioB = estadoPrioridad[b.estado] ?? 9;
      if (prioA !== prioB) return prioA - prioB;
      // Luego por jornada si hay filtro de torneo
      if (filtroTorneo && a.jornada && b.jornada) {
        if (a.jornada !== b.jornada) return a.jornada - b.jornada;
      }
      return new Date(a.fecha + 'T00:00:00').getTime() - new Date(b.fecha + 'T00:00:00').getTime();
    });

  const partidosPorJornada = filtroTorneo
    ? partidosFiltrados.reduce((acc, p) => {
        const jornada = p.jornada || 0;
        if (!acc[jornada]) acc[jornada] = [];
        acc[jornada].push(p);
        return acc;
      }, {} as Record<number, PartidoLocal[]>)
    : null;

  const getEquipoLibre = (jornada: number): { id: string; nombre_corto: string } | null => {
    if (!partidosPorJornada || !filtroTorneo) return null;
    const equiposTorneo = new Map<string, string>();
    Object.values(partidosPorJornada).flat().forEach(p => {
      if (p.equipo_local_id) {
        equiposTorneo.set(p.equipo_local_id, p.equipo_local?.nombre_corto || `Equipo ${p.equipo_local_id.slice(0, 8)}`);
      }
      if (p.equipo_visitante_id) {
        equiposTorneo.set(p.equipo_visitante_id, p.equipo_visitante?.nombre_corto || `Equipo ${p.equipo_visitante_id.slice(0, 8)}`);
      }
    });
    if (equiposTorneo.size % 2 === 0) return null;
    const equiposEnJornada = new Set<string>();
    (partidosPorJornada[jornada] || []).forEach(p => {
      if (p.equipo_local_id) equiposEnJornada.add(p.equipo_local_id);
      if (p.equipo_visitante_id) equiposEnJornada.add(p.equipo_visitante_id);
    });
    for (const [id, nombre_corto] of equiposTorneo) {
      if (!equiposEnJornada.has(id)) return { id, nombre_corto };
    }
    return null;
  };

  const openCreatePartido = () => { setEditingPartido(null); setPartidoForm({ torneo_id: '', equipo_local_id: '', equipo_visitante_id: '', fecha: '', hora: '20:00', lugar: '', maps_url: '' }); setShowPartidoModal(true); };
  const openEditPartido = (p: PartidoLocal) => {
    setEditingPartido(p);
    setPartidoForm({
      torneo_id: p.torneo_id || '',
      equipo_local_id: p.equipo_local_id || '',
      equipo_visitante_id: p.equipo_visitante_id || '',
      fecha: p.fecha.split('T')[0],
      hora: p.hora,
      lugar: p.lugar || '',
      maps_url: p.maps_url || '',
    });
    setShowPartidoModal(true);
  };
  // Auto-fill lugar from local team's address
  const handleLocalTeamChange = (equipoLocalId: string) => {
    setPartidoForm(prev => {
      const updated = { ...prev, equipo_local_id: equipoLocalId };
      // Only auto-fill if lugar is empty (don't override user edits)
      if (!prev.lugar && equipoLocalId) {
        const club = clubes.find(c => c.id === equipoLocalId);
        if (club?.direccion) {
          updated.lugar = club.direccion;
          updated.maps_url = club.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(club.direccion)}`;
        }
      }
      return updated;
    });
  };
  const handleSavePartido = () => guard(async () => {
    if (!user?.organizacion_id) return; setError(null);

    // Validate match date against tournament fecha_inicio
    if (partidoForm.torneo_id && partidoForm.fecha) {
      const torneo = await getTorneo(partidoForm.torneo_id);
      if (torneo?.fecha_inicio) {
        const fechaPartido = new Date(partidoForm.fecha + 'T00:00:00');
        const fechaInicio = new Date(torneo.fecha_inicio + 'T00:00:00');
        if (fechaPartido < fechaInicio) {
          setError(`La fecha del partido no puede ser anterior al inicio del torneo (${new Date(torneo.fecha_inicio + 'T00:00:00').toLocaleDateString('es-AR')}).`);
          return;
        }
      }
      if (torneo?.fecha_fin) {
        const fechaPartido = new Date(partidoForm.fecha + 'T00:00:00');
        const fechaFin = new Date(torneo.fecha_fin + 'T00:00:00');
        if (fechaPartido > fechaFin) {
          // Warning only - fecha_fin is approximate
          showWarning(`La fecha del partido es posterior a la fecha estimada de fin del torneo (${new Date(torneo.fecha_fin + 'T00:00:00').toLocaleDateString('es-AR')}).`);
        }
      }
    }

    if (editingPartido) {
      const result = await restDirect('partidos', {
        method: 'PATCH',
        filters: { id: editingPartido.id },
        body: {
          torneo_id: partidoForm.torneo_id || null,
          equipo_local_id: partidoForm.equipo_local_id,
          equipo_visitante_id: partidoForm.equipo_visitante_id,
          fecha: partidoForm.fecha,
          hora: partidoForm.hora,
          lugar: partidoForm.lugar ? sanitizeText(partidoForm.lugar) : null,
          maps_url: partidoForm.maps_url || null,
        }
      });
      if (result.error) { logger.error('Error:', result.error); setError(result.error.message); return; }
    } else {
      const result = await restDirect('partidos', {
        method: 'POST',
        body: {
          torneo_id: partidoForm.torneo_id || null,
          equipo_local_id: partidoForm.equipo_local_id,
          equipo_visitante_id: partidoForm.equipo_visitante_id,
          fecha: partidoForm.fecha,
          hora: partidoForm.hora,
          lugar: partidoForm.lugar ? sanitizeText(partidoForm.lugar) : null,
          maps_url: partidoForm.maps_url || null,
          organizacion_id: user.organizacion_id,
          estado: 'PROGRAMADO',
          set_actual: 0,
          sets_local: 0,
          sets_visitante: 0
        }
      });
      if (result.error) { logger.error('Error:', result.error); setError(result.error.message); return; }
    }

    setShowPartidoModal(false); setEditingPartido(null); loadData();
  });
  const handleRegenerarPIN = (partidoId: string) => guard(async () => {
    if (!confirm('¿Regenerar el PIN de este partido? El PIN anterior dejará de funcionar.')) return;
    try {
      const nuevoPIN = await regenerarClavePlanilla(partidoId);
      if (nuevoPIN) {
        setPartidos(prev => prev.map(p =>
          p.id === partidoId ? { ...p, clave_planilla: nuevoPIN } : p
        ));
        showSuccess(`Nuevo PIN: ${nuevoPIN}`);
      } else {
        showError('Error al regenerar PIN');
      }
    } catch {
      showError('Error al regenerar PIN');
    }
  });

  const handleNoPresentado = (equipo: 'local' | 'visitante' | 'ambos') => guard(async () => {
    if (!walkoverPartido) return;
    try {
      // Leer config del torneo para obtener score_nopresentarse
      let scoreWalkover = 20;
      if (walkoverPartido.torneo_id) {
        const torneo = await getTorneo(walkoverPartido.torneo_id);
        const cfg = torneo?.config as Partial<TorneoConfig> | null;
        scoreWalkover = cfg?.score_nopresentarse_sets ?? 3;
      }
      await marcarNoPresentado(walkoverPartido.id, equipo, scoreWalkover);
      if (equipo === 'ambos') {
        showSuccess('Doble incomparecencia: ningún equipo se presentó (0-0)');
      } else {
        const nombreEquipo = equipo === 'local' ? walkoverPartido.equipo_local?.nombre_corto : walkoverPartido.equipo_visitante?.nombre_corto;
        showSuccess(`Walkover: ${nombreEquipo} no se presentó (${equipo === 'local' ? '0' : scoreWalkover}-${equipo === 'local' ? scoreWalkover : '0'})`);
      }
      setWalkoverPartido(null);
      loadData();
    } catch {
      showError('Error al marcar walkover');
    }
  });

  const handleDeletePartido = (p: PartidoLocal) => guard(async () => {
    const mensaje = p.estado === 'PROGRAMADO'
      ? '¿Eliminar este partido programado?'
      : p.estado === 'EN_CURSO'
      ? '¿Eliminar este partido en curso? Esta acción no se puede deshacer.'
      : '¿Eliminar este partido finalizado? Esta acción no se puede deshacer.';

    if (!confirm(mensaje)) return;

    logger.debug('🗑️ Intentando eliminar partido:', p.id);
    const result = await restDirect<any[]>('partidos', {
      method: 'DELETE',
      filters: { id: p.id }
    });
    logger.debug('🗑️ Resultado deletePartido:', result);
    if (result.error) {
      logger.error('❌ Error eliminando partido:', result.error);
      const msg = result.error.message || '';
      if (msg.includes('violates foreign key') || msg.includes('acciones')) {
        showError('No se puede eliminar: tiene acciones registradas. Primero elimine las acciones del partido.');
      } else {
        showError(`Error al eliminar partido: ${msg}`);
      }
    } else if (Array.isArray(result.data) && result.data.length === 0) {
      logger.error('❌ Partido no eliminado (RLS bloqueó la operación)');
      showError('No se pudo eliminar el partido. Permisos insuficientes.');
    } else {
      logger.debug('✅ Partido eliminado exitosamente');
      showSuccess('Partido eliminado');
    }
    loadData();
  });

  return (
    <>
      <div className="mb-4 flex flex-col sm:flex-row gap-2 sm:gap-4">
        <button onClick={openCreatePartido} className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium cursor-pointer text-sm sm:text-base">+ Partido</button>
        <select value={filtroTorneo} onChange={e => setFiltroTorneo(e.target.value)} className="p-2 bg-gray-700 border border-gray-600 rounded text-white flex-1 sm:flex-none sm:min-w-[200px]"><option value="">Todos</option>{torneos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select>
      </div>
      {/* Vista por jornadas cuando hay filtro de torneo */}
      {filtroTorneo && loadingPartidosTorneo && (
        <div className="text-center text-gray-400 py-8">Cargando partidos...</div>
      )}
      {filtroTorneo && !loadingPartidosTorneo && partidosPorJornada ? (
        <div className="space-y-4 sm:space-y-6">
          {Object.entries(partidosPorJornada)
            .sort(([a], [b]) => parseInt(a) - parseInt(b))
            .map(([jornada, partidosJornada]) => (
            <div key={jornada} className="bg-gray-800/50 rounded-xl p-3 sm:p-4">
              <h3 className="text-base sm:text-lg font-bold text-yellow-400 mb-3 border-b border-gray-700 pb-2">
                📅 {partidosJornada[0]?.fase_copa || `Fecha ${jornada || 'Sin asignar'}`}
                {partidosJornada[0]?.fecha && (
                  <span className="block sm:inline text-gray-400 text-xs sm:text-sm font-normal sm:ml-2 mt-1 sm:mt-0">
                    {new Date(partidosJornada[0].fecha + 'T00:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })}
                  </span>
                )}
              </h3>
              <div className="space-y-2">
                {partidosJornada.map(p => (
                  <div key={p.id} className="bg-gray-700 rounded-lg p-3">
                    {p.es_descanso ? (
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-2">
                          <span className="text-white font-medium text-sm sm:text-base">
                            {p.equipo_local?.nombre_corto || p.equipo_visitante?.nombre_corto}
                          </span>
                          <span className="text-yellow-400 font-medium text-sm sm:text-base">LIBRE</span>
                        </div>
                        <button onClick={() => handleDeletePartido(p)} className="px-2 py-1 sm:py-1.5 bg-red-600 cursor-pointer hover:bg-red-700 text-white rounded text-xs sm:text-sm" title="Eliminar">🗑️</button>
                      </div>
                    ) : (
                      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-2 lg:gap-3">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                          <div className="flex items-center gap-2 text-sm sm:text-base">
                            <span className="text-white font-medium">{p.equipo_local?.nombre_corto || 'Por definir'}</span>
                            <span className="text-gray-400">vs</span>
                            <span className="text-white font-medium">{p.equipo_visitante?.nombre_corto || 'Por definir'}</span>
                            {p.numero_partido_serie && <span className="text-gray-500 text-xs">J{p.numero_partido_serie}</span>}
                          </div>
                          {p.estado === 'FINALIZADO' && <span className="text-green-400 font-bold text-sm">{p.sets_local} - {p.sets_visitante}</span>}
                          {p.resultado_en_revision && <span className="px-1.5 py-0.5 bg-yellow-600 text-white rounded text-xs font-medium" title="Resultado bajo protesta, pendiente de resolución">⚖️ En revisión</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-xs ${p.estado === 'FINALIZADO' ? 'bg-green-600' : p.estado === 'EN_CURSO' ? 'bg-red-600 animate-pulse' : p.estado === 'CANCELADO' ? 'bg-orange-600' : 'bg-gray-600'} text-white`}>{p.estado}{p.estado === 'CANCELADO' && p.fase_copa ? ' (serie decidida)' : ''}</span>
                          <span className="text-gray-400 text-xs sm:text-sm">{p.hora || '--:--'}</span>
                          <PINDisplay partido={p} onRegenerate={handleRegenerarPIN} showSuccess={showSuccess} />
                          <div className="flex gap-1 ml-auto lg:ml-0">
                            <button onClick={() => navigate(`/${orgSlug}/partido/${p.id}/live`)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[var(--color-primario)] cursor-pointer text-white rounded text-xs sm:text-sm">{p.estado === 'EN_CURSO' ? 'Continuar' : p.estado === 'PROGRAMADO' ? 'Planillar' : 'Ver'}</button>
                            {p.estado === 'PROGRAMADO' && <button onClick={() => setWalkoverPartido(p)} className="px-2 py-1 sm:py-1.5 bg-orange-600 cursor-pointer hover:bg-orange-700 text-white rounded text-xs sm:text-sm" title="No se presentó">🚫</button>}
                            {p.estado === 'PROGRAMADO' && <button onClick={() => openEditPartido(p)} className="px-2 py-1 sm:py-1.5 bg-yellow-600 cursor-pointer hover:bg-yellow-700 text-white rounded text-xs sm:text-sm" title="Editar">✏️</button>}
                            {(p.estado === 'PROGRAMADO' || p.estado === 'EN_CURSO' || p.estado === 'FINALIZADO') && <button onClick={() => handleDeletePartido(p)} className="px-2 py-1 sm:py-1.5 bg-red-600 cursor-pointer hover:bg-red-700 text-white rounded text-xs sm:text-sm" title="Eliminar">🗑️</button>}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {/* Mostrar equipo LIBRE si existe */}
                {(() => {
                  const equipoLibre = getEquipoLibre(parseInt(jornada));
                  if (!equipoLibre) return null;
                  return (
                    <div className="bg-gray-700/50 rounded-lg p-3 border border-dashed border-yellow-600/50">
                      <div className="flex items-center gap-2">
                        <span className="text-white font-medium text-sm sm:text-base">{equipoLibre.nombre_corto}</span>
                        <span className="text-yellow-400 font-medium text-sm sm:text-base">LIBRE</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Vista lista normal sin filtro de torneo */
        <div className="space-y-2 sm:space-y-3">{partidosFiltrados.map(p => (
          <div key={p.id} className="bg-[var(--color-header)] rounded-xl p-3 sm:p-4">
            {p.es_descanso ? (
              <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-2 lg:gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-white font-medium text-sm sm:text-base">
                      {p.equipo_local?.nombre_corto || p.equipo_visitante?.nombre_corto}
                    </span>
                    <span className="text-yellow-400 font-medium text-sm sm:text-base">LIBRE</span>
                  </div>
                  {p.torneo && <span className="text-gray-400 text-xs sm:text-sm">{p.torneo.nombre}{p.fase_copa ? ` · ${p.fase_copa}` : p.jornada ? ` · Fecha ${String(p.jornada).padStart(2, '0')}` : ''}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-gray-400 text-xs sm:text-sm">{p.fecha ? new Date(p.fecha + 'T00:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '--/--/--'}</span>
                  <button onClick={() => handleDeletePartido(p)} className="px-2 py-1 sm:py-1.5 bg-red-600 cursor-pointer hover:bg-red-700 text-white rounded text-xs sm:text-sm" title="Eliminar">🗑️</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-2 lg:gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-white font-medium text-sm sm:text-base">{p.equipo_local?.nombre_corto} vs {p.equipo_visitante?.nombre_corto}</span>
                    {p.estado === 'FINALIZADO' && <span className="text-green-400 font-bold text-sm">{p.sets_local}-{p.sets_visitante}</span>}
                    {p.resultado_en_revision && <span className="px-1.5 py-0.5 bg-yellow-600 text-white rounded text-xs font-medium" title="Resultado bajo protesta, pendiente de resolución">⚖️ En revisión</span>}
                  </div>
                  {p.torneo && <span className="text-gray-400 text-xs sm:text-sm">{p.torneo.nombre}{p.fase_copa ? ` · ${p.fase_copa}` : p.jornada ? ` · Fecha ${String(p.jornada).padStart(2, '0')}` : ''}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1 lg:mt-0">
                  <span className={`px-2 py-0.5 rounded text-xs ${p.estado === 'FINALIZADO' ? 'bg-green-600' : p.estado === 'EN_CURSO' ? 'bg-red-600 animate-pulse' : p.estado === 'CANCELADO' ? 'bg-orange-600' : 'bg-gray-600'} text-white`}>{p.estado}{p.estado === 'CANCELADO' && p.fase_copa ? ' (serie decidida)' : ''}</span>
                  <span className="text-gray-400 text-xs sm:text-sm">{p.fecha ? new Date(p.fecha + 'T00:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '--/--/--'} {p.hora || '--:--'}</span>
                  <PINDisplay partido={p} onRegenerate={handleRegenerarPIN} showSuccess={showSuccess} />
                  <div className="flex gap-1 ml-auto lg:ml-0">
                    <button onClick={() => navigate(`/${orgSlug}/partido/${p.id}/live`)} className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[var(--color-primario)] cursor-pointer text-white rounded text-xs sm:text-sm">{p.estado === 'EN_CURSO' ? 'Continuar' : p.estado === 'PROGRAMADO' ? 'Planillar' : 'Ver'}</button>
                    {p.estado === 'PROGRAMADO' && <button onClick={() => setWalkoverPartido(p)} className="px-2 py-1 sm:py-1.5 bg-orange-600 cursor-pointer hover:bg-orange-700 text-white rounded text-xs sm:text-sm" title="No se presentó">🚫</button>}
                    {p.estado === 'PROGRAMADO' && <button onClick={() => openEditPartido(p)} className="px-2 py-1 sm:py-1.5 bg-yellow-600 cursor-pointer hover:bg-yellow-700 text-white rounded text-xs sm:text-sm" title="Editar">✏️</button>}
                    {(p.estado === 'PROGRAMADO' || p.estado === 'EN_CURSO' || p.estado === 'FINALIZADO') && <button onClick={() => handleDeletePartido(p)} className="px-2 py-1 sm:py-1.5 bg-red-600 cursor-pointer hover:bg-red-700 text-white rounded text-xs sm:text-sm" title="Eliminar">🗑️</button>}
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}</div>
      )}

      {/* Modal Partido */}
      {showPartidoModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full">
          <h2 className="text-xl font-bold text-theme mb-4">{editingPartido ? 'Editar' : 'Nuevo'} Partido</h2>
          <div className="space-y-4">
            <div><label className="block text-gray-300 text-sm mb-1">Torneo</label><select value={partidoForm.torneo_id} onChange={e => setPartidoForm({...partidoForm, torneo_id: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="">Sin torneo</option>{torneos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></div>
            <div className="grid grid-cols-2 gap-4"><div><label className="block text-gray-300 text-sm mb-1">Local *</label><select value={partidoForm.equipo_local_id} onChange={e => handleLocalTeamChange(e.target.value)} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="">-</option>{clubes.filter(c => c.activo).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></div><div><label className="block text-gray-300 text-sm mb-1">Visitante *</label><select value={partidoForm.equipo_visitante_id} onChange={e => setPartidoForm({...partidoForm, equipo_visitante_id: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="">-</option>{clubes.filter(c => c.activo && c.id !== partidoForm.equipo_local_id).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></div></div>
            <div className="grid grid-cols-2 gap-4"><div><label className="block text-gray-300 text-sm mb-1">Fecha *</label><input type="date" value={partidoForm.fecha} onChange={e => setPartidoForm({...partidoForm, fecha: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div><div><label className="block text-gray-300 text-sm mb-1">Hora *</label><input type="time" value={partidoForm.hora} onChange={e => setPartidoForm({...partidoForm, hora: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div></div>
            <div>
              <label className="block text-gray-300 text-sm mb-1">Lugar</label>
              <input type="text" value={partidoForm.lugar} onChange={e => setPartidoForm({...partidoForm, lugar: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Se autocompleta con dirección del local" />
              {partidoForm.lugar && (
                <a href={partidoForm.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(partidoForm.lugar)}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 text-xs mt-1 inline-flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  Ver en Google Maps
                </a>
              )}
            </div>
          </div>
          {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
          <div className="flex gap-3 mt-6"><button onClick={() => setShowPartidoModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button><button onClick={handleSavePartido} disabled={!partidoForm.equipo_local_id || !partidoForm.equipo_visitante_id || !partidoForm.fecha} className="flex-1 py-2 bg-[var(--color-primario)] cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">{editingPartido ? 'Guardar' : 'Crear'}</button></div>
        </div></div>
      )}

      {/* Modal Walkover - No se presentó */}
      {walkoverPartido && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-sm w-full">
          <h2 className="text-xl font-bold text-theme mb-2">No se presentó</h2>
          <p className="text-gray-400 text-sm mb-4">
            {walkoverPartido.equipo_local?.nombre_corto} vs {walkoverPartido.equipo_visitante?.nombre_corto}
          </p>
          <p className="text-gray-300 text-sm mb-4">Seleccioná quién no se presentó:</p>
          <div className="space-y-2">
            <button onClick={() => handleNoPresentado('local')} className="w-full py-3 bg-red-600 hover:bg-red-700 cursor-pointer text-white rounded-lg font-medium">
              🚫 {walkoverPartido.equipo_local?.nombre_corto} no se presentó
              <span className="block text-xs text-red-300 font-normal">0 - 20</span>
            </button>
            <button onClick={() => handleNoPresentado('visitante')} className="w-full py-3 bg-red-600 hover:bg-red-700 cursor-pointer text-white rounded-lg font-medium">
              🚫 {walkoverPartido.equipo_visitante?.nombre_corto} no se presentó
              <span className="block text-xs text-red-300 font-normal">20 - 0</span>
            </button>
            <button onClick={() => handleNoPresentado('ambos')} className="w-full py-3 bg-gray-600 hover:bg-gray-500 cursor-pointer text-white rounded-lg font-medium">
              🚫 Ningún equipo se presentó
              <span className="block text-xs text-gray-400 font-normal">0 - 0 · Doble incomparecencia</span>
            </button>
          </div>
          <button onClick={() => setWalkoverPartido(null)} className="w-full mt-3 py-2 bg-gray-700 cursor-pointer text-white rounded-lg text-sm">Cancelar</button>
        </div></div>
      )}
    </>
  );
}
