import { useState } from 'react';
import type { JugadorEnPartido, Equipo } from '../../types';

interface AsistenciaModalProps {
  jugadorAsistente: JugadorEnPartido;
  equipo: Equipo | null;
  jugadoresEquipo: JugadorEnPartido[];
  titularesEquipo: Set<string>;
  onConfirmar: (jugadorAsistidoId: string | null, puntos: 1 | 2 | 3 | null) => void;
}

export function AsistenciaModal({
  jugadorAsistente,
  equipo,
  jugadoresEquipo,
  titularesEquipo,
  onConfirmar,
}: AsistenciaModalProps) {
  const [jugadorSeleccionado, setJugadorSeleccionado] = useState<string | null>(null);

  const companeros = jugadoresEquipo
    .filter(j => titularesEquipo.has(j.id) && j.id !== jugadorAsistente.id)
    .sort((a, b) => a.numero_camiseta - b.numero_camiseta);

  const handleSeleccionarPuntos = (puntos: 1 | 2 | 3) => {
    if (jugadorSeleccionado) {
      onConfirmar(jugadorSeleccionado, puntos);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-6 max-w-md w-full my-4">
        <h2 className="text-xl font-bold text-white mb-2 text-center">
          ¿A quién asistió?
        </h2>
        <p className="text-gray-400 mb-4 text-center text-sm">
          Asistencia de #{jugadorAsistente.numero_camiseta} {jugadorAsistente.apellido}
        </p>

        {/* Paso 1: Seleccionar compañero */}
        {!jugadorSeleccionado ? (
          <>
            <div className="mb-4">
              <label className="block text-blue-400 text-sm mb-2 font-medium">
                {equipo?.nombre_corto || equipo?.nombre} (compañeros en cancha):
              </label>
              <div className="grid grid-cols-4 gap-2">
                {companeros.map(j => (
                  <button
                    key={j.id}
                    onClick={() => setJugadorSeleccionado(j.id)}
                    className="py-2 px-2 rounded-lg text-center transition-all bg-gray-700 text-gray-300 hover:bg-blue-600 hover:text-white active:bg-blue-700"
                  >
                    <div className="font-bold text-lg">{j.numero_camiseta}</div>
                    <div className="text-[10px] truncate">{j.apellido}</div>
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => onConfirmar(null, null)}
              className="w-full py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl"
            >
              Omitir
            </button>
          </>
        ) : (
          <>
            {/* Paso 2: Seleccionar puntos */}
            <div className="mb-4">
              <label className="block text-green-400 text-sm mb-2 font-medium">
                ¿Cuántos puntos anotó #{companeros.find(j => j.id === jugadorSeleccionado)?.numero_camiseta}{' '}
                {companeros.find(j => j.id === jugadorSeleccionado)?.apellido}?
              </label>
              <div className="grid grid-cols-3 gap-3">
                {([1, 2, 3] as const).map(pts => (
                  <button
                    key={pts}
                    onClick={() => handleSeleccionarPuntos(pts)}
                    className="py-4 rounded-lg text-center transition-all bg-green-700 hover:bg-green-600 text-white active:bg-green-800"
                  >
                    <div className="font-bold text-2xl">+{pts}</div>
                    <div className="text-xs">{pts === 1 ? 'TL' : pts === 2 ? '2pts' : '3pts'}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setJugadorSeleccionado(null)}
                className="flex-1 py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl"
              >
                Atrás
              </button>
              <button
                onClick={() => onConfirmar(null, null)}
                className="flex-1 py-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl"
              >
                Omitir
              </button>
            </div>
          </>
        )}
      </div>
      </div>
    </div>
  );
}
