import { useState, useEffect } from 'react';
import { getEstadisticasCarrera, getEstadisticasPorTorneo, getEstadisticasVivasJugador, resolveJugadorDni } from '../../services/jugador-public.service';
import { generateStatsImage, downloadBlob } from '../../utils/statsImageGenerator';
import type { EstadisticasAcumuladasJugador, EstadisticasTorneoJugador } from '../../types';

interface Props {
  orgId: string;
  orgLogoUrl?: string;
  jugadorId: string;
  jugadorNombre: string;
  jugadorApellido: string;
  jugadorFotoUrl?: string | null;
  equipoNombre?: string;
  onClose: () => void;
}

function avg(total: number, games: number): string {
  if (games === 0) return '0';
  return (total / games).toFixed(1);
}

function pct(made: number, att: number): string {
  if (att === 0) return '-';
  return (made / att * 100).toFixed(1) + '%';
}

export function PlayerStatsModal({ orgId, orgLogoUrl, jugadorId, jugadorNombre, jugadorApellido, jugadorFotoUrl, equipoNombre, onClose }: Props) {
  const [carrera, setCarrera] = useState<EstadisticasAcumuladasJugador | null>(null);
  const [torneos, setTorneos] = useState<EstadisticasTorneoJugador[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTorneoId, setSelectedTorneoId] = useState<string | null>(null);
  const [isLiveStats, setIsLiveStats] = useState(false);
  const [downloading, setDownloading] = useState<'post' | 'story' | null>(null);

  useEffect(() => {
    loadStats();
  }, [orgId, jugadorId]);

  const loadStats = async () => {
    setLoading(true);
    setIsLiveStats(false);

    const dni = await resolveJugadorDni(orgId, jugadorId, jugadorNombre, jugadorApellido);

    if (dni) {
      const [carreraData, torneosData] = await Promise.all([
        getEstadisticasCarrera(orgId, dni),
        getEstadisticasPorTorneo(orgId, dni),
      ]);

      if (carreraData) {
        setCarrera(carreraData);
        setTorneos(torneosData);
        setLoading(false);
        return;
      }
    }

    const liveStats = await getEstadisticasVivasJugador(orgId, jugadorId, jugadorNombre, jugadorApellido);
    setCarrera(liveStats);
    setTorneos([]);
    setIsLiveStats(true);
    setLoading(false);
  };

  const handleDownload = async (format: 'post' | 'story') => {
    if (!statsToShow) return;
    setDownloading(format);
    try {
      const blob = await generateStatsImage({
        playerName: jugadorNombre,
        playerLastName: jugadorApellido,
        equipoNombre,
        stats: statsToShow,
        playerFotoUrl: jugadorFotoUrl,
        orgLogoUrl,
        format,
      });
      const suffix = format === 'post' ? '1080x1080' : '1080x1920';
      downloadBlob(blob, `${jugadorApellido}_${jugadorNombre}_stats_${suffix}.png`);
    } catch (err) {
      console.error('Error generating image:', err);
    } finally {
      setDownloading(null);
    }
  };

  const statsToShow = selectedTorneoId
    ? torneos.find(t => t.torneo_id === selectedTorneoId) || null
    : carrera;

  const pj = statsToShow?.partidos_jugados || 0;

  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto" onClick={onClose}>
      <div className="min-h-full flex items-center justify-center p-4">
        <div
          className="bg-slate-800 rounded-lg max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col my-4"
          onClick={e => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-slate-700 p-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white">
                🏐 {jugadorApellido}, {jugadorNombre}
              </h2>
              {equipoNombre && <div className="text-sm text-slate-400">{equipoNombre}</div>}
            </div>
            <button onClick={onClose} className="text-slate-400 hover:text-white text-2xl cursor-pointer">&times;</button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-slate-400">Cargando estadísticas...</div>
          ) : !carrera ? (
            <div className="p-8 text-center text-slate-400">
              Este jugador aún no tiene participaciones registradas
            </div>
          ) : (
            <div className="overflow-y-auto flex-1 p-4 space-y-4">
              {isLiveStats && (
                <div className="bg-blue-900/30 border border-blue-700/50 rounded px-3 py-2 text-xs text-blue-300">
                  Estadísticas del torneo en curso. Se consolidarán al finalizar el torneo.
                </div>
              )}

              {torneos.length > 0 && (
                <div>
                  <select
                    value={selectedTorneoId || ''}
                    onChange={e => setSelectedTorneoId(e.target.value || null)}
                    className="w-full bg-slate-700 text-white rounded px-3 py-2 text-sm border border-slate-600"
                  >
                    <option value="">Carrera completa ({carrera.torneos_jugados} torneos)</option>
                    {torneos.map(t => (
                      <option key={t.torneo_id} value={t.torneo_id || ''}>
                        {t.torneo_nombre} - {t.equipo_nombre} ({t.temporada})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {statsToShow && (
                <>
                  {/* Overview cards */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    <StatCard label="PJ" value={pj} />
                    <StatCard label="Aces/PJ" value={avg(statsToShow.aces, pj)} highlight />
                    <StatCard label="Bloq/PJ" value={avg(statsToShow.bloqueos, pj)} />
                    <StatCard label="Aces" value={statsToShow.aces} />
                    <StatCard label="Bloq" value={statsToShow.bloqueos} />
                    <StatCard label="E.Saque" value={statsToShow.errores_saque} />
                  </div>

                  {/* Stats básicas */}
                  <div className="bg-slate-700/50 rounded p-3">
                    <h3 className="text-xs text-slate-400 mb-2 uppercase tracking-wider">Saque</h3>
                    <div className="grid grid-cols-3 gap-3 text-center text-sm">
                      <div>
                        <div className="text-yellow-400 font-bold text-lg">{statsToShow.aces}</div>
                        <div className="text-[10px] text-slate-500">Aces</div>
                        <div className="text-[10px] text-slate-400">{avg(statsToShow.aces, pj)}/PJ</div>
                      </div>
                      <div>
                        <div className="text-red-400 font-bold text-lg">{statsToShow.errores_saque}</div>
                        <div className="text-[10px] text-slate-500">Err. Saque</div>
                        <div className="text-[10px] text-slate-400">{avg(statsToShow.errores_saque, pj)}/PJ</div>
                      </div>
                      <div>
                        <div className="text-green-400 font-bold text-lg">
                          {pct(statsToShow.aces, statsToShow.aces + statsToShow.errores_saque)}
                        </div>
                        <div className="text-[10px] text-slate-500">Efic. Saque</div>
                      </div>
                    </div>
                  </div>

                  {/* Stats avanzadas */}
                  <div className="bg-slate-700/50 rounded p-3">
                    <h3 className="text-xs text-slate-400 mb-2 uppercase tracking-wider">Ataque y Bloqueo</h3>
                    <div className="grid grid-cols-4 gap-2 text-center text-sm">
                      <MiniStat label="Ataques" value={statsToShow.ataques} />
                      <MiniStat label="Atq++" value={statsToShow.ataques_positivos} />
                      <MiniStat label="Err.Atq" value={statsToShow.errores_ataque} />
                      <MiniStat label="Bloq" value={statsToShow.bloqueos} />
                    </div>
                  </div>

                  {/* Recepción */}
                  {statsToShow.recepciones > 0 && (
                    <div className="bg-slate-700/50 rounded p-3">
                      <h3 className="text-xs text-slate-400 mb-2 uppercase tracking-wider">Recepción</h3>
                      <div className="grid grid-cols-4 gap-2 text-center text-sm">
                        <MiniStat label="Total" value={statsToShow.recepciones} />
                        <MiniStat label="Exc." value={statsToShow.recepciones_excelente} />
                        <MiniStat label="Pos." value={statsToShow.recepciones_positivas} />
                        <MiniStat label="Error" value={statsToShow.recepciones_error} />
                      </div>
                    </div>
                  )}

                  {/* Disciplina */}
                  {(statsToShow.tarjetas_amarillas > 0 || statsToShow.tarjetas_rojas > 0) && (
                    <div className="bg-slate-700/50 rounded p-3">
                      <h3 className="text-xs text-slate-400 mb-2 uppercase tracking-wider">Disciplina</h3>
                      <div className="flex gap-4 text-sm">
                        <div className="text-center">
                          <div className="text-yellow-400 font-bold">{statsToShow.tarjetas_amarillas}</div>
                          <div className="text-[10px] text-slate-500">🟨 Amarillas</div>
                        </div>
                        <div className="text-center">
                          <div className="text-red-500 font-bold">{statsToShow.tarjetas_rojas}</div>
                          <div className="text-[10px] text-slate-500">🟥 Rojas</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Download buttons */}
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDownload('post')}
                      disabled={downloading !== null}
                      className="flex-1 bg-orange-600 hover:bg-orange-700 disabled:bg-slate-600 text-white text-sm font-medium py-2.5 px-4 rounded transition-colors cursor-pointer disabled:cursor-wait"
                    >
                      {downloading === 'post' ? 'Generando...' : 'Descargar Post'}
                    </button>
                    <button
                      onClick={() => handleDownload('story')}
                      disabled={downloading !== null}
                      className="flex-1 bg-orange-600 hover:bg-orange-700 disabled:bg-slate-600 text-white text-sm font-medium py-2.5 px-4 rounded transition-colors cursor-pointer disabled:cursor-wait"
                    >
                      {downloading === 'story' ? 'Generando...' : 'Descargar Historia'}
                    </button>
                  </div>

                  {/* Per-tournament table */}
                  {!selectedTorneoId && torneos.length > 1 && (
                    <div className="bg-slate-700/50 rounded p-3">
                      <h3 className="text-xs text-slate-400 mb-2 uppercase tracking-wider">Por Torneo</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead>
                            <tr className="text-xs text-slate-400 border-b border-slate-600">
                              <th className="pb-2 pr-2">Torneo</th>
                              <th className="pb-2 px-1 text-center">PJ</th>
                              <th className="pb-2 px-1 text-center">Aces</th>
                              <th className="pb-2 px-1 text-center">Bloq</th>
                              <th className="pb-2 px-1 text-center">Atq</th>
                            </tr>
                          </thead>
                          <tbody>
                            {torneos.map(t => (
                              <tr
                                key={t.torneo_id}
                                className="border-b border-slate-700/50 text-slate-300 hover:bg-slate-700/30 cursor-pointer"
                                onClick={() => setSelectedTorneoId(t.torneo_id)}
                              >
                                <td className="py-1.5 pr-2 truncate max-w-[160px]" title={t.torneo_nombre}>
                                  {t.torneo_nombre}
                                </td>
                                <td className="py-1.5 px-1 text-center">{t.partidos_jugados}</td>
                                <td className="py-1.5 px-1 text-center text-yellow-400">{t.aces}</td>
                                <td className="py-1.5 px-1 text-center text-blue-400">{t.bloqueos}</td>
                                <td className="py-1.5 px-1 text-center">{t.ataques}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, highlight }: { label: string; value: number | string; highlight?: boolean }) {
  return (
    <div className="bg-slate-700 rounded p-2 text-center">
      <div className={`text-lg font-bold ${highlight ? 'text-amber-400' : 'text-white'}`}>{value}</div>
      <div className="text-[10px] text-slate-400">{label}</div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-white font-semibold">{value}</div>
      <div className="text-[10px] text-slate-500">{label}</div>
    </div>
  );
}
