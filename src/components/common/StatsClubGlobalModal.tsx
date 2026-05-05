import { useState, useEffect } from 'react';
import { getClubGlobalStats, getCategoriasClub, type ClubGlobalStats, type JugadorStatsTorneo } from '../../services/torneo.service';

interface Props {
  clubId: string;
  onClose: () => void;
}

export function StatsClubGlobalModal({ clubId, onClose }: Props) {
  const [stats, setStats] = useState<ClubGlobalStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'pir' | 'puntos' | 'rebotes' | 'asistencias'>('pir');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [selectedCategoria, setSelectedCategoria] = useState<string>('');

  useEffect(() => {
    loadCategorias();
    loadStats();
  }, [clubId]);

  const loadCategorias = async () => {
    const cats = await getCategoriasClub(clubId);
    setCategorias(cats);
  };

  const loadStats = async (categoria?: string) => {
    setLoading(true);
    const data = await getClubGlobalStats(clubId, categoria || undefined);
    setStats(data);
    setLoading(false);
  };

  const handleCategoriaChange = (newCategoria: string) => {
    setSelectedCategoria(newCategoria);
    loadStats(newCategoria);
  };

  const getSortedJugadores = (): JugadorStatsTorneo[] => {
    if (!stats) return [];
    const jugadores = [...stats.jugadores];
    switch (sortBy) {
      case 'puntos':
        return jugadores.sort((a, b) => b.puntos - a.puntos);
      case 'rebotes':
        return jugadores.sort((a, b) => b.rebotes - a.rebotes);
      case 'asistencias':
        return jugadores.sort((a, b) => b.asistencias - a.asistencias);
      default:
        return jugadores.sort((a, b) => b.pir - a.pir);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4">
      <div className="bg-slate-800 rounded-lg max-w-5xl w-full max-h-[85vh] overflow-hidden flex flex-col my-4">
        {/* Header */}
        <div className="bg-slate-700 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {stats?.club_escudo && (
              <img src={stats.club_escudo} alt="" className="w-10 h-10 object-contain" />
            )}
            <div>
              <h2 className="text-lg font-bold text-white">{stats?.club_nombre || 'Cargando...'}</h2>
              <p className="text-sm text-slate-400">
                Estadísticas Globales {selectedCategoria ? `- ${selectedCategoria}` : '(todas las categorías)'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-2xl">&times;</button>
        </div>

        {/* Selector de categoría */}
        {categorias.length > 0 && (
          <div className="bg-slate-700/50 px-4 py-2 flex items-center justify-between border-t border-slate-600">
            <span className="text-slate-400 text-sm">Filtrar por categoría:</span>
            <select
              value={selectedCategoria}
              onChange={e => handleCategoriaChange(e.target.value)}
              className="bg-slate-600 text-white text-sm rounded px-3 py-1.5 border border-slate-500"
            >
              <option value="">Todas las categorías</option>
              {categorias.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-slate-400">Cargando estadísticas...</div>
        ) : !stats ? (
          <div className="p-8 text-center text-slate-400">Error al cargar estadísticas</div>
        ) : stats.partidos_jugados === 0 ? (
          <div className="p-8 text-center text-slate-400">
            {selectedCategoria
              ? `No hay partidos finalizados en la categoría ${selectedCategoria}`
              : 'Este club no ha jugado partidos finalizados'}
          </div>
        ) : (
          <div className="overflow-y-auto flex-1 p-4 space-y-4">
            {/* Resumen del club */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-white">{stats.partidos_jugados}</div>
                <div className="text-xs text-slate-400">PJ</div>
              </div>
              <div className="bg-slate-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-green-400">{stats.victorias}</div>
                <div className="text-xs text-slate-400">Victorias</div>
              </div>
              <div className="bg-slate-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-red-400">{stats.derrotas}</div>
                <div className="text-xs text-slate-400">Derrotas</div>
              </div>
              <div className="bg-slate-700 rounded p-3 text-center">
                <div className="text-2xl font-bold text-white">
                  {stats.puntos_favor > stats.puntos_contra ? (
                    <span className="text-green-400">+{stats.puntos_favor - stats.puntos_contra}</span>
                  ) : stats.puntos_favor < stats.puntos_contra ? (
                    <span className="text-red-400">{stats.puntos_favor - stats.puntos_contra}</span>
                  ) : (
                    <span>0</span>
                  )}
                </div>
                <div className="text-xs text-slate-400">Diferencia</div>
              </div>
            </div>

            {/* Stats de tiro */}
            <div className="bg-slate-700 rounded p-3">
              <h3 className="text-sm font-semibold text-slate-300 mb-2">Estadísticas de Tiro</h3>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-lg font-bold text-white">{stats.tl_convertidos}/{stats.tl_intentados}</div>
                  <div className="text-xs text-slate-400">TL ({stats.tl_pct}%)</div>
                </div>
                <div>
                  <div className="text-lg font-bold text-white">{stats.t2_convertidos}/{stats.t2_intentados}</div>
                  <div className="text-xs text-slate-400">T2 ({stats.t2_pct}%)</div>
                </div>
                <div>
                  <div className="text-lg font-bold text-white">{stats.t3_convertidos}/{stats.t3_intentados}</div>
                  <div className="text-xs text-slate-400">T3 ({stats.t3_pct}%)</div>
                </div>
              </div>
            </div>

            {/* Stats secundarias */}
            <div className="grid grid-cols-5 gap-2">
              <div className="bg-slate-700 rounded p-2 text-center">
                <div className="text-lg font-bold text-white">{stats.rebotes}</div>
                <div className="text-xs text-slate-400">REB</div>
              </div>
              <div className="bg-slate-700 rounded p-2 text-center">
                <div className="text-lg font-bold text-white">{stats.asistencias}</div>
                <div className="text-xs text-slate-400">AST</div>
              </div>
              <div className="bg-slate-700 rounded p-2 text-center">
                <div className="text-lg font-bold text-white">{stats.robos}</div>
                <div className="text-xs text-slate-400">ROB</div>
              </div>
              <div className="bg-slate-700 rounded p-2 text-center">
                <div className="text-lg font-bold text-white">{stats.bloqueos}</div>
                <div className="text-xs text-slate-400">BLQ</div>
              </div>
              <div className="bg-slate-700 rounded p-2 text-center">
                <div className="text-lg font-bold text-white">{stats.perdidas}</div>
                <div className="text-xs text-slate-400">PER</div>
              </div>
            </div>

            {/* Líderes */}
            {(stats.liderPuntos || stats.liderRebotes || stats.liderAsistencias || stats.liderPIR) && (
              <div className="bg-gradient-to-r from-yellow-600/20 to-yellow-500/10 rounded p-3">
                <h3 className="text-sm font-semibold text-yellow-400 mb-2">Líderes del Club</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  {stats.liderPuntos && stats.liderPuntos.puntos > 0 && (
                    <div className="flex items-center gap-2">
                      {stats.liderPuntos.foto_url ? (
                        <img src={stats.liderPuntos.foto_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-600 flex items-center justify-center text-xs text-slate-400">
                          {stats.liderPuntos.numero}
                        </div>
                      )}
                      <div>
                        <div className="text-white font-medium">{stats.liderPuntos.apellido}</div>
                        <div className="text-xs text-slate-400">{stats.liderPuntos.puntos} pts</div>
                      </div>
                    </div>
                  )}
                  {stats.liderRebotes && stats.liderRebotes.rebotes > 0 && (
                    <div className="flex items-center gap-2">
                      {stats.liderRebotes.foto_url ? (
                        <img src={stats.liderRebotes.foto_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-600 flex items-center justify-center text-xs text-slate-400">
                          {stats.liderRebotes.numero}
                        </div>
                      )}
                      <div>
                        <div className="text-white font-medium">{stats.liderRebotes.apellido}</div>
                        <div className="text-xs text-slate-400">{stats.liderRebotes.rebotes} reb</div>
                      </div>
                    </div>
                  )}
                  {stats.liderAsistencias && stats.liderAsistencias.asistencias > 0 && (
                    <div className="flex items-center gap-2">
                      {stats.liderAsistencias.foto_url ? (
                        <img src={stats.liderAsistencias.foto_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-600 flex items-center justify-center text-xs text-slate-400">
                          {stats.liderAsistencias.numero}
                        </div>
                      )}
                      <div>
                        <div className="text-white font-medium">{stats.liderAsistencias.apellido}</div>
                        <div className="text-xs text-slate-400">{stats.liderAsistencias.asistencias} ast</div>
                      </div>
                    </div>
                  )}
                  {stats.liderPIR && stats.liderPIR.pir > 0 && (
                    <div className="flex items-center gap-2">
                      {stats.liderPIR.foto_url ? (
                        <img src={stats.liderPIR.foto_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-600 flex items-center justify-center text-xs text-slate-400">
                          {stats.liderPIR.numero}
                        </div>
                      )}
                      <div>
                        <div className="text-white font-medium">{stats.liderPIR.apellido}</div>
                        <div className="text-xs text-slate-400">PIR: {stats.liderPIR.pir}</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tabla de jugadores */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate-300">Estadísticas Individuales</h3>
                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as typeof sortBy)}
                  className="bg-slate-700 text-white text-xs rounded px-2 py-1 border border-slate-600"
                >
                  <option value="pir">Ordenar por PIR</option>
                  <option value="puntos">Ordenar por Puntos</option>
                  <option value="rebotes">Ordenar por Rebotes</option>
                  <option value="asistencias">Ordenar por Asistencias</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-700 text-slate-300">
                      <th className="p-2 text-left">#</th>
                      <th className="p-2 text-left">Jugador</th>
                      <th className="p-2 text-center">PJ</th>
                      <th className="p-2 text-center">PTS</th>
                      <th className="p-2 text-center">PPP</th>
                      <th className="p-2 text-center">TL (Conv/Lanz)</th>
                      <th className="p-2 text-center">T2 (Conv/Lanz)</th>
                      <th className="p-2 text-center">T3 (Conv/Lanz)</th>
                      <th className="p-2 text-center">REB</th>
                      <th className="p-2 text-center">AST</th>
                      <th className="p-2 text-center">ROB</th>
                      <th className="p-2 text-center">BLQ</th>
                      <th className="p-2 text-center">PER</th>
                      <th className="p-2 text-center">PIR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {getSortedJugadores().map((j, idx) => (
                      <tr key={j.jugador_id} className={idx % 2 === 0 ? 'bg-slate-800' : 'bg-slate-750'}>
                        <td className="p-2 font-bold text-slate-400">{j.numero}</td>
                        <td className="p-2">
                          <div className="flex items-center gap-2">
                            {j.foto_url ? (
                              <img src={j.foto_url} alt="" className="w-6 h-6 rounded-full object-cover" />
                            ) : (
                              <div className="w-6 h-6 rounded-full bg-slate-600" />
                            )}
                            <span className="text-white">{j.apellido}, {j.nombre}</span>
                          </div>
                        </td>
                        <td className="p-2 text-center text-slate-400">{j.partidos_jugados}</td>
                        <td className="p-2 text-center font-bold text-white">{j.puntos}</td>
                        <td className="p-2 text-center text-slate-300">{j.puntos_promedio}</td>
                        <td className="p-2 text-center text-slate-300" title={`${j.tl_convertidos}/${j.tl_intentados}`}>
                          <span className="text-slate-400">{j.tl_convertidos}/{j.tl_intentados}</span> <span className="text-white">({j.tl_pct}%)</span>
                        </td>
                        <td className="p-2 text-center text-slate-300" title={`${j.t2_convertidos}/${j.t2_intentados}`}>
                          <span className="text-slate-400">{j.t2_convertidos}/{j.t2_intentados}</span> <span className="text-white">({j.t2_pct}%)</span>
                        </td>
                        <td className="p-2 text-center text-slate-300" title={`${j.t3_convertidos}/${j.t3_intentados}`}>
                          <span className="text-slate-400">{j.t3_convertidos}/{j.t3_intentados}</span> <span className="text-white">({j.t3_pct}%)</span>
                        </td>
                        <td className="p-2 text-center text-slate-300">{j.rebotes || '-'}</td>
                        <td className="p-2 text-center text-slate-300">{j.asistencias || '-'}</td>
                        <td className="p-2 text-center text-slate-300">{j.robos || '-'}</td>
                        <td className="p-2 text-center text-slate-300">{j.bloqueos || '-'}</td>
                        <td className="p-2 text-center text-slate-300">{j.perdidas || '-'}</td>
                        <td className={`p-2 text-center font-bold ${j.pir > 0 ? 'text-green-400' : j.pir < 0 ? 'text-red-400' : 'text-slate-300'}`}>
                          {j.pir}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-2 text-xs text-slate-500">
                PJ = Partidos Jugados | PTS = Puntos | PPP = Puntos Por Partido | TL = Tiros Libres | T2 = Tiros de 2 | T3 = Tiros de 3 |
                REB = Rebotes | AST = Asistencias | ROB = Robos | BLQ = Bloqueos | PER = Pérdidas | PIR = Performance Index Rating
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
