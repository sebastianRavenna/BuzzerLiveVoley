import type { PartidoLocal } from './types';

interface Props {
  partidos: PartidoLocal[];
}

export function DashboardTab({ partidos }: Props) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
      <div className="bg-[var(--color-header)] rounded-lg sm:rounded-xl p-3 sm:p-6">
        <h2 className="text-base sm:text-xl font-bold text-theme mb-3 sm:mb-4">Próximos Partidos</h2>
        <div className="space-y-2">{partidos.filter(p => !p.es_descanso).slice(0, 8).map(p => (
          <div key={p.id} className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 sm:gap-2 bg-gray-700 rounded-lg p-2 sm:p-3">
            <div className="flex flex-col">
              <span className="text-white text-sm sm:text-base">{p.equipo_local?.nombre_corto} vs {p.equipo_visitante?.nombre_corto} {p.estado === 'FINALIZADO' && <span className="text-gray-400 ml-1 sm:ml-2">{p.sets_local}-{p.sets_visitante}</span>}</span>
              {p.jornada && <span className="text-gray-400 text-xs">Fecha {String(p.jornada).padStart(2, '0')}</span>}
            </div>
            <div className="flex items-center gap-2 sm:flex-col sm:items-end">
              <span className={`px-2 py-0.5 rounded text-xs ${p.estado === 'FINALIZADO' ? 'bg-green-600' : p.estado === 'EN_CURSO' ? 'bg-red-600 animate-pulse' : 'bg-gray-600'} text-white`}>{p.estado}</span>
              {p.fecha && <span className="text-gray-400 text-xs sm:mt-1">{new Date(p.fecha + 'T00:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })}</span>}
            </div>
          </div>
        ))}</div>
      </div>
    </div>
  );
}
