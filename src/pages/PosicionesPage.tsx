import { useState, useEffect } from 'react';
import { restDirect, isSupabaseConfigured } from '../services/supabase';
import { getGruposConTorneos, getTablaGeneral } from '../services/grupo.service';
import type { TablaPosicion, Torneo, GrupoCategorias, GrupoCategoriaTorneo, TablaGeneralPosicion } from '../types';

interface GrupoConTorneos extends GrupoCategorias {
  torneos: GrupoCategoriaTorneo[];
}

// Union type for the selector: either a standalone torneo or a grupo
type SelectorItem = { type: 'torneo'; id: string; nombre: string; categoria?: string } | { type: 'grupo'; id: string; nombre: string; categorias: string };

export function PosicionesPage() {
  const [grupos, setGrupos] = useState<GrupoConTorneos[]>([]);
  const [selectorItems, setSelectorItems] = useState<SelectorItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [selectedType, setSelectedType] = useState<'torneo' | 'grupo'>('torneo');
  const [posiciones, setPosiciones] = useState<TablaPosicion[]>([]);
  const [tablaGeneral, setTablaGeneral] = useState<TablaGeneralPosicion[]>([]);
  const [expandedEquipo, setExpandedEquipo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hayResultadosEnRevision, setHayResultadosEnRevision] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configured = isSupabaseConfigured();

  // Load torneos and grupos
  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    async function fetchData() {
      // Fetch torneos
      const { data: torneosData, error: fetchError } = await restDirect<Torneo[]>('torneos', {
        method: 'GET',
        select: '*',
        filters: { estado: 'EN_CURSO' },
        order: { column: 'nombre', ascending: true },
        skipAuth: true,
      });

      if (!isMounted) return;

      if (fetchError) {
        setError(fetchError.message);
        setLoading(false);
        return;
      }

      const allTorneos = torneosData || [];

      // Fetch grupos
      let gruposData: GrupoConTorneos[] = [];
      try {
        // Get all orgs' grupos that are EN_CURSO
        const { data: gruposRaw } = await restDirect<GrupoConTorneos[]>('grupo_categorias', {
          method: 'GET',
          select: '*',
          filters: { estado: 'EN_CURSO' },
          order: { column: 'nombre', ascending: true },
          skipAuth: true,
        });
        if (gruposRaw) {
          // For each grupo, we need the organizacion_id to call getGruposConTorneos
          // Instead, get unique org IDs and fetch grupos per org
          const orgIds = [...new Set(gruposRaw.map(g => g.organizacion_id))];
          for (const orgId of orgIds) {
            const orgGrupos = await getGruposConTorneos(orgId, true);
            gruposData.push(...orgGrupos.filter(g => g.estado === 'EN_CURSO'));
          }
        }
      } catch { /* ignore - grupos table may not exist */ }

      if (!isMounted) return;

      // Collect sub-torneo IDs to filter them out
      const subTorneoIds = new Set<string>();
      for (const g of gruposData) {
        for (const gt of g.torneos) {
          subTorneoIds.add(gt.torneo_id);
        }
      }

      const standaloneTorneos = allTorneos.filter(t => !subTorneoIds.has(t.id));
      setGrupos(gruposData);

      // Build selector items: grupos first, then standalone torneos
      const items: SelectorItem[] = [
        ...gruposData.map(g => ({
          type: 'grupo' as const,
          id: g.id,
          nombre: g.nombre,
          categorias: g.torneos.map(t => t.categoria?.nombre).filter(Boolean).join(', '),
        })),
        ...standaloneTorneos.map(t => ({
          type: 'torneo' as const,
          id: t.id,
          nombre: t.nombre,
          categoria: t.categoria,
        })),
      ];
      setSelectorItems(items);

      // Auto-select first item
      if (items.length > 0) {
        setSelectedId(items[0].id);
        setSelectedType(items[0].type);
      }

      setLoading(false);
    }

    fetchData();

    return () => { isMounted = false; };
  }, [configured]);

  // Load posiciones when selection changes
  useEffect(() => {
    if (!selectedId || !configured) return;

    let isMounted = true;

    async function fetchPosiciones() {
      if (selectedType === 'grupo') {
        // Load general standings for grupo
        try {
          const tabla = await getTablaGeneral(selectedId, true);
          if (isMounted) {
            setTablaGeneral(tabla);
            setPosiciones([]);
          }
        } catch {
          if (isMounted) { setTablaGeneral([]); setPosiciones([]); }
        }
      } else {
        // Load torneo posiciones + check for matches under review
        const [{ data, error: fetchError }, { data: enRevision }] = await Promise.all([
          restDirect<TablaPosicion[]>('tabla_posiciones', {
            method: 'GET',
            select: '*',
            filters: { torneo_id: selectedId },
            order: { column: 'posicion', ascending: true },
            skipAuth: true,
          }),
          restDirect<any[]>('partidos', {
            method: 'GET',
            select: 'id',
            filters: { torneo_id: selectedId, resultado_en_revision: true },
            skipAuth: true,
          }),
        ]);

        if (!isMounted) return;

        setHayResultadosEnRevision((enRevision?.length ?? 0) > 0);

        if (fetchError) {
          setError(fetchError.message);
        } else if (data) {
          setPosiciones(data);
          setTablaGeneral([]);
        }
      }
      if (isMounted) setExpandedEquipo(null);
    }

    fetchPosiciones();

    return () => { isMounted = false; };
  }, [selectedId, selectedType, configured]);

  const handleSelectionChange = (value: string) => {
    const item = selectorItems.find(i => i.id === value);
    if (item) {
      setSelectedId(item.id);
      setSelectedType(item.type);
    }
  };

  if (!configured) {
    return (
      <div className="bg-white rounded-xl shadow-md p-4 text-center py-12">
        <span className="text-6xl mb-4 block">⚙️</span>
        <h2 className="text-xl font-bold text-gray-900 mb-2">
          Configuración Requerida
        </h2>
        <p className="text-gray-600">
          Configurá las variables de entorno de Supabase para ver las posiciones
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-md p-4 text-center py-12">
        <div className="animate-spin text-4xl mb-4">🏀</div>
        <p className="text-gray-600">Cargando...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl shadow-md p-4 bg-red-50 border-red-200 text-center py-12">
        <span className="text-4xl mb-4 block">❌</span>
        <h2 className="text-xl font-bold text-red-900 mb-2">Error</h2>
        <p className="text-red-700">{error}</p>
      </div>
    );
  }

  const selectedGrupo = selectedType === 'grupo' ? grupos.find(g => g.id === selectedId) : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">
          📊 Tabla de Posiciones
        </h1>

        {selectorItems.length > 1 && (
          <select
            value={selectedId}
            onChange={(e) => handleSelectionChange(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            {selectorItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.type === 'grupo'
                  ? `${item.nombre} (${item.categorias})`
                  : `${item.nombre}${item.categoria ? ` - ${item.categoria}` : ''}`
                }
              </option>
            ))}
          </select>
        )}
      </div>

      {selectorItems.length === 0 ? (
        <div className="bg-white rounded-xl shadow-md p-4 text-center py-12">
          <span className="text-6xl mb-4 block">🏆</span>
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            No hay torneos activos
          </h2>
          <p className="text-gray-600">
            Creá un torneo para ver la tabla de posiciones
          </p>
        </div>

      /* Grupo: General standings with per-category detail */
      ) : selectedType === 'grupo' && tablaGeneral.length > 0 ? (
        <div className="bg-white rounded-xl shadow-md overflow-hidden">
          {selectedGrupo && (
            <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
              <span className="text-sm text-gray-500">Tabla General — {selectedGrupo.torneos.map(t => t.categoria?.nombre).filter(Boolean).join(', ')}</span>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Pos</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Club</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PJ</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PG</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PP</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PF</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PC</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">DIF</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {tablaGeneral.map((t, index) => (
                  <>
                    <tr
                      key={t.equipo_id}
                      onClick={() => setExpandedEquipo(expandedEquipo === t.equipo_id ? null : t.equipo_id)}
                      className={`cursor-pointer hover:bg-gray-50 ${index < 4 ? 'bg-green-50' : ''} ${index >= tablaGeneral.length - 2 ? 'bg-red-50' : ''}`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold ${
                          t.posicion === 1 ? 'bg-yellow-400 text-yellow-900' :
                          t.posicion === 2 ? 'bg-gray-300 text-gray-800' :
                          t.posicion === 3 ? 'bg-orange-400 text-orange-900' :
                          'bg-gray-100 text-gray-600'
                        }`}>
                          {t.posicion}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          {t.escudo_url ? (
                            <img src={t.escudo_url} alt={t.equipo_nombre} className="w-8 h-8 object-contain" />
                          ) : (
                            <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center">🏀</div>
                          )}
                          <span className="font-medium text-gray-900">{t.nombre_corto || t.equipo_nombre}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-gray-600">{t.pj}</td>
                      <td className="px-4 py-3 text-center font-medium text-green-600">{t.pg}</td>
                      <td className="px-4 py-3 text-center font-medium text-red-600">{t.pp}</td>
                      <td className="px-4 py-3 text-center text-gray-600">{t.pf}</td>
                      <td className="px-4 py-3 text-center text-gray-600">{t.pc}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`font-medium ${t.dif > 0 ? 'text-green-600' : t.dif < 0 ? 'text-red-600' : 'text-gray-600'}`}>
                          {t.dif > 0 ? '+' : ''}{t.dif}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-bold text-gray-900">{t.pts}</span>
                      </td>
                    </tr>
                    {expandedEquipo === t.equipo_id && t.por_categoria && t.por_categoria.length > 0 && (
                      <tr key={`${t.equipo_id}-detail`}>
                        <td colSpan={9} className="px-6 py-3 bg-gray-50">
                          <div className="text-sm text-gray-600 space-y-1">
                            {t.por_categoria.map(cat => (
                              <div key={cat.torneo_id} className="flex justify-between max-w-md">
                                <span className="font-medium">{cat.categoria_nombre}</span>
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
          <div className="px-4 py-2 bg-gray-50 border-t border-gray-200">
            <p className="text-xs text-gray-400">Click en un club para ver detalle por categoría</p>
          </div>
        </div>

      /* Grupo selected but no data yet */
      ) : selectedType === 'grupo' && tablaGeneral.length === 0 ? (
        <div className="bg-white rounded-xl shadow-md p-4 text-center py-12">
          <span className="text-6xl mb-4 block">📋</span>
          <h2 className="text-xl font-bold text-gray-900 mb-2">Sin partidos jugados</h2>
          <p className="text-gray-600">La tabla se actualizará cuando se jueguen partidos</p>
        </div>

      /* Torneo: standard standings */
      ) : posiciones.length === 0 ? (
        <div className="bg-white rounded-xl shadow-md p-4 text-center py-12">
          <span className="text-6xl mb-4 block">📋</span>
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            Sin partidos jugados
          </h2>
          <p className="text-gray-600">
            La tabla se actualizará cuando se jueguen partidos
          </p>
        </div>
      ) : (
        <>
        {hayResultadosEnRevision && (
          <div className="flex items-center gap-2 px-4 py-2.5 mb-3 bg-yellow-50 border border-yellow-300 rounded-lg text-yellow-800 text-sm">
            <span>⚖️</span>
            <span>Hay resultados pendientes de revisión por protesta. La tabla es provisional hasta que se resuelvan.</span>
          </div>
        )}
        <div className="bg-white rounded-xl shadow-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Pos</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Equipo</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PJ</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PG</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PP</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PF</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PC</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">DIF</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">PTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {posiciones.map((pos, index) => (
                  <tr
                    key={pos.equipo_id}
                    className={`
                      ${index < 4 ? 'bg-green-50' : ''}
                      ${index >= posiciones.length - 2 ? 'bg-red-50' : ''}
                      hover:bg-gray-50
                    `}
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`
                        inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold
                        ${pos.posicion === 1 ? 'bg-yellow-400 text-yellow-900' : ''}
                        ${pos.posicion === 2 ? 'bg-gray-300 text-gray-800' : ''}
                        ${pos.posicion === 3 ? 'bg-orange-400 text-orange-900' : ''}
                        ${pos.posicion > 3 ? 'bg-gray-100 text-gray-600' : ''}
                      `}>
                        {pos.posicion}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        {pos.escudo_url ? (
                          <img
                            src={pos.escudo_url}
                            alt={pos.equipo_nombre}
                            className="w-8 h-8 object-contain"
                          />
                        ) : (
                          <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center">
                            🏀
                          </div>
                        )}
                        <span className="font-medium text-gray-900">
                          {pos.equipo_nombre}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center text-gray-600">{pos.pj}</td>
                    <td className="px-4 py-3 text-center font-medium text-green-600">{pos.pg}</td>
                    <td className="px-4 py-3 text-center font-medium text-red-600">{pos.pp}</td>
                    <td className="px-4 py-3 text-center text-gray-600">{pos.pf}</td>
                    <td className="px-4 py-3 text-center text-gray-600">{pos.pc}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`font-medium ${pos.dif > 0 ? 'text-green-600' : pos.dif < 0 ? 'text-red-600' : 'text-gray-600'}`}>
                        {pos.dif > 0 ? '+' : ''}{pos.dif}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="font-bold text-gray-900">{pos.pts}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-sm text-gray-600">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-green-100 rounded"></div>
          <span>Clasificación</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-red-100 rounded"></div>
          <span>Descenso</span>
        </div>
        <div className="text-gray-400">|</div>
        <span>PJ: Partidos Jugados</span>
        <span>PG: Ganados</span>
        <span>PP: Perdidos</span>
        <span>PF: Puntos a Favor</span>
        <span>PC: En Contra</span>
        <span>DIF: Diferencia</span>
        <span>PTS: Puntos</span>
      </div>
    </div>
  );
}
