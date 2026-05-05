import { useState, useEffect, useCallback } from 'react';
import { getClubGlobalStats, getCategoriasClub, type ClubGlobalStats, type JugadorStatsTorneo } from '../../services/torneo.service';

interface Props {
  clubId: string;
}

export function EstadisticasTab({ clubId }: Props) {
  const [stats, setStats] = useState<ClubGlobalStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsSortBy, setStatsSortBy] = useState<'pir' | 'puntos' | 'rebotes' | 'asistencias'>('pir');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [selectedCategoria, setSelectedCategoria] = useState<string>('');

  const loadStats = useCallback(async (categoria?: string) => {
    setStatsLoading(true);
    const data = await getClubGlobalStats(clubId, categoria || undefined);
    setStats(data);
    setStatsLoading(false);
  }, [clubId]);

  useEffect(() => {
    getCategoriasClub(clubId).then(setCategorias);
    loadStats();
  }, [clubId, loadStats]);

  const handleCategoriaChange = (newCategoria: string) => {
    setSelectedCategoria(newCategoria);
    setStats(null);
    loadStats(newCategoria);
  };

  const getSortedJugadores = (): JugadorStatsTorneo[] => {
    if (!stats) return [];
    const jugadores = [...stats.jugadores];
    switch (statsSortBy) {
      case 'puntos': return jugadores.sort((a, b) => b.puntos - a.puntos);
      case 'rebotes': return jugadores.sort((a, b) => b.rebotes - a.rebotes);
      case 'asistencias': return jugadores.sort((a, b) => b.asistencias - a.asistencias);
      default: return jugadores.sort((a, b) => b.pir - a.pir);
    }
  };

  return (
    <div className="space-y-4">
      {categorias.length > 0 && (
        <div className="bg-[var(--color-header)] rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span className="text-gray-300 text-sm">Filtrar por categoría:</span>
          <select value={selectedCategoria} onChange={e => handleCategoriaChange(e.target.value)} className="bg-gray-700 text-white text-sm rounded px-3 py-2 border border-gray-600 w-full sm:w-auto">
            <option value="">Todas las categorías</option>
            {categorias.map(cat => <option key={cat} value={cat}>{cat}</option>)}
          </select>
        </div>
      )}

      {statsLoading ? (
        <div className="bg-[var(--color-header)] rounded-xl p-8 text-center text-gray-400">Cargando estadísticas...</div>
      ) : !stats ? (
        <div className="bg-[var(--color-header)] rounded-xl p-8 text-center text-gray-400">Error al cargar estadísticas</div>
      ) : stats.partidos_jugados === 0 ? (
        <div className="bg-[var(--color-header)] rounded-xl p-8 text-center text-gray-400">
          {selectedCategoria ? `No hay partidos finalizados en la categoría ${selectedCategoria}` : 'Este club no ha jugado partidos finalizados'}
        </div>
      ) : (
        <>
          {/* Team summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-gray-800 rounded-xl p-3 text-center">
              <div className="text-2xl font-bold text-theme">{stats.partidos_jugados}</div>
              <div className="text-xs text-gray-400">PJ</div>
            </div>
            <div className="bg-gray-800 rounded-xl p-3 text-center">
              <div className="text-2xl font-bold text-green-400">{stats.victorias}</div>
              <div className="text-xs text-gray-400">Victorias</div>
            </div>
            <div className="bg-gray-800 rounded-xl p-3 text-center">
              <div className="text-2xl font-bold text-red-400">{stats.derrotas}</div>
              <div className="text-xs text-gray-400">Derrotas</div>
            </div>
            <div className="bg-gray-800 rounded-xl p-3 text-center">
              <div className="text-2xl font-bold text-theme">
                {stats.puntos_favor > stats.puntos_contra ? (
                  <span className="text-green-400">+{stats.puntos_favor - stats.puntos_contra}</span>
                ) : stats.puntos_favor < stats.puntos_contra ? (
                  <span className="text-red-400">{stats.puntos_favor - stats.puntos_contra}</span>
                ) : <span>0</span>}
              </div>
              <div className="text-xs text-gray-400">Diferencia</div>
            </div>
          </div>

          {/* Shooting stats */}
          <div className="bg-[var(--color-header)] rounded-xl p-4">
            <h3 className="text-sm font-semibold text-gray-300 mb-3">Estadísticas de Tiro</h3>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-lg font-bold text-theme">{stats.tl_convertidos}/{stats.tl_intentados}</div>
                <div className="text-xs text-gray-400">TL ({stats.tl_pct}%)</div>
              </div>
              <div>
                <div className="text-lg font-bold text-theme">{stats.t2_convertidos}/{stats.t2_intentados}</div>
                <div className="text-xs text-gray-400">T2 ({stats.t2_pct}%)</div>
              </div>
              <div>
                <div className="text-lg font-bold text-theme">{stats.t3_convertidos}/{stats.t3_intentados}</div>
                <div className="text-xs text-gray-400">T3 ({stats.t3_pct}%)</div>
              </div>
            </div>
          </div>

          {/* Secondary stats */}
          <div className="grid grid-cols-5 gap-2">
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <div className="text-lg font-bold text-theme">{stats.rebotes}</div>
              <div className="text-xs text-gray-400">REB</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <div className="text-lg font-bold text-theme">{stats.asistencias}</div>
              <div className="text-xs text-gray-400">AST</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <div className="text-lg font-bold text-theme">{stats.robos}</div>
              <div className="text-xs text-gray-400">ROB</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <div className="text-lg font-bold text-theme">{stats.bloqueos}</div>
              <div className="text-xs text-gray-400">BLQ</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <div className="text-lg font-bold text-theme">{stats.perdidas}</div>
              <div className="text-xs text-gray-400">PER</div>
            </div>
          </div>

          {/* Leaders */}
          {(stats.liderPuntos || stats.liderRebotes || stats.liderAsistencias || stats.liderPIR) && (
            <div className="bg-gradient-to-r from-yellow-600/20 to-yellow-500/10 rounded-xl p-4">
              <h3 className="text-sm font-semibold text-yellow-400 mb-3">Líderes del Club</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                {stats.liderPuntos && stats.liderPuntos.puntos > 0 && (
                  <LeaderCard foto={stats.liderPuntos.foto_url} numero={stats.liderPuntos.numero} apellido={stats.liderPuntos.apellido} stat={`${stats.liderPuntos.puntos} pts`} />
                )}
                {stats.liderRebotes && stats.liderRebotes.rebotes > 0 && (
                  <LeaderCard foto={stats.liderRebotes.foto_url} numero={stats.liderRebotes.numero} apellido={stats.liderRebotes.apellido} stat={`${stats.liderRebotes.rebotes} reb`} />
                )}
                {stats.liderAsistencias && stats.liderAsistencias.asistencias > 0 && (
                  <LeaderCard foto={stats.liderAsistencias.foto_url} numero={stats.liderAsistencias.numero} apellido={stats.liderAsistencias.apellido} stat={`${stats.liderAsistencias.asistencias} ast`} />
                )}
                {stats.liderPIR && stats.liderPIR.pir > 0 && (
                  <LeaderCard foto={stats.liderPIR.foto_url} numero={stats.liderPIR.numero} apellido={stats.liderPIR.apellido} stat={`PIR: ${stats.liderPIR.pir}`} />
                )}
              </div>
            </div>
          )}

          {/* Player stats table */}
          <div className="bg-[var(--color-header)] rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-300">Estadísticas Individuales</h3>
              <select value={statsSortBy} onChange={e => setStatsSortBy(e.target.value as typeof statsSortBy)} className="bg-gray-700 text-white text-xs rounded px-2 py-1 border border-gray-600">
                <option value="pir">Ordenar por PIR</option>
                <option value="puntos">Ordenar por Puntos</option>
                <option value="rebotes">Ordenar por Rebotes</option>
                <option value="asistencias">Ordenar por Asistencias</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-700 text-gray-300">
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
                    <tr key={j.jugador_id} className={idx % 2 === 0 ? 'bg-gray-800' : 'bg-gray-750'}>
                      <td className="p-2 font-bold text-gray-400">{j.numero}</td>
                      <td className="p-2">
                        <div className="flex items-center gap-2">
                          {j.foto_url ? (
                            <img src={j.foto_url} alt="" className="w-6 h-6 rounded-full object-cover" />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-gray-600" />
                          )}
                          <span className="text-white">{j.apellido}, {j.nombre}</span>
                        </div>
                      </td>
                      <td className="p-2 text-center text-gray-400">{j.partidos_jugados}</td>
                      <td className="p-2 text-center font-bold text-theme">{j.puntos}</td>
                      <td className="p-2 text-center text-gray-300">{j.puntos_promedio}</td>
                      <td className="p-2 text-center text-gray-300" title={`${j.tl_convertidos}/${j.tl_intentados}`}>
                        <span className="text-gray-400">{j.tl_convertidos}/{j.tl_intentados}</span> <span className="text-white">({j.tl_pct}%)</span>
                      </td>
                      <td className="p-2 text-center text-gray-300" title={`${j.t2_convertidos}/${j.t2_intentados}`}>
                        <span className="text-gray-400">{j.t2_convertidos}/{j.t2_intentados}</span> <span className="text-white">({j.t2_pct}%)</span>
                      </td>
                      <td className="p-2 text-center text-gray-300" title={`${j.t3_convertidos}/${j.t3_intentados}`}>
                        <span className="text-gray-400">{j.t3_convertidos}/{j.t3_intentados}</span> <span className="text-white">({j.t3_pct}%)</span>
                      </td>
                      <td className="p-2 text-center text-gray-300">{j.rebotes || '-'}</td>
                      <td className="p-2 text-center text-gray-300">{j.asistencias || '-'}</td>
                      <td className="p-2 text-center text-gray-300">{j.robos || '-'}</td>
                      <td className="p-2 text-center text-gray-300">{j.bloqueos || '-'}</td>
                      <td className="p-2 text-center text-gray-300">{j.perdidas || '-'}</td>
                      <td className={`p-2 text-center font-bold ${j.pir > 0 ? 'text-green-400' : j.pir < 0 ? 'text-red-400' : 'text-gray-300'}`}>{j.pir}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 text-xs text-gray-500">
              PJ = Partidos Jugados | PTS = Puntos | PPP = Puntos Por Partido | TL = Tiros Libres | T2 = Tiros de 2 | T3 = Tiros de 3 |
              REB = Rebotes | AST = Asistencias | ROB = Robos | BLQ = Bloqueos | PER = Pérdidas | PIR = Performance Index Rating
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function LeaderCard({ foto, numero, apellido, stat }: { foto: string | null; numero: number; apellido: string; stat: string }) {
  return (
    <div className="flex items-center gap-2">
      {foto ? (
        <img src={foto} alt="" className="w-8 h-8 rounded-full object-cover" />
      ) : (
        <div className="w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center text-xs text-gray-400">{numero}</div>
      )}
      <div>
        <div className="text-white font-medium">{apellido}</div>
        <div className="text-xs text-gray-400">{stat}</div>
      </div>
    </div>
  );
}
