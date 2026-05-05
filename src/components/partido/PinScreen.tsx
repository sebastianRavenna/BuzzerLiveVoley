import { useState } from 'react';

export interface PinScreenProps {
  onValidar: (pin: string) => void;
  validando?: boolean;
  error?: string | null;
}

export function PinScreen({ onValidar, validando = false, error }: PinScreenProps) {
  const [pin, setPin] = useState('');

  const handleValidar = () => {
    if (pin.length === 6 && !validando) {
      onValidar(pin);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="bg-gray-800 rounded-2xl p-6 sm:p-8 w-full max-w-sm text-center">
        <div className="text-4xl mb-4">🔐</div>
        <h2 className="text-xl font-bold text-white mb-2">Acceso a Planilla</h2>
        <p className="text-gray-400 text-sm mb-6">
          Ingresá el PIN de 6 dígitos para acceder a la planilla del partido
        </p>

        <div className="mb-4">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') handleValidar(); }}
            placeholder="000000"
            className="w-full text-center text-2xl font-mono tracking-[0.5em] bg-gray-700 text-white rounded-lg px-4 py-3 border border-gray-600 focus:border-blue-500 focus:outline-none"
            autoFocus
          />
        </div>

        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

        <button
          onClick={handleValidar}
          disabled={validando || pin.length !== 6}
          className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 text-white font-bold rounded-lg transition-colors"
        >
          {validando ? 'Validando...' : 'Ingresar'}
        </button>

        <button
          onClick={() => window.history.back()}
          className="mt-4 text-gray-400 hover:text-white text-sm"
        >
          ← Volver
        </button>
      </div>
    </div>
  );
}
