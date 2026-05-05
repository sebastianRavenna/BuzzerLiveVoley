import { useRef, useCallback, useState } from 'react';
import type { Equipo, JugadorEnPartido, Entrenador } from '../../types';

export interface SuspensionInfo {
  fechasPendientes: number;
  categoriaNombre?: string;
}

export interface CitadosScreenProps {
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  citadosLocal: Set<string>;
  citadosVisitante: Set<string>;
  capitanLocal: string | null;
  capitanVisitante: string | null;
  entrenadoresLocal: Entrenador[];
  entrenadoresVisitante: Entrenador[];
  entrenadoresSeleccionadosLocal: Set<string>;
  entrenadoresSeleccionadosVisitante: Set<string>;
  suspendidosJugadores?: Map<string, SuspensionInfo>;
  suspendidosEntrenadores?: Map<string, SuspensionInfo>;
  /** Máximo de jugadores citados por equipo (definido en la categoría). Por defecto: 12. */
  maxJugadoresPartido?: number;
  /** Mínimo de jugadores que debe traer cada equipo (del config del torneo). Por defecto: 5. */
  jugadoresMinimos?: number;
  isPortrait: boolean;
  dismissedOrientationHint: boolean;
  onDismissOrientationHint: () => void;
  onToggleCitado: (jugadorId: string, esLocal: boolean) => void;
  onToggleCapitan: (jugadorId: string, esLocal: boolean) => void;
  onToggleEntrenador: (entrenadorId: string, esLocal: boolean) => void;
  onContinuar: () => void;
  onVolver: () => void;
  onVolverOficiales?: () => void;
}

