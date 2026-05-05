import { useState, useMemo, useEffect, useCallback } from 'react';
import { restDirect } from '../../services/supabase';
import { determinarStatusJugador } from '../../services/categoria.service';
import type { Categoria } from '../../types';
import type { Jugador, CategoriaLocal, JugadorCategoria } from './types';

interface EquipoCategoria {
  id: string;
  equipo_id: string;
  categoria_id: string;
}

interface TorneoDeadline {
  id: string;
  categoria_id: string | null;
  fecha_limite_inscripcion: string | null;
  estado: string;
}

interface Props {
  categorias: CategoriaLocal[];
  jugadores: Jugador[];
  jugadorCategorias: JugadorCategoria[];
  clubId: string;
  organizacionId: string;
  loadData: () => void;
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
}

export function CategoriasTab({ categorias, jugadores, jugadorCategorias, clubId, organizacionId, loadData, showSuccess, showError }: Props) {
  const [expandedCat, setExpandedCat] = useState<string | null>(null);
  const [showAddPlayerModal, setShowAddPlayerModal] = useState<string | null>(null); // categoria_id
  const [showAddCatModal, setShowAddCatModal] = useState(false);
  const [asignandoJugador, setAsignandoJugador] = useState<string | null>(null); // jugador_id en proceso
  const [equipoCategorias, setEquipoCategorias] = useState<EquipoCategoria[]>([]);
  const [torneos, setTorneos] = useState<TorneoDeadline[]>([]);
  const [loadingCats, setLoadingCats] = useState(true);

  // Cargar las categorías inscriptas del club y torneos activos
  const loadEquipoCategorias = useCallback(async () => {
    const [ecRes, torneosRes] = await Promise.all([
      restDirect<EquipoCategoria[]>('equipo_categorias', {
        method: 'GET', select: '*',
        filters: { equipo_id: clubId },
      }),
      restDirect<TorneoDeadline[]>('torneos', {
        method: 'GET', select: 'id,categoria_id,fecha_limite_inscripcion,estado',
        filters: { organizacion_id: organizacionId },
        rawFilters: ['estado=in.(PROGRAMADO,EN_CURSO)'],
      }),
    ]);
    setEquipoCategorias(ecRes.data || []);
    setTorneos(torneosRes.data || []);
    setLoadingCats(false);
  }, [clubId, organizacionId]);

  useEffect(() => { loadEquipoCategorias(); }, [loadEquipoCategorias]);

  // Deadline per category: from the torneo with the latest deadline for that category
  const deadlinePorCategoria = useMemo(() => {
    const map: Record<string, { deadline: string | null; vencida: boolean }> = {};
    const now = new Date();

    for (const cat of categorias) {
      const torneosForCat = torneos.filter(t => t.categoria_id === cat.id);
      if (torneosForCat.length === 0) {
        map[cat.id] = { deadline: null, vencida: false };
        continue;
      }

      const torneoAbierto = torneosForCat.find(t => {
        if (!t.fecha_limite_inscripcion) return true;
        return now <= new Date(t.fecha_limite_inscripcion + 'T23:59:59');
      });

      if (torneoAbierto) {
        const deadlines = torneosForCat
          .filter(t => t.fecha_limite_inscripcion)
          .map(t => t.fecha_limite_inscripcion!)
          .sort();
        const nonExpired = deadlines.filter(d => now <= new Date(d + 'T23:59:59'));
        map[cat.id] = { deadline: nonExpired.length > 0 ? nonExpired[nonExpired.length - 1] : null, vencida: false };
      } else {
        const deadlines = torneosForCat
          .filter(t => t.fecha_limite_inscripcion)
          .map(t => t.fecha_limite_inscripcion!)
          .sort();
        map[cat.id] = { deadline: deadlines.length > 0 ? deadlines[deadlines.length - 1] : null, vencida: true };
      }
    }

    return map;
  }, [categorias, torneos]);

  // IDs de categorías a las que el club está inscripto
  const categoriasInscriptas = useMemo(() =>
    new Set(equipoCategorias.map(ec => ec.categoria_id)),
    [equipoCategorias]
  );

  // Solo las categorías de la org que el club eligió
  const categoriasDelClub = useMemo(() =>
    categorias.filter(c => categoriasInscriptas.has(c.id)),
    [categorias, categoriasInscriptas]
  );

  // Categorías disponibles que el club aún no agregó
  const categoriasDisponibles = useMemo(() =>
    categorias.filter(c => c.activa && !categoriasInscriptas.has(c.id)),
    [categorias, categoriasInscriptas]
  );

  // Set of jugador IDs belonging to this club
  const clubJugadorIds = useMemo(() =>
    new Set(jugadores.map(j => j.id)),
    [jugadores]
  );

  // Jugadores agrupados por categoría (using junction table, including inactive)
  const jugadoresPorCategoria = useMemo(() => {
    const map = new Map<string, Jugador[]>();
    for (const cat of categoriasDelClub) {
      // Get jugador IDs in this category from junction table (only this club's players)
      const jugadorIdsInCat = new Set(
        jugadorCategorias
          .filter(jc => jc.categoria_id === cat.id && clubJugadorIds.has(jc.jugador_id))
          .map(jc => jc.jugador_id)
      );
      // Also include players with legacy categoria_id (backward compat)
      const jugadoresEnCat = jugadores.filter(j =>
        jugadorIdsInCat.has(j.id) || j.categoria_id === cat.id
      );
      // Deduplicate by id
      const uniqueMap = new Map(jugadoresEnCat.map(j => [j.id, j]));
      map.set(cat.id, Array.from(uniqueMap.values()));
    }
    return map;
  }, [categoriasDelClub, jugadores, jugadorCategorias, clubJugadorIds]);

  // Count only active players for limit checks
  const jugadoresActivosPorCategoria = useMemo(() => {
    const map = new Map<string, number>();
    for (const [catId, jugs] of jugadoresPorCategoria) {
      map.set(catId, jugs.filter(j => j.activo).length);
    }
    return map;
  }, [jugadoresPorCategoria]);

  // Jugadores sin categoría asignada (no junction table entry, no legacy categoria_id)
  const jugadoresSinCategoria = useMemo(() => {
    const jugadoresConCategoria = new Set(jugadorCategorias.map(jc => jc.jugador_id));
    return jugadores.filter(j =>
      !jugadoresConCategoria.has(j.id) && !j.categoria_id
    );
  }, [jugadores, jugadorCategorias]);

  // IDs of jugadores already in the target category (for dedup)
  const jugadorIdsEnCategoriaDestino = useMemo(() => {
    if (!showAddPlayerModal) return new Set<string>();
    return new Set(
      jugadorCategorias
        .filter(jc => jc.categoria_id === showAddPlayerModal && clubJugadorIds.has(jc.jugador_id))
        .map(jc => jc.jugador_id)
    );
  }, [showAddPlayerModal, jugadorCategorias, clubJugadorIds]);

  // Jugadores compatibles con una categoría (para el modal de agregar jugador)
  const jugadoresCompatibles = useMemo(() => {
    if (!showAddPlayerModal) return [];
    const cat = categorias.find(c => c.id === showAddPlayerModal);
    if (!cat) return [];

    return jugadores
      .filter(j => j.activo && !jugadorIdsEnCategoriaDestino.has(j.id))
      .map(j => {
        if (!j.fecha_nacimiento) return { jugador: j, status: 'sin_fecha' as const, motivo: 'Sin fecha de nacimiento' };
        const result = determinarStatusJugador(j.fecha_nacimiento, cat as unknown as Categoria);
        return { jugador: j, status: result.status, motivo: result.motivo };
      })
      .filter(item => item.status !== 'rechazado')
      .sort((a, b) => {
        const order: Record<string, number> = { normal: 0, refuerzo: 1, sin_fecha: 2 };
        return (order[a.status] ?? 3) - (order[b.status] ?? 3);
      });
  }, [showAddPlayerModal, categorias, jugadores, jugadorIdsEnCategoriaDestino]);

  // --- Acciones de categoría del club ---

  const handleAgregarCategoria = async (categoriaId: string) => {
    const result = await restDirect('equipo_categorias', {
      method: 'POST',
      body: { equipo_id: clubId, categoria_id: categoriaId, organizacion_id: organizacionId },
    });
    if (result.error) {
      showError(result.error.message || 'Error al agregar categoría');
      return;
    }
    showSuccess('Categoría agregada');
    loadEquipoCategorias();
  };

  const handleQuitarCategoria = async (categoriaId: string) => {
    const jugadoresEnCat = jugadoresPorCategoria.get(categoriaId) || [];
    if (jugadoresEnCat.length > 0) {
      showError(`No se puede quitar: hay ${jugadoresEnCat.length} jugador${jugadoresEnCat.length > 1 ? 'es' : ''} asignados. Quitá los jugadores primero.`);
      return;
    }
    const ec = equipoCategorias.find(ec => ec.categoria_id === categoriaId);
    if (!ec) return;
    const result = await restDirect('equipo_categorias', {
      method: 'DELETE',
      filters: { id: ec.id },
    });
    if (result.error) {
      showError(result.error.message || 'Error al quitar categoría');
      return;
    }
    showSuccess('Categoría removida');
    setExpandedCat(null);
    loadEquipoCategorias();
  };

  // --- Acciones de jugador ---

  const handleAsignarJugador = async (jugadorId: string, categoriaId: string) => {
    if (asignandoJugador) return;
    const jugador = jugadores.find(j => j.id === jugadorId);
    if (!jugador) return;

    // Validar límite de lista de buena fe (active players only)
    const cat = categorias.find(c => c.id === categoriaId);
    if (cat?.max_jugadores_lista) {
      const countActivo = jugadoresActivosPorCategoria.get(categoriaId) || 0;
      if (countActivo >= cat.max_jugadores_lista) {
        showError(`La categoría "${cat.nombre}" ya alcanzó el límite de ${cat.max_jugadores_lista} jugadores`);
        return;
      }
    }

    setAsignandoJugador(jugadorId);

    // Insert into junction table (no more duplicating jugador rows!)
    const jcResult = await restDirect('jugador_categorias', {
      method: 'POST',
      body: { jugador_id: jugadorId, categoria_id: categoriaId, organizacion_id: organizacionId },
    });

    if (jcResult.error) {
      if (jcResult.error.message?.includes('duplicate') || jcResult.error.message?.includes('unique')) {
        showError('Este jugador ya está asignado a esta categoría.');
      } else {
        showError(jcResult.error.message || 'Error al asignar');
      }
      setAsignandoJugador(null);
      return;
    }

    // Sync backward-compat: set jugadores.categoria_id if not already set
    if (!jugador.categoria_id) {
      await restDirect('jugadores', {
        method: 'PATCH',
        filters: { id: jugadorId },
        body: { categoria_id: categoriaId },
      });
    }

    showSuccess('Jugador asignado a la categoría');
    await loadData();
    setAsignandoJugador(null);
  };

  const handleDesasignarJugador = async (jugadorId: string, categoriaId: string) => {
    // Delete from junction table
    const jcEntry = jugadorCategorias.find(jc => jc.jugador_id === jugadorId && jc.categoria_id === categoriaId);
    if (jcEntry) {
      await restDirect('jugador_categorias', {
        method: 'DELETE',
        filters: { id: jcEntry.id },
      });
    }

    // Sync backward-compat: update jugadores.categoria_id
    const remainingCats = jugadorCategorias.filter(jc =>
      jc.jugador_id === jugadorId && jc.categoria_id !== categoriaId
    );

    await restDirect('jugadores', {
      method: 'PATCH',
      filters: { id: jugadorId },
      body: { categoria_id: remainingCats.length > 0 ? remainingCats[0].categoria_id : null },
    });

    showSuccess('Jugador removido de la categoría');
    loadData();
  };

  // --- Helpers ---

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

  if (loadingCats) {
    return <p className="text-gray-500 text-center py-8">Cargando categorías...</p>;
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 sm:mb-4">
        <p className="text-gray-400 text-xs sm:text-sm">
          Elegí en qué categorías participa tu club y asigná los jugadores.
        </p>
        {categoriasDisponibles.length > 0 && (
          <button
            onClick={() => setShowAddCatModal(true)}
            className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs sm:text-sm font-medium cursor-pointer"
          >
            + Agregar Categoría
          </button>
        )}
      </div>

      {categoriasDelClub.length === 0 && (
        <div className="text-center text-gray-500 py-12 bg-[var(--color-header)] rounded-xl">
          <p className="text-lg mb-2">No tenés categorías agregadas</p>
          <p className="text-sm mb-4">Agregá las categorías en las que tu club va a participar.</p>
          {categoriasDisponibles.length > 0 && (
            <button
              onClick={() => setShowAddCatModal(true)}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium cursor-pointer"
            >
              + Agregar Categoría
            </button>
          )}
          {categoriasDisponibles.length === 0 && (
            <p className="text-sm text-gray-600">La asociación aún no ha creado categorías.</p>
          )}
        </div>
      )}

      <div className="grid gap-2 sm:gap-3">
        {categoriasDelClub.map(cat => {
          const jugadoresCat = jugadoresPorCategoria.get(cat.id) || [];
          const activosCount = jugadoresActivosPorCategoria.get(cat.id) || 0;
          const isExpanded = expandedCat === cat.id;
          const listaLlena = !!(cat.max_jugadores_lista && activosCount >= cat.max_jugadores_lista);
          const deadlineInfo = deadlinePorCategoria[cat.id] || { deadline: null, vencida: false };
          const inscripcionVencida = deadlineInfo.vencida;
          const noPuedeAgregar = listaLlena || inscripcionVencida;

          return (
            <div key={cat.id} className="bg-[var(--color-header)] rounded-lg sm:rounded-xl overflow-hidden">
              {/* Header de la categoría */}
              <div
                className="p-3 sm:p-4 cursor-pointer hover:bg-gray-700/30 transition-colors"
                onClick={() => setExpandedCat(isExpanded ? null : cat.id)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg font-bold text-theme">{cat.nombre}</h3>
                    {cat.genero && (
                      <span className={`px-2 py-0.5 rounded text-xs text-white ${
                        cat.genero === 'femenino' ? 'bg-pink-600' :
                        cat.genero === 'masculino' ? 'bg-blue-600' : 'bg-purple-600'
                      }`}>{generoLabel(cat.genero)}</span>
                    )}
                    {cat.permite_refuerzos && (
                      <span className="px-2 py-0.5 rounded text-xs text-white bg-orange-600">Refuerzos</span>
                    )}
                    {cat.max_jugadores_lista ? (
                      <span className={`px-2 py-0.5 rounded text-xs text-white font-medium ${
                        listaLlena ? 'bg-red-600' :
                        activosCount >= cat.max_jugadores_lista * 0.8 ? 'bg-yellow-600' :
                        'bg-blue-700'
                      }`}>
                        {activosCount}/{cat.max_jugadores_lista}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-xs text-white bg-gray-600">{jugadoresCat.length} jugador{jugadoresCat.length !== 1 ? 'es' : ''}</span>
                    )}
                  </div>
                  <span className="text-gray-400 text-lg">{isExpanded ? '▲' : '▼'}</span>
                </div>
                <p className="text-gray-400 text-xs sm:text-sm mt-1">
                  {rangoLabel(cat)}
                  {inscripcionVencida && deadlineInfo.deadline && (
                    <span className="text-red-400 ml-2">· Inscripción cerrada ({new Date(deadlineInfo.deadline).toLocaleDateString('es-AR')})</span>
                  )}
                  {!inscripcionVencida && deadlineInfo.deadline && (
                    <span className="text-yellow-400 ml-2">· Cierre inscripción: {new Date(deadlineInfo.deadline).toLocaleDateString('es-AR')}</span>
                  )}
                </p>
              </div>

              {/* Contenido expandido */}
              {isExpanded && (
                <div className="border-t border-gray-700 p-3 sm:p-4">
                  <div className="flex justify-between items-center mb-3">
                    <span className="text-gray-300 text-sm font-medium">
                      Jugadores en esta categoría
                      {cat.max_jugadores_lista && (
                        <span className={`ml-2 text-xs ${listaLlena ? 'text-red-400' : 'text-gray-400'}`}>
                          ({activosCount}/{cat.max_jugadores_lista})
                          {listaLlena && ' — Lista completa'}
                        </span>
                      )}
                    </span>
                    <div className="flex gap-2">
                      <button
                        onClick={(e) => { e.stopPropagation(); if (!noPuedeAgregar) setShowAddPlayerModal(cat.id); }}
                        disabled={noPuedeAgregar}
                        className={`px-3 py-1.5 text-white rounded-lg text-xs sm:text-sm font-medium ${noPuedeAgregar ? 'bg-gray-600 cursor-not-allowed opacity-60' : 'bg-green-600 hover:bg-green-700 cursor-pointer'}`}
                        title={inscripcionVencida ? `Inscripción cerrada${deadlineInfo.deadline ? ` (venció el ${new Date(deadlineInfo.deadline).toLocaleDateString('es-AR')})` : ''}` : listaLlena ? `Límite de ${cat.max_jugadores_lista} jugadores alcanzado` : ''}
                      >
                        + Agregar jugador
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleQuitarCategoria(cat.id); }}
                        className="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/40 text-red-400 rounded-lg text-xs sm:text-sm cursor-pointer"
                        title="Quitar esta categoría del club"
                      >
                        Quitar cat.
                      </button>
                    </div>
                  </div>

                  {jugadoresCat.length === 0 ? (
                    <p className="text-gray-500 text-sm py-4 text-center">No hay jugadores asignados a esta categoría</p>
                  ) : (
                    <div className="space-y-1">
                      {jugadoresCat.map(j => (
                        <div key={j.id} className={`flex items-center justify-between bg-gray-700/30 rounded-lg px-3 py-2 ${!j.activo ? 'opacity-50' : ''}`}>
                          <div className="flex items-center gap-3">
                            <span className="text-white font-bold text-sm w-8 text-center">{j.numero_camiseta}</span>
                            <span className="text-white text-sm">{j.apellido}, {j.nombre}</span>
                            {j.fecha_nacimiento && (
                              <span className="text-gray-500 text-xs">{j.fecha_nacimiento.substring(0, 4)}</span>
                            )}
                            {!j.activo && (
                              <span className="px-1.5 py-0.5 bg-red-600/30 text-red-400 rounded text-xs">Inactivo</span>
                            )}
                          </div>
                          <button
                            onClick={() => handleDesasignarJugador(j.id, cat.id)}
                            className="px-2 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-400 rounded text-xs cursor-pointer"
                          >
                            Quitar
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Jugadores sin categoría */}
        {jugadoresSinCategoria.length > 0 && (
          <div className="bg-gray-800/50 rounded-lg sm:rounded-xl p-3 sm:p-4 border border-gray-700">
            <h3 className="text-base font-bold text-yellow-400 mb-2">Sin categoría asignada ({jugadoresSinCategoria.length})</h3>
            <div className="space-y-1">
              {jugadoresSinCategoria.map(j => (
                <div key={j.id} className={`flex items-center gap-3 bg-gray-700/30 rounded-lg px-3 py-2 ${!j.activo ? 'opacity-50' : ''}`}>
                  <span className="text-white font-bold text-sm w-8 text-center">{j.numero_camiseta}</span>
                  <span className="text-white text-sm">{j.apellido}, {j.nombre}</span>
                  {j.fecha_nacimiento && (
                    <span className="text-gray-500 text-xs">{j.fecha_nacimiento.substring(0, 4)}</span>
                  )}
                  {!j.activo && (
                    <span className="px-1.5 py-0.5 bg-red-600/30 text-red-400 rounded text-xs">Inactivo</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modal: Agregar Categoría al club */}
      {showAddCatModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full my-8 max-h-[80vh] flex flex-col">
            <h2 className="text-xl font-bold text-theme mb-2">Agregar Categoría</h2>
            <p className="text-gray-400 text-xs mb-4">Seleccioná las categorías en las que tu club va a participar</p>

            <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
              {categoriasDisponibles.length === 0 ? (
                <p className="text-gray-500 text-sm py-8 text-center">Ya estás inscripto en todas las categorías disponibles</p>
              ) : (
                categoriasDisponibles.map(cat => (
                  <div key={cat.id} className="flex items-center justify-between bg-gray-700/30 rounded-lg px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-white font-medium text-sm">{cat.nombre}</span>
                        {cat.genero && (
                          <span className={`px-2 py-0.5 rounded text-xs text-white ${
                            cat.genero === 'femenino' ? 'bg-pink-600' :
                            cat.genero === 'masculino' ? 'bg-blue-600' : 'bg-purple-600'
                          }`}>{generoLabel(cat.genero)}</span>
                        )}
                      </div>
                      <p className="text-gray-500 text-xs mt-0.5">{rangoLabel(cat)}</p>
                    </div>
                    <button
                      onClick={() => handleAgregarCategoria(cat.id)}
                      className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-medium flex-shrink-0 cursor-pointer"
                    >
                      Agregar
                    </button>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => setShowAddCatModal(false)}
              className="mt-4 w-full py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Modal: Agregar Jugador a Categoría */}
      {showAddPlayerModal && (() => {
        const catModal = categorias.find(c => c.id === showAddPlayerModal);
        const activosModal = jugadoresActivosPorCategoria.get(showAddPlayerModal) || 0;
        const listaLlenaModal = !!(catModal?.max_jugadores_lista && activosModal >= catModal.max_jugadores_lista);
        return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full my-8 max-h-[80vh] flex flex-col">
            <h2 className="text-xl font-bold text-theme mb-1">
              Agregar jugador a {catModal?.nombre}
            </h2>
            {catModal?.max_jugadores_lista && (
              <p className={`text-sm mb-1 font-medium ${listaLlenaModal ? 'text-red-400' : 'text-blue-400'}`}>
                {activosModal}/{catModal.max_jugadores_lista} jugadores en lista
                {listaLlenaModal ? ' — Lista completa' : ` — ${catModal.max_jugadores_lista - activosModal} lugar${catModal.max_jugadores_lista - activosModal !== 1 ? 'es' : ''} disponible${catModal.max_jugadores_lista - activosModal !== 1 ? 's' : ''}`}
              </p>
            )}
            <p className="text-gray-400 text-xs mb-4">Solo se muestran jugadores cuya edad es compatible con esta categoría</p>

            <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
              {jugadoresCompatibles.length === 0 ? (
                <p className="text-gray-500 text-sm py-8 text-center">No hay jugadores disponibles para esta categoría</p>
              ) : (
                jugadoresCompatibles.map(({ jugador: j, status, motivo }) => {
                  // Check how many categories this player is already in
                  const catCount = jugadorCategorias.filter(jc => jc.jugador_id === j.id).length;
                  return (
                  <div key={j.id} className="flex items-center justify-between bg-gray-700/30 rounded-lg px-3 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-white font-bold text-sm w-8 text-center flex-shrink-0">{j.numero_camiseta}</span>
                      <div className="min-w-0">
                        <div className="text-white text-sm truncate">{j.apellido}, {j.nombre}</div>
                        <div className="flex items-center gap-2">
                          {j.fecha_nacimiento && <span className="text-gray-500 text-xs">{j.fecha_nacimiento.substring(0, 4)}</span>}
                          {status === 'refuerzo' && <span className="px-1.5 py-0.5 bg-orange-600/30 text-orange-400 rounded text-xs">Refuerzo</span>}
                          {status === 'normal' && <span className="px-1.5 py-0.5 bg-green-600/30 text-green-400 rounded text-xs">Normal</span>}
                          {status === 'sin_fecha' && <span className="px-1.5 py-0.5 bg-yellow-600/30 text-yellow-400 rounded text-xs">Sin fecha nac.</span>}
                          {catCount > 0 && <span className="text-gray-500 text-xs">(en {catCount} cat.)</span>}
                        </div>
                        {motivo && <p className="text-gray-500 text-xs mt-0.5">{motivo}</p>}
                      </div>
                    </div>
                    <button
                      onClick={() => handleAsignarJugador(j.id, showAddPlayerModal!)}
                      disabled={asignandoJugador !== null || listaLlenaModal}
                      className={`px-3 py-1.5 rounded text-xs font-medium flex-shrink-0 ${
                        listaLlenaModal
                          ? 'bg-gray-600/50 text-gray-400 cursor-not-allowed'
                          : asignandoJugador === j.id
                            ? 'bg-gray-600 text-gray-400'
                            : asignandoJugador
                              ? 'bg-green-600/50 text-white/50 cursor-not-allowed'
                              : 'bg-green-600 hover:bg-green-700 text-white cursor-pointer'
                      }`}
                    >
                      {asignandoJugador === j.id ? 'Agregando...' : 'Agregar'}
                    </button>
                  </div>
                  );
                })
              )}
            </div>

            <button
              onClick={() => setShowAddPlayerModal(null)}
              className="mt-4 w-full py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
        );
      })()}
    </>
  );
}
