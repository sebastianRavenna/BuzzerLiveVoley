/**
 * OficialesScreenVoley
 *
 * Pantalla previa al citado: permite asignar el árbitro principal (juez_1_id)
 * y el planillero oficial (planillero_oficial_id) antes de iniciar la planilla.
 * Ambos campos son opcionales — el botón "Omitir" avanza sin guardar nada.
 */

import { useState, useEffect } from 'react';
import type { Juez, OficialMesa, Partido, Equipo } from '../../types';
import { getJuecesActivos } from '../../services/jueces.service';
import { getOficialesActivos } from '../../services/oficiales.service';
import { restDirect } from '../../services/supabase';
import { logger } from '../../utils/logger';

interface Props {
  partido: Partido;
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  onConfirmar: () => void; // avanza a seleccion-citados
}

export function OficialesScreenVoley({ partido, equipoLocal, equipoVisitante, onConfirmar }: Props) {
  const [jueces, setJueces] = useState<Juez[]>([]);
  const [oficiales, setOficiales] = useState<OficialMesa[]>([]);
  const [juezId, setJuezId] = useState<string>(partido.juez_1_id ?? '');
  const [planilleroId, setPlanilleroId] = useState<string>(partido.planillero_oficial_id ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!partido.organizacion_id) {
      setCargando(false);
      return;
    }
    Promise.all([
      getJuecesActivos(partido.organizacion_id),
      getOficialesActivos(partido.organizacion_id),
    ])
      .then(([j, o]) => {
        setJueces(j);
        setOficiales(o);
      })
      .catch(err => {
        logger.error('Error cargando jueces/oficiales:', err);
        setError('No se pudieron cargar los jueces y oficiales.');
      })
      .finally(() => setCargando(false));
  }, [partido.organizacion_id]);

  const handleConfirmar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const body: Record<string, string | null> = {};
      if (juezId) body.juez_1_id = juezId;
      if (planilleroId) body.planillero_oficial_id = planilleroId;

      if (Object.keys(body).length > 0) {
        await restDirect('partidos', {
          method: 'PATCH',
          filters: { id: partido.id },
          body,
        });
      }
      onConfirmar();
    } catch (err) {
      logger.error('Error guardando oficiales:', err);
      setError('Error al guardar. Podés omitir y continuar.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-gray-800 rounded-2xl p-6 space-y-6">

        {/* Encabezado */}
        <div className="text-center space-y-1">
          <div className="text-xs text-gray-500 uppercase tracking-wider">Pre-partido</div>
          <h1 className="text-white text-lg font-bold">Asignación de Oficiales</h1>
          <div className="text-sm text-gray-400">
            {equipoLocal.nombre_corto || equipoLocal.nombre}
            <span className="text-gray-600 mx-2">vs</span>
            {equipoVisitante.nombre_corto || equipoVisitante.nombre}
          </div>
        </div>

        {cargando ? (
          <div className="text-center py-8 text-gray-400 text-sm animate-pulse">Cargando...</div>
        ) : (
          <div className="space-y-4">

            {/* Árbitro principal */}
            <div className="space-y-1.5">
              <label className="block text-sm text-gray-300 font-medium">
                🟡 Árbitro Principal
              </label>
              <select
                value={juezId}
                onChange={e => setJuezId(e.target.value)}
                className="w-full bg-gray-700 border border-gray-600 text-white rounded-xl p-3 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="">— Sin asignar —</option>
                {jueces.map(j => (
                  <option key={j.id} value={j.id}>
                    {j.apellido}, {j.nombre}{j.matricula ? ` (${j.matricula})` : ''}
                  </option>
                ))}
              </select>
              {jueces.length === 0 && (
                <p className="text-gray-500 text-xs">
                  No hay árbitros registrados en esta organización.
                </p>
              )}
            </div>

            {/* Planillero oficial */}
            <div className="space-y-1.5">
              <label className="block text-sm text-gray-300 font-medium">
                📋 Planillero Oficial
              </label>
              <select
                value={planilleroId}
                onChange={e => setPlanilleroId(e.target.value)}
                className="w-full bg-gray-700 border border-gray-600 text-white rounded-xl p-3 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="">— Sin asignar —</option>
                {oficiales.map(o => (
                  <option key={o.id} value={o.id}>
                    {o.apellido}, {o.nombre}
                  </option>
                ))}
              </select>
              {oficiales.length === 0 && (
                <p className="text-gray-500 text-xs">
                  No hay oficiales de mesa registrados en esta organización.
                </p>
              )}
            </div>

            {/* Error */}
            {error && (
              <div className="text-red-400 text-sm bg-red-900/20 border border-red-800 rounded-xl px-3 py-2">
                {error}
              </div>
            )}

            {/* Acciones */}
            <div className="flex gap-3 pt-2">
              <button
                onClick={onConfirmar}
                disabled={guardando}
                className="flex-1 py-3 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
              >
                Omitir
              </button>
              <button
                onClick={handleConfirmar}
                disabled={guardando}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 text-white rounded-xl text-sm font-bold transition-colors"
              >
                {guardando ? 'Guardando...' : 'Confirmar →'}
              </button>
            </div>

            <p className="text-center text-gray-600 text-xs">
              Podés omitir si los oficiales se asignan desde el panel de administración.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
