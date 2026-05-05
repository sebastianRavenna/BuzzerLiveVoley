/**
 * SustitucionVoleyModal — Modal de sustitución para vóley
 *
 * Reglas:
 * - Un jugador titular sale, un suplente entra
 * - El par de sustitución queda fijo por el set (misma pareja puede re-entrar/re-salir)
 * - El líbero NO puede ser sustituido aquí (usa LiberoModal)
 * - Muestra cupo de sustituciones restantes
 *
 * Spec Sección 5.1.
 */

import { useState } from 'react';
import type { JugadorEnPartido, Equipo } from '../../types';
import type { ComputedStats } from '../../utils/computeStats';

interface SustitucionVoleyModalProps {
  equipo: Equipo;
  equipoId: string;
  jugadores: JugadorEnPartido[];
  stats: ComputedStats;
  sustitucionesUsadas: number;
  sustitucionesMaximo: number;
  onConfirmar: (equipoId: string, jugadorEntraId: string, jugadorSaleId: string) => void;
  onCerrar: () => void;
  procesando?: boolean;
}

export function SustitucionVoleyModal({
  equipo,
  equipoId,
  jugadores,
  stats,
  sustitucionesUsadas,
  sustitucionesMaximo,
  onConfirmar,
  onCerrar,
  procesando = false,
}: SustitucionVoleyModalProps) {
  const [jugadorSaleId, setJugadorSaleId] = useState<string>('');
  const [jugadorEntraId, setJugadorEntraId] = useState<string>('');

  // Determinar la rotación del equipo
  const jugIds = new Set(jugadores.map(j => j.id));
  const checkLocal = stats.rotacionLocal.some(id => jugIds.has(id));
  const rotacionEquipo = checkLocal ? stats.rotacionLocal : stats.rotacionVisitante;

  const enCancha = rotacionEquipo
    .map(id => jugadores.find(j => j.id === id))
    .filter((j): j is JugadorEnPartido => !!j && !j.es_libero_activo);

  const enBanca = jugadores.filter(j =>
    !rotacionEquipo.includes(j.id) && !j.es_libero_activo
  );

  const sustitucionesDisponibles = sustitucionesMaximo - sustitucionesUsadas;

  const handleConfirmar = () => {
    if (!jugadorSaleId || !jugadorEntraId) return;
    onConfirmar(equipoId, jugadorEntraId, jugadorSaleId);
  };

  const jugadorSale = jugadores.find(j => j.id === jugadorSaleId);
  const jugadorEntra = jugadores.find(j => j.id === jugadorEntraId);

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-2xl p-4 w-full max-w-sm">
        <h3 className="text-lg font-bold text-white text-center mb-1">
          Sustitución
        </h3>
        <p className="text-xs text-gray-400 text-center mb-3">
          {equipo.nombre_corto || equipo.nombre}
        </p>

        {/* Cupo */}
        <div className={`text-center text-sm font-bold mb-3 ${
          sustitucionesDisponibles <= 0 ? 'text-red-400' : 'text-gray-300'
        }`}>
          Sustituciones: {sustitucionesUsadas}/{sustitucionesMaximo}
          {sustitucionesDisponibles <= 0 && (
            <span className="block text-xs text-red-400">Cupo agotado</span>
          )}
        </div>

        {sustitucionesDisponibles > 0 ? (
          <>
            {/* Jugador que sale (en cancha) */}
            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-1">
                ↑ Sale (en cancha):
              </label>
              <select
                value={jugadorSaleId}
                onChange={e => setJugadorSaleId(e.target.value)}
                className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white focus:border-yellow-500 focus:outline-none"
              >
                <option value="">— Seleccionar —</option>
                {enCancha.map(j => (
                  <option key={j.id} value={j.id}>
                    #{j.numero_camiseta} {j.apellido}
                  </option>
                ))}
              </select>
            </div>

            {/* Jugador que entra (banca) */}
            <div className="mb-4">
              <label className="block text-xs text-gray-400 mb-1">
                ↓ Entra (banca):
              </label>
              <select
                value={jugadorEntraId}
                onChange={e => setJugadorEntraId(e.target.value)}
                className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white focus:border-green-500 focus:outline-none"
              >
                <option value="">— Seleccionar —</option>
                {enBanca.map(j => (
                  <option key={j.id} value={j.id}>
                    #{j.numero_camiseta} {j.apellido}
                  </option>
                ))}
              </select>
            </div>

            {/* Preview */}
            {jugadorSale && jugadorEntra && (
              <div className="p-2 bg-gray-700/50 rounded-lg mb-3 text-xs text-center text-gray-300">
                #{jugadorSale.numero_camiseta} {jugadorSale.apellido}{' '}
                <span className="text-yellow-400">↑</span>{' '}
                {' → '}
                <span className="text-green-400">↓</span>{' '}
                #{jugadorEntra.numero_camiseta} {jugadorEntra.apellido}
              </div>
            )}

            <button
              onClick={handleConfirmar}
              disabled={procesando || !jugadorSaleId || !jugadorEntraId}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 text-white font-bold rounded-xl text-sm transition-colors"
            >
              {procesando ? 'Procesando...' : 'Confirmar sustitución'}
            </button>
          </>
        ) : (
          <p className="text-center text-red-400 text-sm py-4">
            No quedan sustituciones disponibles para este equipo en este set.
          </p>
        )}

        <button
          onClick={onCerrar}
          disabled={procesando}
          className="w-full mt-2 py-2 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-xl text-sm"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
