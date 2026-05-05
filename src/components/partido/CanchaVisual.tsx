/**
 * CanchaVisual — Visualización de la cancha de vóley
 *
 * Muestra las posiciones I-VI de ambos equipos con:
 * - Indicador de quién tiene el saque (🏐)
 * - Líbero en color diferente (teal)
 * - Posición I (sacador) resaltada
 * - Números de camiseta en cada posición
 */

import type { JugadorEnPartido, Equipo } from '../../types';
import type { ComputedStats } from '../../utils/computeStats';

// Layout de posiciones en la cancha (fila, columna) — 2 filas × 3 columnas
// Posición I: fondo derecha, II: fondo centro, III: fondo izquierda
// Posición IV: red izquierda, V: red centro, VI: red derecha
const POS_LAYOUT: Record<string, { row: number; col: number }> = {
  'I':   { row: 1, col: 2 },
  'II':  { row: 1, col: 1 },
  'III': { row: 1, col: 0 },
  'IV':  { row: 0, col: 0 },
  'V':   { row: 0, col: 1 },
  'VI':  { row: 0, col: 2 },
};

const POSICIONES = ['I', 'II', 'III', 'IV', 'V', 'VI'] as const;

interface CanchaVisualProps {
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  stats: ComputedStats;
  equipoLocalId: string;
  equipoVisitanteId: string;
}

interface CeldaJugador {
  jugador: JugadorEnPartido | null;
  esLibero: boolean;
  esSacador: boolean;   // posición I del equipo que saca
}

export function CanchaVisual({
  equipoLocal,
  equipoVisitante,
  jugadoresLocal,
  jugadoresVisitante,
  stats,
  equipoLocalId,
  equipoVisitanteId,
}: CanchaVisualProps) {
  const sacaLocal = stats.equipoSacaId === equipoLocalId;
  const sacaVisitante = stats.equipoSacaId === equipoVisitanteId;

  // Construir grillas de 2×3 para cada equipo
  const buildGrid = (
    equipo: 'local' | 'visitante',
    jugadores: JugadorEnPartido[],
  ): CeldaJugador[][] => {
    const rotacion = equipo === 'local' ? stats.rotacionLocal : stats.rotacionVisitante;
    const liberoEstado = equipo === 'local'
      ? stats.liberoEstado[equipoLocalId]
      : stats.liberoEstado[equipoVisitanteId];
    const saca = equipo === 'local' ? sacaLocal : sacaVisitante;

    // grid[row][col]
    const grid: CeldaJugador[][] = [
      [null, null, null].map(() => ({ jugador: null, esLibero: false, esSacador: false })),
      [null, null, null].map(() => ({ jugador: null, esLibero: false, esSacador: false })),
    ];

    POSICIONES.forEach((pos, idx) => {
      const jugId = rotacion[idx];
      if (!jugId) return;
      const jugador = jugadores.find(j => j.id === jugId) ?? null;
      const { row, col } = POS_LAYOUT[pos];
      const esLibero = liberoEstado?.jugador_id === jugId && liberoEstado.en_cancha;
      const esSacador = saca && pos === 'I';
      grid[row][col] = { jugador, esLibero, esSacador };
    });

    return grid;
  };

  const gridLocal = buildGrid('local', jugadoresLocal);
  const gridVisitante = buildGrid('visitante', jugadoresVisitante);

  const renderCelda = (celda: CeldaJugador, key: string) => {
    const { jugador, esLibero, esSacador } = celda;

    let bgColor = 'bg-gray-700/50 border-gray-600';
    if (!jugador) bgColor = 'bg-gray-800/30 border-gray-700/50';
    else if (esLibero) bgColor = 'bg-teal-800/70 border-teal-500';
    else if (esSacador) bgColor = 'bg-blue-800/70 border-blue-400 ring-1 ring-blue-400';

    return (
      <div
        key={key}
        className={`relative flex flex-col items-center justify-center rounded border aspect-square min-w-0 ${bgColor}`}
      >
        {jugador ? (
          <>
            {esSacador && (
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[10px] leading-none select-none">
                🏐
              </span>
            )}
            <span className="text-[11px] sm:text-sm font-bold text-white leading-none">
              {jugador.numero_camiseta}
            </span>
            <span className={`text-[7px] sm:text-[9px] truncate w-full text-center leading-none mt-0.5 ${
              esLibero ? 'text-teal-300' : 'text-gray-400'
            }`}>
              {jugador.apellido?.slice(0, 5) ?? ''}
            </span>
            {esLibero && (
              <span className="text-[7px] text-teal-400 font-bold leading-none">L</span>
            )}
          </>
        ) : (
          <span className="text-gray-600 text-[8px]">—</span>
        )}
      </div>
    );
  };

  const renderGrid = (grid: CeldaJugador[][], equipoId: string, nombre: string, saca: boolean) => (
    <div className="flex-1 min-w-0">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[9px] sm:text-[10px] text-gray-400 truncate font-medium">
          {nombre}
        </span>
        {saca && <span className="text-[9px] text-yellow-400 font-bold">SAQUE</span>}
      </div>
      <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
        {/* Fila 0: posiciones IV, V, VI (red) */}
        {grid[0].map((celda, col) => renderCelda(celda, `${equipoId}-0-${col}`))}
        {/* Fila 1: posiciones III, II, I (fondo) */}
        {grid[1].map((celda, col) => renderCelda(celda, `${equipoId}-1-${col}`))}
      </div>
    </div>
  );

  // Si no hay rotaciones aún, mostrar placeholder
  const noHayRotaciones = stats.rotacionLocal.length === 0 && stats.rotacionVisitante.length === 0;

  if (noHayRotaciones) {
    return (
      <div className="bg-gray-800/40 rounded-xl p-3 flex items-center justify-center">
        <span className="text-gray-500 text-xs text-center">
          Las posiciones se mostrarán al iniciar el set
        </span>
      </div>
    );
  }

  return (
    <div className="bg-gray-800/40 rounded-xl p-2 sm:p-3">
      {/* Leyenda */}
      <div className="flex items-center justify-center gap-3 mb-2">
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-teal-800 border border-teal-500" />
          <span className="text-[9px] text-gray-400">Líbero</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-blue-800 border border-blue-400" />
          <span className="text-[9px] text-gray-400">Sacador</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[9px]">🏐</span>
          <span className="text-[9px] text-gray-400">Saque</span>
        </div>
      </div>

      {/* Cancha: red en el centro */}
      <div className="flex items-stretch gap-2">
        {renderGrid(gridLocal, equipoLocalId, equipoLocal.nombre_corto || equipoLocal.nombre, sacaLocal)}

        {/* Red */}
        <div className="flex flex-col items-center justify-center">
          <div className="w-px h-full bg-gray-500 mx-auto" style={{ minHeight: '60px' }} />
          <span className="text-[8px] text-gray-500 rotate-90 whitespace-nowrap absolute" style={{ fontSize: '7px' }}>RED</span>
        </div>

        {renderGrid(gridVisitante, equipoVisitanteId, equipoVisitante.nombre_corto || equipoVisitante.nombre, sacaVisitante)}
      </div>

      {/* Referencia de posiciones */}
      <div className="mt-2 text-center text-[8px] text-gray-600">
        IV–V–VI (red) · III–II–I (fondo, I=sacador)
      </div>
    </div>
  );
}
