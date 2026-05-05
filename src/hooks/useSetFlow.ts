/**
 * useSetFlow — Gestión del flujo de sets para vóley
 *
 * Maneja:
 * - handleIniciarSet(): inicia un set, registra hora de inicio y alineación
 * - handleFinalizarSet(): finaliza un set, registra hora de fin y resultado
 * - handleFinalizarPartido(): finaliza el partido
 * - handleSuspenderPartido(): suspende el partido
 * - handleReanudarPartido(): reanuda el partido suspendido
 *
 * Spec Secciones 4, 9.
 * Sin cronómetro — solo registro de hora inicio/fin de set.
 */

import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { logger } from '../utils/logger';
import {
  registrarAccionSistema,
  actualizarSetActual,
  guardarAlineacionSet,
  finalizarPartido,
  suspenderPartido,
  reanudarPartido,
  persistirEstadisticasFinales,
} from '../services/partido.service';
import { addToOfflineQueue } from '../services/offlineQueue';
import type { Partido, Equipo, AlineacionSet, TorneoConfig } from '../types';
import { getConfigTorneo } from '../types';
import type { AgregarAccionParams } from './useAccionesPartido';
import type { ComputedStats, PlayerComputedStats } from '../utils/computeStats';

// ── Tipos de fase del partido (para la UI) ──

export type FasePartido =
  | 'pre_partido'          // Antes del primer set
  | 'alineacion'           // Ingresando alineación de un set
  | 'en_set'               // Set en curso
  | 'entre_sets'           // Entre sets (fin de set, antes del siguiente)
  | 'finalizado'           // Partido terminado
  | 'suspendido';          // Partido suspendido

// ── Deps del hook ──

export interface SetFlowDeps {
  id: string | undefined;
  partido: Partido | null;
  setPartido: Dispatch<SetStateAction<Partido | null>>;
  equipoLocal: Equipo | null;
  equipoVisitante: Equipo | null;
  stats: ComputedStats;
  // UI state
  setError: Dispatch<SetStateAction<string | null>>;
  setFase: Dispatch<SetStateAction<FasePartido>>;
  setMostrarConfirmacionFin: Dispatch<SetStateAction<boolean>>;
  setMostrarSuspender: Dispatch<SetStateAction<boolean>>;
  observacionesSuspension: string;
  setObservacionesSuspension: Dispatch<SetStateAction<string>>;
  // Modal fin de set
  setSetFinalizado: Dispatch<SetStateAction<{ set: number; puntosLocal: number; puntosVisitante: number } | null>>;
  setMostrarFinSet: Dispatch<SetStateAction<boolean>>;
  // Offline
  online: boolean;
  updatePendientes: () => void;
  // Acciones hook
  agregarAccion: (params: AgregarAccionParams) => any;
}

