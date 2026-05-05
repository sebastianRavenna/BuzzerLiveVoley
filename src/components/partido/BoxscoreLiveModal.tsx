import { BoxscorePartido, type EquipoStats } from '../common/BoxscorePartido';
import type { Equipo } from '../../types';

interface BoxscoreLiveModalProps {
  boxscoreData: { local: EquipoStats; visitante: EquipoStats };
  equipoLocal: Equipo | null;
  equipoVisitante: Equipo | null;
  partidoId: string;
  estadisticasAvanzadas?: boolean;
  onImprimirStatsEquipo: (partidoId: string, esLocal: boolean) => void;
  onCerrar: () => void;
}

export function BoxscoreLiveModal({
  boxscoreData, equipoLocal, equipoVisitante,
  partidoId, estadisticasAvanzadas = true, onImprimirStatsEquipo, onCerrar,
}: BoxscoreLiveModalProps) {
  return (
    <div className="fixed inset-0 bg-black/80 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-2 sm:p-4">
      <div className="bg-gray-900 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col my-4">
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 className="text-lg sm:text-xl font-bold text-white">Estadísticas del Partido</h2>
          <button
            onClick={onCerrar}
            className="p-2 hover:bg-gray-700 rounded-lg transition-colors"
          >
            <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-auto p-2 sm:p-4">
          <BoxscorePartido
            local={boxscoreData.local}
            visitante={boxscoreData.visitante}
            showMinutos={true}
            showAdvanced={estadisticasAvanzadas}
          />
        </div>
        <div className="p-4 border-t border-gray-700 flex flex-wrap gap-2 justify-between">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onImprimirStatsEquipo(partidoId, true)}
              className="px-4 py-2 bg-[var(--color-primario)] hover:brightness-90 text-white font-medium rounded-lg text-sm flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Stats {equipoLocal?.nombre_corto || 'Local'}
            </button>
            <button
              onClick={() => onImprimirStatsEquipo(partidoId, false)}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg text-sm flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Stats {equipoVisitante?.nombre_corto || 'Visitante'}
            </button>
          </div>
          <button
            onClick={onCerrar}
            className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white font-medium rounded-lg text-sm"
          >
            Cerrar
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
