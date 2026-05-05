interface SuspenderModalProps {
  observaciones: string;
  onObservacionesChange: (val: string) => void;
  procesando?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function SuspenderModal({
  observaciones,
  onObservacionesChange, procesando = false, onConfirmar, onCancelar,
}: SuspenderModalProps) {
  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-6 max-w-md w-full my-4">
        <h2 className="text-xl font-bold text-white mb-4 text-center">Suspender Partido</h2>
        <div className="mb-4">
          <label className="block text-gray-300 text-sm mb-2">
            Motivo de la suspensión: <span className="text-red-400">*</span>
          </label>
          <textarea
            value={observaciones}
            onChange={(e) => onObservacionesChange(e.target.value)}
            placeholder="Ej: Lluvia, falta de luz, incidentes..."
            className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-yellow-500"
            rows={3}
          />
        </div>
        <div className="flex gap-3">
          <button
            onClick={onCancelar}
            className="flex-1 py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirmar}
            disabled={procesando || !observaciones.trim()}
            className="flex-1 py-3 bg-yellow-600 hover:bg-yellow-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-bold rounded-xl"
          >
            {procesando ? 'Suspendiendo...' : 'Suspender'}
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