export function CitadosScreen({
  equipoLocal,
  equipoVisitante,
  jugadoresLocal,
  jugadoresVisitante,
  citadosLocal,
  citadosVisitante,
  capitanLocal,
  capitanVisitante,
  entrenadoresLocal,
  entrenadoresVisitante,
  entrenadoresSeleccionadosLocal,
  entrenadoresSeleccionadosVisitante,
  suspendidosJugadores,
  suspendidosEntrenadores,
  maxJugadoresPartido,
  jugadoresMinimos,
  isPortrait,
  dismissedOrientationHint,
  onDismissOrientationHint,
  onToggleCitado,
  onToggleCapitan,
  onToggleEntrenador,
  onContinuar,
  onVolver,
  onVolverOficiales,
}: CitadosScreenProps) {
  const maxCitados = maxJugadoresPartido ?? 12;
  const minJugadores = jugadoresMinimos ?? 5;

  // Siempre permitir selección para que el usuario pueda deseleccionar
  // jugadores que no estén en planilla, incluso con ≤maxCitados jugadores
  const localNecesitaSeleccion = true;
  const visitanteNecesitaSeleccion = true;

  // Allow advancing with 0 players (WO case): captain only required when players are selected
  const puedeAvanzar =
    (citadosLocal.size === 0 || (citadosLocal.size <= maxCitados && !!capitanLocal)) &&
    (citadosVisitante.size === 0 || (citadosVisitante.size <= maxCitados && !!capitanVisitante));

  const faltaCapitan = (citadosLocal.size >= 1 && !capitanLocal) ||
                        (citadosVisitante.size >= 1 && !capitanVisitante);

  // Modal de confirmación cuando algún equipo tiene menos del mínimo configurado
  const [mostrarConfirmMinimo, setMostrarConfirmMinimo] = useState(false);

  const handleContinuar = () => {
    // Only warn about minimum if the team actually has some players (0 = WO, skip check)
    const localBajominimo = citadosLocal.size > 0 && citadosLocal.size < minJugadores;
    const visitanteBajoMinimo = citadosVisitante.size > 0 && citadosVisitante.size < minJugadores;
    if (localBajominimo || visitanteBajoMinimo) {
      setMostrarConfirmMinimo(true);
    } else {
      onContinuar();
    }
  };

  // Timer-based click handler to distinguish single vs double click
  const clickTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const handlePlayerClick = useCallback((jugadorId: string, esLocal: boolean) => {
    const citados = esLocal ? citadosLocal : citadosVisitante;
    const estaCitado = citados.has(jugadorId);
    const key = `${jugadorId}-${esLocal}`;

    // If not citado, immediately add (no need to wait for double-click)
    if (!estaCitado) {
      if (clickTimersRef.current[key]) {
        clearTimeout(clickTimersRef.current[key]);
        delete clickTimersRef.current[key];
      }
      onToggleCitado(jugadorId, esLocal);
      return;
    }

    // Player is already citado - check for double click
    if (clickTimersRef.current[key]) {
      // Second click within timer window = double click → toggle captain
      clearTimeout(clickTimersRef.current[key]);
      delete clickTimersRef.current[key];
      onToggleCapitan(jugadorId, esLocal);
    } else {
      // First click on cited player → start timer for single click (deselect)
      clickTimersRef.current[key] = setTimeout(() => {
        delete clickTimersRef.current[key];
        onToggleCitado(jugadorId, esLocal);
      }, 350);
    }
  }, [citadosLocal, citadosVisitante, onToggleCitado, onToggleCapitan]);

  return (
    <div className="min-h-screen bg-[var(--color-fondo)] p-2 sm:p-4">
      {/* Banner de orientación horizontal */}
      {isPortrait && !dismissedOrientationHint && (
        <div className="bg-blue-900 border border-blue-700 rounded-lg p-3 mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">📱↔️</span>
            <span className="text-blue-200 text-sm">Gira el dispositivo para mejor visualización</span>
          </div>
          <button
            onClick={onDismissOrientationHint}
            className="text-blue-400 hover:text-white text-xl px-2"
          >
            ×
          </button>
        </div>
      )}

      {/* Botones volver */}
      <div className="mb-3 sm:mb-4 flex items-center gap-4">
        {onVolverOficiales && (
          <button
            onClick={onVolverOficiales}
            className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm sm:text-base"
          >
            <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Volver a Oficiales
          </button>
        )}
        <button
          onClick={onVolver}
          className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm sm:text-base"
        >
          {!onVolverOficiales && (
            <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          )}
          Mi Panel
        </button>
      </div>

      <h1 className="text-lg sm:text-2xl font-bold text-theme text-center mb-1 sm:mb-2">
        Seleccionar Citados y Capitán
      </h1>
      <p className="text-gray-400 text-center mb-4 sm:mb-6 text-xs sm:text-base">
        Seleccione entre 1 y {maxCitados} jugadores por equipo. Doble click para designar capitán.
      </p>

      <div className="grid grid-cols-2 gap-2 sm:gap-8 max-w-6xl mx-auto">
        {/* Equipo Local */}
        <div>
          <h2 className="text-sm sm:text-xl font-bold text-theme mb-2 sm:mb-4 text-center">
            {equipoLocal.nombre_corto || equipoLocal.nombre}
            <span className={`ml-1 sm:ml-2 text-xs sm:text-sm ${citadosLocal.size >= 1 && citadosLocal.size <= maxCitados ? 'text-green-400' : 'text-gray-400'}`}>
              ({citadosLocal.size}/{maxCitados})
            </span>
          </h2>
          {localNecesitaSeleccion ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1 sm:gap-2">
              {jugadoresLocal.map(jugador => {
                const estaCitado = citadosLocal.has(jugador.id);
                const esCapitan = capitanLocal === jugador.id;
                const suspension = suspendidosJugadores?.get(jugador.id);
                return (
                  <div
                    key={jugador.id}
                    className={`p-1 sm:p-2 rounded-lg sm:rounded-xl border-2 transition-all relative ${
                      suspension
                        ? 'bg-red-900/50 border-red-600 opacity-60'
                        : esCapitan
                        ? 'bg-green-900 border-yellow-500 ring-2 ring-yellow-400'
                        : estaCitado
                          ? 'bg-green-900 border-green-500 ring-2 ring-green-400'
                          : citadosLocal.size >= maxCitados
                            ? 'bg-gray-800 border-gray-700 opacity-50'
                            : 'bg-gray-800 border-gray-600 hover:border-gray-500'
                    }`}
                  >
                    {esCapitan && !suspension && (
                      <div className="absolute top-0.5 sm:top-1 left-0.5 sm:left-1 w-4 sm:w-5 h-4 sm:h-5 bg-orange-500 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-bold text-theme">
                        C
                      </div>
                    )}
                    {suspension && (
                      <div className="absolute top-0.5 sm:top-1 right-0.5 sm:right-1 bg-red-600 rounded px-1 text-[8px] sm:text-[10px] font-bold text-theme">
                        SUSP
                      </div>
                    )}
                    <button
                      onClick={() => !suspension && handlePlayerClick(jugador.id, true)}
                      disabled={!!suspension || (!estaCitado && citadosLocal.size >= maxCitados)}
                      className="w-full"
                      title={suspension ? `Suspendido - ${suspension.fechasPendientes} fecha(s) pendiente(s)${suspension.categoriaNombre ? ` (${suspension.categoriaNombre})` : ''}` : undefined}
                    >
                      {jugador.foto_url ? (
                        <img src={jugador.foto_url} alt="" className="w-6 h-6 sm:w-8 sm:h-8 rounded-full object-cover mx-auto mb-0.5" />
                      ) : (
                        <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-gray-600 mx-auto mb-0.5 flex items-center justify-center text-[10px] sm:text-xs text-gray-400">👤</div>
                      )}
                      <div className={`text-base sm:text-xl font-bold ${suspension ? 'text-red-400' : 'text-white'}`}>{jugador.numero_camiseta}</div>
                      <div className="text-[8px] sm:text-[10px] text-gray-400 truncate">{jugador.apellido} {jugador.nombre?.charAt(0)}.</div>
                      {suspension && <div className="text-[7px] sm:text-[9px] text-red-400 truncate">{suspension.fechasPendientes}f pend.</div>}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center text-green-400 py-2 sm:py-4 text-xs sm:text-base">
              ✓ Todos citados
            </div>
          )}
        </div>

        {/* Equipo Visitante */}
        <div>
          <h2 className="text-sm sm:text-xl font-bold text-theme mb-2 sm:mb-4 text-center">
            {equipoVisitante.nombre_corto || equipoVisitante.nombre}
            <span className={`ml-1 sm:ml-2 text-xs sm:text-sm ${citadosVisitante.size >= 1 && citadosVisitante.size <= maxCitados ? 'text-green-400' : 'text-gray-400'}`}>
              ({citadosVisitante.size}/{maxCitados})
            </span>
          </h2>
          {visitanteNecesitaSeleccion ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1 sm:gap-2">
              {jugadoresVisitante.map(jugador => {
                const estaCitado = citadosVisitante.has(jugador.id);
                const esCapitan = capitanVisitante === jugador.id;
                const suspension = suspendidosJugadores?.get(jugador.id);
                return (
                  <div
                    key={jugador.id}
                    className={`p-1 sm:p-2 rounded-lg sm:rounded-xl border-2 transition-all relative ${
                      suspension
                        ? 'bg-red-900/50 border-red-600 opacity-60'
                        : esCapitan
                        ? 'bg-green-900 border-yellow-500 ring-2 ring-yellow-400'
                        : estaCitado
                          ? 'bg-green-900 border-green-500 ring-2 ring-green-400'
                          : citadosVisitante.size >= maxCitados
                            ? 'bg-gray-800 border-gray-700 opacity-50'
                            : 'bg-gray-800 border-gray-600 hover:border-gray-500'
                    }`}
                  >
                    {esCapitan && !suspension && (
                      <div className="absolute top-0.5 sm:top-1 left-0.5 sm:left-1 w-4 sm:w-5 h-4 sm:h-5 bg-orange-500 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-bold text-theme">
                        C
                      </div>
                    )}
                    {suspension && (
                      <div className="absolute top-0.5 sm:top-1 right-0.5 sm:right-1 bg-red-600 rounded px-1 text-[8px] sm:text-[10px] font-bold text-theme">
                        SUSP
                      </div>
                    )}
                    <button
                      onClick={() => !suspension && handlePlayerClick(jugador.id, false)}
                      disabled={!!suspension || (!estaCitado && citadosVisitante.size >= maxCitados)}
                      className="w-full"
                      title={suspension ? `Suspendido - ${suspension.fechasPendientes} fecha(s) pendiente(s)${suspension.categoriaNombre ? ` (${suspension.categoriaNombre})` : ''}` : undefined}
                    >
                      {jugador.foto_url ? (
                        <img src={jugador.foto_url} alt="" className="w-6 h-6 sm:w-8 sm:h-8 rounded-full object-cover mx-auto mb-0.5" />
                      ) : (
                        <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-gray-600 mx-auto mb-0.5 flex items-center justify-center text-[10px] sm:text-xs text-gray-400">👤</div>
                      )}
                      <div className={`text-base sm:text-xl font-bold ${suspension ? 'text-red-400' : 'text-white'}`}>{jugador.numero_camiseta}</div>
                      <div className="text-[8px] sm:text-[10px] text-gray-400 truncate">{jugador.apellido} {jugador.nombre?.charAt(0)}.</div>
                      {suspension && <div className="text-[7px] sm:text-[9px] text-red-400 truncate">{suspension.fechasPendientes}f pend.</div>}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center text-green-400 py-2 sm:py-4 text-xs sm:text-base">
              ✓ Todos citados
            </div>
          )}
        </div>
      </div>

      {/* Sección de Entrenadores */}
      <div className="mt-4 sm:mt-8 max-w-6xl mx-auto">
        <h2 className="text-base sm:text-xl font-bold text-theme text-center mb-2 sm:mb-4">Seleccionar Entrenadores</h2>
        <p className="text-gray-400 text-center mb-3 sm:mb-6 text-xs sm:text-sm">Seleccione los entrenadores que dirigirán el partido</p>

        <div className="grid grid-cols-2 gap-2 sm:gap-8">
          {/* Entrenadores Local */}
          <div>
            <h3 className="text-xs sm:text-lg font-bold text-theme mb-2 sm:mb-3 text-center">
              {equipoLocal.nombre_corto || equipoLocal.nombre}
              <span className="block sm:inline sm:ml-2 text-xs text-gray-400">
                ({entrenadoresSeleccionadosLocal.size} sel.)
              </span>
            </h3>
            {entrenadoresLocal.length > 0 ? (
              <div className="space-y-1 sm:space-y-2">
                {entrenadoresLocal.map(entrenador => {
                  const suspension = suspendidosEntrenadores?.get(entrenador.id);
                  return (
                    <button
                      key={entrenador.id}
                      onClick={() => !suspension && onToggleEntrenador(entrenador.id, true)}
                      disabled={!!suspension}
                      className={`w-full p-2 sm:p-3 rounded-lg sm:rounded-xl border-2 transition-all text-left ${
                        suspension
                          ? 'bg-red-900/50 border-red-600 opacity-60'
                          : entrenadoresSeleccionadosLocal.has(entrenador.id)
                          ? 'bg-blue-900 border-blue-500 ring-2 ring-blue-400'
                          : 'bg-gray-800 border-gray-600 hover:border-gray-500'
                      }`}
                      title={suspension ? `Suspendido - ${suspension.fechasPendientes} fecha(s) pendiente(s)` : undefined}
                    >
                      <div className="flex items-center gap-1 sm:gap-3">
                        <div className="text-lg sm:text-2xl">👔</div>
                        <div className="min-w-0 flex-1">
                          <div className={`font-medium text-xs sm:text-base truncate ${suspension ? 'text-red-400' : 'text-white'}`}>{entrenador.nombre} {entrenador.apellido}</div>
                          {suspension && <div className="text-red-400 text-[10px] sm:text-xs">Suspendido - {suspension.fechasPendientes}f pendiente(s)</div>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-center text-gray-500 py-2 sm:py-4 text-xs sm:text-sm">
                Sin entrenadores
              </div>
            )}
          </div>

          {/* Entrenadores Visitante */}
          <div>
            <h3 className="text-xs sm:text-lg font-bold text-theme mb-2 sm:mb-3 text-center">
              {equipoVisitante.nombre_corto || equipoVisitante.nombre}
              <span className="block sm:inline sm:ml-2 text-xs text-gray-400">
                ({entrenadoresSeleccionadosVisitante.size} sel.)
              </span>
            </h3>
            {entrenadoresVisitante.length > 0 ? (
              <div className="space-y-1 sm:space-y-2">
                {entrenadoresVisitante.map(entrenador => {
                  const suspension = suspendidosEntrenadores?.get(entrenador.id);
                  return (
                    <button
                      key={entrenador.id}
                      onClick={() => !suspension && onToggleEntrenador(entrenador.id, false)}
                      disabled={!!suspension}
                      className={`w-full p-2 sm:p-3 rounded-lg sm:rounded-xl border-2 transition-all text-left ${
                        suspension
                          ? 'bg-red-900/50 border-red-600 opacity-60'
                          : entrenadoresSeleccionadosVisitante.has(entrenador.id)
                          ? 'bg-blue-900 border-blue-500 ring-2 ring-blue-400'
                          : 'bg-gray-800 border-gray-600 hover:border-gray-500'
                      }`}
                      title={suspension ? `Suspendido - ${suspension.fechasPendientes} fecha(s) pendiente(s)` : undefined}
                    >
                      <div className="flex items-center gap-1 sm:gap-3">
                        <div className="text-lg sm:text-2xl">👔</div>
                        <div className="min-w-0 flex-1">
                          <div className={`font-medium text-xs sm:text-base truncate ${suspension ? 'text-red-400' : 'text-white'}`}>{entrenador.nombre} {entrenador.apellido}</div>
                          {suspension && <div className="text-red-400 text-[10px] sm:text-xs">Suspendido - {suspension.fechasPendientes}f pendiente(s)</div>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-center text-gray-500 py-2 sm:py-4 text-xs sm:text-sm">
                Sin entrenadores
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Botón continuar */}
      <div className="mt-4 sm:mt-8 text-center pb-4">
        {faltaCapitan && (
          <p className="text-yellow-400 text-xs sm:text-sm mb-2">
            Falta designar capitán{!capitanLocal && !capitanVisitante ? ' en ambos equipos' : !capitanLocal ? ` de ${equipoLocal.nombre_corto || equipoLocal.nombre}` : ` de ${equipoVisitante.nombre_corto || equipoVisitante.nombre}`} (doble click)
          </p>
        )}
        <button
          onClick={handleContinuar}
          disabled={!puedeAvanzar}
          className="px-6 sm:px-12 py-3 sm:py-4 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white text-sm sm:text-xl font-bold rounded-lg sm:rounded-xl transition-colors"
        >
          Continuar → Titulares
        </button>
      </div>

      {/* Modal confirmación plantel incompleto */}
      {mostrarConfirmMinimo && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 border border-yellow-600/50 rounded-2xl p-6 max-w-sm w-full">
            <div className="text-3xl text-center mb-3">⚠️</div>
            <h2 className="text-lg font-bold text-yellow-400 text-center mb-2">Plantel incompleto</h2>
            <p className="text-gray-300 text-sm text-center mb-1">
              El mínimo de jugadores requerido es <span className="font-bold text-white">{minJugadores}</span>.
            </p>
            {citadosLocal.size < minJugadores && (
              <p className="text-yellow-300 text-sm text-center">
                {equipoLocal.nombre_corto || equipoLocal.nombre}: {citadosLocal.size}/{minJugadores}
              </p>
            )}
            {citadosVisitante.size < minJugadores && (
              <p className="text-yellow-300 text-sm text-center">
                {equipoVisitante.nombre_corto || equipoVisitante.nombre}: {citadosVisitante.size}/{minJugadores}
              </p>
            )}
            <p className="text-gray-400 text-xs text-center mt-2 mb-5">
              Podés continuar si el partido igual se jugará. Si no puede jugarse, usá "Cierre Especial" desde la planilla.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setMostrarConfirmMinimo(false)}
                className="flex-1 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm"
              >
                Volver
              </button>
              <button
                onClick={() => { setMostrarConfirmMinimo(false); onContinuar(); }}
                className="flex-1 py-2 bg-yellow-600 hover:bg-yellow-500 text-white rounded-lg text-sm font-bold"
              >
                Continuar igual
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
