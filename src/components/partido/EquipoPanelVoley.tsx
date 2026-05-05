/**
 * EquipoPanelVoley — Panel de control de un equipo en partido de vóley
 *
 * Muestra:
 * - Lista de jugadores en cancha con número y apellido
 * - Botón PUNTO (acción principal)
 * - Botón Anular último punto
 * - Botón Tiempo Solicitado con contador
 * - Acceso a Sustitución, Líbero, Sanción
 * - Indicador de tarjetas por jugador
 *
 * Spec Secciones 4, 6.
 */

import { useState } from 'react';
import type { JugadorEnPartido, Equipo, TipoAccion } from '../../types';
import type { ComputedStats } from '../../utils/computeStats';

export interface EquipoPanelVoleyProps {
  equipo: Equipo;
  jugadores: JugadorEnPartido[];       // todos (titulares + suplentes)
  stats: ComputedStats;
  equipoId: string;
  esLocal: boolean;                    // para determinar lado en layout
  tiemposSolicitados: number;
  tiemposMaximo: number;
  sustitucionesUsadas: number;
  sustitucionesMaximo: number;
  procesando: boolean;
  tipoPlanilla: 'basica' | 'avanzada';
  // Acciones
  onPunto: () => void;
  onAnularUltimoPunto: () => void;
  onTiempoSolicitado: () => void;
  onAbrirSustitucion: () => void;
  onAbrirLibero: () => void;
  onAbrirSancion: () => void;
  // Stats avanzadas (solo tipoPlanilla === 'avanzada')
  onRegistrarStat?: (jugadorId: string, tipo: TipoAccion) => void;
}

// ── Botones de stats avanzadas por jugador ──
const STAT_BUTTONS: { tipo: TipoAccion; label: string; color: string }[] = [
  { tipo: 'STAT_ACE',                label: 'ACE',     color: 'bg-yellow-600 hover:bg-yellow-500' },
  { tipo: 'STAT_ERROR_SAQUE',        label: 'Err S',   color: 'bg-red-700 hover:bg-red-600' },
  { tipo: 'STAT_ATAQUE',             label: 'Atq',     color: 'bg-blue-600 hover:bg-blue-500' },
  { tipo: 'STAT_ATAQUE_POSITIVO',    label: 'Atq+',    color: 'bg-blue-500 hover:bg-blue-400' },
  { tipo: 'STAT_ERROR_ATAQUE',       label: 'Err A',   color: 'bg-red-700 hover:bg-red-600' },
  { tipo: 'STAT_BLOQUEO',            label: 'Blq',     color: 'bg-purple-600 hover:bg-purple-500' },
  { tipo: 'STAT_RECEPCION',          label: 'Rec',     color: 'bg-teal-600 hover:bg-teal-500' },
  { tipo: 'STAT_RECEPCION_EXCELENTE',label: 'Rec+',    color: 'bg-teal-500 hover:bg-teal-400' },
];

