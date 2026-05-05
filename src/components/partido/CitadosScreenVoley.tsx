/**
 * CitadosScreenVoley — Selección de jugadores citados antes del partido (vóley)
 *
 * Permite al planillero:
 * - Marcar qué jugadores están presentes en el partido (foto cards en grilla 3col)
 * - Seleccionar cuerpo técnico presente
 * - Designar el capitán de cada equipo
 * - Continuar a la pantalla de alineación
 *
 * Spec Sección 3 — pre-partido.
 */

import type { Equipo, JugadorEnPartido, Partido, Entrenador } from '../../types';

interface CitadosScreenVoleyProps {
  partido: Partido;
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  citadosLocal: Set<string>;
  citadosVisitante: Set<string>;
  onCitadosLocalChange: (citados: Set<string>) => void;
  onCitadosVisitanteChange: (citados: Set<string>) => void;
  suspendidosJugadores?: Map<string, { fechasPendientes: number }>;
  // Entrenadores
  entrenadoresLocal: Entrenador[];
  entrenadoresVisitante: Entrenador[];
  seleccionadosEntrenadoresLocal: Set<string>;
  seleccionadosEntrenadoresVisitante: Set<string>;
  onSeleccionadosEntrenadoresLocalChange: (ids: Set<string>) => void;
  onSeleccionadosEntrenadoresVisitanteChange: (ids: Set<string>) => void;
  // Capitán
  capitanLocalId: string | null;
  capitanVisitanteId: string | null;
  onCapitanLocalChange: (id: string | null) => void;
  onCapitanVisitanteChange: (id: string | null) => void;
  // Límite de citados
  maxCitados: number;
  // Navegación
  onVolver: () => void;
  onIniciarPartido: () => void;
  onNoPresentado: (equipoId: string) => void;
}

// ── Avatar circular: foto o iniciales ──
function Avatar({ fotoUrl, nombre, apellido, size = 40 }: {
  fotoUrl?: string | null;
  nombre?: string;
  apellido?: string;
  size?: number;
}) {
  const initials = `${apellido?.charAt(0) ?? ''}${nombre?.charAt(0) ?? ''}`.toUpperCase();
  const sizeClass = size === 40 ? 'w-10 h-10 text-sm' : 'w-7 h-7 text-xs';

  if (fotoUrl) {
    return (
      <img
        src={fotoUrl}
        alt={`${apellido} ${nombre}`}
        className={`${sizeClass} rounded-full object-cover flex-shrink-0`}
      />
    );
  }
  return (
    <div className={`${sizeClass} rounded-full bg-gray-600 flex items-center justify-center font-bold text-gray-200 flex-shrink-0`}>
      {initials || '?'}
    </div>
  );
}

