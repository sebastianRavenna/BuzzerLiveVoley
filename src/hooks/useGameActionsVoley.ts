/**
 * useGameActionsVoley — Hook central del scorer para vóley
 *
 * Implementa la lógica de partido punto a punto:
 * - handlePunto(): registra un punto, actualiza saque y genera rotación automática
 * - handleSustitucion(): sustitución regular con control de par y cupo
 * - handleLiberoEntra(): el líbero entra reemplazando a su par
 * - handleLiberoSale(): el líbero sale y vuelve su par
 * - handleTiempoSolicitado(): tiempo técnico solicitado por un equipo
 * - handleTiempoTecnico(): tiempo técnico automático (pts 8 o 16)
 * - handleSancion(): sanción disciplinaria (tarjeta amarilla/roja/expulsión)
 * - handleWO(): walkover de set o partido
 * - handleAnularUltimaAccion(): anula la última acción no anulada
 *
 * Spec Sección 4, 5, 6, 7.
 */

import { useState, useCallback, type Dispatch, type SetStateAction } from 'react';
import { logger } from '../utils/logger';
import { registrarAccionVoley } from '../services/partido.service';
import { addToOfflineQueue, removeFromOfflineQueueByMatch } from '../services/offlineQueue';
import type {
  Partido,
  Equipo,
  JugadorEnPartido,
  TipoSancionPartido,
  SancionadoTipo,
  TipoWO,
  TipoAccion,
} from '../types';
import { getConfigTorneo as _getConfigTorneo } from '../types';
import type { AgregarAccionParams } from './useAccionesPartido';
import type { AccionLocal, ComputedStats } from '../utils/computeStats';

// ── Deps del hook ──

export interface GameActionsVoleyDeps {
  id: string | undefined;
  partido: Partido | null;
  equipoLocal: Equipo | null;
  equipoVisitante: Equipo | null;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  online: boolean;
  updatePendientes: () => void;
  setError: Dispatch<SetStateAction<string | null>>;
  // Acciones hook (fuente de verdad)
  agregarAccion: (params: AgregarAccionParams) => AccionLocal;
  agregarAccionBatch: (params: AgregarAccionParams[]) => AccionLocal[];
  anularAccionLocal: (accionId: string) => void;
  marcarSincronizado: (localId: string, serverId?: string) => void;
  buscarUltimaAccion: (tipo: any, jugadorId: string | null, equipoId: string) => AccionLocal | undefined;
  stats: ComputedStats;
}

// ── Resultado de handlePunto ──

export interface PuntoResult {
  equipoAnotadorId: string;
  nuevoSacador: string;       // equipo_id que tiene el saque ahora
  huboRotacion: boolean;      // si el equipo que anotó recuperó el saque
  nuevasPositions: string[];  // [I,II,III,IV,V,VI] si hubo rotación, vacío si no
}

