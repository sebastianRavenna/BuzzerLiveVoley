/**
 * useAccionesPartido — Fuente única de verdad para stats de vóley
 *
 * Gestiona el array local de acciones y computa TODOS los stats desde él.
 * El array de acciones es la ÚNICA fuente de verdad durante el partido.
 *
 * Flujo:
 * 1. Al montar: carga todas las acciones del servidor
 * 2. Fusiona acciones pendientes de la cola offline
 * 3. Provee agregarAccion() para agregar acciones (optimista)
 * 4. Provee anularAccionLocal() para marcar acciones como anuladas
 * 5. Computa todos los stats vía useMemo
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { restDirect } from '../services/supabase';
import { getOfflineQueue } from '../services/offlineQueue';
import { loadPartidoSnapshot } from '../services/localSnapshot';
import { logger } from '../utils/logger';
import { computeStatsFromAcciones, type AccionLocal, type ComputedStats } from '../utils/computeStats';
import type { TipoAccion, JugadorEnPartido, Equipo } from '../types';

// ── Select para cargar acciones con joins de display ──

const ACCIONES_SELECT = [
  'id', 'tipo', 'numero_set', 'valor', 'equipo_id', 'jugador_id',
  'timestamp_local', 'anulada',
  'puntos_local', 'puntos_visitante', 'sets_local', 'sets_visitante',
  'jugador_entra_id', 'jugador_sale_id',
  'jugador_libero_par_id',
  'posiciones_nuevas',
  'tipo_sancion', 'sancionado_tipo', 'sancionado_id',
  'hora_set', 'equipo_saca_id',
  'tipo_wo', 'motivo_wo',
  'punto_tecnico',
  'notas',
  'equipo:equipos!equipo_id(nombre_corto)',
  'jugador:jugadores!jugador_id(numero_camiseta,apellido)',
  'jugador_entra:jugadores!jugador_entra_id(numero_camiseta,apellido)',
  'jugador_sale:jugadores!jugador_sale_id(numero_camiseta,apellido)',
].join(',');

// ── Mapa de raw DB → AccionLocal ──

interface AccionRaw {
  id: string;
  tipo: string;
  numero_set: number;
  valor: number;
  equipo_id: string;
  jugador_id: string | null;
  timestamp_local: string;
  anulada: boolean;
  puntos_local: number | null;
  puntos_visitante: number | null;
  sets_local: number | null;
  sets_visitante: number | null;
  jugador_entra_id: string | null;
  jugador_sale_id: string | null;
  jugador_libero_par_id: string | null;
  posiciones_nuevas: string | null;
  tipo_sancion: string | null;
  sancionado_tipo: string | null;
  sancionado_id: string | null;
  hora_set: string | null;
  equipo_saca_id: string | null;
  tipo_wo: string | null;
  motivo_wo: string | null;
  punto_tecnico: 8 | 16 | null;
  notas: string | null;
  equipo: { nombre_corto: string } | null;
  jugador: { numero_camiseta: number; apellido: string } | null;
  jugador_entra: { numero_camiseta: number; apellido: string } | null;
  jugador_sale: { numero_camiseta: number; apellido: string } | null;
}

function mapRawToLocal(raw: AccionRaw): AccionLocal {
  return {
    id: raw.id,
    equipo_id: raw.equipo_id,
    jugador_id: raw.jugador_id,
    tipo: raw.tipo as TipoAccion,
    numero_set: raw.numero_set,
    valor: raw.valor,
    timestamp_local: raw.timestamp_local,
    anulada: raw.anulada,
    puntos_local: raw.puntos_local,
    puntos_visitante: raw.puntos_visitante,
    sets_local: raw.sets_local,
    sets_visitante: raw.sets_visitante,
    jugador_entra_id: raw.jugador_entra_id,
    jugador_sale_id: raw.jugador_sale_id,
    jugador_libero_par_id: raw.jugador_libero_par_id,
    posiciones_nuevas: raw.posiciones_nuevas,
    tipo_sancion: raw.tipo_sancion as any,
    sancionado_tipo: raw.sancionado_tipo,
    sancionado_id: raw.sancionado_id,
    hora_set: raw.hora_set,
    equipo_saca_id: raw.equipo_saca_id,
    tipo_wo: raw.tipo_wo,
    motivo_wo: raw.motivo_wo,
    punto_tecnico: raw.punto_tecnico,
    notas: raw.notas,
    equipo_nombre: raw.equipo?.nombre_corto || undefined,
    jugador_numero: raw.jugador?.numero_camiseta ?? null,
    jugador_apellido: raw.jugador?.apellido ?? null,
    jugador_entra_numero: raw.jugador_entra?.numero_camiseta ?? null,
    jugador_entra_apellido: raw.jugador_entra?.apellido ?? null,
    jugador_sale_numero: raw.jugador_sale?.numero_camiseta ?? null,
    jugador_sale_apellido: raw.jugador_sale?.apellido ?? null,
    _synced: true,
    _localId: raw.id,
  };
}

// ── Parámetros para agregar una acción nueva ──

export interface AgregarAccionParams {
  tipo: TipoAccion;
  equipo_id: string;
  jugador_id: string | null;
  numero_set: number;
  valor?: number;

  // Marcador al momento de la acción
  puntos_local?: number | null;
  puntos_visitante?: number | null;
  sets_local?: number | null;
  sets_visitante?: number | null;

  // Sustitución
  jugador_entra_id?: string | null;
  jugador_sale_id?: string | null;

  // Líbero
  jugador_libero_par_id?: string | null;

  // Rotación
  posiciones_nuevas?: string | null;

  // Sanción
  tipo_sancion?: string | null;
  sancionado_tipo?: string | null;
  sancionado_id?: string | null;

  // Inicio/Fin de set
  hora_set?: string | null;
  equipo_saca_id?: string | null;

  // WO
  tipo_wo?: string | null;
  motivo_wo?: string | null;

  // Tiempo técnico
  punto_tecnico?: 8 | 16 | null;

  // Campos de display para el log
  equipo_nombre?: string;
  jugador_numero?: number | null;
  jugador_apellido?: string | null;
  jugador_entra_numero?: number | null;
  jugador_entra_apellido?: string | null;
  jugador_sale_numero?: number | null;
  jugador_sale_apellido?: string | null;

  notas?: string | null;
}

// ── Return type ──

export interface UseAccionesPartidoReturn {
  acciones: AccionLocal[];
  stats: ComputedStats;
  loaded: boolean;
  agregarAccion: (params: AgregarAccionParams) => AccionLocal;
  agregarAccionBatch: (paramsList: AgregarAccionParams[]) => AccionLocal[];
  anularAccionLocal: (accionId: string) => void;
  marcarSincronizado: (localId: string, serverId?: string) => void;
  buscarUltimaAccion: (tipo: TipoAccion, jugadorId: string | null, equipoId: string) => AccionLocal | undefined;
  recargarAcciones: () => Promise<void>;
}

// ── Helpers de resolución de nombres ──

function resolveEquipoNombre(
  equipoId: string,
  equipoLocal: Equipo | null,
  equipoVisitante: Equipo | null,
): string {
  if (equipoLocal && equipoId === equipoLocal.id) return equipoLocal.nombre_corto || equipoLocal.nombre || '';
  if (equipoVisitante && equipoId === equipoVisitante.id) return equipoVisitante.nombre_corto || equipoVisitante.nombre || '';
  return '';
}

function resolveJugador(
  jugadorId: string | null,
  jugadoresLocal: JugadorEnPartido[],
  jugadoresVisitante: JugadorEnPartido[],
): { numero: number | null; apellido: string | null } {
  if (!jugadorId) return { numero: null, apellido: null };
  const j = [...jugadoresLocal, ...jugadoresVisitante].find(j => j.id === jugadorId);
  return j ? { numero: j.numero_camiseta, apellido: j.apellido } : { numero: null, apellido: null };
}

// Stats vacías para cuando no hay equipos cargados
const EMPTY_STATS: ComputedStats = {
  puntosLocal: 0,
  puntosVisitante: 0,
  setsLocal: 0,
  setsVisitante: 0,
  puntosPorSetLocal: [],
  puntosPorSetVisitante: [],
  tiemposSolicitadosLocal: 0,
  tiemposSolicitadosVisitante: 0,
  setActual: 1,
  rotacionLocal: [],
  rotacionVisitante: [],
  equipoSacaId: null,
  playerStats: {},
  liberoEstado: {},
};

// ── El hook ──

export function useAccionesPartido(
  partidoId: string | undefined,
  equipoLocalId: string | undefined,
  equipoVisitanteId: string | undefined,
  setActual: number,
  equipoLocal: Equipo | null,
  equipoVisitante: Equipo | null,
  jugadoresLocal: JugadorEnPartido[],
  jugadoresVisitante: JugadorEnPartido[],
): UseAccionesPartidoReturn {
  const [acciones, setAcciones] = useState<AccionLocal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const loadingRef = useRef(false);

  // ── Fetch acciones del servidor ──

  const fetchAcciones = useCallback(async (): Promise<AccionLocal[]> => {
    if (!partidoId) return [];
    try {
      const { data, error } = await restDirect<AccionRaw[]>('acciones', {
        method: 'GET',
        select: ACCIONES_SELECT,
        filters: { partido_id: partidoId },
        order: { column: 'timestamp_local', ascending: false },
      });
      if (error) {
        const msg = typeof error === 'string' ? error : error?.message || '';
        if (!msg.includes('AbortError') && !msg.includes('aborted') && !msg.includes('timeout')) {
          logger.error('[useAccionesPartido] Error cargando acciones:', error);
        }
        return [];
      }
      return (data as AccionRaw[])?.map(mapRawToLocal) || [];
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('abort') && !msg.includes('timeout')) {
        logger.error('[useAccionesPartido] Error cargando acciones:', err);
      }
      return [];
    }
  }, [partidoId]);

  // ── Fusionar con la cola offline ──

  const mergeWithOfflineQueue = useCallback((serverAcciones: AccionLocal[]): AccionLocal[] => {
    if (!partidoId) return serverAcciones;

    const queue = getOfflineQueue().filter((a: any) => a.partidoId === partidoId);
    if (queue.length === 0) return serverAcciones;

    const offlineAcciones: AccionLocal[] = queue
      .filter((q: any) => !q.compuesta)
      .map((q: any) => {
        const jugador = resolveJugador(q.jugadorId, jugadoresLocal, jugadoresVisitante);
        const jugadorEntra = resolveJugador(q.jugadorEntraId ?? null, jugadoresLocal, jugadoresVisitante);
        const jugadorSale = resolveJugador(q.jugadorSaleId ?? null, jugadoresLocal, jugadoresVisitante);
        return {
          id: q.id,
          equipo_id: q.equipoId,
          jugador_id: q.jugadorId,
          tipo: q.tipo as TipoAccion,
          numero_set: q.numeroSet,
          valor: 1,
          timestamp_local: q.timestamp,
          anulada: false,
          puntos_local: q.puntosLocal ?? null,
          puntos_visitante: q.puntosVisitante ?? null,
          sets_local: q.setsLocal ?? null,
          sets_visitante: q.setsVisitante ?? null,
          jugador_entra_id: q.jugadorEntraId ?? null,
          jugador_sale_id: q.jugadorSaleId ?? null,
          jugador_libero_par_id: q.jugadorLiberoParId ?? null,
          posiciones_nuevas: q.posicionesNuevas ?? null,
          tipo_sancion: q.tipoSancion ?? null,
          sancionado_tipo: q.sancionadoTipo ?? null,
          sancionado_id: q.sancionadoId ?? null,
          hora_set: q.horaSet ?? null,
          equipo_saca_id: q.equipoSacaId ?? null,
          tipo_wo: q.tipoWo ?? null,
          motivo_wo: q.motivoWo ?? null,
          punto_tecnico: q.puntoTecnico ?? null,
          notas: null,
          equipo_nombre: resolveEquipoNombre(q.equipoId, equipoLocal, equipoVisitante),
          jugador_numero: jugador.numero,
          jugador_apellido: jugador.apellido,
          jugador_entra_numero: jugadorEntra.numero,
          jugador_entra_apellido: jugadorEntra.apellido,
          jugador_sale_numero: jugadorSale.numero,
          jugador_sale_apellido: jugadorSale.apellido,
          _synced: false,
          _localId: q.id,
        };
      });

    const offlineIds = new Set(offlineAcciones.map(a => a.id));
    const serverOnly = serverAcciones.filter(a => !offlineIds.has(a.id));
    return [...offlineAcciones, ...serverOnly];
  }, [partidoId, equipoLocal, equipoVisitante, jugadoresLocal, jugadoresVisitante]);

  // ── Carga inicial ──

  useEffect(() => {
    if (!partidoId || loadingRef.current) return;
    loadingRef.current = true;

    fetchAcciones().then(serverAcciones => {
      let merged = mergeWithOfflineQueue(serverAcciones);

      if (serverAcciones.length === 0 && partidoId) {
        const snapshot = loadPartidoSnapshot(partidoId);
        if (snapshot?.acciones && snapshot.acciones.length > 0) {
          logger.debug(`[useAccionesPartido] Restaurando ${snapshot.acciones.length} acciones desde snapshot local`);
          merged = mergeWithOfflineQueue(snapshot.acciones);
        }
      }

      setAcciones(merged);
      setLoaded(true);
      loadingRef.current = false;
      logger.debug(`[useAccionesPartido] Cargadas ${merged.length} acciones (${serverAcciones.length} servidor + ${merged.length - serverAcciones.length} offline)`);
    });
  }, [partidoId]);

  // ── Recargar acciones (después de volver del background) ──

  const recargarAcciones = useCallback(async () => {
    if (!partidoId) return;
    if (getOfflineQueue().some((a: any) => a.partidoId === partidoId)) {
      logger.debug('[useAccionesPartido] Omitiendo recarga — cola offline tiene acciones pendientes');
      return;
    }
    const serverAcciones = await fetchAcciones();
    if (serverAcciones.length > 0) {
      setAcciones(prev => {
        const unsyncedLocal = prev.filter(a => !a._synced && a._localId?.startsWith('local_'));
        if (unsyncedLocal.length === 0) return serverAcciones;
        const deduped = unsyncedLocal.filter(local =>
          !serverAcciones.some(server =>
            server.tipo === local.tipo &&
            server.equipo_id === local.equipo_id &&
            server.jugador_id === local.jugador_id &&
            Math.abs(new Date(server.timestamp_local).getTime() - new Date(local.timestamp_local).getTime()) < 2000
          )
        );
        if (deduped.length > 0) {
          logger.debug(`[useAccionesPartido] Preservadas ${deduped.length} acciones locales sin sincronizar`);
        }
        return [...deduped, ...serverAcciones];
      });
      logger.debug(`[useAccionesPartido] Recargadas ${serverAcciones.length} acciones del servidor`);
    }
  }, [partidoId, fetchAcciones]);

  // ── Visibility change: recargar al volver del background ──

  useEffect(() => {
    if (!partidoId) return;
    let hiddenTime = 0;

    const handleVisibility = () => {
      if (document.hidden) {
        hiddenTime = Date.now();
      } else if (hiddenTime > 0 && (Date.now() - hiddenTime) > 3000) {
        recargarAcciones();
        hiddenTime = 0;
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [partidoId, recargarAcciones]);

  // ── Agregar acción (optimista, inmediato) ──

  const agregarAccion = useCallback((params: AgregarAccionParams): AccionLocal => {
    const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const nuevaAccion: AccionLocal = {
      id: localId,
      equipo_id: params.equipo_id,
      jugador_id: params.jugador_id,
      tipo: params.tipo,
      numero_set: params.numero_set,
      valor: params.valor ?? 1,
      timestamp_local: new Date().toISOString(),
      anulada: false,
      puntos_local: params.puntos_local ?? null,
      puntos_visitante: params.puntos_visitante ?? null,
      sets_local: params.sets_local ?? null,
      sets_visitante: params.sets_visitante ?? null,
      jugador_entra_id: params.jugador_entra_id ?? null,
      jugador_sale_id: params.jugador_sale_id ?? null,
      jugador_libero_par_id: params.jugador_libero_par_id ?? null,
      posiciones_nuevas: params.posiciones_nuevas ?? null,
      tipo_sancion: params.tipo_sancion as any ?? null,
      sancionado_tipo: params.sancionado_tipo ?? null,
      sancionado_id: params.sancionado_id ?? null,
      hora_set: params.hora_set ?? null,
      equipo_saca_id: params.equipo_saca_id ?? null,
      tipo_wo: params.tipo_wo ?? null,
      motivo_wo: params.motivo_wo ?? null,
      punto_tecnico: params.punto_tecnico ?? null,
      notas: params.notas ?? null,
      equipo_nombre: params.equipo_nombre,
      jugador_numero: params.jugador_numero ?? null,
      jugador_apellido: params.jugador_apellido ?? null,
      jugador_entra_numero: params.jugador_entra_numero ?? null,
      jugador_entra_apellido: params.jugador_entra_apellido ?? null,
      jugador_sale_numero: params.jugador_sale_numero ?? null,
      jugador_sale_apellido: params.jugador_sale_apellido ?? null,
      _synced: false,
      _localId: localId,
    };

    setAcciones(prev => [nuevaAccion, ...prev]);
    return nuevaAccion;
  }, []);

  // ── Agregar múltiples acciones de una vez ──

  const agregarAccionBatch = useCallback((paramsList: AgregarAccionParams[]): AccionLocal[] => {
    const nuevas: AccionLocal[] = paramsList.map(params => {
      const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      return {
        id: localId,
        equipo_id: params.equipo_id,
        jugador_id: params.jugador_id,
        tipo: params.tipo,
        numero_set: params.numero_set,
        valor: params.valor ?? 1,
        timestamp_local: new Date().toISOString(),
        anulada: false,
        puntos_local: params.puntos_local ?? null,
        puntos_visitante: params.puntos_visitante ?? null,
        sets_local: params.sets_local ?? null,
        sets_visitante: params.sets_visitante ?? null,
        jugador_entra_id: params.jugador_entra_id ?? null,
        jugador_sale_id: params.jugador_sale_id ?? null,
        jugador_libero_par_id: params.jugador_libero_par_id ?? null,
        posiciones_nuevas: params.posiciones_nuevas ?? null,
        tipo_sancion: params.tipo_sancion as any ?? null,
        sancionado_tipo: params.sancionado_tipo ?? null,
        sancionado_id: params.sancionado_id ?? null,
        hora_set: params.hora_set ?? null,
        equipo_saca_id: params.equipo_saca_id ?? null,
        tipo_wo: params.tipo_wo ?? null,
        motivo_wo: params.motivo_wo ?? null,
        punto_tecnico: params.punto_tecnico ?? null,
        notas: params.notas ?? null,
        equipo_nombre: params.equipo_nombre,
        jugador_numero: params.jugador_numero ?? null,
        jugador_apellido: params.jugador_apellido ?? null,
        jugador_entra_numero: params.jugador_entra_numero ?? null,
        jugador_entra_apellido: params.jugador_entra_apellido ?? null,
        jugador_sale_numero: params.jugador_sale_numero ?? null,
        jugador_sale_apellido: params.jugador_sale_apellido ?? null,
        _synced: false,
        _localId: localId,
      };
    });

    setAcciones(prev => [...nuevas.reverse(), ...prev]);
    return nuevas;
  }, []);

  // ── Marcar acción como anulada localmente ──

  const anularAccionLocal = useCallback((accionId: string) => {
    setAcciones(prev => prev.map(a =>
      a.id === accionId ? { ...a, anulada: true } : a
    ));
  }, []);

  // ── Marcar acción local como sincronizada ──

  const marcarSincronizado = useCallback((localId: string, serverId?: string) => {
    setAcciones(prev => prev.map(a =>
      a._localId === localId
        ? { ...a, _synced: true, ...(serverId ? { id: serverId } : {}) }
        : a
    ));
  }, []);

  // ── Buscar última acción no anulada que cumpla criterios ──

  const buscarUltimaAccion = useCallback((
    tipo: TipoAccion,
    jugadorId: string | null,
    equipoId: string,
  ): AccionLocal | undefined => {
    return acciones.find(a =>
      !a.anulada &&
      a.tipo === tipo &&
      a.equipo_id === equipoId &&
      (jugadorId ? a.jugador_id === jugadorId : a.jugador_id === null)
    );
  }, [acciones]);

  // ── Computar stats desde el array de acciones ──

  const stats: ComputedStats = useMemo(() => {
    if (!equipoLocalId || !equipoVisitanteId) return EMPTY_STATS;
    return computeStatsFromAcciones(acciones, equipoLocalId, equipoVisitanteId, setActual);
  }, [acciones, equipoLocalId, equipoVisitanteId, setActual]);

  return {
    acciones,
    stats,
    loaded,
    agregarAccion,
    agregarAccionBatch,
    anularAccionLocal,
    marcarSincronizado,
    buscarUltimaAccion,
    recargarAcciones,
  };
}
