import type { JugadorEnPartido, Equipo } from '../../types';

interface ReboteModalProps {
  tiroFalladoInfo: { valor: 2 | 3; esLocal: boolean; jugador: JugadorEnPartido };
  equipoLocal: Equipo | null;
  equipoVisitante: Equipo | null;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  titularesLocal: Set<string>;
  titularesVisitante: Set<string>;
  onConfirmarRebote: (jugadorId: string | null) => void;
}

export function ReboteModal({
  tiroFalladoInfo, equipoLocal, equipoVisitante,
  jugadoresLocal, jugadoresVisitante,
  titularesLocal, titularesVisitante,
  onConfirmarRebote,
}: ReboteModalProps) {
  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-6 max-w-md w-full my-4">
        <h2 className="text-xl font-bold text-white mb-2 text-center">
          ¿Quién tomó el rebote?
        </h2>
        <p className="text-gray-400 mb-4 text-center text-sm">
          Tiro fallado de {tiroFalladoInfo.valor} pts por #{tiroFalladoInfo.jugador.numero_camiseta}{' '}
          {tiroFalladoInfo.jugador.apellido}
        </p>

        {/* Equipo Local - 5 en cancha */}
        <div className="mb-4">
          <label className="block text-blue-400 text-sm mb-2 font-medium">
            {equipoLocal?.nombre_corto || equipoLocal?.nombre}
            {tiroFalladoInfo.esLocal ? ' (Reb. Ofensivo)' : ' (Reb. Defensivo)'}:
          </label>
          <div className="grid grid-cols-5 gap-2">
            {jugadoresLocal
              .filter(j => titularesLocal.has(j.id))
              .sort((a, b) => a.numero_camiseta - b.numero_camiseta)
              .map(j => (
                <button
                  key={j.id}
                  onClick={() => onConfirmarRebote(j.id)}
                  className="py-2 px-2 rounded-lg text-center transition-all bg-gray-700 text-gray-300 hover:bg-[var(--color-primario)] hover:text-white active:bg-blue-700"
                >
                  <div className="font-bold text-lg">{j.numero_camiseta}</div>
                  <div className="text-[10px] truncate">{j.apellido}</div>
                </button>
              ))}
          </div>
        </div>

        {/* Equipo Visitante - 5 en cancha */}
        <div className="mb-4">
          <label className="block text-orange-400 text-sm mb-2 font-medium">
            {equipoVisitante?.nombre_corto || equipoVisitante?.nombre}
            {!tiroFalladoInfo.esLocal ? ' (Reb. Ofensivo)' : ' (Reb. Defensivo)'}:
          </label>
          <div className="grid grid-cols-5 gap-2">
            {jugadoresVisitante
              .filter(j => titularesVisitante.has(j.id))
              .sort((a, b) => a.numero_camiseta - b.numero_camiseta)
              .map(j => (
                <button
                  key={j.id}
                  onClick={() => onConfirmarRebote(j.id)}
                  className="py-2 px-2 rounded-lg text-center transition-all bg-gray-700 text-gray-300 hover:bg-orange-600 hover:text-white active:bg-orange-700"
                >
                  <div className="font-bold text-lg">{j.numero_camiseta}</div>
                  <div className="text-[10px] truncate">{j.apellido}</div>
                </button>
              ))}
          </div>
        </div>

        <button
          onClick={() => onConfirmarRebote(null)}
          className="w-full py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl"
        >
          Omitir
        </button>
      </div>
      </div>
    </div>
  );
}
