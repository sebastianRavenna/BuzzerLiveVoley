import { useState } from 'react';
import type { AccionLog } from '../common/LogAcciones';

interface EliminarAccionPanelProps {
  acciones: AccionLog[];
  procesando: boolean;
  onAnularAccion: (accionId: string) => void;
  onCerrar: () => void;
}

// Acciones que NO se pueden anular desde el panel
const TIPOS_NO_ANULABLES = new Set([
  'FIN_CUARTO', 'INICIO_CUARTO', 'SUSTITUCION', 'FINALIZAR_PARTIDO',
  'ENTRADA_CANCHA', 'SALIDA_CANCHA',
]);

const formatTipo = (accion: AccionLog): string => {
  const { tipo, valor, numero_falta, tiros_libres } = accion;
  const buildFaltaText = (nombre: string): string => {
    let texto = nombre;
    if (numero_falta) texto = `${numero_falta}a ${nombre}`;
    if (tiros_libres > 0) texto += ` +${tiros_libres}TL`;
    return texto;
  };
  switch (tipo) {
    case 'PUNTO_1': return '+1';
    case 'PUNTO_2': return '+2';
    case 'PUNTO_3': return '+3';
    case 'TIRO_FALLADO_1': return 'Fallo TL';
    case 'TIRO_FALLADO_2': return 'Fallo x2';
    case 'TIRO_FALLADO_3': return 'Fallo x3';
    case 'FALTA_PERSONAL': return buildFaltaText('F. Personal');
    case 'FALTA_TECNICA': return buildFaltaText('F. Tecnica');
    case 'FALTA_ANTIDEPORTIVA': return buildFaltaText('F. Antidep.');
    case 'FALTA_DESCALIFICANTE': return 'Descalificante';
    case 'FALTA_TECNICA_ENTRENADOR': return 'T. Entrenador';
    case 'FALTA_TECNICA_BANCO': return 'T. Banco';
    case 'FALTA_DESCALIFICANTE_ENTRENADOR': return 'DT Descalificado';
    case 'TIEMPO_MUERTO': return 'TIEMPO';
    case 'REBOTE': case 'REBOTE_OFENSIVO': case 'REBOTE_DEFENSIVO': return 'REB';
    case 'ASISTENCIA': return 'AST';
    case 'ROBO': return 'ROB';
    case 'BLOQUEO': case 'BLOQUEO_RECIBIDO': return 'BLQ';
    case 'PERDIDA': return 'PER';
    case 'FALTA_RECIBIDA': return 'FR';
    case 'SUSTITUCION': return 'CAMBIO';
    case 'FIN_CUARTO': return `Fin Q${valor || ''}`;
    case 'INICIO_CUARTO': return `Inicio Q${valor || ''}`;
    case 'FINALIZAR_PARTIDO': return 'Fin Partido';
    default: return tipo;
  }
};

const getColorClase = (tipo: string): string => {
  if (tipo.startsWith('PUNTO')) return 'text-green-400';
  if (tipo.startsWith('TIRO_FALLADO')) return 'text-red-300';
  if (tipo === 'FALTA_PERSONAL') return 'text-red-400';
  if (tipo === 'FALTA_TECNICA') return 'text-yellow-400';
  if (tipo === 'FALTA_ANTIDEPORTIVA') return 'text-orange-500';
  if (tipo === 'FALTA_DESCALIFICANTE') return 'text-red-600 font-bold';
  if (tipo === 'FALTA_TECNICA_ENTRENADOR') return 'text-yellow-300';
  if (tipo === 'FALTA_TECNICA_BANCO') return 'text-orange-400';
  if (tipo === 'FALTA_DESCALIFICANTE_ENTRENADOR') return 'text-red-600 font-bold';
  if (tipo === 'TIEMPO_MUERTO') return 'text-purple-400 font-bold';
  if (tipo === 'SUSTITUCION') return 'text-cyan-400';
  if (tipo === 'FIN_CUARTO' || tipo === 'INICIO_CUARTO' || tipo === 'FINALIZAR_PARTIDO') return 'text-blue-400';
  if (tipo.startsWith('REBOTE')) return 'text-blue-300';
  if (tipo === 'ASISTENCIA') return 'text-blue-300';
  if (tipo === 'ROBO') return 'text-blue-300';
  if (tipo === 'BLOQUEO' || tipo === 'BLOQUEO_RECIBIDO') return 'text-blue-300';
  if (tipo === 'PERDIDA') return 'text-amber-400';
  if (tipo === 'FALTA_RECIBIDA') return 'text-teal-400';
  return 'text-gray-400';
};

