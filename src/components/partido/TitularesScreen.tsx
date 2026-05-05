import type { Equipo, JugadorEnPartido } from '../../types';

export interface TitularesScreenProps {
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  citadosLocal: Set<string>;
  citadosVisitante: Set<string>;
  titularesLocal: Set<string>;
  titularesVisitante: Set<string>;
  capitanLocal: string | null;
  capitanVisitante: string | null;
  isPortrait: boolean;
  dismissedOrientationHint: boolean;
  onDismissOrientationHint: () => void;
  onToggleTitular: (jugadorId: string, esLocal: boolean) => void;
  onAbrirEditarNumero: (jugador: JugadorEnPartido, esLocal: boolean) => void;
  onVolverCitados: () => void;
  onIniciarPartido: () => void;
  procesando: boolean;
  // Modal editar número
  mostrarEditarNumero: boolean;
  jugadorEditando: JugadorEnPartido | null;
  nuevoNumero: string;
  onNuevoNumeroChange: (value: string) => void;
  onCerrarEditarNumero: () => void;
  onGuardarNumero: () => void;
}

export function TitularesScreen({
  equipoLocal,
  equipoVisitante,
  jugadoresLocal,
  jugadoresVisitante,
  citadosLocal,
  citadosVisitante,
  titularesLocal,
  titularesVisitante,
  capitanLocal,
  capitanVisitante,
  isPortrait,
  dismissedOrientationHint,
  onDismissOrientationHint,
  onToggleTitular,
  onAbrirEditarNumero,
  onVolverCitados,
  onIniciarPartido,
  procesando,
  mostrarEditarNumero,
  jugadorEditando,
  nuevoNumero,
  onNuevoNumeroChange,
  onCerrarEditarNumero,
  onGuardarNumero,
}: TitularesScreenProps) {
  // Verificar duplicados de número de camiseta entre citados
  const getDuplicados = (jugadores: JugadorEnPartido[], citados: Set<string>) => {
    const citadosArr = jugadores.filter(j => citados.has(j.id));
    const nums = citadosArr.map(j => j.numero_camiseta);
    const duplicados = nums.filter((n, i) => nums.indexOf(n) !== i);
    return [...new Set(duplicados)];
  };
  const dupLocal = getDuplicados(jugadoresLocal, citadosLocal);
  const dupVisitante = getDuplicados(jugadoresVisitante, citadosVisitante);
  const hayDuplicados = dupLocal.length > 0 || dupVisitante.length > 0;

  const handleIniciar = () => {
    if (titularesLocal.size < 1 || titularesVisitante.size < 1) {
      const ok = window.confirm(
        'No seleccionaste titulares para todos los equipos.\n\n¿Deseas iniciar el partido de todas formas?'
      );
      if (!ok) return;
    }
    onIniciarPartido();
  };

  return (
    <div className="min-h-screen bg-[var(--color-fondo)] p-2 sm:p-4">
      {/* Banner de orientación horizontal */}
      {isPortrait && !dismissedOrientationHint && (
        <div className="bg-blue-900 border border-blue-700 rounded-lg p-3 mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">📱↔️</span>
            <span className="text-blue-200 text-sm">Gira el dispositivo para mejor visualización</span>
          </div>
          <button
            onClick={onDismissOrientationHint}
            className="text-blue-400 hover:text-white text-xl px-2"
          >
            ×
          </button>
        </div>
      )}

      {/* Botón volver */}
      <button
        onClick={onVolverCitados}
        className="mb-3 sm:mb-4 inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm sm:text-base"
      >
        <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Volver a Seleccionar Citados
      </button>

      <h1 className="text-lg sm:text-2xl font-bold text-theme text-center mb-1 sm:mb-2">
        Seleccionar Titulares (5 por equipo)
      </h1>
      <p className="text-gray-400 text-center mb-3 sm:mb-6 text-xs sm:text-base">
        El capitán (<span className="text-orange-400 font-bold">C</span>) ya fue seleccionado en el paso anterior
      </p>

      <div className="grid grid-cols-2 gap-2 sm:gap-8 max-w-6xl mx-auto">
        {/* Equipo Local */}
        <div>
          <h2 className="text-sm sm:text-xl font-bold text-theme mb-2 sm:mb-4 text-center">
            {equipoLocal.nombre_corto || equipoLocal.nombre}
            <span className="ml-1 sm:ml-2 text-xs sm:text-sm text-gray-400">({titularesLocal.size}/5)</span>
          </h2>
          <div className="grid grid-cols-3 gap-1 sm:gap-2">
            {jugadoresLocal.filter(j => citadosLocal.has(j.id)).map(jugador => {
              const esTitular = titularesLocal.has(jugador.id);
              const esCapitan = capitanLocal === jugador.id;
              return (
                <div
                  key={jugador.id}
                  className={`p-1.5 sm:p-3 rounded-lg sm:rounded-xl border-2 transition-all relative ${
                    esTitular
                      ? 'bg-blue-900 border-blue-500 ring-2 ring-blue-400'
                      : 'bg-gray-800 border-gray-600 hover:border-gray-500'
                  }`}
                >
                  {esCapitan && (
                    <div className="absolute top-0.5 sm:top-1 left-0.5 sm:left-1 w-4 sm:w-5 h-4 sm:h-5 bg-orange-500 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-bold text-theme">
                      C
                    </div>
                  )}
                  <button
                    onClick={() => onToggleTitular(jugador.id, true)}
                    className="w-full"
                  >
                    {jugador.foto_url ? (
                      <img src={jugador.foto_url} alt="" className="w-6 h-6 sm:w-8 sm:h-8 rounded-full object-cover mx-auto mb-0.5" />
                    ) : (
                      <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-gray-600 mx-auto mb-0.5 flex items-center justify-center text-[10px] sm:text-xs text-gray-400">👤</div>
                    )}
                    <div className="text-lg sm:text-2xl font-bold text-theme">{jugador.numero_camiseta}</div>
                    <div className="text-[8px] sm:text-xs text-gray-400 truncate">{jugador.apellido} {jugador.nombre?.charAt(0)}.</div>
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAbrirEditarNumero(jugador, true);
                    }}
                    className="absolute top-0.5 sm:top-1 right-0.5 sm:right-1 w-4 sm:w-5 h-4 sm:h-5 bg-gray-700 hover:bg-gray-600 rounded text-gray-400 hover:text-white text-[10px] sm:text-xs"
                    title="Editar número"
                  >
                    ✎
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Equipo Visitante */}
        <div>
          <h2 className="text-sm sm:text-xl font-bold text-theme mb-2 sm:mb-4 text-center">
            {equipoVisitante.nombre_corto || equipoVisitante.nombre}
            <span className="ml-1 sm:ml-2 text-xs sm:text-sm text-gray-400">({titularesVisitante.size}/5)</span>
          </h2>
          <div className="grid grid-cols-3 gap-1 sm:gap-2">
            {jugadoresVisitante.filter(j => citadosVisitante.has(j.id)).map(jugador => {
              const esTitular = titularesVisitante.has(jugador.id);
              const esCapitan = capitanVisitante === jugador.id;
              return (
                <div
                  key={jugador.id}
                  className={`p-1.5 sm:p-3 rounded-lg sm:rounded-xl border-2 transition-all relative ${
                    esTitular
                      ? 'bg-blue-900 border-blue-500 ring-2 ring-blue-400'
                      : 'bg-gray-800 border-gray-600 hover:border-gray-500'
                  }`}
                >
                  {esCapitan && (
                    <div className="absolute top-0.5 sm:top-1 left-0.5 sm:left-1 w-4 sm:w-5 h-4 sm:h-5 bg-orange-500 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-bold text-theme">
                      C
                    </div>
                  )}
                  <button
                    onClick={() => onToggleTitular(jugador.id, false)}
                    className="w-full"
                  >
                    {jugador.foto_url ? (
                      <img src={jugador.foto_url} alt="" className="w-6 h-6 sm:w-8 sm:h-8 rounded-full object-cover mx-auto mb-0.5" />
                    ) : (
                      <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-gray-600 mx-auto mb-0.5 flex items-center justify-center text-[10px] sm:text-xs text-gray-400">👤</div>
                    )}
                    <div className="text-lg sm:text-2xl font-bold text-theme">{jugador.numero_camiseta}</div>
                    <div className="text-[8px] sm:text-xs text-gray-400 truncate">{jugador.apellido} {jugador.nombre?.charAt(0)}.</div>
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAbrirEditarNumero(jugador, false);
                    }}
                    className="absolute top-0.5 sm:top-1 right-0.5 sm:right-1 w-4 sm:w-5 h-4 sm:h-5 bg-gray-700 hover:bg-gray-600 rounded text-gray-400 hover:text-white text-[10px] sm:text-xs"
                    title="Editar número"
                  >
                    ✎
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Alerta de camisetas duplicadas */}
      {hayDuplicados && (
        <div className="mt-4 sm:mt-6 max-w-6xl mx-auto">
          <div className="bg-red-900/30 border border-red-500 rounded-lg p-3 text-center">
            <span className="text-red-400 text-sm sm:text-base font-medium">
              Hay números de camiseta duplicados entre los citados. Editá las camisetas para corregirlo.
              {dupLocal.length > 0 && ` ${equipoLocal.nombre_corto || equipoLocal.nombre}: #${dupLocal.join(', #')}`}
              {dupLocal.length > 0 && dupVisitante.length > 0 && ' |'}
              {dupVisitante.length > 0 && ` ${equipoVisitante.nombre_corto || equipoVisitante.nombre}: #${dupVisitante.join(', #')}`}
            </span>
          </div>
        </div>
      )}

      {/* Botón iniciar */}
      <div className="mt-4 sm:mt-8 text-center pb-4">
        <button
          onClick={handleIniciar}
          disabled={procesando || hayDuplicados}
          className="px-6 sm:px-12 py-3 sm:py-4 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 text-white text-sm sm:text-xl font-bold rounded-lg sm:rounded-xl transition-colors"
        >
          {procesando ? 'Iniciando...' : '▶ INICIAR PARTIDO'}
        </button>
      </div>

      {/* Modal editar número */}
      {mostrarEditarNumero && jugadorEditando && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-2xl p-6 max-w-xs w-full text-center">
            <h2 className="text-lg font-bold text-theme mb-2">Editar Número</h2>
            <p className="text-gray-400 mb-4 text-sm">{jugadorEditando.apellido}, {jugadorEditando.nombre}</p>
            <input
              type="number"
              min="0"
              max="99"
              value={nuevoNumero}
              onChange={(e) => onNuevoNumeroChange(e.target.value)}
              className="w-full p-4 bg-gray-700 border border-gray-600 rounded-xl text-white text-center text-3xl font-bold focus:outline-none focus:border-blue-500 mb-4"
              autoFocus
            />
            <div className="flex gap-3">
              <button
                onClick={onCerrarEditarNumero}
                className="flex-1 py-3 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl"
              >
                Cancelar
              </button>
              <button
                onClick={onGuardarNumero}
                className="flex-1 py-3 bg-[var(--color-primario)] hover:brightness-110 text-white font-bold rounded-xl"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