export function useSetFlow(deps: SetFlowDeps) {
  const {
    id, partido, setPartido,
    equipoLocal, equipoVisitante,
    stats,
    setError, setFase,
    setMostrarConfirmacionFin, setMostrarSuspender,
    observacionesSuspension, setObservacionesSuspension,
    setSetFinalizado, setMostrarFinSet,
    online, updatePendientes, agregarAccion,
  } = deps;

  const config: TorneoConfig = getConfigTorneo(partido?.config_torneo);
  const equipoLocalId = equipoLocal?.id ?? '';
  const equipoVisitanteId = equipoVisitante?.id ?? '';

  // Helper: añadir acción de sistema al log local
  const addLocalSystemAction = useCallback((
    tipo: 'INICIO_SET' | 'FIN_SET',
    numeroSet: number,
    equipoSacaId?: string,
    horaSet?: string,
  ) => {
    if (!equipoLocal) return;
    agregarAccion({
      tipo,
      equipo_id: equipoLocal.id,
      jugador_id: null,
      numero_set: numeroSet,
      equipo_nombre: equipoLocal.nombre_corto || equipoLocal.nombre || '',
      equipo_saca_id: equipoSacaId,
      hora_set: horaSet,
      puntos_local: stats.puntosLocal,
      puntos_visitante: stats.puntosVisitante,
      sets_local: stats.setsLocal,
      sets_visitante: stats.setsVisitante,
    });
  }, [equipoLocal, agregarAccion, stats]);

  // ── Verificar si el partido ya tiene ganador ──

  const hayGanador = useCallback((): boolean => {
    const setsParaGanar = config.sets_para_ganar;
    return stats.setsLocal >= setsParaGanar || stats.setsVisitante >= setsParaGanar;
  }, [stats, config]);

  // ── handleIniciarSet ──
  // Registra la hora de inicio del set y el equipo que saca primero.
  // horaManual: si el scorer editó la hora manualmente (formato HH:MM), si no es la hora del dispositivo.

  const handleIniciarSet = useCallback(async (
    equipoSacaId: string,
    alineacionLocal: Partial<AlineacionSet>,
    alineacionVisitante: Partial<AlineacionSet>,
    horaManual?: string,
  ) => {
    if (!id || !partido) return;

    const horaInicio = horaManual ?? new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    const numeroSet = Math.max(1, stats.setActual);

    // Transición a "en_set"
    setFase('en_set');

    // Actualización optimista del partido en UI
    setPartido(prev => prev ? {
      ...prev,
      estado: 'EN_CURSO',
    } : prev);

    // Acción de sistema local
    addLocalSystemAction('INICIO_SET', numeroSet, equipoSacaId, horaInicio);

    // Rotaciones iniciales locales (una por equipo) — para que la cancha muestre posiciones
    const posicionesLocalArr = [
      alineacionLocal.posicion_i, alineacionLocal.posicion_ii, alineacionLocal.posicion_iii,
      alineacionLocal.posicion_iv, alineacionLocal.posicion_v, alineacionLocal.posicion_vi,
    ].filter(Boolean);
    if (posicionesLocalArr.length > 0) {
      agregarAccion({
        tipo: 'ROTACION',
        equipo_id: equipoLocalId,
        jugador_id: null,
        numero_set: numeroSet,
        equipo_nombre: equipoLocal?.nombre_corto || equipoLocal?.nombre || '',
        posiciones_nuevas: JSON.stringify(posicionesLocalArr),
        puntos_local: 0,
        puntos_visitante: 0,
        sets_local: stats.setsLocal,
        sets_visitante: stats.setsVisitante,
      });
    }
    const posicionesVisitanteArr = [
      alineacionVisitante.posicion_i, alineacionVisitante.posicion_ii, alineacionVisitante.posicion_iii,
      alineacionVisitante.posicion_iv, alineacionVisitante.posicion_v, alineacionVisitante.posicion_vi,
    ].filter(Boolean);
    if (posicionesVisitanteArr.length > 0) {
      agregarAccion({
        tipo: 'ROTACION',
        equipo_id: equipoVisitanteId,
        jugador_id: null,
        numero_set: numeroSet,
        equipo_nombre: equipoVisitante?.nombre_corto || equipoVisitante?.nombre || '',
        posiciones_nuevas: JSON.stringify(posicionesVisitanteArr),
        puntos_local: 0,
        puntos_visitante: 0,
        sets_local: stats.setsLocal,
        sets_visitante: stats.setsVisitante,
      });
    }

    if (online) {
      try {
        // Actualizar set_actual en el servidor
        if (partido.estado !== 'EN_CURSO') {
          await actualizarSetActual(id, numeroSet);
        }

        // Guardar alineaciones
        if (alineacionLocal.posicion_i) {
          await guardarAlineacionSet({
            partido_id: id,
            equipo_id: equipoLocalId,
            numero_set: numeroSet,
            posicion_i: alineacionLocal.posicion_i ?? '',
            posicion_ii: alineacionLocal.posicion_ii ?? '',
            posicion_iii: alineacionLocal.posicion_iii ?? '',
            posicion_iv: alineacionLocal.posicion_iv ?? '',
            posicion_v: alineacionLocal.posicion_v ?? '',
            posicion_vi: alineacionLocal.posicion_vi ?? '',
            equipo_saca_primero: equipoSacaId === equipoLocalId,
          });
        }
        if (alineacionVisitante.posicion_i) {
          await guardarAlineacionSet({
            partido_id: id,
            equipo_id: equipoVisitanteId,
            numero_set: numeroSet,
            posicion_i: alineacionVisitante.posicion_i ?? '',
            posicion_ii: alineacionVisitante.posicion_ii ?? '',
            posicion_iii: alineacionVisitante.posicion_iii ?? '',
            posicion_iv: alineacionVisitante.posicion_iv ?? '',
            posicion_v: alineacionVisitante.posicion_v ?? '',
            posicion_vi: alineacionVisitante.posicion_vi ?? '',
            equipo_saca_primero: equipoSacaId === equipoVisitanteId,
          });
        }

        // Registrar acción INICIO_SET en el servidor
        await registrarAccionSistema(
          id, equipoLocalId, 'INICIO_SET', numeroSet,
          0, 0, stats.setsLocal, stats.setsVisitante,
        );
      } catch (err) {
        logger.error('[handleIniciarSet] Error:', err);
        addToOfflineQueue(id, equipoLocalId, null, 'INICIO_SET_SISTEMA', numeroSet, {
          compuesta: 'INICIO_SET_SISTEMA',
          equipoSacaId,
          horaSet: horaInicio,
          alineacionLocalJson: JSON.stringify(alineacionLocal),
          alineacionVisitanteJson: JSON.stringify(alineacionVisitante),
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoLocalId, null, 'INICIO_SET_SISTEMA', numeroSet, {
        compuesta: 'INICIO_SET_SISTEMA',
        equipoSacaId,
        horaSet: horaInicio,
        alineacionLocalJson: JSON.stringify(alineacionLocal),
        alineacionVisitanteJson: JSON.stringify(alineacionVisitante),
      });
      updatePendientes();
    }
  }, [
    id, partido, stats, equipoLocalId, equipoVisitanteId,
    setFase, setPartido, addLocalSystemAction, online, updatePendientes,
  ]);

  // ── handleFinalizarSet ──
  // Registra la hora de fin, computa duración y determina si hay ganador.

  const handleFinalizarSet = useCallback(async (horaManual?: string) => {
    if (!id || !partido) return;

    const horaFin = horaManual ?? new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    const numeroSet = stats.setActual;
    const puntosLocal = stats.puntosLocal;
    const puntosVisitante = stats.puntosVisitante;

    // Determinar ganador del set
    const localGana = puntosLocal > puntosVisitante;
    const nuevosSetsLocal = stats.setsLocal + (localGana ? 1 : 0);
    const nuevosSetsVisitante = stats.setsVisitante + (localGana ? 0 : 1);

    // Acción de sistema local
    addLocalSystemAction('FIN_SET', numeroSet, undefined, horaFin);

    // Actualizar partido en UI
    setPartido(prev => {
      if (!prev) return prev;
      const nuevoPuntosPorSet = {
        local: [...(prev.puntos_por_set?.local || []), puntosLocal],
        visitante: [...(prev.puntos_por_set?.visitante || []), puntosVisitante],
      };
      return {
        ...prev,
        sets_local: nuevosSetsLocal,
        sets_visitante: nuevosSetsVisitante,
        puntos_por_set: nuevoPuntosPorSet,
      };
    });

    // Mostrar modal de fin de set
    setSetFinalizado({ set: numeroSet, puntosLocal, puntosVisitante });
    setMostrarFinSet(true);

    // Verificar si el partido terminó
    const setsParaGanar = config.sets_para_ganar;
    if (nuevosSetsLocal >= setsParaGanar || nuevosSetsVisitante >= setsParaGanar) {
      // Hay ganador del partido → mostrar confirmación final
      setFase('entre_sets');
      setMostrarConfirmacionFin(true);
    } else {
      // Hay que jugar otro set
      setFase('entre_sets');
      // El siguiente set se inicia cuando el scorer clickea "Iniciar Set X"
      // Actualizar set_actual en el partido
      setPartido(prev => prev ? { ...prev, set_actual: numeroSet + 1 } : prev);
    }

    // Sincronizar
    if (online) {
      try {
        await registrarAccionSistema(
          id, equipoLocalId, 'FIN_SET', numeroSet,
          puntosLocal, puntosVisitante, nuevosSetsLocal, nuevosSetsVisitante,
        );
        // Actualizar partidos tabla con los sets y puntos acumulados
        const { restDirect } = await import('../services/supabase');
        await restDirect('partidos', {
          method: 'PATCH',
          filters: { id },
          body: {
            sets_local: nuevosSetsLocal,
            sets_visitante: nuevosSetsVisitante,
            set_actual: numeroSet + 1,
            updated_at: new Date().toISOString(),
          },
        });
      } catch (err) {
        logger.error('[handleFinalizarSet] Error:', err);
        addToOfflineQueue(id, equipoLocalId, null, 'FIN_SET_SISTEMA', numeroSet, {
          compuesta: 'FIN_SET_SISTEMA',
          horaSet: horaFin,
          puntosLocal,
          puntosVisitante,
          setsLocal: nuevosSetsLocal,
          setsVisitante: nuevosSetsVisitante,
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoLocalId, null, 'FIN_SET_SISTEMA', numeroSet, {
        compuesta: 'FIN_SET_SISTEMA',
        horaSet: horaFin,
        puntosLocal,
        puntosVisitante,
        setsLocal: nuevosSetsLocal,
        setsVisitante: nuevosSetsVisitante,
      });
      updatePendientes();
    }
  }, [
    id, partido, stats, equipoLocalId, config,
    setFase, setPartido, setSetFinalizado, setMostrarFinSet, setMostrarConfirmacionFin,
    addLocalSystemAction, online, updatePendientes,
  ]);

  // ── handleFinalizarPartido ──

  const handleFinalizarPartido = useCallback(async (
    informeArbitral?: string,
    bajoProtesta?: string,
    playerStats?: Record<string, PlayerComputedStats>,
  ) => {
    if (!id || !partido) return;

    try {
      setPartido(prev => prev ? { ...prev, estado: 'FINALIZADO' } : prev);
      setFase('finalizado');

      if (online) {
        try {
          if (playerStats) {
            await persistirEstadisticasFinales(id, equipoLocalId, equipoVisitanteId, playerStats);
          }
          await finalizarPartido(id);
        } catch (err) {
          logger.error('[handleFinalizarPartido] Error:', err);
          addToOfflineQueue(id, equipoLocalId, null, 'FINALIZAR_PARTIDO', stats.setActual, {
            compuesta: 'FINALIZAR_PARTIDO',
            informeArbitral,
            bajoProtesta,
            equipoVisitanteId,
          });
          updatePendientes();
        }
      } else {
        addToOfflineQueue(id, equipoLocalId, null, 'FINALIZAR_PARTIDO', stats.setActual, {
          compuesta: 'FINALIZAR_PARTIDO',
          informeArbitral,
          bajoProtesta,
          equipoVisitanteId,
        });
        updatePendientes();
      }
    } catch (err) {
      logger.error('[handleFinalizarPartido] Error:', err);
      setError('Error al finalizar el partido');
      setFase('en_set');
    }
  }, [
    id, partido, stats, equipoLocalId, equipoVisitanteId,
    setFase, setPartido, setError, online, updatePendientes,
  ]);

  // ── handleSuspenderPartido ──

  const handleSuspenderPartido = useCallback(async () => {
    if (!id || !observacionesSuspension.trim()) {
      setError('Ingresá el motivo de la suspensión');
      return;
    }

    try {
      setPartido(prev => prev ? { ...prev, estado: 'SUSPENDIDO' } : prev);
      setFase('suspendido');
      setMostrarSuspender(false);

      if (online) {
        await suspenderPartido(id, observacionesSuspension);
      } else {
        // El estado local ya refleja la suspensión; sincronizar al volver online
        addToOfflineQueue(id, equipoLocalId, null, 'WO', stats.setActual, {
          motivoWo: `SUSPENSION: ${observacionesSuspension}`,
        });
        updatePendientes();
      }
    } catch (err) {
      logger.error('[handleSuspenderPartido] Error:', err);
      setError('Error al suspender el partido');
    }
  }, [
    id, observacionesSuspension, online, equipoLocalId, stats.setActual,
    setPartido, setFase, setMostrarSuspender, setError, updatePendientes,
  ]);

  // ── handleReanudarPartido ──

  const handleReanudarPartido = useCallback(async () => {
    if (!id) return;

    try {
      setPartido(prev => prev ? { ...prev, estado: 'EN_CURSO' } : prev);
      setFase('en_set');
      setObservacionesSuspension('');

      if (online) {
        await reanudarPartido(id);
      }
    } catch (err) {
      logger.error('[handleReanudarPartido] Error:', err);
      setError('Error al reanudar el partido');
    }
  }, [id, online, setPartido, setFase, setObservacionesSuspension, setError]);

  return {
    hayGanador,
    handleIniciarSet,
    handleFinalizarSet,
    handleFinalizarPartido,
    handleSuspenderPartido,
    handleReanudarPartido,
  };
}