const formatTiempo = (segundos: number | null): string => {
  if (segundos === null || segundos === undefined) return '';
  const mins = Math.floor(segundos / 60);
  const secs = segundos % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

// Build human-readable description for the confirm prompt
const buildDescripcion = (accion: AccionLog): string => {
  const texto = formatTipo(accion);
  if (accion.jugador_numero) {
    return `${texto} de #${accion.jugador_numero} ${accion.jugador_apellido}`;
  }
  if (accion.tipo === 'TIEMPO_MUERTO') {
    return `Tiempo muerto (${accion.equipo_nombre})`;
  }
  return `${texto} (${accion.equipo_nombre})`;
};

export function EliminarAccionPanel({
  acciones,
  procesando,
  onAnularAccion,
  onCerrar,
}: EliminarAccionPanelProps) {
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);

  const handleClickEliminar = (accionId: string) => {
    setConfirmandoId(accionId);
  };

  const handleConfirmar = (accionId: string) => {
    onAnularAccion(accionId);
    setConfirmandoId(null);
  };

  const handleCancelar = () => {
    setConfirmandoId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col" onClick={onCerrar}>
      {/* Backdrop - top 25% transparent to see the scoreboard */}
      <div className="h-[25%] sm:h-[30%] bg-black/40" />

      {/* Panel - bottom 75% */}
      <div
        className="flex-1 bg-gray-900 rounded-t-2xl flex flex-col overflow-hidden border-t border-gray-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700 flex-shrink-0">
          <h2 className="text-base sm:text-lg font-bold text-white">Eliminar Accion</h2>
          <button
            onClick={onCerrar}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-700 hover:bg-gray-600 text-gray-300"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Action list */}
        <div className="flex-1 overflow-y-auto px-2 sm:px-4 py-2">
          {acciones.length === 0 ? (
            <div className="text-gray-500 text-sm text-center py-8">Sin acciones</div>
          ) : (
            <div className="space-y-1">
              {acciones.map((accion) => {
                const esAnulada = accion.anulada;
                const esAnulable = !esAnulada && !TIPOS_NO_ANULABLES.has(accion.tipo);
                const estaConfirmando = confirmandoId === accion.id;
                const esAccionSistema = TIPOS_NO_ANULABLES.has(accion.tipo);

                // Confirm row
                if (estaConfirmando) {
                  return (
                    <div
                      key={accion.id}
                      className="bg-red-900/40 border border-red-700 rounded-lg px-3 py-3"
                    >
                      <div className="text-sm text-gray-200 mb-2 text-center">
                        Anular <span className="font-bold text-white">{buildDescripcion(accion)}</span>?
                      </div>
                      <div className="flex gap-2 justify-center">
                        <button
                          onClick={handleCancelar}
                          className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white text-sm font-bold rounded-lg min-w-[80px]"
                        >
                          SALIR
                        </button>
                        <button
                          onClick={() => handleConfirmar(accion.id)}
                          disabled={procesando}
                          className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-sm font-bold rounded-lg min-w-[80px] disabled:opacity-50"
                        >
                          {procesando ? 'Anulando...' : 'ANULAR'}
                        </button>
                      </div>
                    </div>
                  );
                }

                // Normal row
                return (
                  <div
                    key={accion.id}
                    className={`flex items-center gap-1.5 sm:gap-2 rounded-lg px-2 sm:px-3 py-2.5 sm:py-3 ${
                      esAnulada
                        ? 'line-through opacity-40'
                        : esAccionSistema
                          ? 'bg-blue-900/20'
                          : 'bg-gray-800/50'
                    }`}
                  >
                    {/* Time column - fixed width */}
                    <span className="text-gray-500 text-xs sm:text-sm whitespace-nowrap w-[60px] sm:w-[70px] flex-shrink-0">
                      Q{accion.cuarto} {formatTiempo(accion.segundo_reloj)}
                    </span>

                    {/* Team column - fixed width */}
                    <span className="text-gray-400 text-xs sm:text-sm truncate w-[45px] sm:w-[55px] flex-shrink-0">
                      {accion.equipo_nombre}
                    </span>

                    {/* Player column - flex */}
                    <span className="text-white text-xs sm:text-sm font-medium truncate flex-1 min-w-0">
                      {accion.tipo === 'TIEMPO_MUERTO' ? '' :
                       accion.jugador_numero ? `#${accion.jugador_numero} ${accion.jugador_apellido}` :
                       accion.tipo === 'SUSTITUCION' ? `${accion.jugador_sale_numero || ''} -> ${accion.jugador_entra_numero || ''}` :
                       ''}
                    </span>

                    {/* Action type - fixed width */}
                    <span className={`text-xs sm:text-sm font-bold whitespace-nowrap flex-shrink-0 ${getColorClase(accion.tipo)}`}>
                      {formatTipo(accion)}
                    </span>

                    {/* Delete button - fixed width */}
                    <div className="w-[40px] sm:w-[44px] flex-shrink-0 flex justify-end">
                      {esAnulable && (
                        <button
                          onClick={() => handleClickEliminar(accion.id)}
                          disabled={procesando}
                          className="w-[36px] h-[36px] sm:w-[40px] sm:h-[40px] flex items-center justify-center rounded-lg bg-red-900/50 hover:bg-red-800 text-red-400 hover:text-red-300 transition-colors disabled:opacity-30"
                          title="Eliminar accion"
                        >
                          <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