// ── Panel de un equipo ──
function EquipoCitados({
  equipo,
  jugadores,
  citados,
  suspendidos,
  entrenadores,
  seleccionadosEntrenadores,
  capitanId,
  maxCitados,
  onToggle,
  onToggleEntrenador,
  onCapitanChange,
  onNoPresentado,
}: {
  equipo: Equipo;
  jugadores: JugadorEnPartido[];
  citados: Set<string>;
  suspendidos: Map<string, { fechasPendientes: number }>;
  entrenadores: Entrenador[];
  seleccionadosEntrenadores: Set<string>;
  capitanId: string | null;
  maxCitados: number;
  onToggle: (id: string) => void;
  onToggleEntrenador: (id: string) => void;
  onCapitanChange: (id: string | null) => void;
  onNoPresentado: () => void;
}) {

  return (
    <div className="flex-1 min-w-0 flex flex-col">
      {/* Encabezado equipo con contador */}
      <h3 className="text-sm font-bold text-white text-center mb-2">
        {equipo.nombre_corto || equipo.nombre}
        <span className={`text-xs ml-1 ${citados.size >= maxCitados ? 'text-yellow-400' : 'text-gray-400'}`}>
          ({citados.size}/{maxCitados})
        </span>
      </h3>

      {/* Grilla 3 columnas de foto-cards */}
      <div className="grid grid-cols-3 gap-1 overflow-y-auto flex-1">
        {jugadores.map(j => {
          const citado = citados.has(j.id);
          const suspendido = suspendidos.has(j.id);
          const atLimit = !citado && citados.size >= maxCitados;

          const esCapitan = j.id === capitanId;
          return (
            <button
              key={j.id}
              onClick={() => !suspendido && !atLimit && onToggle(j.id)}
              onDoubleClick={() => {
                // Doble click en un jugador YA citado → toggle capitán
                if (citado && !suspendido) onCapitanChange(esCapitan ? null : j.id);
              }}
              disabled={suspendido}
              className={`relative flex flex-col items-center p-1.5 rounded-lg border-2 transition-colors text-left ${
                suspendido
                  ? 'bg-red-900/30 border-red-800/50 text-red-400 cursor-not-allowed opacity-70'
                  : esCapitan
                  ? 'bg-yellow-800/60 border-yellow-500'
                  : citado
                  ? 'bg-green-800/60 border-green-500'
                  : atLimit
                  ? 'bg-gray-800/40 border-gray-700/40 text-gray-600 cursor-not-allowed'
                  : 'bg-gray-700/50 border-gray-600 text-gray-400 hover:bg-gray-700 active:bg-gray-600'
              }`}
            >
              {/* Badge capitán */}
              {esCapitan && (
                <span className="absolute top-0.5 right-0.5 text-[8px] font-bold text-yellow-300 leading-none">C</span>
              )}
              {/* Avatar */}
              <Avatar
                fotoUrl={j.foto_url}
                nombre={j.nombre}
                apellido={j.apellido}
                size={40}
              />
              {/* Número camiseta badge */}
              <span className={`mt-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                esCapitan ? 'bg-yellow-600 text-white' : citado ? 'bg-green-600 text-white' : 'bg-gray-600 text-gray-300'
              }`}>
                {j.numero_camiseta}
              </span>
              {/* Apellido */}
              <span className={`text-[9px] truncate w-full text-center mt-0.5 ${
                esCapitan ? 'text-yellow-200' : citado ? 'text-white' : 'text-gray-400'
              }`}>
                {j.apellido}
              </span>
              {/* Indicadores extras */}
              {suspendido && (
                <span className="text-red-400 text-[8px] font-bold">
                  SUS({suspendidos.get(j.id)?.fechasPendientes})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sección Cuerpo Técnico */}
      {entrenadores.length > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-700">
          <div className="text-[10px] text-gray-400 font-bold mb-1.5">
            👔 Cuerpo técnico
          </div>
          <div className="space-y-1">
            {entrenadores.map(e => {
              const seleccionado = seleccionadosEntrenadores.has(e.id);
              return (
                <button
                  key={e.id}
                  onClick={() => onToggleEntrenador(e.id)}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors ${
                    seleccionado
                      ? 'bg-blue-800/50 border border-blue-600'
                      : 'bg-gray-800/50 border border-gray-700 hover:bg-gray-700/50'
                  }`}
                >
                  <Avatar
                    fotoUrl={e.foto_url}
                    nombre={e.nombre}
                    apellido={e.apellido}
                    size={28}
                  />
                  <span className={`text-xs truncate flex-1 text-left ${seleccionado ? 'text-blue-200' : 'text-gray-300'}`}>
                    {e.nombre} {e.apellido}
                  </span>
                  {/* Checkbox visual */}
                  <span className={`w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center text-[9px] ${
                    seleccionado ? 'bg-blue-500 border-blue-400 text-white' : 'border-gray-500'
                  }`}>
                    {seleccionado ? '✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Hint capitán */}
      <div className="mt-2 text-[9px] text-gray-500 text-center">
        {capitanId
          ? `© Capitán: #${jugadores.find(j => j.id === capitanId)?.numero_camiseta} ${jugadores.find(j => j.id === capitanId)?.apellido}`
          : '⟵ Doble click en un citado para elegir capitán'
        }
      </div>

      {/* No se presentó */}
      <button
        onClick={onNoPresentado}
        className="mt-2 w-full py-1.5 text-[10px] text-red-400 hover:text-red-300 bg-red-900/20 hover:bg-red-900/40 rounded-lg transition-colors"
      >
        No se presentó →
      </button>
    </div>
  );
}

export function CitadosScreenVoley({
  partido: _partido,
  equipoLocal,
  equipoVisitante,
  jugadoresLocal,
  jugadoresVisitante,
  citadosLocal,
  citadosVisitante,
  onCitadosLocalChange,
  onCitadosVisitanteChange,
  suspendidosJugadores = new Map(),
  entrenadoresLocal,
  entrenadoresVisitante,
  seleccionadosEntrenadoresLocal,
  seleccionadosEntrenadoresVisitante,
  onSeleccionadosEntrenadoresLocalChange,
  onSeleccionadosEntrenadoresVisitanteChange,
  capitanLocalId,
  capitanVisitanteId,
  onCapitanLocalChange,
  onCapitanVisitanteChange,
  maxCitados,
  onVolver,
  onIniciarPartido,
  onNoPresentado,
}: CitadosScreenVoleyProps) {

  const toggleCitado = (equipoId: string, jugadorId: string) => {
    if (equipoId === equipoLocal.id) {
      const nuevo = new Set(citadosLocal);
      if (nuevo.has(jugadorId)) {
        nuevo.delete(jugadorId);
        // Si era el capitán, deseleccionarlo
        if (capitanLocalId === jugadorId) onCapitanLocalChange(null);
      } else {
        if (nuevo.size >= maxCitados) return; // límite alcanzado
        nuevo.add(jugadorId);
      }
      onCitadosLocalChange(nuevo);
    } else {
      const nuevo = new Set(citadosVisitante);
      if (nuevo.has(jugadorId)) {
        nuevo.delete(jugadorId);
        if (capitanVisitanteId === jugadorId) onCapitanVisitanteChange(null);
      } else {
        if (nuevo.size >= maxCitados) return;
        nuevo.add(jugadorId);
      }
      onCitadosVisitanteChange(nuevo);
    }
  };

  const selectAll = (equipoId: string) => {
    if (equipoId === equipoLocal.id) {
      const ids = jugadoresLocal.slice(0, maxCitados).map(j => j.id);
      onCitadosLocalChange(new Set(ids));
    } else {
      const ids = jugadoresVisitante.slice(0, maxCitados).map(j => j.id);
      onCitadosVisitanteChange(new Set(ids));
    }
  };

  const toggleEntrenador = (equipoId: string, entrenadorId: string) => {
    if (equipoId === equipoLocal.id) {
      const nuevo = new Set(seleccionadosEntrenadoresLocal);
      if (nuevo.has(entrenadorId)) nuevo.delete(entrenadorId);
      else nuevo.add(entrenadorId);
      onSeleccionadosEntrenadoresLocalChange(nuevo);
    } else {
      const nuevo = new Set(seleccionadosEntrenadoresVisitante);
      if (nuevo.has(entrenadorId)) nuevo.delete(entrenadorId);
      else nuevo.add(entrenadorId);
      onSeleccionadosEntrenadoresVisitanteChange(nuevo);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white flex flex-col">
      {/* Header con botón volver */}
      <header className="bg-gray-800 border-b border-gray-700 py-3 px-4 flex items-center gap-3">
        <button
          onClick={onVolver}
          className="text-gray-400 hover:text-white text-sm px-2 py-1 rounded hover:bg-gray-700 transition-colors flex-shrink-0"
        >
          ←
        </button>
        <div className="flex-1 text-center">
          <h2 className="text-base font-bold text-white">
            Jugadores presentes
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            Seleccioná los jugadores que vinieron al partido
          </p>
        </div>
        {/* Spacer para centrar el título */}
        <div className="w-10 flex-shrink-0" />
      </header>

      {/* Botones seleccionar todos */}
      <div className="flex gap-2 px-3 pt-2 pb-1">
        <button
          onClick={() => selectAll(equipoLocal.id)}
          className="flex-1 py-1 text-[10px] text-blue-400 hover:text-blue-300 bg-blue-900/20 hover:bg-blue-900/40 rounded-lg transition-colors"
        >
          ✓ Todo {equipoLocal.nombre_corto || equipoLocal.nombre}
        </button>
        <button
          onClick={() => selectAll(equipoVisitante.id)}
          className="flex-1 py-1 text-[10px] text-blue-400 hover:text-blue-300 bg-blue-900/20 hover:bg-blue-900/40 rounded-lg transition-colors"
        >
          ✓ Todo {equipoVisitante.nombre_corto || equipoVisitante.nombre}
        </button>
      </div>

      <main className="flex-1 flex gap-2 p-3 overflow-y-auto">
        <EquipoCitados
          equipo={equipoLocal}
          jugadores={jugadoresLocal}
          citados={citadosLocal}
          suspendidos={suspendidosJugadores}
          entrenadores={entrenadoresLocal}
          seleccionadosEntrenadores={seleccionadosEntrenadoresLocal}
          capitanId={capitanLocalId}
          maxCitados={maxCitados}
          onToggle={id => toggleCitado(equipoLocal.id, id)}
          onToggleEntrenador={id => toggleEntrenador(equipoLocal.id, id)}
          onCapitanChange={onCapitanLocalChange}
          onNoPresentado={() => onNoPresentado(equipoLocal.id)}
        />
        <div className="w-px bg-gray-700 flex-shrink-0" />
        <EquipoCitados
          equipo={equipoVisitante}
          jugadores={jugadoresVisitante}
          citados={citadosVisitante}
          suspendidos={suspendidosJugadores}
          entrenadores={entrenadoresVisitante}
          seleccionadosEntrenadores={seleccionadosEntrenadoresVisitante}
          capitanId={capitanVisitanteId}
          maxCitados={maxCitados}
          onToggle={id => toggleCitado(equipoVisitante.id, id)}
          onToggleEntrenador={id => toggleEntrenador(equipoVisitante.id, id)}
          onCapitanChange={onCapitanVisitanteChange}
          onNoPresentado={() => onNoPresentado(equipoVisitante.id)}
        />
      </main>

      <div className="p-3 border-t border-gray-700 bg-gray-800/50">
        <button
          onClick={onIniciarPartido}
          className="w-full py-3 bg-green-600 hover:bg-green-500 text-white font-bold rounded-xl text-sm transition-colors"
        >
          Continuar → Alineación
        </button>
        <p className="text-center text-[10px] text-gray-500 mt-2">
          Podés continuar sin marcar citados si el torneo no lo requiere
        </p>
      </div>
    </div>
  );
}
