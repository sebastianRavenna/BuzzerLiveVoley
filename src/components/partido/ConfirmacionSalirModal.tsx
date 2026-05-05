interface ConfirmacionSalirModalProps {
  onCancelar: () => void;
  onSalir: () => void;
}

export function ConfirmacionSalirModal({ onCancelar, onSalir }: ConfirmacionSalirModalProps) {
  return (
    <div className="fixed inset-0 bg-black/70 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-6 max-w-sm w-full text-center my-4">
        <h2 className="text-xl font-bold text-white mb-4">¿Salir del partido?</h2>
        <p className="text-gray-400 mb-6">
          El partido seguirá en curso. Podés volver a entrar en cualquier momento.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onCancelar}
            className="flex-1 py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl"
          >
            Cancelar
          </button>
          <button
            onClick={onSalir}
            className="flex-1 py-3 bg-[var(--color-primario)] hover:brightness-110 text-white font-bold rounded-xl"
          >
            Sí, Salir
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
