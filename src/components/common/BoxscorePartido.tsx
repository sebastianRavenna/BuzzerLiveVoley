import { useState } from 'react';

interface JugadorStats {
  id: string;
  numero: number;
  nombre: string;
  apellido: string;
  foto_url?: string;
  puntos: number;
  // Shooting
  tl_int: number;
  tl_conv: number;
  tl_pct: number;
  t2_int: number;
  t2_conv: number;
  t2_pct: number;
  t3_int: number;
  t3_conv: number;
  t3_pct: number;
  // Secondary
  rebotes: number;
  rebotes_ofensivos: number;
  rebotes_defensivos: number;
  asistencias: number;
  robos: number;
  bloqueos: number;
  bloqueos_recibidos: number;
  perdidas: number;
  faltas: number;
  faltas_recibidas?: number;
  // Calculated
  pir: number;
  minutos: string;
  // Status indicators
  esCapitan?: boolean;
  esTitular?: boolean;
  descalificado?: boolean;
  expulsadoDirecto?: boolean;
}

interface EntrenadorStats {
  id: string;
  nombre: string;
  apellido: string;
  rol?: string;
  faltasTecnicas: number;
  faltasBanco: number; // only on first coach (team-level)
  descalificado: boolean;
  expulsadoDirecto: boolean;
}

interface TiemposMuertoPeriodo {
  usados: number;
  maximo: number;
  label: string; // "1T", "2T", "OT1", etc.
}

interface EquipoStats {
  nombre: string;
  nombreCorto: string;
  puntos: number;
  jugadores: JugadorStats[];
  // Totals
  totales: {
    puntos: number;
    tl_int: number;
    tl_conv: number;
    tl_pct: number;
    t2_int: number;
    t2_conv: number;
    t2_pct: number;
    t3_int: number;
    t3_conv: number;
    t3_pct: number;
    rebotes: number;
    rebotes_ofensivos: number;
    rebotes_defensivos: number;
    asistencias: number;
    robos: number;
    bloqueos: number;
    bloqueos_recibidos: number;
    perdidas: number;
    faltas: number;
    faltas_recibidas?: number;
    pir: number;
  };
  mvp: JugadorStats | null;
  entrenadores?: EntrenadorStats[];
  tiemposMuertosPorPeriodo?: TiemposMuertoPeriodo[];
}

interface BoxscorePartidoProps {
  local: EquipoStats;
  visitante: EquipoStats;
  showMinutos?: boolean;
  showAdvanced?: boolean;
}

// Render timeout dots for a period: ●●○ format
function TimeoutDots({ periodo }: { periodo: TiemposMuertoPeriodo }) {
  const dots = [];
  for (let i = 0; i < periodo.maximo; i++) {
    dots.push(
      <span key={i} className={i < periodo.usados ? 'text-purple-400' : 'text-slate-600'}>
        {i < periodo.usados ? '●' : '○'}
      </span>
    );
  }
  return (
    <span className="inline-flex gap-px text-xs font-mono" title={`${periodo.label}: ${periodo.usados}/${periodo.maximo}`}>
      {dots}
    </span>
  );
}

