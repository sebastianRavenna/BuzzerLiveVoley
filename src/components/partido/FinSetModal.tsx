/**
 * FinSetModal — Modal de resultado al finalizar un set
 *
 * Muestra el resultado del set finalizado y las opciones:
 * - Si hay ganador del partido → confirmar finalización
 * - Si no hay ganador → iniciar siguiente set
 *
 * Spec Sección 4 — flujo de sets.
 */

import type { Equipo } from '../../types';

interface FinSetModalProps {
  set: number;
  puntosLocal: number;
  puntosVisitante: number;
  setsLocal: number;
  setsVisitante: number;
  setsParaGanar: number;
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  // Acciones
  onIniciarSiguienteSet: () => void;
  onFinalizarPartido: () => void;
}

export function FinSetModal({
  set,
  puntosLocal,
  puntosVisitante,
  setsLocal,
  setsVisitante,
  setsParaGanar,
  equipoLocal,
  equipoVisitante,
  onIniciarSiguienteSet,
  onFinalizarPartido,
}: FinSetModalProps) {
  const hayGanador = setsLocal >= setsParaGanar || setsVisitante >= setsParaGanar;
  const localGanoSet = puntosLocal > puntosVisitante;
  const ganadorNombre = setsLocal >= setsParaGanar
    ? (equipoLocal.nombre_corto || equipoLocal.nombre)
    : (equipoVisitante.nombre_corto || equipoVisitante.nombre);

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-2xl p-6 w-full max-w-sm text-center">
        {/* Título */}
        <h3 className="text-xl font-bold text-white mb-1">
          Fin del Set {set}
        </h3>

        {/* Resultado del set */}
        <div className="flex items-center justify-center gap-4 my-4">
          <div className="flex flex-col items-center">
            <span className="text-xs text-gray-400 truncate max-w-[80px]">
              {equipoLocal.nombre_corto || equipoLocal.nombre}
            </span>
            <span className={`text-4xl font-bold ${localGanoSet ? 'text-white' : 'text-gray-500'}`}>
              {puntosLocal}
            </span>
          </div>
          <span className="text-gray-500 text-xl">–</span>
          <div className="flex flex-col items-center">
            <span className="text-xs text-gray-400 truncate max-w-[80px]">
              {equipoVisitante.nombre_corto || equipoVisitante.nombre}
            </span>
            <span className={`text-4xl font-bold ${!localGanoSet ? 'text-white' : 'text-gray-500'}`}>
              {puntosVisitante}
            </span>
          </div>
        </div>

        {/* Sets totales */}
        <div className="flex items-center justify-center gap-3 mb-4">
          <span className="text-lg font-bold text-white">{setsLocal}</span>
          <span className="text-gray-500 text-xs">SETS</span>
          <span className="text-lg font-bold text-white">{setsVisitante}</span>
        </div>

        {/* Resultado final o continuar */}
        {hayGanador ? (
          <div>
            <div className="p-3 bg-yellow-900/40 border border-yellow-600 rounded-xl mb-4">
              <p className="text-yellow-400 font-bold text-lg">🏆 ¡Partido terminado!</p>
              <p className="text-white text-sm mt-1">
                Ganador: <span className="font-bold">{ganadorNombre}</span>
              </p>
              <p className="text-gray-400 text-xs mt-1">
                Sets: {setsLocal} – {setsVisitante}
              </p>
            </div>
            <button
              onClick={onFinalizarPartido}
              className="w-full py-3 bg-green-600 hover:bg-green-500 text-white font-bold rounded-xl text-sm transition-colors"
            >
              Finalizar partido
            </button>
          </div>
        ) : (
          <div>
            <p className="text-gray-400 text-sm mb-4">
              Siguiente: Set {set + 1}
            </p>
            <button
              onClick={onIniciarSiguienteSet}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-sm transition-colors"
            >
              Continuar → Alineación Set {set + 1}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
