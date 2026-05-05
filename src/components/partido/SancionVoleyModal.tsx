/**
 * SancionVoleyModal — Modal de sanciones para vóley
 *
 * Tipos de sanción:
 * - Amarilla: advertencia (no penaliza punto)
 * - Roja: punto para el contrario
 * - Amarilla+Roja: expulsión del set (sin reemplazo)
 * - Roja+Roja: descalificación del partido
 * - WO Set: walkover del set
 * - WO Partido: walkover del partido
 *
 * Puede sancionar: jugador, entrenador, segundo entrenador, delegado, aficionado
 * Spec Sección 7.
 */

import { useState } from 'react';
import type { JugadorEnPartido, Equipo, TipoSancionPartido, SancionadoTipo } from '../../types';

const TIPOS_SANCION: { tipo: TipoSancionPartido; label: string; color: string; descripcion: string }[] = [
  { tipo: 'AMARILLA', label: '🟡 Amarilla', color: 'bg-yellow-600 hover:bg-yellow-500', descripcion: 'Advertencia. No genera punto.' },
  { tipo: 'ROJA', label: '🔴 Roja', color: 'bg-red-600 hover:bg-red-500', descripcion: 'Punto para el contrario.' },
  { tipo: 'AMARILLA_ROJA', label: '🟡🔴 Amarilla+Roja', color: 'bg-orange-600 hover:bg-orange-500', descripcion: 'Expulsión del set. Sin reemplazo.' },
  { tipo: 'ROJA_ROJA', label: '🔴🔴 Roja+Roja', color: 'bg-red-800 hover:bg-red-700', descripcion: 'Descalificación del partido.' },
  { tipo: 'WO_SET', label: 'WO Set', color: 'bg-gray-600 hover:bg-gray-500', descripcion: 'Walkover del set.' },
  { tipo: 'WO_PARTIDO', label: 'WO Partido', color: 'bg-gray-800 hover:bg-gray-700', descripcion: 'Walkover del partido.' },
];

const TIPOS_SANCIONADO: { tipo: SancionadoTipo; label: string }[] = [
  { tipo: 'jugador', label: 'Jugador' },
  { tipo: 'entrenador', label: 'Entrenador' },
  { tipo: 'asistente', label: 'Asistente DT' },
  { tipo: 'delegado', label: 'Delegado' },
  { tipo: 'aficionado', label: 'Aficionado' },
];

interface SancionVoleyModalProps {
  equipo: Equipo;
  equipoId: string;
  jugadores: JugadorEnPartido[];
  onConfirmar: (
    equipoId: string,
    tipoSancion: TipoSancionPartido,
    sancionadoId: string | null,
    sancionadoTipo: SancionadoTipo,
  ) => void;
  onCerrar: () => void;
  procesando?: boolean;
}

export function SancionVoleyModal({
  equipo,
  equipoId,
  jugadores,
  onConfirmar,
  onCerrar,
  procesando = false,
}: SancionVoleyModalProps) {
  const [tipoSancion, setTipoSancion] = useState<TipoSancionPartido | null>(null);
  const [sancionadoTipo, setSancionadoTipo] = useState<SancionadoTipo>('jugador');
  const [jugadorId, setJugadorId] = useState<string>('');

  const handleConfirmar = () => {
    if (!tipoSancion) return;
    const sancionadoId = sancionadoTipo === 'jugador' ? (jugadorId || null) : null;
    onConfirmar(equipoId, tipoSancion, sancionadoId, sancionadoTipo);
  };

  const tipoInfo = tipoSancion ? TIPOS_SANCION.find(t => t.tipo === tipoSancion) : null;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-2xl p-4 w-full max-w-sm overflow-y-auto max-h-[90vh]">
        <h3 className="text-lg font-bold text-white text-center mb-1">
          Sanción
        </h3>
        <p className="text-xs text-gray-400 text-center mb-4">
          {equipo.nombre_corto || equipo.nombre}
        </p>

        {/* Paso 1: Tipo de sancionado */}
        <div className="mb-3">
          <label className="block text-xs text-gray-400 mb-1">1. ¿A quién?</label>
          <div className="flex flex-wrap gap-1">
            {TIPOS_SANCIONADO.map(t => (
              <button
                key={t.tipo}
                onClick={() => {
                  setSancionadoTipo(t.tipo);
                  if (t.tipo !== 'jugador') setJugadorId('');
                }}
                className={`px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                  sancionadoTipo === t.tipo
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Paso 2: Seleccionar jugador (si aplica) */}
        {sancionadoTipo === 'jugador' && (
          <div className="mb-3">
            <label className="block text-xs text-gray-400 mb-1">2. Jugador:</label>
            <select
              value={jugadorId}
              onChange={e => setJugadorId(e.target.value)}
              className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white focus:border-red-500 focus:outline-none"
            >
              <option value="">— Seleccionar jugador —</option>
              {jugadores.map(j => (
                <option key={j.id} value={j.id}>
                  #{j.numero_camiseta} {j.apellido}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Paso 3: Tipo de sanción */}
        <div className="mb-4">
          <label className="block text-xs text-gray-400 mb-1">
            {sancionadoTipo === 'jugador' ? '3.' : '2.'} Tipo de sanción:
          </label>
          <div className="space-y-1">
            {TIPOS_SANCION.map(t => (
              <button
                key={t.tipo}
                onClick={() => setTipoSancion(t.tipo)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                  tipoSancion === t.tipo
                    ? `${t.color} text-white ring-2 ring-white/30`
                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                }`}
              >
                <span className="font-bold">{t.label}</span>
                <span className="text-[10px] text-gray-400 ml-auto">{t.descripcion}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Info de la sanción seleccionada */}
        {tipoInfo && (
          <div className="p-2 bg-gray-700/50 rounded-lg mb-4 text-xs text-gray-300 text-center">
            {tipoInfo.descripcion}
          </div>
        )}

        {/* Botón confirmar */}
        <button
          onClick={handleConfirmar}
          disabled={
            procesando ||
            !tipoSancion ||
            (sancionadoTipo === 'jugador' && !jugadorId && tipoSancion !== 'WO_SET' && tipoSancion !== 'WO_PARTIDO')
          }
          className="w-full py-3 bg-red-700 hover:bg-red-600 disabled:bg-gray-600 text-white font-bold rounded-xl text-sm transition-colors"
        >
          {procesando ? 'Procesando...' : 'Confirmar sanción'}
        </button>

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
