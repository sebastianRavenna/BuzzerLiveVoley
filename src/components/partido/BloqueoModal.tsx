import type { JugadorEnPartido, Equipo } from '../../types';

interface BloqueoModalProps {
  jugadorBloqueador: JugadorEnPartido;
  equipoContrario: Equipo | null;
  jugadoresContrarios: JugadorEnPartido[];
  titularesContrarios: Set<string>;
  onConfirmar: (jugadorBloqueadoId: string | null) => void;
}

export function BloqueoModal({
  jugadorBloqueador,
  equipoContrario,
  jugadoresContrarios,
  titularesContrarios,
  onConfirmar,
}: BloqueoModalProps) {
  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-6 max-w-md w-full my-4">
        <h2 className="text-xl font-bold text-white mb-2 text-center">
          ¿A quién le bloqueó el tiro?
        </h2>
        <p className="text-gray-400 mb-4 text-center text-sm">
          Bloqueo de #{jugadorBloqueador.numero_camiseta} {jugadorBloqueador.apellido}
        </p>

        {/* Jugadores del equipo contrario en cancha */}
        <div className="mb-4">
          <label className="block text-orange-400 text-sm mb-2 font-medium">
            {equipoContrario?.nombre_corto || equipoContrario?.nombre} (en cancha):
          </label>
          <div className="grid grid-cols-5 gap-2">
            {jugadoresContrarios
              .filter(j => titularesContrarios.has(j.id))
              .sort((a, b) => a.numero_camiseta - b.numero_camiseta)
              .map(j => (
                <button
                  key={j.id}
                  onClick={() => onConfirmar(j.id)}
                  className="py-2 px-2 rounded-lg text-center transition-all bg-gray-700 text-gray-300 hover:bg-orange-600 hover:text-white active:bg-orange-700"
                >
                  <div className="font-bold text-lg">{j.numero_camiseta}</div>
                  <div className="text-[10px] truncate">{j.apellido}</div>
                </button>
              ))}
          </div>
        </div>

        <button
          onClick={() => onConfirmar(null)}
          className="w-full py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl"
        >
          Omitir
        </button>
      </div>
      </div>
    </div>
  );
}
