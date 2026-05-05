import { useState } from 'react';
import type { Equipo, Partido } from '../../types';

interface ConfirmacionFinModalProps {
  partido: Partido;
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  setsLocal: number;
  setsVisitante: number;
  onConfirmar: (informeArbitral?: string, bajoProtesta?: string) => void;
  onCancelar: () => void;
}

export function ConfirmacionFinModal({
  partido: _partido, equipoLocal, equipoVisitante, setsLocal, setsVisitante,
  onConfirmar, onCancelar,
}: ConfirmacionFinModalProps) {
  const [procesando, setProcesando] = useState(false);
  const [informe, setInforme] = useState('');
  const [protesta, setProtesta] = useState('');

  const ganadorNombre = setsLocal > setsVisitante
    ? (equipoLocal.nombre_corto || equipoLocal.nombre)
    : (equipoVisitante.nombre_corto || equipoVisitante.nombre);

  const handleConfirmar = async () => {
    setProcesando(true);
    try {
      await onConfirmar(informe || undefined, protesta || undefined);
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4">
        <div className="bg-gray-800 rounded-2xl p-6 max-w-sm w-full my-4">
          <h2 className="text-xl font-bold text-white mb-2 text-center">¿Finalizar partido?</h2>

          {/* Resultado */}
          <div className="text-center mb-4">
            <p className="text-gray-300 text-sm">
              {equipoLocal.nombre_corto || equipoLocal.nombre}{' '}
              <span className="font-bold text-white text-lg">{setsLocal} – {setsVisitante}</span>{' '}
              {equipoVisitante.nombre_corto || equipoVisitante.nombre}
            </p>
            <p className="text-yellow-400 text-sm mt-1 font-medium">
              🏆 Ganador: {ganadorNombre}
            </p>
          </div>

          {/* Informe arbitral (opcional) */}
          <div className="mb-3">
            <label className="block text-xs text-gray-400 mb-1">Informe arbitral (opcional):</label>
            <textarea
              value={informe}
              onChange={e => setInforme(e.target.value)}
              placeholder="Incidencias, observaciones..."
              className="w-full p-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-xs placeholder-gray-500 focus:outline-none focus:border-blue-500"
              rows={2}
            />
          </div>

          {/* Bajo protesta (opcional) */}
          <div className="mb-4">
            <label className="block text-xs text-gray-400 mb-1">¿Bajo protesta? (opcional):</label>
            <input
              type="text"
              value={protesta}
              onChange={e => setProtesta(e.target.value)}
              placeholder="Motivo de protesta..."
              className="w-full p-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-xs placeholder-gray-500 focus:outline-none focus:border-orange-500"
            />
          </div>

          <div className="flex gap-3">
            <button
              onClick={onCancelar}
              disabled={procesando}
              className="flex-1 py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl text-sm"
            >
              Cancelar
            </button>
            <button
              onClick={handleConfirmar}
              disabled={procesando}
              className="flex-1 py-3 bg-red-600 hover:bg-red-500 disabled:bg-gray-600 text-white font-bold rounded-xl text-sm"
            >
              {procesando ? 'Finalizando...' : 'Finalizar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
