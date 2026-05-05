import { logger } from '../../utils/logger';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase, restDirect } from '../../services/supabase';

// Tipos para las relaciones de Supabase
interface EquipoRelacion {
  nombre_corto: string;
}

interface JugadorRelacion {
  numero_camiseta: number;
  apellido: string;
}

export interface AccionLog {
  id: string;
  tipo: string;
  cuarto: number;
  valor: number;
  equipo_nombre: string;
  jugador_numero: number | null;
  jugador_apellido: string | null;
  timestamp_local: string;
  tiros_libres: number;
  numero_falta: number | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
  jugador_entra_numero: number | null;
  jugador_entra_apellido: string | null;
  jugador_sale_numero: number | null;
  jugador_sale_apellido: string | null;
  anulada: boolean;
  segundo_reloj: number | null;
  offline?: boolean;
}

// Tipo para los datos raw de Supabase
interface AccionRaw {
  id: string;
  tipo: string;
  cuarto: number;
  valor: number;
  timestamp_local: string;
  tiros_libres: number | null;
  numero_falta: number | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
  anulada: boolean | null;
  segundo_reloj: number | null;
  equipo: unknown;
  jugador: unknown;
  jugador_entra: unknown;
  jugador_sale: unknown;
}

interface LogAccionesProps {
  partidoId: string;
  equipoLocalId?: string;
  compact?: boolean;
  pendingCount?: number;
  refreshKey?: number;
  offlineEntries?: AccionLog[];
  /** When provided, skip all internal fetching/subscriptions and use these directly */
  externalAcciones?: AccionLog[];
  onAbrirEliminar?: (acciones: AccionLog[]) => void;
  /** Force anon key for REST calls (bypasses authenticated user's RLS restrictions) */
  skipAuth?: boolean;
}

// Query de acciones reutilizable (PostgREST select with FK joins)
const ACCIONES_SELECT = 'id,tipo,cuarto,valor,timestamp_local,tiros_libres,numero_falta,puntos_local,puntos_visitante,anulada,segundo_reloj,equipo:equipos!equipo_id(nombre_corto),jugador:jugadores!jugador_id(numero_camiseta,apellido),jugador_entra:jugadores!jugador_entra_id(numero_camiseta,apellido),jugador_sale:jugadores!jugador_sale_id(numero_camiseta,apellido)';

// Helper para extraer datos de relaciones de Supabase
const getEquipoNombre = (equipo: unknown): string => {
  if (!equipo) return 'Equipo';
  if (Array.isArray(equipo) && equipo.length > 0) return equipo[0]?.nombre_corto || 'Equipo';
  return (equipo as EquipoRelacion)?.nombre_corto || 'Equipo';
};

const getJugadorNumero = (jugador: unknown): number | null => {
  if (!jugador) return null;
  if (Array.isArray(jugador) && jugador.length > 0) return jugador[0]?.numero_camiseta || null;
  return (jugador as JugadorRelacion)?.numero_camiseta || null;
};

const getJugadorApellido = (jugador: unknown): string | null => {
  if (!jugador) return null;
  if (Array.isArray(jugador) && jugador.length > 0) return jugador[0]?.apellido || null;
  return (jugador as JugadorRelacion)?.apellido || null;
};

// Función para mapear datos raw a AccionLog
const mapAccionRawToLog = (a: AccionRaw): AccionLog => ({
  id: a.id,
  tipo: a.tipo,
  cuarto: a.cuarto,
  valor: a.valor,
  equipo_nombre: getEquipoNombre(a.equipo),
  jugador_numero: getJugadorNumero(a.jugador),
  jugador_apellido: getJugadorApellido(a.jugador),
  timestamp_local: a.timestamp_local,
  tiros_libres: a.tiros_libres || 0,
  numero_falta: a.numero_falta || null,
  puntos_local: a.puntos_local,
  puntos_visitante: a.puntos_visitante,
  jugador_entra_numero: getJugadorNumero(a.jugador_entra),
  jugador_entra_apellido: getJugadorApellido(a.jugador_entra),
  jugador_sale_numero: getJugadorNumero(a.jugador_sale),
  jugador_sale_apellido: getJugadorApellido(a.jugador_sale),
  anulada: a.anulada || false,
  segundo_reloj: a.segundo_reloj ?? null,
});

