/**
 * LiberoModal — Entrada/salida del líbero
 *
 * Muestra el estado actual del líbero y permite:
 * - Líbero entra: seleccionar con quién entra (par fijado en primera entrada)
 * - Líbero sale: el par vuelve a la cancha automáticamente
 *
 * Spec Sección 5.2 — sistema líbero.
 */

import { useState } from 'react';
import type { JugadorEnPartido } from '../../types';
import type { ComputedStats } from '../../utils/computeStats';

interface LiberoModalProps {
  equipoId: string;
  jugadores: JugadorEnPartido[];
  stats: ComputedStats;
  onLiberoEntra: (equipoId: string, liberoId: string, parId: string) => void;
  onLiberoSale: (equipoId: string, liberoId: string) => void;
  onCerrar: () => void;
  procesando?: boolean;
}

export function LiberoModal({
  equipoId,
  jugadores,
  stats,
  onLiberoEntra,
  onLiberoSale,
  onCerrar,
  procesando = false,
}: LiberoModalProps) {
  const liberoEstado = stats.liberoEstado[equipoId];
  const [parSeleccionado, setParSeleccionado] = useState<string>(liberoEstado?.par_jugador_id ?? '');

  const libero = liberoEstado
    ? jugadores.find(j => j.id === liberoEstado.jugador_id)
    : jugadores.find(j => j.es_libero_activo);

  const liberoEnCancha = liberoEstado?.en_cancha ?? false;
  const parFijado = liberoEstado?.par_jugador_id ?? null;

  // Jugadores que pueden ser el par (no el propio líbero, en cancha)
  const posiblesPar = jugadores.filter(j => !j.es_libero_activo && j.id !== libero?.id);

  const handleEntra = () => {
    if (!libero) return;
    const parId = parFijado ?? parSeleccionado;
    if (!parId) return;
    onLiberoEntra(equipoId, libero.id, parId);
  };

  const handleSale = () => {
    if (!libero) return;
    onLiberoSale(equipoId, libero.id);
  };

  if (!libero) {
    return (
      <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
        <div className="bg-gray-800 rounded-2xl p-6 w-full max-w-sm text-center">
          <p className="text-gray-400 text-sm">No hay líbero registrado para este equipo</p>
          <button
            onClick={onCerrar}
            className="mt-4 px-6 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-xl text-sm"
          >
            Cerrar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-2xl p-4 w-full max-w-sm">
        <h3 className="text-lg font-bold text-white text-center mb-4">
          Líbero — {libero.nombre} {libero.apellido}
          <span className="text-sm text-teal-400 ml-1">#{libero.numero_camiseta}</span>
        </h3>

        {/* Estado actual */}
        <div className={`p-3 rounded-xl mb-4 text-center ${
          liberoEnCancha ? 'bg-teal-900/50 border border-teal-600' : 'bg-gray-700/50 border border-gray-600'
        }`}>
          <span className="text-sm text-gray-300">
            Estado: {' '}
            <span className={`font-bold ${liberoEnCancha ? 'text-teal-400' : 'text-gray-400'}`}>
              {liberoEnCancha ? '✅ En cancha' : '🔴 En banca'}
            </span>
          </span>
          {parFijado && (
            <div className="text-xs text-gray-400 mt-1">
              Par fijo: #{jugadores.find(j => j.id === parFijado)?.numero_camiseta}{' '}
              {jugadores.find(j => j.id === parFijado)?.apellido}
            </div>
          )}
        </div>

        {/* Si el líbero no está en cancha → puede entrar */}
        {!liberoEnCancha && (
          <div className="mb-4">
            {parFijado ? (
              <div className="text-sm text-gray-300 text-center mb-3">
                Entra por:{' '}
                <span className="font-bold text-white">
                  #{jugadores.find(j => j.id === parFijado)?.numero_camiseta}{' '}
                  {jugadores.find(j => j.id === parFijado)?.apellido}
                </span>
                <span className="text-xs text-gray-500 block">(par fijado en primera entrada)</span>
              </div>
            ) : (
              <div className="mb-3">
                <label className="block text-xs text-gray-400 mb-1">
                  Entra por (primer ingreso — fija el par):
                </label>
                <select
                  value={parSeleccionado}
                  onChange={e => setParSeleccionado(e.target.value)}
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white focus:border-teal-500 focus:outline-none"
                >
                  <option value="">— Seleccionar jugador —</option>
                  {posiblesPar.map(j => (
                    <option key={j.id} value={j.id}>
                      #{j.numero_camiseta} {j.apellido}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              onClick={handleEntra}
              disabled={procesando || (!parFijado && !parSeleccionado)}
              className="w-full py-3 bg-teal-600 hover:bg-teal-500 disabled:bg-gray-600 text-white font-bold rounded-xl text-sm transition-colors"
            >
              {procesando ? 'Procesando...' : '↓ Líbero entra'}
            </button>
          </div>
        )}

        {/* Si el líbero está en cancha → puede salir */}
        {liberoEnCancha && (
          <div className="mb-4">
            <div className="text-sm text-gray-300 text-center mb-3">
              Sale: vuelve{' '}
              <span className="font-bold text-white">
                #{jugadores.find(j => j.id === parFijado)?.numero_camiseta}{' '}
                {jugadores.find(j => j.id === parFijado)?.apellido}
              </span>
            </div>
            <button
              onClick={handleSale}
              disabled={procesando}
              className="w-full py-3 bg-orange-600 hover:bg-orange-500 disabled:bg-gray-600 text-white font-bold rounded-xl text-sm transition-colors"
            >
              {procesando ? 'Procesando...' : '↑ Líbero sale'}
            </button>
          </div>
        )}

        <button
          onClick={onCerrar}
          disabled={procesando}
          className="w-full py-2 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-xl text-sm"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
