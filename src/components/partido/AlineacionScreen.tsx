/**
 * AlineacionScreen — Alineación inicial por set (vóley)
 *
 * UI de cancha visual con selección por click o drag-and-drop:
 *  1. Tocás una posición en la cancha → queda marcada (azul)
 *  2. Tocás un jugador de la lista → se asigna a esa posición
 *     ─ o arrastrás el jugador al slot directamente ─
 *  3. Tocás una posición ocupada → quita al jugador (vuelve a disponibles)
 *
 * Layout cancha (visto desde el sacador):
 *   Fila delantera (red): [IV] [III] [II]
 *   Fila trasera:         [V ] [VI ] [I ]   ← I = sacador
 *
 * Spec Sección 4 — inicio de set.
 */

import { useState, useCallback } from 'react';
import type { JugadorEnPartido, Equipo, AlineacionSet } from '../../types';

type PosicionCancha = 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';

// Layout del campo: fila delantera (red), fila trasera
const COURT_ROWS: PosicionCancha[][] = [
  ['IV', 'III', 'II'],   // Fila delantera (cerca de la red)
  ['V',  'VI',  'I'],    // Fila trasera (I = sacador actual)
];

interface AlineacionScreenProps {
  numeroSet: number;
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  equipoLocalId: string;
  equipoVisitanteId: string;
  onConfirmar: (
    equipoSacaId: string,
    alineacionLocal: Partial<AlineacionSet>,
    alineacionVisitante: Partial<AlineacionSet>,
    horaManual: string,
  ) => void;
  procesando?: boolean;
  // Líbero (movido desde CitadosScreen)
  liberoLocalId: string | null;
  liberoVisitanteId: string | null;
  onLiberoLocalChange: (id: string | null) => void;
  onLiberoVisitanteChange: (id: string | null) => void;
  // Navegación
  onVolver: () => void;
  // Edición de número de camiseta
  onJerseyChange: (jugadorId: string, newNumber: number) => void;
}

type AlineacionMap = Record<PosicionCancha, string>; // posicion → jugador_id

const EMPTY_ALINEACION: AlineacionMap = { I: '', II: '', III: '', IV: '', V: '', VI: '' };

function getNow(): string {
  return new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

// ── Slot de posición en la cancha ──
function PositionSlot({
  pos,
  jugador,
  isActive,
  onClick,
  onJugadorDrop,
}: {
  pos: PosicionCancha;
  jugador: JugadorEnPartido | null;
  isActive: boolean;
  onClick: () => void;
  onJugadorDrop: (jugadorId: string, pos: PosicionCancha) => void;
}) {
  const isSacador = pos === 'I';
  const isLibero = jugador?.es_libero_activo ?? false;

  return (
    <button
      onClick={onClick}
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault();
        const jugadorId = e.dataTransfer.getData('text/plain');
        if (jugadorId) onJugadorDrop(jugadorId, pos);
      }}
      className={`
        relative flex flex-col items-center justify-center rounded border-2 transition-all
        select-none w-full h-12
        ${jugador
          ? isLibero
            ? 'bg-teal-800/70 border-teal-500 text-teal-100'
            : isActive
            ? 'bg-blue-600 border-blue-300 text-white'
            : 'bg-gray-700 border-gray-500 text-white hover:border-gray-400'
          : isActive
          ? 'bg-blue-900/60 border-blue-400 border-dashed text-blue-300'
          : 'bg-gray-800/60 border-gray-600 border-dashed text-gray-600 hover:border-gray-500'
        }
      `}
    >
      {/* Etiqueta de posición */}
      <span className={`absolute top-0.5 left-0.5 text-[8px] font-bold leading-none ${
        isSacador ? 'text-yellow-400' : isActive || jugador ? 'text-gray-300' : 'text-gray-600'
      }`}>
        {pos}
      </span>

      {jugador ? (
        <>
          <span className="text-sm font-bold leading-none">{jugador.numero_camiseta}</span>
          <span className="text-[8px] truncate max-w-full px-0.5 leading-tight text-center">
            {jugador.apellido}
          </span>
          {isLibero && <span className="text-[7px] text-teal-300 font-bold">L</span>}
        </>
      ) : (
        <span className="text-base opacity-30">+</span>
      )}
    </button>
  );
}