// Helper para formatear segundos a MM:SS
const formatTiempo = (segundos: number | null): string => {
  if (segundos === null || segundos === undefined) return '';
  const mins = Math.floor(segundos / 60);
  const secs = segundos % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

export function LogAcciones({ partidoId, compact = false, refreshKey, offlineEntries, externalAcciones, onAbrirEliminar, skipAuth }: LogAccionesProps) {
  const [acciones, setAcciones] = useState<AccionLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [usePolling, setUsePolling] = useState(false);
  const pollingIntervalRef = useRef<number | null>(null);
  const minimizedTimeRef = useRef<number>(0);

  const hasExternal = externalAcciones !== undefined;

  // Merge offline entries (at the top) with server entries — only when no external source
  const accionesMerged = useMemo(() => {
    if (hasExternal) return [];
    if (!offlineEntries || offlineEntries.length === 0) return acciones;
    const offlineIds = new Set(offlineEntries.map(e => e.id));
    const serverOnly = acciones.filter(a => !offlineIds.has(a.id));
    return [...offlineEntries, ...serverOnly];
  }, [acciones, offlineEntries, hasExternal]);

  // Use external acciones when provided, otherwise use internal merged data
  const accionesToDisplay = hasExternal ? externalAcciones! : accionesMerged;

  // Función compartida para cargar acciones
  // Usa restDirect (fetch nativo) para evitar que se cuelgue después de minimizar la app.
  // restDirect ya maneja 401 en páginas públicas reintentando con anon key.
  const fetchAcciones = useCallback(async (): Promise<AccionLog[]> => {
    try {
      const { data, error } = await restDirect<AccionRaw[]>('acciones', {
        method: 'GET',
        select: ACCIONES_SELECT,
        filters: { partido_id: partidoId },
        order: { column: 'timestamp_local', ascending: false },
        skipAuth,
      });

      if (error) {
        logger.error('Error cargando acciones:', error);
        return [];
      }

      return (data as AccionRaw[])?.map(mapAccionRawToLog) || [];
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (!errorMessage.includes('abort') && !errorMessage.includes('timeout')) {
        logger.error('Error cargando acciones:', err);
      }
      return [];
    }
  }, [partidoId, skipAuth]);

  // Detectar minimización y siempre recargar al volver
  useEffect(() => {
    if (hasExternal) return; // Skip when using external data source
    const handleVisibilityChange = async () => {
      if (document.hidden) {
        minimizedTimeRef.current = Date.now();
        logger.debug('📊 [LogAcciones] App minimizada');
      } else {
        const timeMinimized = (Date.now() - minimizedTimeRef.current) / 1000;
        logger.debug(`📊 [LogAcciones] App visible de nuevo - estuvo minimizada ${timeMinimized.toFixed(0)}s`);

        // Siempre recargar acciones al volver de minimizar
        if (timeMinimized > 2) {
          logger.debug('📊 [LogAcciones] Recargando acciones...');
          const nuevasAcciones = await fetchAcciones();
          if (nuevasAcciones.length > 0) {
            logger.debug(`📊 [LogAcciones] Cargadas ${nuevasAcciones.length} acciones`);
            setAcciones(nuevasAcciones);
          }

          // Activar polling si estuvo mucho tiempo minimizada
          if (timeMinimized > 5) {
            logger.debug('📊 [LogAcciones] Activando polling');
            setUsePolling(true);
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [fetchAcciones]);

  // Cargar acciones inicialmente
  useEffect(() => {
    if (hasExternal) { setLoading(false); return; }
    let isMounted = true;

    async function cargarAcciones() {
      const acciones = await fetchAcciones();
      if (isMounted) {
        setAcciones(acciones);
        setLoading(false);
      }
    }

    cargarAcciones();

    return () => {
      isMounted = false;
    };
  }, [fetchAcciones, hasExternal]);

  // Refrescar acciones cuando el padre lo pide (ej: después de sync offline)
  useEffect(() => {
    if (hasExternal) return;
    if (refreshKey === undefined || refreshKey === 0) return;
    let isMounted = true;
    fetchAcciones().then(data => {
      if (isMounted && data.length > 0) setAcciones(data);
    });
    return () => { isMounted = false; };
  }, [refreshKey, fetchAcciones]);

  // Polling cuando se detecta minimización
  useEffect(() => {
    if (hasExternal) return;
    if (!usePolling) return;

    logger.debug('🔄 [LogAcciones] Iniciando polling cada 3s');

    const poll = async () => {
      try {
        const nuevasAcciones = await fetchAcciones();
        if (nuevasAcciones.length > 0) {
          setAcciones(nuevasAcciones);
        }
      } catch (err: unknown) {
        // Ignorar errores de abort
        const errorMessage = err instanceof Error ? err.message : String(err);
        if (!errorMessage.includes('abort')) {
          logger.error('[LogAcciones] Error en polling:', err);
        }
      }
    };

    // Ejecutar inmediatamente y luego cada 3s
    poll();
    pollingIntervalRef.current = window.setInterval(poll, 3000);

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [usePolling, fetchAcciones]);

  // Suscripción Realtime (solo si NO estamos en modo polling)
  useEffect(() => {
    if (hasExternal) return; // Skip Realtime when using external data
    if (usePolling) return; // Skip Realtime si estamos en polling

    const channel = supabase
      .channel(`acciones-log-${partidoId}-${Date.now()}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'acciones',
        filter: `partido_id=eq.${partidoId}`,
      }, async (payload) => {
        const { data } = await restDirect<AccionRaw>('acciones', {
          method: 'GET',
          select: ACCIONES_SELECT,
          filters: { id: payload.new.id },
          single: true,
          skipAuth,
        });

        if (data) {
          const nuevaAccion = mapAccionRawToLog(data as AccionRaw);
          setAcciones(prev => [nuevaAccion, ...prev]);
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'acciones',
        filter: `partido_id=eq.${partidoId}`,
      }, (payload) => {
        // Cuando una acción se actualiza (ej: se marca como anulada), actualizar en el estado
        if (payload.new) {
          setAcciones(prev => prev.map(a =>
            a.id === payload.new.id ? { ...a, anulada: payload.new.anulada || false } : a
          ));
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [partidoId, usePolling]);

  const formatTipo = (accion: AccionLog): string => {
    const { tipo, valor, numero_falta, tiros_libres } = accion;
    const buildFaltaText = (nombre: string): string => {
      let texto = nombre;
      if (numero_falta) texto = `${numero_falta}ª ${nombre}`;
      if (tiros_libres > 0) texto += ` +${tiros_libres}TL`;
      return texto;
    };
    let texto = '';
    switch (tipo) {
      case 'PUNTO_1': texto = '+1'; break;
      case 'PUNTO_2': texto = '+2'; break;
      case 'PUNTO_3': texto = '+3'; break;
      case 'FALTA_PERSONAL': texto = buildFaltaText('F. Personal'); break;
      case 'FALTA_TECNICA': texto = buildFaltaText('F. Técnica'); break;
      case 'FALTA_ANTIDEPORTIVA': texto = buildFaltaText('F. Antideportiva'); break;
      case 'FALTA_DESCALIFICANTE': texto = 'Descalificante'; break;
      case 'FALTA_TECNICA_ENTRENADOR': texto = 'F. Técnica al Entrenador'; break;
      case 'FALTA_TECNICA_BANCO': texto = 'F. Técnica al Banco'; break;
      case 'FALTA_DESCALIFICANTE_ENTRENADOR': texto = 'DT Descalificado'; break;
      case 'TIEMPO_MUERTO': texto = '⏱️ TIEMPO'; break;
      case 'SUSTITUCION': texto = '🔄 CAMBIO'; break;
      case 'FIN_CUARTO': texto = `Fin Q${valor || ''}`; break;
      case 'INICIO_CUARTO': texto = `Inicio Q${valor || ''}`; break;
      case 'FINALIZAR_PARTIDO': texto = 'Fin del Partido'; break;
      default: texto = tipo;
    }
    return texto;
  };

  const getColorClase = (tipo: string): string => {
    if (tipo.startsWith('PUNTO')) return 'text-green-400';
    if (tipo === 'FALTA_PERSONAL') return 'text-red-400';
    if (tipo === 'FALTA_TECNICA') return 'text-yellow-400';
    if (tipo === 'FALTA_ANTIDEPORTIVA') return 'text-orange-500';
    if (tipo === 'FALTA_DESCALIFICANTE') return 'text-red-600 font-bold';
    if (tipo === 'FALTA_TECNICA_ENTRENADOR') return 'text-yellow-300';
    if (tipo === 'FALTA_TECNICA_BANCO') return 'text-orange-400';
    if (tipo === 'FALTA_DESCALIFICANTE_ENTRENADOR') return 'text-red-600 font-bold';
    if (tipo === 'TIEMPO_MUERTO') return 'text-purple-400 font-bold';
    if (tipo === 'SUSTITUCION') return 'text-cyan-400';
    if (tipo === 'FIN_CUARTO' || tipo === 'INICIO_CUARTO') return 'text-blue-400 font-bold';
    if (tipo === 'FINALIZAR_PARTIDO') return 'text-blue-400 font-bold';
    return 'text-gray-400';
  };

  const esAccionSistema = (tipo: string): boolean => {
    return tipo === 'FIN_CUARTO' || tipo === 'INICIO_CUARTO' || tipo === 'TIEMPO_MUERTO' || tipo === 'SUSTITUCION' || tipo === 'FINALIZAR_PARTIDO';
  };

  const esFaltaEntrenador = (tipo: string): boolean => {
    return tipo === 'FALTA_TECNICA_ENTRENADOR' || tipo === 'FALTA_TECNICA_BANCO' || tipo === 'FALTA_DESCALIFICANTE_ENTRENADOR';
  };

  if (loading) return <div className={`${compact ? 'p-2' : 'p-4'} text-gray-500 text-sm`}>Cargando...</div>;
  if (accionesToDisplay.length === 0) return (
    <div className={`${compact ? '' : 'bg-gray-800/50 rounded-xl p-4'}`}>
      {compact && onAbrirEliminar && (
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Acciones</span>
        </div>
      )}
      <div className={`${compact ? 'p-2' : 'p-4'} text-gray-500 text-sm text-center`}>Sin acciones</div>
    </div>
  );

  return (
    <div className={`${compact ? '' : 'bg-gray-800/50 rounded-xl p-4'}`}>
      {compact && onAbrirEliminar ? (
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Acciones</span>
          <button
            onClick={() => onAbrirEliminar(accionesToDisplay)}
            className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-900/40 hover:bg-red-800/60 text-red-400 hover:text-red-300 transition-colors"
            title="Eliminar accion"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      ) : (
        !compact && <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3">Acciones</h3>
      )}
      <div className={`space-y-1.5 ${compact ? 'max-h-48' : 'max-h-[400px]'} overflow-y-auto`}>
        {accionesToDisplay.map((accion) => {
          const texto = formatTipo(accion);
          const tachado = accion.anulada;
          const isOffline = accion.offline;
          const mostrarParcial = (accion.tipo.startsWith('PUNTO') || accion.tipo === 'FIN_CUARTO') &&
            !tachado && accion.puntos_local !== null && accion.puntos_visitante !== null;

          // Clases comunes para el tachado de todo el renglón
          const tachadoClases = tachado ? 'line-through opacity-50' : '';

          return (
            <div key={accion.id} className={`flex items-center gap-2 ${compact ? 'text-xs' : 'text-sm'} text-gray-300 ${
              esAccionSistema(accion.tipo) ? 'bg-blue-900/30 rounded px-2 py-1 justify-center flex-wrap' : ''
            } ${tachadoClases}`}>
              {esAccionSistema(accion.tipo) ? (
                <>
                  {(accion.tipo === 'TIEMPO_MUERTO' || accion.tipo === 'SUSTITUCION') && (
                    <span className="text-gray-500 whitespace-nowrap">Q{accion.cuarto} {formatTiempo(accion.segundo_reloj)}</span>
                  )}
                  <span className={`font-bold ${getColorClase(accion.tipo)}`}>{texto}</span>
                  {accion.tipo === 'TIEMPO_MUERTO' && <span className="text-gray-400">({accion.equipo_nombre})</span>}
                  {accion.tipo === 'SUSTITUCION' && (
                    <span className="text-gray-300">
                      {accion.equipo_nombre}: Sale #{accion.jugador_sale_numero} {accion.jugador_sale_apellido} → Entra #{accion.jugador_entra_numero} {accion.jugador_entra_apellido}
                    </span>
                  )}
                  {accion.tipo === 'FIN_CUARTO' && accion.puntos_local !== null && accion.puntos_visitante !== null && (
                    <span className="text-white font-medium ml-1">({accion.puntos_local}-{accion.puntos_visitante})</span>
                  )}
                </>
              ) : esFaltaEntrenador(accion.tipo) ? (
                <>
                  <span className="text-gray-500 whitespace-nowrap">Q{accion.cuarto} {formatTiempo(accion.segundo_reloj)}</span>
                  <span className="text-gray-400">{accion.equipo_nombre}</span>
                  <span className="text-white font-medium">👔 DT</span>
                  <span className={`font-bold ${getColorClase(accion.tipo)}`}>{texto}</span>
                </>
              ) : (
                <>
                  <span className="text-gray-500 whitespace-nowrap">Q{accion.cuarto} {formatTiempo(accion.segundo_reloj)}</span>
                  <span className="text-gray-400 truncate">{accion.equipo_nombre}</span>
                  {accion.jugador_numero && <span className="text-white font-medium truncate">#{accion.jugador_numero} {accion.jugador_apellido}</span>}
                  <span className={`font-bold ${getColorClase(accion.tipo)}`}>{texto}</span>
                  {mostrarParcial && <span className="text-gray-500 text-xs">({accion.puntos_local}-{accion.puntos_visitante})</span>}
                </>
              )}
              {isOffline && (
                <span className="text-orange-400 font-bold text-base ml-auto flex-shrink-0" title="Pendiente de sincronización">⚠</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