export function EquipoPanelVoley({
  equipo,
  jugadores,
  stats,
  equipoId,
  tipoPlanilla,
  tiemposSolicitados,
  tiemposMaximo,
  sustitucionesUsadas,
  sustitucionesMaximo,
  procesando,
  onPunto,
  onAnularUltimoPunto,
  onTiempoSolicitado,
  onAbrirSustitucion,
  onAbrirLibero,
  onAbrirSancion,
  onRegistrarStat,
}: EquipoPanelVoleyProps) {
  const tiemposDisponibles = tiemposMaximo - tiemposSolicitados;
  const tieneLibero = jugadores.some(j => j.es_libero_activo);
  const [jugadorStatId, setJugadorStatId] = useState<string | null>(null);

  // Determinar rotacion del equipo
  const rotacionEquipo = jugadores.length > 0
    ? (() => {
        // Buscamos cuál rotacion corresponde a este equipo
        const jugIds = new Set(jugadores.map(j => j.id));
        const checkLocal = stats.rotacionLocal.some(id => jugIds.has(id));
        return checkLocal ? stats.rotacionLocal : stats.rotacionVisitante;
      })()
    : [];

  const jugadoresEnCancha = rotacionEquipo
    .map(id => jugadores.find(j => j.id === id))
    .filter((j): j is JugadorEnPartido => !!j);

  const jugadoresBanca = jugadores.filter(j =>
    !rotacionEquipo.includes(j.id) && !j.es_libero_activo
  );

  const liberoEstado = stats.liberoEstado[equipoId];

  const renderJugadorRow = (jugador: JugadorEnPartido, enCancha: boolean) => {
    const ps = stats.playerStats[jugador.id];
    const descalificado = ps?.descalificado;
    const expulsado = ps?.expulsado_set;
    const esLibero = ps?.es_libero_activo || jugador.es_libero_activo;
    const seleccionado = tipoPlanilla === 'avanzada' && jugadorStatId === jugador.id;

    return (
      <div
        key={jugador.id}
        onClick={tipoPlanilla === 'avanzada' ? () => setJugadorStatId(prev => prev === jugador.id ? null : jugador.id) : undefined}
        className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-xs transition-colors ${
          tipoPlanilla === 'avanzada' ? 'cursor-pointer' : ''
        } ${
          seleccionado
            ? 'bg-orange-600/60 border border-orange-400 text-white'
            : descalificado
            ? 'bg-red-900/40 text-red-400'
            : expulsado
            ? 'bg-orange-900/40 text-orange-400'
            : esLibero
            ? 'bg-teal-900/40 text-teal-300'
            : enCancha
            ? 'bg-gray-700/60 text-white'
            : 'bg-gray-800/40 text-gray-500'
        }`}
      >
        <span className="font-bold w-6 text-center flex-shrink-0">
          {jugador.numero_camiseta}
        </span>
        <span className="truncate flex-1 text-[10px]">
          {jugador.apellido}
          {esLibero && <span className="text-teal-400 ml-0.5 text-[8px]">L</span>}
        </span>
        {/* Tarjetas */}
        {ps && (ps.tarjetas_amarillas > 0 || ps.tarjetas_rojas > 0) && (
          <div className="flex gap-0.5 flex-shrink-0">
            {ps.tarjetas_amarillas > 0 && (
              <span className="w-3 h-3.5 bg-yellow-500 rounded-sm flex-shrink-0" title={`${ps.tarjetas_amarillas} amarilla`} />
            )}
            {ps.tarjetas_rojas > 0 && (
              <span className="w-3 h-3.5 bg-red-600 rounded-sm flex-shrink-0" title={`${ps.tarjetas_rojas} roja`} />
            )}
          </div>
        )}
        {/* Mini-stats siempre visibles en planilla avanzada */}
        {ps && tipoPlanilla === 'avanzada' && (
          <span className="text-[8px] text-gray-500 flex-shrink-0 space-x-0.5">
            {ps.aces > 0 && <span className="text-yellow-500">A{ps.aces}</span>}
            {ps.bloqueos > 0 && <span className="text-purple-400">B{ps.bloqueos}</span>}
            {ps.ataques > 0 && <span className="text-blue-400">T{ps.ataques}</span>}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="bg-gray-800/50 rounded-xl p-1.5 sm:p-2 flex flex-col gap-1.5 h-full">
      {/* Nombre equipo */}
      <h2 className="text-[11px] sm:text-sm font-bold text-white text-center truncate">
        {equipo.nombre_corto || equipo.nombre}
      </h2>

      {/* Jugadores en cancha */}
      <div className="flex flex-col gap-0.5">
        <div className="text-[9px] text-gray-500 font-medium px-1">EN CANCHA ({jugadoresEnCancha.length})</div>
        {jugadoresEnCancha.length > 0
          ? jugadoresEnCancha.map(j => renderJugadorRow(j, true))
          : <div className="text-[9px] text-gray-600 text-center py-1">—</div>
        }
        {/* ── Fila de líbero + par ── */}
        {liberoEstado && (() => {
          const liberoJug = liberoEstado.jugador_id
            ? jugadores.find(j => j.id === liberoEstado.jugador_id)
            : null;
          const parJug = liberoEstado.par_jugador_id
            ? jugadores.find(j => j.id === liberoEstado.par_jugador_id)
            : null;
          if (!liberoJug && !parJug) return null;
          return (
            <div className="flex gap-0.5 mt-0.5 border-t border-teal-900/40 pt-0.5">
              {liberoJug && (
                <div className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-xs flex-1 ${
                  liberoEstado.en_cancha
                    ? 'bg-teal-800/60 border border-teal-500 text-teal-200'
                    : 'bg-teal-900/30 border border-teal-800/40 text-teal-400'
                }`}>
                  <span className="font-bold w-5 text-center flex-shrink-0 text-[10px]">
                    {liberoJug.numero_camiseta}
                  </span>
                  <span className="truncate flex-1 text-[9px]">{liberoJug.apellido}</span>
                  <span className="text-teal-300 text-[8px] font-bold flex-shrink-0">L</span>
                </div>
              )}
              {parJug && (
                <div className="relative flex items-center gap-1 px-1.5 py-0.5 rounded text-xs flex-1 bg-gray-700/60 border border-gray-500 text-gray-200">
                  <span className="absolute top-0 right-0.5 text-[7px] font-bold text-amber-400 leading-none">PL</span>
                  <span className="font-bold w-5 text-center flex-shrink-0 text-[10px]">
                    {parJug.numero_camiseta}
                  </span>
                  <span className="truncate flex-1 text-[9px]">{parJug.apellido}</span>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Banca */}
      {jugadoresBanca.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <div className="text-[9px] text-gray-500 font-medium px-1">BANCA</div>
          {jugadoresBanca.map(j => renderJugadorRow(j, false))}
        </div>
      )}

      {/* ── Panel stats avanzadas ── */}
      {tipoPlanilla === 'avanzada' && (
        <div className="border-t border-gray-700 pt-1.5">
          {jugadorStatId ? (
            <>
              <div className="text-[9px] text-orange-300 font-bold text-center mb-1">
                📊 #{jugadores.find(j => j.id === jugadorStatId)?.numero_camiseta} {jugadores.find(j => j.id === jugadorStatId)?.apellido}
                <button onClick={() => setJugadorStatId(null)} className="ml-1 text-gray-500 hover:text-gray-300">✕</button>
              </div>
              <div className="grid grid-cols-4 gap-0.5">
                {STAT_BUTTONS.map(({ tipo, label, color }) => (
                  <button
                    key={tipo}
                    onClick={() => { onRegistrarStat?.(jugadorStatId, tipo); }}
                    className={`${color} text-white rounded text-[9px] font-bold py-1 transition-colors`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="text-[9px] text-gray-600 text-center py-0.5">
              📊 Tocá un jugador para registrar stats
            </div>
          )}
        </div>
      )}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Indicadores de cupos */}
      <div className="flex justify-between text-[9px] text-gray-500 px-1">
        <span>T: {tiemposSolicitados}/{tiemposMaximo}</span>
        <span>S: {sustitucionesUsadas}/{sustitucionesMaximo}</span>
      </div>

      {/* Botón PUNTO (principal) */}
      <button
        onClick={onPunto}
        disabled={procesando}
        className="w-full py-2 sm:py-3 bg-green-600 hover:bg-green-500 active:bg-green-700 disabled:bg-gray-600 text-white font-bold rounded-xl text-sm sm:text-base transition-colors shadow-lg"
      >
        +1 PUNTO
      </button>

      {/* Botón Tiempo Solicitado */}
      <button
        onClick={onTiempoSolicitado}
        disabled={procesando || tiemposDisponibles <= 0}
        className={`w-full py-1.5 font-bold rounded-lg text-xs transition-colors ${
          tiemposDisponibles <= 0
            ? 'bg-gray-700 text-gray-500 cursor-not-allowed'
            : 'bg-purple-700 hover:bg-purple-600 text-white'
        }`}
      >
        Tiempo ({tiemposDisponibles})
      </button>

      {/* Fila: Sustitución, Líbero, Sanción */}
      <div className="grid grid-cols-3 gap-1">
        <button
          onClick={onAbrirSustitucion}
          disabled={procesando}
          className="py-1.5 bg-blue-700 hover:bg-blue-600 disabled:bg-gray-700 text-white font-bold rounded-lg text-[10px] transition-colors"
        >
          Sust
        </button>
        <button
          onClick={onAbrirLibero}
          disabled={procesando}
          className={`py-1.5 disabled:bg-gray-700 text-white font-bold rounded-lg text-[10px] transition-colors ${
            tieneLibero
              ? 'bg-teal-700 hover:bg-teal-600'
              : 'bg-teal-900/60 hover:bg-teal-800/80 border border-teal-700/50'
          }`}
          title={tieneLibero ? 'Gestionar líbero' : 'Registrar entrada/salida de líbero'}
        >
          Líbero
        </button>
        <button
          onClick={onAbrirSancion}
          disabled={procesando}
          className="py-1.5 bg-red-700 hover:bg-red-600 disabled:bg-gray-700 text-white font-bold rounded-lg text-[10px] transition-colors"
        >
          Sanc
        </button>
      </div>

      {/* Anular */}
      <button
        onClick={onAnularUltimoPunto}
        disabled={procesando}
        className="w-full py-1 bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 text-gray-300 hover:text-white rounded-lg text-[10px] transition-colors"
      >
        ↩ Anular último punto
      </button>
    </div>
  );
}