export function useGameActionsVoley(deps: GameActionsVoleyDeps) {
  const {
    id, partido, equipoLocal, equipoVisitante,
    jugadoresLocal, jugadoresVisitante,
    online, updatePendientes, setError,
    agregarAccion, anularAccionLocal, marcarSincronizado, buscarUltimaAccion,
    stats,
  } = deps;

  const [procesando, setProcesando] = useState(false);

  const config = _getConfigTorneo(partido?.config_torneo);
  const setActual = stats.setActual;
  const equipoLocalId = equipoLocal?.id ?? '';
  const equipoVisitanteId = equipoVisitante?.id ?? '';

  // ── Helper: nombre del equipo ──
  const getNombreEquipo = useCallback((equipoId: string) => {
    if (equipoId === equipoLocalId) return equipoLocal?.nombre_corto || equipoLocal?.nombre || '';
    return equipoVisitante?.nombre_corto || equipoVisitante?.nombre || '';
  }, [equipoLocal, equipoVisitante, equipoLocalId]);

  // ── Helper: nombre del jugador ──
  const getNombreJugador = useCallback((jugadorId: string | null) => {
    if (!jugadorId) return { numero: null, apellido: null };
    const j = [...jugadoresLocal, ...jugadoresVisitante].find(j => j.id === jugadorId);
    return j ? { numero: j.numero_camiseta, apellido: j.apellido } : { numero: null, apellido: null };
  }, [jugadoresLocal, jugadoresVisitante]);

  // ── Helper: rotar posiciones en sentido horario ──
  // Posiciones: [I, II, III, IV, V, VI]
  // Al recuperar el saque: el jugador que estaba en II pasa a I (se convierte en sacador)
  // La rotación en vóley mueve los jugadores hacia adelante (I→VI, II→I, III→II, IV→III, V→IV, VI→V)
  const rotarPosiciones = useCallback((posicionesActuales: string[]): string[] => {
    if (posicionesActuales.length !== 6) return posicionesActuales;
    // I←II←III←IV←V←VI←I (el de posición VI va a posición I)
    // Array index: [posI, posII, posIII, posIV, posV, posVI]
    // Después de rotar: posI=old_posII, posII=old_posIII, ..., posVI=old_posI
    const [pI, pII, pIII, pIV, pV, pVI] = posicionesActuales;
    return [pII, pIII, pIV, pV, pVI, pI];
  }, []);

  // ── handlePunto ──

  const handlePunto = useCallback(async (equipoAnotadorId: string) => {
    if (!id || !partido || procesando) return;

    const esLocal = equipoAnotadorId === equipoLocalId;
    const nuevosPuntosLocal = stats.puntosLocal + (esLocal ? 1 : 0);
    const nuevosPuntosVisitante = stats.puntosVisitante + (esLocal ? 0 : 1);
    const sacadorAnterior = stats.equipoSacaId;
    const huboRotacion = sacadorAnterior !== equipoAnotadorId;
    const nuevoSacador = equipoAnotadorId;

    // ── Actualización optimista del marcador ──
    const accionPunto = agregarAccion({
      tipo: 'PUNTO',
      equipo_id: equipoAnotadorId,
      jugador_id: null,
      numero_set: setActual,
      puntos_local: nuevosPuntosLocal,
      puntos_visitante: nuevosPuntosVisitante,
      equipo_nombre: getNombreEquipo(equipoAnotadorId),
    });

    // ── Si hubo cambio de saque, generar rotación automática ──
    let accionRotacion: AccionLocal | null = null;
    let nuevasPosiciones: string[] = [];

    if (huboRotacion) {
      const posActuales = esLocal ? stats.rotacionLocal : stats.rotacionVisitante;
      nuevasPosiciones = rotarPosiciones(posActuales);

      accionRotacion = agregarAccion({
        tipo: 'ROTACION',
        equipo_id: equipoAnotadorId,
        jugador_id: null,
        numero_set: setActual,
        posiciones_nuevas: JSON.stringify(nuevasPosiciones),
        equipo_nombre: getNombreEquipo(equipoAnotadorId),
      });
    }

    // ── Verificar tiempo técnico automático ──
    if (config.tiempos_tecnicos_automaticos) {
      const puntoDelEquipoQueAnoto = esLocal ? nuevosPuntosLocal : nuevosPuntosVisitante;
      if (puntoDelEquipoQueAnoto === 8 || puntoDelEquipoQueAnoto === 16) {
        agregarAccion({
          tipo: 'TIEMPO_TECNICO',
          equipo_id: equipoAnotadorId,
          jugador_id: null,
          numero_set: setActual,
          punto_tecnico: puntoDelEquipoQueAnoto as 8 | 16,
          equipo_nombre: getNombreEquipo(equipoAnotadorId),
        });
      }
    }

    // ── Sincronización con el servidor ──
    if (online) {
      try {
        const serverId = await registrarAccionVoley({
          partidoId: id,
          equipoId: equipoAnotadorId,
          jugadorId: null,
          tipo: 'PUNTO',
          numeroSet: setActual,
          puntosLocal: nuevosPuntosLocal,
          puntosVisitante: nuevosPuntosVisitante,
        });
        if (serverId) marcarSincronizado(accionPunto._localId, serverId);

        // Registrar rotación en el servidor
        if (huboRotacion && nuevasPosiciones.length > 0) {
          const servidorRotId = await registrarAccionVoley({
            partidoId: id,
            equipoId: equipoAnotadorId,
            jugadorId: null,
            tipo: 'ROTACION',
            numeroSet: setActual,
            posicionesNuevas: JSON.stringify(nuevasPosiciones),
          });
          if (servidorRotId && accionRotacion) {
            marcarSincronizado(accionRotacion._localId, servidorRotId);
          }
        }
      } catch (err) {
        logger.error('[handlePunto] Error sincronizando:', err);
        // Encolar para sincronización posterior
        addToOfflineQueue(id, equipoAnotadorId, null, 'PUNTO', setActual, {
          puntosLocal: nuevosPuntosLocal,
          puntosVisitante: nuevosPuntosVisitante,
        });
        if (huboRotacion && nuevasPosiciones.length > 0) {
          addToOfflineQueue(id, equipoAnotadorId, null, 'ROTACION', setActual, {
            posicionesNuevas: JSON.stringify(nuevasPosiciones),
          });
        }
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoAnotadorId, null, 'PUNTO', setActual, {
        puntosLocal: nuevosPuntosLocal,
        puntosVisitante: nuevosPuntosVisitante,
      });
      if (huboRotacion && nuevasPosiciones.length > 0) {
        addToOfflineQueue(id, equipoAnotadorId, null, 'ROTACION', setActual, {
          posicionesNuevas: JSON.stringify(nuevasPosiciones),
        });
      }
      updatePendientes();
    }

    return { equipoAnotadorId, nuevoSacador, huboRotacion, nuevasPositions: nuevasPosiciones };
  }, [
    id, partido, procesando, equipoLocalId, stats, setActual,
    getNombreEquipo, rotarPosiciones, config,
    agregarAccion, marcarSincronizado, online, updatePendientes,
  ]);

  // ── handleAnularUltimoPunto ──

  const handleAnularUltimoPunto = useCallback(async () => {
    if (!id || !partido || procesando) return;

    // Buscar el último PUNTO no anulado
    const ultimoPunto = buscarUltimaAccion('PUNTO', null, equipoLocalId) ||
                        buscarUltimaAccion('PUNTO', null, equipoVisitanteId);
    if (!ultimoPunto) {
      setError('No hay puntos para anular');
      return;
    }

    setProcesando(true);
    try {
      // Anular localmente
      anularAccionLocal(ultimoPunto.id);

      // Si el punto tenía rotación asociada, anularla también
      // (la última ROTACION del mismo equipo en el mismo set)
      const ultimaRotacion = buscarUltimaAccion('ROTACION', null, ultimoPunto.equipo_id);
      if (ultimaRotacion && ultimaRotacion.numero_set === ultimoPunto.numero_set) {
        anularAccionLocal(ultimaRotacion.id);
      }

      // Sincronizar anulación
      if (online) {
        try {
          if (ultimoPunto._synced) {
            const { anularAccionPorId } = await import('../services/partido.service');
            await anularAccionPorId(ultimoPunto.id, id);
            if (ultimaRotacion?._synced) {
              await anularAccionPorId(ultimaRotacion.id, id);
            }
          } else {
            removeFromOfflineQueueByMatch(id, 'PUNTO', ultimoPunto.timestamp_local);
            if (ultimaRotacion && !ultimaRotacion._synced) {
              removeFromOfflineQueueByMatch(id, 'ROTACION', ultimaRotacion.timestamp_local);
            }
          }
        } catch (err) {
          logger.error('[handleAnularUltimoPunto] Error anulando en servidor:', err);
          // La anulación local ya ocurrió — encolar anulación
          addToOfflineQueue(id, ultimoPunto.equipo_id, null, 'ANULAR_ACCION', setActual, {
            compuesta: 'ANULAR_ACCION',
            accionIdAnular: ultimoPunto.id,
          });
          updatePendientes();
        }
      } else {
        if (!ultimoPunto._synced) {
          removeFromOfflineQueueByMatch(id, 'PUNTO', ultimoPunto.timestamp_local);
        } else {
          addToOfflineQueue(id, ultimoPunto.equipo_id, null, 'ANULAR_ACCION', setActual, {
            compuesta: 'ANULAR_ACCION',
            accionIdAnular: ultimoPunto.id,
          });
          updatePendientes();
        }
      }
    } finally {
      setProcesando(false);
    }
  }, [
    id, partido, procesando, equipoLocalId, equipoVisitanteId, setActual,
    buscarUltimaAccion, anularAccionLocal, online, updatePendientes, setError,
  ]);

  // ── handleSustitucion ──

  const handleSustitucion = useCallback(async (
    equipoId: string,
    jugadorEntraId: string,
    jugadorSaleId: string,
  ) => {
    if (!id || !partido || procesando) return;

    const jugadorEntra = getNombreJugador(jugadorEntraId);
    const jugadorSale = getNombreJugador(jugadorSaleId);
    const puntosLocal = stats.puntosLocal;
    const puntosVisitante = stats.puntosVisitante;

    const accion = agregarAccion({
      tipo: 'SUSTITUCION',
      equipo_id: equipoId,
      jugador_id: null,
      numero_set: setActual,
      puntos_local: puntosLocal,
      puntos_visitante: puntosVisitante,
      jugador_entra_id: jugadorEntraId,
      jugador_sale_id: jugadorSaleId,
      equipo_nombre: getNombreEquipo(equipoId),
      jugador_entra_numero: jugadorEntra.numero,
      jugador_entra_apellido: jugadorEntra.apellido,
      jugador_sale_numero: jugadorSale.numero,
      jugador_sale_apellido: jugadorSale.apellido,
    });

    if (online) {
      try {
        const serverId = await registrarAccionVoley({
          partidoId: id,
          equipoId,
          jugadorId: null,
          tipo: 'SUSTITUCION',
          numeroSet: setActual,
          puntosLocal,
          puntosVisitante,
          jugadorEntraId,
          jugadorSaleId,
        });
        if (serverId) marcarSincronizado(accion._localId, serverId);
      } catch (err) {
        logger.error('[handleSustitucion] Error:', err);
        addToOfflineQueue(id, equipoId, null, 'SUSTITUCION', setActual, {
          puntosLocal,
          puntosVisitante,
          jugadorEntraId,
          jugadorSaleId,
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoId, null, 'SUSTITUCION', setActual, {
        puntosLocal,
        puntosVisitante,
        jugadorEntraId,
        jugadorSaleId,
      });
      updatePendientes();
    }
  }, [
    id, partido, procesando, setActual, stats, getNombreEquipo, getNombreJugador,
    agregarAccion, marcarSincronizado, online, updatePendientes,
  ]);

  // ── handleLiberoEntra ──

  const handleLiberoEntra = useCallback(async (
    equipoId: string,
    liberoJugadorId: string,
    parJugadorId: string,  // jugador que reemplaza
  ) => {
    if (!id || !partido) return;

    const liberoJugador = getNombreJugador(liberoJugadorId);

    const accion = agregarAccion({
      tipo: 'LIBERO_ENTRA',
      equipo_id: equipoId,
      jugador_id: liberoJugadorId,
      numero_set: setActual,
      puntos_local: stats.puntosLocal,
      puntos_visitante: stats.puntosVisitante,
      jugador_libero_par_id: parJugadorId,
      equipo_nombre: getNombreEquipo(equipoId),
      jugador_numero: liberoJugador.numero,
      jugador_apellido: liberoJugador.apellido,
    });

    if (online) {
      try {
        const serverId = await registrarAccionVoley({
          partidoId: id,
          equipoId,
          jugadorId: liberoJugadorId,
          tipo: 'LIBERO_ENTRA',
          numeroSet: setActual,
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
          jugadorLiberoParId: parJugadorId,
        });
        if (serverId) marcarSincronizado(accion._localId, serverId);
      } catch (err) {
        logger.error('[handleLiberoEntra] Error:', err);
        addToOfflineQueue(id, equipoId, liberoJugadorId, 'LIBERO_ENTRA', setActual, {
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
          jugadorLiberoParId: parJugadorId,
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoId, liberoJugadorId, 'LIBERO_ENTRA', setActual, {
        puntosLocal: stats.puntosLocal,
        puntosVisitante: stats.puntosVisitante,
        jugadorLiberoParId: parJugadorId,
      });
      updatePendientes();
    }
  }, [
    id, partido, setActual, stats, getNombreEquipo, getNombreJugador,
    agregarAccion, marcarSincronizado, online, updatePendientes,
  ]);

  // ── handleLiberoSale ──

  const handleLiberoSale = useCallback(async (
    equipoId: string,
    liberoJugadorId: string,
  ) => {
    if (!id || !partido) return;

    const liberoJugador = getNombreJugador(liberoJugadorId);

    const accion = agregarAccion({
      tipo: 'LIBERO_SALE',
      equipo_id: equipoId,
      jugador_id: liberoJugadorId,
      numero_set: setActual,
      puntos_local: stats.puntosLocal,
      puntos_visitante: stats.puntosVisitante,
      equipo_nombre: getNombreEquipo(equipoId),
      jugador_numero: liberoJugador.numero,
      jugador_apellido: liberoJugador.apellido,
    });

    if (online) {
      try {
        const serverId = await registrarAccionVoley({
          partidoId: id,
          equipoId,
          jugadorId: liberoJugadorId,
          tipo: 'LIBERO_SALE',
          numeroSet: setActual,
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
        });
        if (serverId) marcarSincronizado(accion._localId, serverId);
      } catch (err) {
        logger.error('[handleLiberoSale] Error:', err);
        addToOfflineQueue(id, equipoId, liberoJugadorId, 'LIBERO_SALE', setActual, {
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoId, liberoJugadorId, 'LIBERO_SALE', setActual, {
        puntosLocal: stats.puntosLocal,
        puntosVisitante: stats.puntosVisitante,
      });
      updatePendientes();
    }
  }, [
    id, partido, setActual, stats, getNombreEquipo, getNombreJugador,
    agregarAccion, marcarSincronizado, online, updatePendientes,
  ]);

  // ── handleTiempoSolicitado ──

  const handleTiempoSolicitado = useCallback(async (equipoId: string) => {
    if (!id || !partido || procesando) return;

    // Validar límite (solo planilla avanzada)
    if (partido.tipo_planilla === 'avanzada') {
      const tiempos = equipoId === equipoLocalId
        ? stats.tiemposSolicitadosLocal
        : stats.tiemposSolicitadosVisitante;
      if (tiempos >= config.tiempos_solicitados_por_set) {
        setError(`Límite de tiempos solicitados alcanzado (${config.tiempos_solicitados_por_set})`);
        return;
      }
    }

    const accion = agregarAccion({
      tipo: 'TIEMPO_SOLICITADO',
      equipo_id: equipoId,
      jugador_id: null,
      numero_set: setActual,
      puntos_local: stats.puntosLocal,
      puntos_visitante: stats.puntosVisitante,
      equipo_nombre: getNombreEquipo(equipoId),
    });

    if (online) {
      try {
        const serverId = await registrarAccionVoley({
          partidoId: id,
          equipoId,
          jugadorId: null,
          tipo: 'TIEMPO_SOLICITADO',
          numeroSet: setActual,
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
        });
        if (serverId) marcarSincronizado(accion._localId, serverId);
      } catch (err) {
        logger.error('[handleTiempoSolicitado] Error:', err);
        addToOfflineQueue(id, equipoId, null, 'TIEMPO_SOLICITADO', setActual, {
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoId, null, 'TIEMPO_SOLICITADO', setActual, {
        puntosLocal: stats.puntosLocal,
        puntosVisitante: stats.puntosVisitante,
      });
      updatePendientes();
    }
  }, [
    id, partido, procesando, equipoLocalId, setActual, stats, config,
    getNombreEquipo, agregarAccion, marcarSincronizado, online, updatePendientes, setError,
  ]);

  // ── handleSancion ──

  const handleSancion = useCallback(async (
    equipoId: string,
    tipoSancion: TipoSancionPartido,
    sancionadoId: string | null,
    sancionadoTipo: SancionadoTipo,
  ) => {
    if (!id || !partido || procesando) return;

    const sancionadoData = sancionadoTipo === 'jugador' && sancionadoId ? getNombreJugador(sancionadoId) : { numero: null, apellido: null };

    const accion = agregarAccion({
      tipo: 'SANCION',
      equipo_id: equipoId,
      jugador_id: sancionadoTipo === 'jugador' ? sancionadoId : null,
      numero_set: setActual,
      puntos_local: stats.puntosLocal,
      puntos_visitante: stats.puntosVisitante,
      tipo_sancion: tipoSancion,
      sancionado_tipo: sancionadoTipo,
      sancionado_id: sancionadoId,
      equipo_nombre: getNombreEquipo(equipoId),
      jugador_numero: sancionadoData.numero,
      jugador_apellido: sancionadoData.apellido,
    });

    // En planilla avanzada: tarjeta roja genera punto automático al rival
    let puntosLocalFinal = stats.puntosLocal;
    let puntosVisitanteFinal = stats.puntosVisitante;

    if (partido.tipo_planilla === 'avanzada' && tipoSancion === 'ROJA') {
      const equipoRivalId = equipoId === equipoLocalId ? equipoVisitanteId : equipoLocalId;
      puntosLocalFinal += equipoRivalId === equipoLocalId ? 1 : 0;
      puntosVisitanteFinal += equipoRivalId === equipoVisitanteId ? 1 : 0;

      agregarAccion({
        tipo: 'PUNTO',
        equipo_id: equipoRivalId,
        jugador_id: null,
        numero_set: setActual,
        puntos_local: puntosLocalFinal,
        puntos_visitante: puntosVisitanteFinal,
        equipo_nombre: getNombreEquipo(equipoRivalId),
        notas: 'por_sancion',
      });
    }

    if (online) {
      try {
        const serverId = await registrarAccionVoley({
          partidoId: id,
          equipoId,
          jugadorId: sancionadoTipo === 'jugador' ? sancionadoId : null,
          tipo: 'SANCION',
          numeroSet: setActual,
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
          tipoSancion,
          sancionadoTipo,
          sancionadoId,
        });
        if (serverId) marcarSincronizado(accion._localId, serverId);
      } catch (err) {
        logger.error('[handleSancion] Error:', err);
        addToOfflineQueue(id, equipoId, null, 'SANCION', setActual, {
          puntosLocal: stats.puntosLocal,
          puntosVisitante: stats.puntosVisitante,
          tipoSancion,
          sancionadoTipo,
          sancionadoId,
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoId, null, 'SANCION', setActual, {
        puntosLocal: stats.puntosLocal,
        puntosVisitante: stats.puntosVisitante,
        tipoSancion,
        sancionadoTipo,
        sancionadoId,
      });
      updatePendientes();
    }
  }, [
    id, partido, procesando, equipoLocalId, equipoVisitanteId, setActual, stats,
    getNombreEquipo, getNombreJugador, agregarAccion, marcarSincronizado,
    online, updatePendientes,
  ]);

  // ── handleWO ──

  const handleWO = useCallback(async (
    equipoId: string,      // equipo que comete el WO
    tipoWo: TipoWO,
    motivo: string,
  ) => {
    if (!id || !partido || procesando) return;

    const accion = agregarAccion({
      tipo: 'WO',
      equipo_id: equipoId,
      jugador_id: null,
      numero_set: setActual,
      tipo_wo: tipoWo,
      motivo_wo: motivo,
      equipo_nombre: getNombreEquipo(equipoId),
    });

    if (online) {
      try {
        const serverId = await registrarAccionVoley({
          partidoId: id,
          equipoId,
          jugadorId: null,
          tipo: 'WO',
          numeroSet: setActual,
          tipoWo,
          motivoWo: motivo,
        });
        if (serverId) marcarSincronizado(accion._localId, serverId);
      } catch (err) {
        logger.error('[handleWO] Error:', err);
        addToOfflineQueue(id, equipoId, null, 'WO', setActual, {
          tipoWo,
          motivoWo: motivo,
        });
        updatePendientes();
      }
    } else {
      addToOfflineQueue(id, equipoId, null, 'WO', setActual, {
        tipoWo,
        motivoWo: motivo,
      });
      updatePendientes();
    }
  }, [
    id, partido, procesando, setActual, getNombreEquipo,
    agregarAccion, marcarSincronizado, online, updatePendientes,
  ]);

  // ── Registrar stat avanzada (planilla avanzada) ──
  // No bloquea con `procesando`: son registros rápidos sin efecto en puntuación
  const handleRegistrarStat = useCallback((
    equipoId: string,
    jugadorId: string,
    tipo: TipoAccion,
  ) => {
    if (!id || !partido) return;
    const accion = agregarAccion({
      equipo_id: equipoId,
      jugador_id: jugadorId,
      tipo,
      numero_set: setActual,
      valor: 0,
    });
    if (online) {
      registrarAccionVoley({
        partidoId: id,
        equipoId,
        jugadorId,
        tipo,
        numeroSet: setActual,
      })
        .then(serverId => { if (serverId) marcarSincronizado(accion.id, serverId); })
        .catch(() => {
          addToOfflineQueue(id, equipoId, jugadorId, tipo, setActual, {});
          updatePendientes();
        });
    } else {
      addToOfflineQueue(id, equipoId, jugadorId, tipo, setActual, {});
      updatePendientes();
    }
  }, [id, partido, setActual, agregarAccion, online, marcarSincronizado, updatePendientes]);

  return {
    procesando,
    setProcesando,
    handlePunto,
    handleAnularUltimoPunto,
    handleSustitucion,
    handleLiberoEntra,
    handleLiberoSale,
    handleTiempoSolicitado,
    handleSancion,
    handleWO,
    handleRegistrarStat,
  };
}
