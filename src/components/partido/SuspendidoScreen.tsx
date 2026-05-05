import type { Partido, Equipo } from '../../types';

export interface SuspendidoScreenProps {
  partido: Partido;
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  onReanudar: () => void;
  onVolver: () => void;
  procesando?: boolean;
}

export function SuspendidoScreen({
  partido,
  equipoLocal,
  equipoVisitante,
  onReanudar,
  onVolver,
  procesando = false,
}: SuspendidoScreenProps) {
  return (
    <div className="min-h-screen bg-gray-900 flex flex-col text-white">
      {/* Header */}
      <header className="bg-yellow-800 border-b border-yellow-700 py-4">
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl font-bold text-white">PARTIDO SUSPENDIDO</h1>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="flex-1 flex flex-col items-center justify-center p-4">
        {/* Marcador */}
        <div className="bg-gray-800 rounded-2xl p-6 sm:p-8 mb-6 w-full max-w-lg">
          <div className="flex items-center justify-between">
            <div className="flex-1 text-center">
              {equipoLocal.escudo_url ? (
                <img src={equipoLocal.escudo_url} alt={equipoLocal.nombre}
                  className="w-12 h-12 sm:w-16 sm:h-16 object-contain mx-auto mb-2" />
              ) : (
                <div className="w-12 h-12 sm:w-16 sm:h-16 bg-gray-700 rounded-full mx-auto mb-2 flex items-center justify-center text-lg">🏐</div>
              )}
              <div className="text-gray-400 text-sm mb-2">{equipoLocal.nombre_corto || equipoLocal.nombre}</div>
              <div className="font-bold text-3xl text-white">{partido.sets_local ?? 0}</div>
              <div className="text-gray-500 text-xs">sets</div>
            </div>

            <div className="px-4 text-gray-500 text-xl font-bold">–</div>

            <div className="flex-1 text-center">
              {equipoVisitante.escudo_url ? (
                <img src={equipoVisitante.escudo_url} alt={equipoVisitante.nombre}
                  className="w-12 h-12 sm:w-16 sm:h-16 object-contain mx-auto mb-2" />
              ) : (
                <div className="w-12 h-12 sm:w-16 sm:h-16 bg-gray-700 rounded-full mx-auto mb-2 flex items-center justify-center text-lg">🏐</div>
              )}
              <div className="text-gray-400 text-sm mb-2">{equipoVisitante.nombre_corto || equipoVisitante.nombre}</div>
              <div className="font-bold text-3xl text-white">{partido.sets_visitante ?? 0}</div>
              <div className="text-gray-500 text-xs">sets</div>
            </div>
          </div>

          <div className="text-center mt-3 text-gray-500 text-sm">
            Set {partido.set_actual ?? 1}
          </div>
        </div>

        {/* Observaciones */}
        {partido.observaciones && (
          <div className="bg-yellow-900/30 border border-yellow-600 rounded-xl p-4 mb-6 w-full max-w-lg">
            <div className="text-yellow-400 font-bold mb-1 text-sm">Motivo de la suspensión:</div>
            <div className="text-white text-sm">{partido.observaciones}</div>
          </div>
        )}

        {/* Acciones */}
        <div className="flex flex-col gap-3 w-full max-w-lg">
          <button
            onClick={onReanudar}
            disabled={procesando}
            className="w-full py-4 bg-green-600 hover:bg-green-500 disabled:bg-gray-600 text-white font-bold rounded-xl text-lg"
          >
            {procesando ? 'Reanudando...' : '▶ Reanudar Partido'}
          </button>
          <button
            onClick={onVolver}
            className="w-full py-3 bg-gray-600 hover:bg-gray-500 text-white font-medium rounded-xl"
          >
            ← Salir
          </button>
        </div>
      </main>
    </div>
  );
}