// ── Panel de un equipo: cancha + lista jugadores como cuadrados ──
function EquipoPanel({
  label,
  jugadores,
  alineacion,
  activePos,
  liberoId,
  onPosClick,
  onJugadorClick,
  onJugadorDropToPos,
  onLiberoChange,
  onClearAll,
  editingJersey,
  jerseyValue,
  onJerseyEditStart,
  onJerseyValueChange,
  onJerseyEditCommit,
}: {
  label: string;
  jugadores: JugadorEnPartido[];
  alineacion: AlineacionMap;
  activePos: PosicionCancha | null;
  liberoId: string | null;
  onPosClick: (pos: PosicionCancha) => void;
  onJugadorClick: (jugadorId: string) => void;
  onJugadorDropToPos: (jugadorId: string, pos: PosicionCancha) => void;
  onLiberoChange: (id: string | null) => void;
  onClearAll: () => void;
  editingJersey: string | null;
  jerseyValue: string;
  onJerseyEditStart: (jugadorId: string, currentNumber: number) => void;
  onJerseyValueChange: (value: string) => void;
  onJerseyEditCommit: (jugadorId: string) => void;
}) {
  const asignados = new Set(Object.values(alineacion).filter(Boolean));
  const disponibles = jugadores.filter(j => !asignados.has(j.id));
  const totalAsignados = asignados.size;
  const liberoNombre = liberoId ? jugadores.find(j => j.id === liberoId) : null;

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-1.5">
      {/* Nombre del equipo */}
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-white">{label}</h3>
        {totalAsignados > 0 && (
          <button onClick={onClearAll} className="text-[9px] text-red-400 hover:text-red-300">
            Limpiar
          </button>
        )}
      </div>

      {/* Cancha visual — slots más compactos */}
      <div className="bg-green-900/20 border border-green-800/40 rounded-lg p-1">
        <div className="text-[7px] text-green-600 text-center mb-0.5 font-medium tracking-widest">
          — RED —
        </div>
        <div className="flex flex-col gap-0.5">
          {COURT_ROWS.map((row, rowIdx) => (
            <div key={rowIdx} className="grid grid-cols-3 gap-0.5">
              {row.map(pos => {
                const jId = alineacion[pos];
                const jugador = jugadores.find(j => j.id === jId) ?? null;
                return (
                  <PositionSlot
                    key={pos}
                    pos={pos}
                    jugador={jugador}
                    isActive={activePos === pos}
                    onClick={() => onPosClick(pos)}
                    onJugadorDrop={onJugadorDropToPos}
                  />
                );
              })}
            </div>
          ))}
        </div>
        <div className="text-[7px] text-gray-600 text-center mt-0.5">
          {activePos
            ? `Pos ${activePos} — elegí jugador o arrastrá ↓`
            : totalAsignados < 6
            ? 'Tocá posición · Arrastrá jugador al slot'
            : '✓ Alineación completa'}
        </div>
      </div>

      {/* Líbero — hint doble click */}
      <div className="text-[8px] text-teal-400 text-center">
        {liberoNombre
          ? `🏐 Líbero: #${liberoNombre.numero_camiseta} ${liberoNombre.apellido}`
          : '🏐 Doble click en un jugador para marcarlo como Líbero'}
      </div>

      {/* Jugadores disponibles — grilla de cuadrados */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {disponibles.length === 0 ? (
          <div className="text-[9px] text-gray-500 text-center py-2">
            Todos los jugadores están en cancha
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1">
            {disponibles.map(j => {
              const esLibero = j.id === liberoId;
              return (
                <div
                  key={j.id}
                  draggable
                  onDragStart={e => e.dataTransfer.setData('text/plain', j.id)}
                  onDoubleClick={() => onLiberoChange(esLibero ? null : j.id)}
                  onClick={() => activePos && onJugadorClick(j.id)}
                  className={`
                    relative flex flex-col items-center justify-center p-1 rounded border-2 transition-all
                    select-none cursor-grab active:cursor-grabbing
                    ${esLibero
                      ? 'bg-teal-800/60 border-teal-500 text-teal-200'
                      : activePos
                      ? 'bg-gray-700 border-gray-500 text-white hover:border-blue-400'
                      : 'bg-gray-800/50 border-gray-600/50 text-gray-400 hover:border-gray-500'
                    }
                  `}
                >
                  {esLibero && (
                    <span className="absolute top-0.5 right-0.5 text-[7px] text-teal-300 font-bold">L</span>
                  )}
                  {/* Número — click para editar */}
                  {editingJersey === j.id ? (
                    <input
                      autoFocus
                      type="number"
                      value={jerseyValue}
                      onChange={e => onJerseyValueChange(e.target.value)}
                      onBlur={() => onJerseyEditCommit(j.id)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') onJerseyEditCommit(j.id);
                        if (e.key === 'Escape') onJerseyEditCommit(j.id);
                      }}
                      onClick={e => e.stopPropagation()}
                      className="w-8 text-center text-xs font-bold bg-gray-600 border border-blue-400 rounded px-0.5 text-white focus:outline-none"
                    />
                  ) : (
                    <button
                      onClick={e => { e.stopPropagation(); onJerseyEditStart(j.id, j.numero_camiseta); }}
                      className="text-sm font-bold leading-none hover:text-blue-400 transition-colors"
                      title="Click para editar número"
                    >
                      {j.numero_camiseta}
                    </button>
                  )}
                  <span className="text-[8px] truncate w-full text-center leading-tight mt-0.5">
                    {j.apellido}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Componente principal ──
export function AlineacionScreen({
  numeroSet,
  equipoLocal,
  equipoVisitante,
  jugadoresLocal,
  jugadoresVisitante,
  equipoLocalId,
  equipoVisitanteId,
  onConfirmar,
  procesando = false,
  liberoLocalId,
  liberoVisitanteId,
  onLiberoLocalChange,
  onLiberoVisitanteChange,
  onVolver,
  onJerseyChange,
}: AlineacionScreenProps) {
  const [alineacionLocal, setAlineacionLocal] = useState<AlineacionMap>({ ...EMPTY_ALINEACION });
  const [alineacionVisitante, setAlineacionVisitante] = useState<AlineacionMap>({ ...EMPTY_ALINEACION });
  const [equipoSacaId, setEquipoSacaId] = useState<string>(equipoLocalId);
  const [hora, setHora] = useState<string>(getNow());

  // Posición activa (slot seleccionado esperando jugador)
  const [activeSlot, setActiveSlot] = useState<{ equipo: 'local' | 'visitante'; pos: PosicionCancha } | null>(null);

  // Jersey editing state (shared for both panels, at most one active at a time)
  const [editingJersey, setEditingJersey] = useState<string | null>(null);
  const [jerseyValue, setJerseyValue] = useState<string>('');

  // ── Click en posición ──
  const handlePosClick = useCallback((equipo: 'local' | 'visitante', pos: PosicionCancha) => {
    const alineacion = equipo === 'local' ? alineacionLocal : alineacionVisitante;
    const setAlineacion = equipo === 'local' ? setAlineacionLocal : setAlineacionVisitante;
    const jId = alineacion[pos];

    if (jId) {
      // Posición ocupada → quitar jugador y seleccionar la posición
      setAlineacion(prev => ({ ...prev, [pos]: '' }));
      setActiveSlot({ equipo, pos });
    } else if (activeSlot?.equipo === equipo && activeSlot?.pos === pos) {
      // Click en el slot activo → deseleccionar
      setActiveSlot(null);
    } else {
      // Posición vacía → seleccionar
      setActiveSlot({ equipo, pos });
    }
  }, [alineacionLocal, alineacionVisitante, activeSlot]);

  // ── Click en jugador disponible (o drop desde drag) ──
  const handleJugadorAssign = useCallback((equipo: 'local' | 'visitante', jugadorId: string, targetPos?: PosicionCancha) => {
    const pos = targetPos ?? (activeSlot?.equipo === equipo ? activeSlot?.pos : null);
    if (!pos) return;
    const setAlineacion = equipo === 'local' ? setAlineacionLocal : setAlineacionVisitante;
    setAlineacion(prev => ({ ...prev, [pos]: jugadorId }));
    setActiveSlot(null);
  }, [activeSlot]);

  // ── Limpiar todo un equipo ──
  const handleClearAll = useCallback((equipo: 'local' | 'visitante') => {
    if (equipo === 'local') setAlineacionLocal({ ...EMPTY_ALINEACION });
    else setAlineacionVisitante({ ...EMPTY_ALINEACION });
    setActiveSlot(null);
  }, []);

  // ── Jersey editing ──
  const handleJerseyEditStart = useCallback((jugadorId: string, currentNumber: number) => {
    setEditingJersey(jugadorId);
    setJerseyValue(String(currentNumber));
  }, []);

  const handleJerseyEditCommit = useCallback((jugadorId: string) => {
    const num = parseInt(jerseyValue, 10);
    if (!isNaN(num) && num >= 0) {
      onJerseyChange(jugadorId, num);
    }
    setEditingJersey(null);
    setJerseyValue('');
  }, [jerseyValue, onJerseyChange]);

  const handleConfirmar = () => {
    const alineacionLocalPartial: Partial<AlineacionSet> = {
      posicion_i: alineacionLocal.I || undefined,
      posicion_ii: alineacionLocal.II || undefined,
      posicion_iii: alineacionLocal.III || undefined,
      posicion_iv: alineacionLocal.IV || undefined,
      posicion_v: alineacionLocal.V || undefined,
      posicion_vi: alineacionLocal.VI || undefined,
    };
    const alineacionVisitantePartial: Partial<AlineacionSet> = {
      posicion_i: alineacionVisitante.I || undefined,
      posicion_ii: alineacionVisitante.II || undefined,
      posicion_iii: alineacionVisitante.III || undefined,
      posicion_iv: alineacionVisitante.IV || undefined,
      posicion_v: alineacionVisitante.V || undefined,
      posicion_vi: alineacionVisitante.VI || undefined,
    };
    onConfirmar(equipoSacaId, alineacionLocalPartial, alineacionVisitantePartial, hora);
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white flex flex-col">
      {/* ── Header ── */}
      <div className="bg-gray-800 border-b border-gray-700 px-3 py-2 flex items-center gap-2 shrink-0">
        <button
          onClick={onVolver}
          className="text-gray-400 hover:text-white text-sm px-2 py-1 rounded hover:bg-gray-700 transition-colors flex-shrink-0"
        >
          ← Volver
        </button>
        <div className="flex-1 text-center">
          <h2 className="text-base font-bold text-white">
            Set {numeroSet} — Alineación inicial
          </h2>
          <p className="text-[10px] text-gray-400 mt-0.5">
            Tocá una posición en la cancha, luego seleccioná el jugador
          </p>
        </div>
        {/* Spacer to balance back button */}
        <div className="w-16 flex-shrink-0" />
      </div>

      {/* ── Hora + Saque ── */}
      <div className="flex items-center gap-3 px-3 py-2 bg-gray-800/50 border-b border-gray-700/50 shrink-0 flex-wrap justify-center">
        {/* Hora inicio */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-400">Hora:</span>
          <input
            type="time"
            value={hora}
            onChange={e => setHora(e.target.value)}
            className="bg-gray-700 border border-gray-600 rounded px-2 py-0.5 text-xs text-white focus:border-blue-500 focus:outline-none w-24"
          />
          <button
            onClick={() => setHora(getNow())}
            className="text-[10px] text-blue-400 hover:text-blue-300 underline"
          >
            ahora
          </button>
        </div>

        {/* Quién saca */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-400">🏐 Saca:</span>
          <button
            onClick={() => setEquipoSacaId(equipoLocalId)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
              equipoSacaId === equipoLocalId
                ? 'bg-blue-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            {equipoLocal.nombre_corto || equipoLocal.nombre}
          </button>
          <button
            onClick={() => setEquipoSacaId(equipoVisitanteId)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
              equipoSacaId === equipoVisitanteId
                ? 'bg-blue-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            {equipoVisitante.nombre_corto || equipoVisitante.nombre}
          </button>
        </div>
      </div>

      {/* ── Canchas lado a lado ── */}
      <div className="flex gap-2 p-2 flex-1 overflow-hidden">
        <EquipoPanel
          label={equipoLocal.nombre_corto || equipoLocal.nombre}
          jugadores={jugadoresLocal}
          alineacion={alineacionLocal}
          activePos={activeSlot?.equipo === 'local' ? activeSlot.pos : null}
          liberoId={liberoLocalId}
          onPosClick={pos => handlePosClick('local', pos)}
          onJugadorClick={id => handleJugadorAssign('local', id)}
          onJugadorDropToPos={(id, pos) => handleJugadorAssign('local', id, pos)}
          onLiberoChange={onLiberoLocalChange}
          onClearAll={() => handleClearAll('local')}
          editingJersey={editingJersey}
          jerseyValue={jerseyValue}
          onJerseyEditStart={handleJerseyEditStart}
          onJerseyValueChange={setJerseyValue}
          onJerseyEditCommit={handleJerseyEditCommit}
        />

        {/* Separador */}
        <div className="w-px bg-gray-700 flex-shrink-0 self-stretch" />

        <EquipoPanel
          label={equipoVisitante.nombre_corto || equipoVisitante.nombre}
          jugadores={jugadoresVisitante}
          alineacion={alineacionVisitante}
          activePos={activeSlot?.equipo === 'visitante' ? activeSlot.pos : null}
          liberoId={liberoVisitanteId}
          onPosClick={pos => handlePosClick('visitante', pos)}
          onJugadorClick={id => handleJugadorAssign('visitante', id)}
          onJugadorDropToPos={(id, pos) => handleJugadorAssign('visitante', id, pos)}
          onLiberoChange={onLiberoVisitanteChange}
          onClearAll={() => handleClearAll('visitante')}
          editingJersey={editingJersey}
          jerseyValue={jerseyValue}
          onJerseyEditStart={handleJerseyEditStart}
          onJerseyValueChange={setJerseyValue}
          onJerseyEditCommit={handleJerseyEditCommit}
        />
      </div>

      {/* ── Botón confirmar ── */}
      <div className="px-3 pb-4 pt-2 shrink-0">
        <button
          onClick={handleConfirmar}
          disabled={procesando}
          className="w-full py-3 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 text-white font-bold rounded-xl text-sm transition-colors"
        >
          {procesando ? 'Iniciando...' : `Iniciar Set ${numeroSet}`}
        </button>
        <p className="text-center text-[10px] text-gray-500 mt-1.5">
          Podés iniciar sin completar la alineación si el torneo no lo requiere
        </p>
      </div>
    </div>
  );
}
