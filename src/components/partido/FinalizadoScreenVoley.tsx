/**
 * FinalizadoScreenVoley — Pantalla de partido finalizado para vóley
 *
 * Muestra el resultado final (sets + puntos por set), permite volver al panel.
 */

import { useState } from 'react';
import type { Partido, Equipo, JugadorEnPartido } from '../../types';
import type { ComputedStats } from '../../utils/computeStats';
import type { AccionLog } from '../common/LogAccionesVoley';
import { LogAccionesVoley } from '../common/LogAccionesVoley';

interface FinalizadoScreenVoleyProps {
  partido: Partido;
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  stats: ComputedStats;
  accionesLog: AccionLog[];
  pendientes?: number;
  onVolver: () => void;
}

export function FinalizadoScreenVoley({
  partido: _partido,
  equipoLocal,
  equipoVisitante,
  jugadoresLocal,
  jugadoresVisitante,
  stats,
  accionesLog,
  pendientes = 0,
  onVolver,
}: FinalizadoScreenVoleyProps) {
  const [mostrarLog, setMostrarLog] = useState(false);
  const [mostrarStats, setMostrarStats] = useState(false);

  const localGano = stats.setsLocal > stats.setsVisitante;
  const ganadorNombre = localGano
    ? (equipoLocal.nombre_corto || equipoLocal.nombre)
    : (equipoVisitante.nombre_corto || equipoVisitante.nombre);

  const renderStatsEquipo = (jugadores: JugadorEnPartido[], equipo: Equipo) => (
    <div className="mb-4">
      <h4 className="text-xs font-bold text-gray-400 mb-2 px-1">
        {equipo.nombre_corto || equipo.nombre}
      </h4>
      <div className="space-y-1">
        {jugadores
          .filter(j => stats.playerStats[j.id]?.participo)
          .map(j => {
            const ps = stats.playerStats[j.id];
            return (
              <div key={j.id} className="flex items-center gap-2 text-xs text-gray-300 px-1">
                <span className="font-bold w-6 text-center">{j.numero_camiseta}</span>
                <span className="flex-1 truncate">{j.apellido}</span>
                {ps && (
                  <div className="flex gap-2 text-gray-500 text-[10px]">
                    {ps.aces > 0 && <span>AS:{ps.aces}</span>}
                    {ps.bloqueos > 0 && <span>BL:{ps.bloqueos}</span>}
                    {ps.errores_saque > 0 && <span className="text-red-500">ES:{ps.errores_saque}</span>}
                  </div>
                )}
              </div>
            );
          })
        }
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-900 text-white flex flex-col">
      {/* Header */}
      <header className="bg-green-800 border-b border-green-700 py-3 px-4 flex items-center justify-between">
        <button
          onClick={onVolver}
          className="flex items-center gap-2 px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm"
        >
          ← Salir
        </button>
        <h1 className="text-base sm:text-lg font-bold text-white">PARTIDO FINALIZADO</h1>
        <div className="w-20" />
      </header>

      {/* Sincronización pendiente */}
      {pendientes > 0 && (
        <div className="bg-yellow-600 text-white text-center py-2 px-4 text-sm animate-pulse">
          Sincronizando... ({pendientes} pendiente{pendientes !== 1 ? 's' : ''})
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-4">

        {/* Ganador */}
        <div className="text-center mb-6">
          <p className="text-yellow-400 text-lg font-bold">🏆 {ganadorNombre}</p>
        </div>

        {/* Resultado de sets */}
        <div className="bg-gray-800 rounded-2xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="text-center flex-1">
              <div className="text-xs text-gray-400 truncate">
                {equipoLocal.nombre_corto || equipoLocal.nombre}
              </div>
              <div className={`text-5xl font-bold ${localGano ? 'text-white' : 'text-gray-500'}`}>
                {stats.setsLocal}
              </div>
            </div>
            <div className="text-gray-600 text-xl font-bold px-2">–</div>
            <div className="text-center flex-1">
              <div className="text-xs text-gray-400 truncate">
                {equipoVisitante.nombre_corto || equipoVisitante.nombre}
              </div>
              <div className={`text-5xl font-bold ${!localGano ? 'text-white' : 'text-gray-500'}`}>
                {stats.setsVisitante}
              </div>
            </div>
          </div>

          {/* Puntos por set */}
          {stats.puntosPorSetLocal.length > 0 && (
            <div className="border-t border-gray-700 pt-3 space-y-1">
              {stats.puntosPorSetLocal.map((pts, i) => {
                const ptsV = stats.puntosPorSetVisitante[i] ?? 0;
                const lGano = pts > ptsV;
                return (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <span className="text-gray-500 text-xs w-12">Set {i + 1}</span>
                    <span className={`font-bold w-8 text-center ${lGano ? 'text-white' : 'text-gray-500'}`}>
                      {pts}
                    </span>
                    <span className="text-gray-600 text-xs">–</span>
                    <span className={`font-bold w-8 text-center ${!lGano ? 'text-white' : 'text-gray-500'}`}>
                      {ptsV}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Botones de vista */}
        <div className="flex gap-2 mb-4">
          <button
            onClick={() => { setMostrarStats(p => !p); setMostrarLog(false); }}
            className={`flex-1 py-2 rounded-xl text-sm font-medium transition-colors ${
              mostrarStats ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Estadísticas
          </button>
          <button
            onClick={() => { setMostrarLog(p => !p); setMostrarStats(false); }}
            className={`flex-1 py-2 rounded-xl text-sm font-medium transition-colors ${
              mostrarLog ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Acciones
          </button>
        </div>

        {/* Stats de jugadores */}
        {mostrarStats && (
          <div className="bg-gray-800 rounded-2xl p-3 mb-4">
            {renderStatsEquipo(jugadoresLocal, equipoLocal)}
            <div className="border-t border-gray-700 my-2" />
            {renderStatsEquipo(jugadoresVisitante, equipoVisitante)}
          </div>
        )}

        {/* Log de acciones */}
        {mostrarLog && (
          <div className="bg-gray-800 rounded-2xl p-3">
            <LogAccionesVoley
              acciones={accionesLog}
              equipoLocalNombre={equipoLocal.nombre_corto || equipoLocal.nombre}
              equipoVisitanteNombre={equipoVisitante.nombre_corto || equipoVisitante.nombre}
            />
          </div>
        )}
      </main>
    </div>
  );
}
