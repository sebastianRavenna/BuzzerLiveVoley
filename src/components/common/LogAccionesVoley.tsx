/**
 * LogAccionesVoley — Log de acciones para vóley
 *
 * Muestra el historial de acciones del partido de más reciente a más antiguo.
 * Diseño compacto para mostrar en el lateral del panel de scoring.
 */

export interface AccionLog {
  id: string;
  tipo: string;
  numero_set: number;
  valor: number;
  equipo_nombre: string;
  jugador_numero: number | null;
  jugador_apellido: string | null;
  timestamp_local: string;
  puntos_local: number | null;
  puntos_visitante: number | null;
  jugador_entra_numero: number | null;
  jugador_entra_apellido: string | null;
  jugador_sale_numero: number | null;
  jugador_sale_apellido: string | null;
  anulada: boolean;
  offline?: boolean;
}

interface LogAccionesVoleyProps {
  acciones: AccionLog[];
  equipoLocalNombre: string;
  equipoVisitanteNombre: string;
  compact?: boolean;
}

function labelAccion(a: AccionLog): string {
  switch (a.tipo) {
    case 'PUNTO': return `PUNTO ${a.equipo_nombre}`;
    case 'ROTACION': return `Rotación ${a.equipo_nombre}`;
    case 'SUSTITUCION':
      return `Sust. ${a.equipo_nombre}: #${a.jugador_sale_numero}→#${a.jugador_entra_numero}`;
    case 'LIBERO_ENTRA': return `Líbero entra #${a.jugador_numero} (${a.equipo_nombre})`;
    case 'LIBERO_SALE': return `Líbero sale #${a.jugador_numero} (${a.equipo_nombre})`;
    case 'TIEMPO_SOLICITADO': return `Tiempo ${a.equipo_nombre}`;
    case 'TIEMPO_TECNICO': return `Tiempo técnico (pt.${a.valor === 8 ? '8' : '16'})`;
    case 'SANCION': return `Sanción ${a.equipo_nombre}`;
    case 'INICIO_SET': return `▶ INICIO SET ${a.numero_set}`;
    case 'FIN_SET': return `⏹ FIN SET ${a.numero_set} (${a.puntos_local}-${a.puntos_visitante})`;
    case 'WO': return `WO ${a.equipo_nombre}`;
    default: return a.tipo;
  }
}

function colorAccion(tipo: string): string {
  switch (tipo) {
    case 'PUNTO': return 'text-green-400';
    case 'SANCION': return 'text-red-400';
    case 'INICIO_SET': return 'text-blue-400';
    case 'FIN_SET': return 'text-orange-400';
    case 'TIEMPO_SOLICITADO': return 'text-purple-400';
    case 'WO': return 'text-red-500';
    default: return 'text-gray-300';
  }
}

export function LogAccionesVoley({
  acciones,
  compact = false,
}: LogAccionesVoleyProps) {
  const activas = [...acciones].reverse();

  if (activas.length === 0) {
    return <p className="text-gray-500 text-xs text-center py-2">Sin acciones registradas</p>;
  }

  return (
    <div className="space-y-0.5">
      {activas.map(a => (
        <div
          key={a.id}
          className={`flex items-start gap-1.5 text-xs ${
            a.anulada ? 'opacity-40 line-through' : ''
          }`}
        >
          {/* Marcador */}
          {!compact && (a.puntos_local !== null || a.puntos_visitante !== null) && (
            <span className="text-gray-500 text-[9px] w-8 flex-shrink-0 text-right tabular-nums">
              {a.puntos_local ?? 0}-{a.puntos_visitante ?? 0}
            </span>
          )}

          {/* Set */}
          <span className="text-[8px] text-gray-600 w-5 flex-shrink-0">S{a.numero_set}</span>

          {/* Descripción */}
          <span className={`flex-1 ${colorAccion(a.tipo)} leading-tight`}>
            {labelAccion(a)}
            {a.jugador_apellido && a.tipo === 'PUNTO' && a.jugador_numero && (
              <span className="text-gray-500"> #{a.jugador_numero} {a.jugador_apellido}</span>
            )}
          </span>

          {/* Offline indicator */}
          {a.offline && (
            <span className="text-yellow-500 text-[8px] flex-shrink-0" title="Pendiente de sync">⚡</span>
          )}
        </div>
      ))}
    </div>
  );
}