export function BoxscorePartido({ local, visitante, showMinutos = false, showAdvanced = true }: BoxscorePartidoProps) {
  const [equipoActivo, setEquipoActivo] = useState<'local' | 'visitante'>('local');
  const equipo = equipoActivo === 'local' ? local : visitante;

  // Find best in each category
  const getBest = (jugadores: JugadorStats[], key: keyof JugadorStats) => {
    if (jugadores.length === 0) return null;
    return jugadores.reduce((best, j) =>
      (j[key] as number) > (best[key] as number) ? j : best
    , jugadores[0]);
  };

  const bestPts = getBest(equipo.jugadores, 'puntos');

  const hasCoachData = equipo.entrenadores && equipo.entrenadores.length > 0;
  const totalTMUsados = equipo.tiemposMuertosPorPeriodo?.reduce((sum, p) => sum + p.usados, 0) ?? 0;
  const totalTMMaximo = equipo.tiemposMuertosPorPeriodo?.reduce((sum, p) => sum + p.maximo, 0) ?? 0;

  return (
    <div className="bg-slate-800 rounded-lg overflow-hidden shadow-xl">
      {/* Team selector tabs */}
      <div className="flex border-b border-slate-600">
        <button
          onClick={() => setEquipoActivo('local')}
          className={`flex-1 py-3 px-4 text-sm font-bold transition-colors ${
            equipoActivo === 'local'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
          }`}
        >
          {local.nombreCorto} ({local.puntos})
        </button>
        <button
          onClick={() => setEquipoActivo('visitante')}
          className={`flex-1 py-3 px-4 text-sm font-bold transition-colors ${
            equipoActivo === 'visitante'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
          }`}
        >
          {visitante.nombreCorto} ({visitante.puntos})
        </button>
      </div>

      {/* MVP and Leaders */}
      {equipo.mvp && (
        <div className="p-3 bg-gradient-to-r from-amber-500/20 via-yellow-500/10 to-transparent border-b border-slate-600">
          <div className="flex items-center gap-3 flex-wrap">
            {/* MVP Photo */}
            {equipo.mvp.foto_url ? (
              <img
                src={equipo.mvp.foto_url}
                alt={equipo.mvp.apellido}
                className="w-10 h-10 rounded-full object-cover border-2 border-yellow-500"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-slate-600 flex items-center justify-center border-2 border-yellow-500">
                <span className="text-yellow-500 text-lg">★</span>
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-yellow-400 font-bold text-sm">★ MVP:</span>
                <span className="text-white font-bold">
                  {equipo.mvp.apellido}, {equipo.mvp.nombre}
                </span>
                <span className="text-yellow-400 font-bold">({equipo.mvp.pir} PIR)</span>
              </div>
              <div className="text-xs text-slate-300">
                {bestPts && <span>PTS: {bestPts.apellido} ({bestPts.puntos})</span>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stats table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-700 text-slate-200">
              <th className="py-2 px-2 text-left sticky left-0 bg-slate-700 z-10">#</th>
              <th className="py-2 px-2 text-left sticky left-8 bg-slate-700 z-10">Jugador</th>
              {showMinutos && <th className="py-2 px-2 text-center">MIN</th>}
              {!showAdvanced && <>
              <th className="py-2 px-2 text-center text-emerald-300" title="Puntos de Tiros Libres">1pt</th>
              <th className="py-2 px-2 text-center text-emerald-300" title="Puntos de Tiros de 2">2pts</th>
              <th className="py-2 px-2 text-center text-emerald-300" title="Puntos de Tiros de 3">3pts</th>
              </>}
              <th className="py-2 px-2 text-center font-bold text-white bg-slate-600">{showAdvanced ? 'PTS' : 'Tot'}</th>
              {showAdvanced && <>
              {/* Tiros Libres */}
              <th className="py-2 px-2 text-center text-emerald-300" title="Tiros Libres Conv/Int">TL</th>
              <th className="py-2 px-2 text-center text-emerald-400" title="% Tiros Libres">%</th>
              {/* Tiros de 2 */}
              <th className="py-2 px-2 text-center text-emerald-300" title="Tiros de 2 Conv/Int">T2</th>
              <th className="py-2 px-2 text-center text-emerald-400" title="% Tiros de 2">%</th>
              {/* Tiros de 3 */}
              <th className="py-2 px-2 text-center text-emerald-300" title="Tiros de 3 Conv/Int">T3</th>
              <th className="py-2 px-2 text-center text-emerald-400" title="% Tiros de 3">%</th>
              {/* Rebotes */}
              <th className="py-2 px-2 text-center text-sky-300" title="Rebotes Ofensivos">RO</th>
              <th className="py-2 px-2 text-center text-sky-300" title="Rebotes Defensivos">RD</th>
              {/* Otras stats */}
              <th className="py-2 px-2 text-center text-sky-300" title="Asistencias">AST</th>
              <th className="py-2 px-2 text-center text-sky-300" title="Robos">ROB</th>
              <th className="py-2 px-2 text-center text-sky-300" title="Bloqueos">BLQ</th>
              <th className="py-2 px-2 text-center text-orange-300" title="Bloqueos Recibidos">BR</th>
              <th className="py-2 px-2 text-center text-amber-300" title="Pérdidas">PER</th>
              </>}
              <th className="py-2 px-2 text-center text-red-300" title="Faltas Personales">FP</th>
              {showAdvanced && <th className="py-2 px-2 text-center text-pink-300" title="Faltas Recibidas">FR</th>}
              {showAdvanced && <th className="py-2 px-2 text-center font-bold text-yellow-300 bg-slate-600" title="Performance Index Rating">PIR</th>}
            </tr>
          </thead>
          <tbody>
            {equipo.jugadores.map((j, idx) => (
              <tr
                key={j.id}
                className={`border-b border-slate-700 ${
                  j.id === equipo.mvp?.id
                    ? 'bg-yellow-500/10'
                    : idx % 2 === 0
                      ? 'bg-slate-800'
                      : 'bg-slate-750'
                } hover:bg-slate-600/50 transition-colors`}
              >
                <td className="py-2 px-2 text-center font-bold text-slate-200 sticky left-0 bg-inherit z-10">{j.numero}</td>
                <td className="py-2 px-2 sticky left-8 bg-inherit z-10 whitespace-nowrap text-slate-100">
                  {j.esTitular && <span className="text-white font-bold">*</span>}
                  {j.apellido}
                  {j.esCapitan && <span className="ml-1 text-orange-400 font-bold">C</span>}
                  {j.expulsadoDirecto
                    ? <span className="ml-1 text-red-400 font-bold text-[10px]">(D)</span>
                    : j.descalificado
                      ? <span className="ml-1 text-orange-500 font-bold text-[10px]">(GD)</span>
                      : null}
                  {j.id === equipo.mvp?.id && <span className="ml-1 text-yellow-400">★</span>}
                </td>
                {showMinutos && <td className="py-2 px-2 text-center text-slate-400">{j.minutos}</td>}
                {!showAdvanced && <>
                <td className="py-2 px-2 text-center text-slate-200">{j.tl_conv || '-'}</td>
                <td className="py-2 px-2 text-center text-slate-200">{j.t2_conv ? j.t2_conv * 2 : '-'}</td>
                <td className="py-2 px-2 text-center text-slate-200">{j.t3_conv ? j.t3_conv * 3 : '-'}</td>
                </>}
                <td className="py-2 px-2 text-center font-bold text-white bg-slate-700/50">{j.puntos}</td>
                {showAdvanced && <>
                {/* Tiros Libres */}
                <td className="py-2 px-2 text-center text-slate-200">{j.tl_conv}/{j.tl_int}</td>
                <td className="py-2 px-2 text-center text-slate-400">{j.tl_int > 0 ? `${j.tl_pct}%` : '-'}</td>
                {/* Tiros de 2 */}
                <td className="py-2 px-2 text-center text-slate-200">{j.t2_conv}/{j.t2_int}</td>
                <td className="py-2 px-2 text-center text-slate-400">{j.t2_int > 0 ? `${j.t2_pct}%` : '-'}</td>
                {/* Tiros de 3 */}
                <td className="py-2 px-2 text-center text-slate-200">{j.t3_conv}/{j.t3_int}</td>
                <td className="py-2 px-2 text-center text-slate-400">{j.t3_int > 0 ? `${j.t3_pct}%` : '-'}</td>
                {/* Rebotes */}
                <td className="py-2 px-2 text-center text-slate-200">{j.rebotes_ofensivos || '-'}</td>
                <td className="py-2 px-2 text-center text-slate-200">{j.rebotes_defensivos || '-'}</td>
                {/* Otras stats */}
                <td className="py-2 px-2 text-center text-slate-200">{j.asistencias || '-'}</td>
                <td className="py-2 px-2 text-center text-slate-200">{j.robos || '-'}</td>
                <td className="py-2 px-2 text-center text-slate-200">{j.bloqueos || '-'}</td>
                <td className="py-2 px-2 text-center text-slate-200">{j.bloqueos_recibidos || '-'}</td>
                <td className="py-2 px-2 text-center text-slate-200">{j.perdidas || '-'}</td>
                </>}
                <td className="py-2 px-2 text-center text-slate-200">{j.faltas || '-'}</td>
                {showAdvanced && <td className="py-2 px-2 text-center text-slate-200">{j.faltas_recibidas || '-'}</td>}
                {showAdvanced && <td className={`py-2 px-2 text-center font-bold bg-slate-700/50 ${
                  j.pir > 0 ? 'text-green-400' : j.pir < 0 ? 'text-red-400' : 'text-slate-300'
                }`}>
                  {j.pir}
                </td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-600 font-bold text-white">
              <td className="py-2 px-2 sticky left-0 bg-slate-600 z-10" colSpan={2}>TOTAL</td>
              {showMinutos && <td className="py-2 px-2 text-center">-</td>}
              {!showAdvanced && <>
              <td className="py-2 px-2 text-center">{equipo.totales.tl_conv || 0}</td>
              <td className="py-2 px-2 text-center">{(equipo.totales.t2_conv || 0) * 2}</td>
              <td className="py-2 px-2 text-center">{(equipo.totales.t3_conv || 0) * 3}</td>
              </>}
              <td className="py-2 px-2 text-center bg-slate-500">{equipo.totales.puntos}</td>
              {showAdvanced && <>
              {/* Tiros Libres */}
              <td className="py-2 px-2 text-center">{equipo.totales.tl_conv}/{equipo.totales.tl_int}</td>
              <td className="py-2 px-2 text-center text-emerald-300">{equipo.totales.tl_pct}%</td>
              {/* Tiros de 2 */}
              <td className="py-2 px-2 text-center">{equipo.totales.t2_conv}/{equipo.totales.t2_int}</td>
              <td className="py-2 px-2 text-center text-emerald-300">{equipo.totales.t2_pct}%</td>
              {/* Tiros de 3 */}
              <td className="py-2 px-2 text-center">{equipo.totales.t3_conv}/{equipo.totales.t3_int}</td>
              <td className="py-2 px-2 text-center text-emerald-300">{equipo.totales.t3_pct}%</td>
              {/* Rebotes */}
              <td className="py-2 px-2 text-center">{equipo.totales.rebotes_ofensivos || 0}</td>
              <td className="py-2 px-2 text-center">{equipo.totales.rebotes_defensivos || 0}</td>
              {/* Otras stats */}
              <td className="py-2 px-2 text-center">{equipo.totales.asistencias}</td>
              <td className="py-2 px-2 text-center">{equipo.totales.robos}</td>
              <td className="py-2 px-2 text-center">{equipo.totales.bloqueos}</td>
              <td className="py-2 px-2 text-center">{equipo.totales.bloqueos_recibidos || 0}</td>
              <td className="py-2 px-2 text-center">{equipo.totales.perdidas}</td>
              </>}
              <td className="py-2 px-2 text-center">{equipo.totales.faltas}</td>
              {showAdvanced && <td className="py-2 px-2 text-center">{equipo.totales.faltas_recibidas || 0}</td>}
              {showAdvanced && <td className="py-2 px-2 text-center text-yellow-300 bg-slate-500">{equipo.totales.pir}</td>}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Entrenadores section */}
      {hasCoachData && (
        <div className="border-t border-slate-600">
          <div className="bg-slate-700 px-3 py-2">
            <span className="text-xs font-bold text-slate-200 uppercase">Entrenadores</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-700/50 text-slate-300">
                  <th className="py-1.5 px-3 text-left">Nombre</th>
                  <th className="py-1.5 px-2 text-center text-red-300">Faltas</th>
                  <th className="py-1.5 px-3 text-left text-purple-300">Tiempos Muertos</th>
                </tr>
              </thead>
              <tbody>
                {equipo.entrenadores!.map((e, idx) => {
                  const totalFaltas = e.faltasTecnicas + e.faltasBanco;
                  const isFirst = idx === 0;
                  return (
                    <tr key={e.id} className={`border-b border-slate-700 ${idx % 2 === 0 ? 'bg-slate-800' : 'bg-slate-750'}`}>
                      <td className="py-2 px-3 text-slate-100 whitespace-nowrap">
                        {e.apellido}, {e.nombre}
                        <span className="ml-1.5 text-slate-400 text-[10px]">
                          ({e.rol === 'principal' ? 'DT' : e.rol === 'asistente' ? 'Asist.' : 'DT'})
                        </span>
                        {e.expulsadoDirecto
                          ? <span className="ml-1 text-red-400 font-bold text-[10px]">(D)</span>
                          : e.descalificado
                            ? <span className="ml-1 text-orange-500 font-bold text-[10px]">(GD)</span>
                            : null}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-200">
                        {totalFaltas > 0 ? (
                          <span>
                            {totalFaltas}
                            {e.faltasTecnicas > 0 && <span className="text-slate-400 text-[10px] ml-0.5">({e.faltasTecnicas}E</span>}
                            {e.faltasBanco > 0 && <span className="text-slate-400 text-[10px]">{e.faltasTecnicas > 0 ? '+' : '('}{e.faltasBanco}B</span>}
                            {(e.faltasTecnicas > 0 || e.faltasBanco > 0) && <span className="text-slate-400 text-[10px]">)</span>}
                          </span>
                        ) : '-'}
                      </td>
                      <td className="py-2 px-3 text-slate-200">
                        {isFirst && equipo.tiemposMuertosPorPeriodo && equipo.tiemposMuertosPorPeriodo.length > 0 ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            {equipo.tiemposMuertosPorPeriodo.map((p, i) => (
                              <span key={i} className="inline-flex items-center gap-0.5">
                                <TimeoutDots periodo={p} />
                              </span>
                            ))}
                            <span className="text-slate-400 text-[10px]">({totalTMUsados}/{totalTMMaximo})</span>
                          </div>
                        ) : isFirst ? (
                          <span className="text-slate-500">-</span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="p-2 text-[10px] text-slate-400 border-t border-slate-700 bg-slate-800">
        {showAdvanced
          ? 'TL=Tiros Libres | T2=Tiros 2pts | T3=Tiros 3pts | RO=Reb.Ofensivos | RD=Reb.Defensivos | AST=Asistencias | ROB=Robos | BLQ=Bloqueos | BR=Bloq.Recibidos | PER=Pérdidas | FP=Faltas | FR=Faltas Recibidas | PIR=Performance Index Rating'
          : '* = Quinteto inicial | C = Capitán | 1pt=Tiros Libres | 2pts=Tiros de 2 | 3pts=Tiros de 3 | Tot=Total Puntos | FP=Faltas'}
      </div>
    </div>
  );
}

export type { JugadorStats, EquipoStats, EntrenadorStats, TiemposMuertoPeriodo };
