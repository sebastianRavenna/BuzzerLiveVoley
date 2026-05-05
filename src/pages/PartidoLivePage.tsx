/**
 * PartidoLivePage — Página principal de planillado en vivo (vóley)
 *
 * Fases del partido:
 *   cargando → seleccion-citados → alineacion → en_set ↔ entre_sets → finalizado
 *                                                              ↕ suspendido
 *
 * Fuente única de verdad: useAccionesPartido + computeStatsFromAcciones
 * Sin reloj — solo registro de hora inicio/fin de set (HH:MM)
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { logger } from '../utils/logger';
import { useKeepAwake } from '../hooks/useKeepAwake';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { usePartidoLoader } from '../hooks/usePartidoLoader';
import { useAccionesPartido } from '../hooks/useAccionesPartido';
import { useGameActionsVoley } from '../hooks/useGameActionsVoley';
import { useSetFlow, type FasePartido } from '../hooks/useSetFlow';
import { restDirect } from '../services/supabase';
import { validarClavePlanilla } from '../services/partido.service';
import { getOfflineQueue, setGamePageActive } from '../services/offlineQueue';
import { clearPartidoSnapshot, clearJerseyOverrides, loadJerseyOverrides } from '../services/localSnapshot';
import { computeSustitucionesUsadas } from '../utils/computeStats';
import { getCurrentUser, type Usuario } from '../services/auth.service';
import { getConfigTorneo } from '../types';

// Componentes comunes
import { LogAccionesVoley } from '../components/common/LogAccionesVoley';
import type { AccionLog } from '../components/common/LogAccionesVoley';

// Componentes de partido — existentes / adaptados
import { PinScreen } from '../components/partido/PinScreen';
import { SuspendidoScreen } from '../components/partido/SuspendidoScreen';
import { ConfirmacionSalirModal } from '../components/partido/ConfirmacionSalirModal';
import { SuspenderModal } from '../components/partido/SuspenderModal';
import { ConfirmacionFinModal } from '../components/partido/ConfirmacionFinModal';

// Componentes de partido — vóley específicos
import { FinalizadoScreenVoley } from '../components/partido/FinalizadoScreenVoley';
import { CitadosScreenVoley } from '../components/partido/CitadosScreenVoley';
import { OficialesScreenVoley } from '../components/partido/OficialesScreenVoley';

// Componentes de partido — vóley
import { AlineacionScreen } from '../components/partido/AlineacionScreen';
import { EquipoPanelVoley } from '../components/partido/EquipoPanelVoley';
import { CanchaVisual } from '../components/partido/CanchaVisual';
import { LiberoModal } from '../components/partido/LiberoModal';
import { SustitucionVoleyModal } from '../components/partido/SustitucionVoleyModal';
import { SancionVoleyModal } from '../components/partido/SancionVoleyModal';
import { FinSetModal } from '../components/partido/FinSetModal';

// ── Tipos de fase ampliados para la UI ──
type FaseUI = FasePartido | 'cargando' | 'seleccion-oficiales' | 'seleccion-citados';

export function PartidoLivePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [_user] = useState<Usuario | null>(getCurrentUser());

  // ── Carga de datos del partido ──
  const {
    partido, setPartido,
    equipoLocal, equipoVisitante,
    jugadoresLocal, setJugadoresLocal,
    jugadoresVisitante, setJugadoresVisitante,
    citadosLocal, setCitadosLocal,
    citadosVisitante, setCitadosVisitante,
    entrenadoresLocal, entrenadoresVisitante,
    entrenadoresSeleccionadosLocal, setEntrenadoresSeleccionadosLocal,
    entrenadoresSeleccionadosVisitante, setEntrenadoresSeleccionadosVisitante,
    capitanLocal, setCapitanLocal,
    capitanVisitante, setCapitanVisitante,
    categoria,
    fase: faseLoader,
    error: errorLoader, setError: _setErrorLoader,
    estadisticasAvanzadas: _estadisticasAvanzadas,
  } = usePartidoLoader(id);

  // ── Fase de la UI ──
  const [fase, setFase] = useState<FaseUI>('cargando');
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const errorMostrar = errorLocal;

  // Sincronizar faseLoader → fase de la UI
  const faseInicializadaRef = useRef(false);
  useEffect(() => {
    if (faseLoader === 'cargando') {
      setFase('cargando');
      return;
    }
    if (faseInicializadaRef.current) return; // ya inicializado
    faseInicializadaRef.current = true;

    if (faseLoader === 'seleccion-oficiales') {
      setFase('seleccion-oficiales');
    } else if (faseLoader === 'seleccion-citados') {
      setFase('seleccion-citados');
    } else if (faseLoader === 'en-juego' || faseLoader === 'sincronizando') {
      if (partido?.estado === 'SUSPENDIDO') setFase('suspendido');
      else if (partido?.estado === 'FINALIZADO') setFase('finalizado');
      else setFase('en_set');
    } else if (faseLoader === 'finalizado') {
      setFase('finalizado');
    }
  }, [faseLoader, partido?.estado]);

  // ── PIN ──
  const [pinValidado, setPinValidado] = useState(false);
  const [validandoPin, setValidandoPin] = useState(false);
  const [errorPin, setErrorPin] = useState<string | null>(null);

  const handleValidarPin = useCallback(async (pin: string) => {
    if (!id) return;
    setValidandoPin(true);
    setErrorPin(null);
    try {
      const ok = await validarClavePlanilla(id, pin);
      if (ok) setPinValidado(true);
      else setErrorPin('PIN incorrecto');
    } catch {
      setErrorPin('Error al validar PIN');
    } finally {
      setValidandoPin(false);
    }
  }, [id]);

  // ── Modales de control de flujo ──
  const [mostrarConfirmacionSalir, setMostrarConfirmacionSalir] = useState(false);
  const [mostrarConfirmacionFin, setMostrarConfirmacionFin] = useState(false);
  const [mostrarSuspender, setMostrarSuspender] = useState(false);
  const [observacionesSuspension, setObservacionesSuspension] = useState('');

  // ── Modal fin de set ──
  const [setFinalizado, setSetFinalizado] = useState<{
    set: number; puntosLocal: number; puntosVisitante: number;
  } | null>(null);
  const [mostrarFinSet, setMostrarFinSet] = useState(false);

  // ── Modales de acciones vóley ──
  const [mostrarLiberoLocal, setMostrarLiberoLocal] = useState(false);
  const [mostrarLiberoVisitante, setMostrarLiberoVisitante] = useState(false);
  const [mostrarSustitucionLocal, setMostrarSustitucionLocal] = useState(false);
  const [mostrarSustitucionVisitante, setMostrarSustitucionVisitante] = useState(false);
  const [mostrarSancionLocal, setMostrarSancionLocal] = useState(false);
  const [mostrarSancionVisitante, setMostrarSancionVisitante] = useState(false);
  const [mostrarLog, setMostrarLog] = useState(false);

  // ── Mantener pantalla activa durante el set ──
  useKeepAwake(fase === 'en_set');

  // ── Acciones — fuente única de verdad ──
  // Necesitamos el setActual para la llamada inicial; usamos partido?.set_actual como fallback
  const [setActualOverride] = useState<number | undefined>(undefined);
  // Líbero designado para este partido (seleccionado en pantalla de citados)
  const [liberoLocalId, setLiberoLocalId] = useState<string | null>(null);
  const [liberoVisitanteId, setLiberoVisitanteId] = useState<string | null>(null);
  const {
    acciones: accionesLocales,
    stats: computedStats,
    loaded: accionesLoaded,
    agregarAccion,
    agregarAccionBatch,
    anularAccionLocal,
    marcarSincronizado,
    buscarUltimaAccion,
    recargarAcciones,
  } = useAccionesPartido(
    id,
    equipoLocal?.id,
    equipoVisitante?.id,
    Math.max(1, setActualOverride ?? partido?.set_actual ?? 1),
    equipoLocal,
    equipoVisitante,
    jugadoresLocal,
    jugadoresVisitante,
  );

  // Config del torneo
  const config = useMemo(() => getConfigTorneo(partido?.config_torneo), [partido?.config_torneo]);

  // ── Jugadores filtrados por citados (solo los presentes en el partido) ──
  const jugadoresLocalFiltrados = useMemo(() =>
    citadosLocal.size > 0 ? jugadoresLocal.filter(j => citadosLocal.has(j.id)) : jugadoresLocal,
    [jugadoresLocal, citadosLocal],
  );
  const jugadoresVisitanteFiltrados = useMemo(() =>
    citadosVisitante.size > 0 ? jugadoresVisitante.filter(j => citadosVisitante.has(j.id)) : jugadoresVisitante,
    [jugadoresVisitante, citadosVisitante],
  );

  // ── Acciones de juego (vóley) ──
  const {
    procesando,
    handlePunto,
    handleAnularUltimoPunto,
    handleSustitucion,
    handleLiberoEntra,
    handleLiberoSale,
    handleTiempoSolicitado,
    handleSancion,
    handleRegistrarStat,
  } = useGameActionsVoley({
    id,
    partido,
    equipoLocal,
    equipoVisitante,
    jugadoresLocal,
    jugadoresVisitante,
    online: true,           // actualizado luego via useOfflineSync
    updatePendientes: () => {},
    setError: setErrorLocal,
    agregarAccion,
    agregarAccionBatch,
    anularAccionLocal,
    marcarSincronizado,
    buscarUltimaAccion,
    stats: computedStats,
  });

  // ── Flujo de sets ──
  const {
    handleIniciarSet,
    handleFinalizarSet,
    handleFinalizarPartido,
    handleSuspenderPartido,
    handleReanudarPartido,
  } = useSetFlow({
    id,
    partido,
    setPartido,
    equipoLocal,
    equipoVisitante,
    stats: computedStats,
    setError: setErrorLocal,
    setFase: (f) => setFase(f as FaseUI),
    setMostrarConfirmacionFin,
    setMostrarSuspender,
    observacionesSuspension,
    setObservacionesSuspension,
    setSetFinalizado,
    setMostrarFinSet,
    online: true,
    updatePendientes: () => {},
    agregarAccion,
  });

  // ── Offline sync ──
  const handleSyncSuccess = useCallback(async () => {
    if (!id) return;
    await recargarAcciones();
    const queueEmpty = !getOfflineQueue().some((a: any) => a.partidoId === id);
    if (queueEmpty) {
      try {
        const { data: p } = await restDirect<any>('partidos', {
          method: 'GET', select: '*', filters: { id }, single: true,
        });
        if (p) {
          const { sets_local: _s1, sets_visitante: _s2, set_actual: _sa, ...safe } = p;
          setPartido((prev: any) => prev ? { ...prev, ...safe } : null);
        }
      } catch (err) {
        logger.warn('Error recargando partido después de sync:', err);
      }
      if (partido?.estado === 'FINALIZADO' || partido?.estado === 'CANCELADO') {
        clearPartidoSnapshot(id);
        clearJerseyOverrides(id);
      }
    }
  }, [id, recargarAcciones, setPartido, partido?.estado]);

  const { online, pendientes } = useOfflineSync(handleSyncSuccess);

  // Signal GlobalOfflineSync de que esta página está activa
  useEffect(() => {
    setGamePageActive(true);
    return () => { setGamePageActive(false); };
  }, []);

  // ── Jugadores enriquecidos con stats computadas (filtrados por citados) ──
  const jugadoresLocalConStats = useMemo(() => {
    if (!accionesLoaded) return jugadoresLocalFiltrados;
    return jugadoresLocalFiltrados.map(j => {
      const ps = computedStats.playerStats[j.id];
      const esLibero = liberoLocalId ? j.id === liberoLocalId : j.es_libero_activo;
      return ps ? {
        ...j,
        es_libero_activo: esLibero,
        en_cancha: ps.en_cancha,
        posicion_actual: ps.posicion_actual,
        tarjetas_amarillas: ps.tarjetas_amarillas,
        tarjetas_rojas: ps.tarjetas_rojas,
        expulsado_set: ps.expulsado_set,
        descalificado: ps.descalificado,
        aces: ps.aces,
        errores_saque: ps.errores_saque,
        bloqueos: ps.bloqueos,
        recepciones: ps.recepciones,
      } : { ...j, es_libero_activo: esLibero };
    });
  }, [jugadoresLocalFiltrados, computedStats.playerStats, accionesLoaded, liberoLocalId]);

  const jugadoresVisitanteConStats = useMemo(() => {
    if (!accionesLoaded) return jugadoresVisitanteFiltrados;
    return jugadoresVisitanteFiltrados.map(j => {
      const ps = computedStats.playerStats[j.id];
      const esLibero = liberoVisitanteId ? j.id === liberoVisitanteId : j.es_libero_activo;
      return ps ? {
        ...j,
        es_libero_activo: esLibero,
        en_cancha: ps.en_cancha,
        posicion_actual: ps.posicion_actual,
        tarjetas_amarillas: ps.tarjetas_amarillas,
        tarjetas_rojas: ps.tarjetas_rojas,
        expulsado_set: ps.expulsado_set,
        descalificado: ps.descalificado,
        aces: ps.aces,
        errores_saque: ps.errores_saque,
        bloqueos: ps.bloqueos,
        recepciones: ps.recepciones,
      } : { ...j, es_libero_activo: esLibero };
    });
  }, [jugadoresVisitanteFiltrados, computedStats.playerStats, accionesLoaded, liberoVisitanteId]);

  // ── Log de acciones ──
  const accionesComoLog: AccionLog[] = useMemo(() => accionesLocales.map(a => ({
    id: a.id,
    tipo: a.tipo,
    numero_set: a.numero_set,
    valor: a.valor,
    equipo_nombre: a.equipo_nombre || '',
    jugador_numero: a.jugador_numero ?? null,
    jugador_apellido: a.jugador_apellido ?? null,
    timestamp_local: a.timestamp_local,
    puntos_local: a.puntos_local ?? null,
    puntos_visitante: a.puntos_visitante ?? null,
    jugador_entra_numero: a.jugador_entra_numero ?? null,
    jugador_entra_apellido: a.jugador_entra_apellido ?? null,
    jugador_sale_numero: a.jugador_sale_numero ?? null,
    jugador_sale_apellido: a.jugador_sale_apellido ?? null,
    anulada: a.anulada,
    offline: !a._synced,
  })), [accionesLocales]);

  // ── Sustituciones usadas por set ──
  const sustitucionesUsadasLocal = useMemo(() =>
    computeSustitucionesUsadas(accionesLocales, equipoLocal?.id ?? '', computedStats.setActual),
    [accionesLocales, equipoLocal?.id, computedStats.setActual],
  );
  const sustitucionesUsadasVisitante = useMemo(() =>
    computeSustitucionesUsadas(accionesLocales, equipoVisitante?.id ?? '', computedStats.setActual),
    [accionesLocales, equipoVisitante?.id, computedStats.setActual],
  );

  // ── Handlers simplificados ──
  const handlePuntoLocal = useCallback(() =>
    equipoLocal ? handlePunto(equipoLocal.id) : Promise.resolve(),
    [equipoLocal, handlePunto]);

  const handlePuntoVisitante = useCallback(() =>
    equipoVisitante ? handlePunto(equipoVisitante.id) : Promise.resolve(),
    [equipoVisitante, handlePunto]);

  const handleAnularLocal = useCallback(() =>
    handleAnularUltimoPunto(),
    [handleAnularUltimoPunto]);

  const handleAnularVisitante = useCallback(() =>
    handleAnularUltimoPunto(),
    [handleAnularUltimoPunto]);

  const handleTiempoLocal = useCallback(() =>
    equipoLocal ? handleTiempoSolicitado(equipoLocal.id) : Promise.resolve(),
    [equipoLocal, handleTiempoSolicitado]);

  const handleTiempoVisitante = useCallback(() =>
    equipoVisitante ? handleTiempoSolicitado(equipoVisitante.id) : Promise.resolve(),
    [equipoVisitante, handleTiempoSolicitado]);

  const handleIniciarSiguienteSet = useCallback(() => {
    setMostrarFinSet(false);
    setFase('alineacion');
  }, []);

  const handleFinalizarDesdeModal = useCallback(async () => {
    setMostrarFinSet(false);
    await handleFinalizarPartido(undefined, undefined, computedStats.playerStats);
  }, [handleFinalizarPartido, computedStats.playerStats]);

  // ── Jersey number override handler ──
  const handleJerseyChange = useCallback((jugadorId: string, newNumber: number) => {
    if (!id) return;
    const overrides = loadJerseyOverrides(id);
    overrides[jugadorId] = newNumber;
    localStorage.setItem(`buzzer_jersey_overrides_${id}`, JSON.stringify(overrides));
    setJugadoresLocal(prev => prev.map(j => j.id === jugadorId ? { ...j, numero_camiseta: newNumber } : j));
    setJugadoresVisitante(prev => prev.map(j => j.id === jugadorId ? { ...j, numero_camiseta: newNumber } : j));
  }, [id, setJugadoresLocal, setJugadoresVisitante]);

  // ── Suspendidos (placeholder — no crítico para vóley inicial) ──
  const [suspendidosJugadores] = useState(new Map());

  // ════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════

  // 0. Cargando
  if (fase === 'cargando') {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        {errorLoader ? (
          <div className="text-center space-y-3 px-6 max-w-md">
            <div className="text-red-400 font-medium">Error al cargar el partido</div>
            <div className="text-gray-400 text-sm bg-gray-800 rounded p-3">{errorLoader}</div>
            <button onClick={() => window.location.reload()} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm">Reintentar</button>
          </div>
        ) : (
          <div className="text-white text-sm animate-pulse">Cargando partido...</div>
        )}
      </div>
    );
  }

  // 1. PIN
  if (!pinValidado && partido?.clave_planilla) {
    return (
      <PinScreen
        onValidar={handleValidarPin}
        validando={validandoPin}
        error={errorPin}
      />
    );
  }

  // 2. Suspendido
  if (fase === 'suspendido') {
    return (
      <SuspendidoScreen
        partido={partido!}
        equipoLocal={equipoLocal!}
        equipoVisitante={equipoVisitante!}
        onReanudar={handleReanudarPartido}
        onVolver={() => navigate(-1)}
      />
    );
  }

  // 3. Finalizado
  if (fase === 'finalizado') {
    return (
      <FinalizadoScreenVoley
        partido={partido!}
        equipoLocal={equipoLocal!}
        equipoVisitante={equipoVisitante!}
        jugadoresLocal={jugadoresLocalConStats}
        jugadoresVisitante={jugadoresVisitanteConStats}
        stats={computedStats}
        accionesLog={accionesComoLog}
        pendientes={pendientes}
        onVolver={() => navigate(-1)}
      />
    );
  }

  // 4. Selección de oficiales (pre-partido)
  if (fase === 'seleccion-oficiales' && partido && equipoLocal && equipoVisitante) {
    return (
      <OficialesScreenVoley
        partido={partido}
        equipoLocal={equipoLocal}
        equipoVisitante={equipoVisitante}
        onConfirmar={() => setFase('seleccion-citados')}
      />
    );
  }

  // 5. Selección de citados (pre-partido)
  if (fase === 'seleccion-citados') {
    return (
      <CitadosScreenVoley
        partido={partido!}
        equipoLocal={equipoLocal!}
        equipoVisitante={equipoVisitante!}
        jugadoresLocal={jugadoresLocal}
        jugadoresVisitante={jugadoresVisitante}
        citadosLocal={citadosLocal}
        citadosVisitante={citadosVisitante}
        onCitadosLocalChange={setCitadosLocal}
        onCitadosVisitanteChange={setCitadosVisitante}
        suspendidosJugadores={suspendidosJugadores}
        entrenadoresLocal={entrenadoresLocal}
        entrenadoresVisitante={entrenadoresVisitante}
        seleccionadosEntrenadoresLocal={entrenadoresSeleccionadosLocal}
        seleccionadosEntrenadoresVisitante={entrenadoresSeleccionadosVisitante}
        onSeleccionadosEntrenadoresLocalChange={setEntrenadoresSeleccionadosLocal}
        onSeleccionadosEntrenadoresVisitanteChange={setEntrenadoresSeleccionadosVisitante}
        capitanLocalId={capitanLocal}
        capitanVisitanteId={capitanVisitante}
        onCapitanLocalChange={setCapitanLocal}
        onCapitanVisitanteChange={setCapitanVisitante}
        maxCitados={categoria?.max_jugadores_partido ?? 12}
        onVolver={() => setFase('seleccion-oficiales')}
        onIniciarPartido={() => setFase('alineacion')}
        onNoPresentado={(_equipoId) => navigate(-1)}
      />
    );
  }

  // 6. Alineación (antes de cada set)
  if (fase === 'alineacion') {
    return (
      <>
        <AlineacionScreen
          numeroSet={computedStats.setActual}
          equipoLocal={equipoLocal!}
          equipoVisitante={equipoVisitante!}
          jugadoresLocal={jugadoresLocalConStats}
          jugadoresVisitante={jugadoresVisitanteConStats}
          equipoLocalId={equipoLocal?.id ?? ''}
          equipoVisitanteId={equipoVisitante?.id ?? ''}
          onConfirmar={handleIniciarSet}
          procesando={procesando}
          liberoLocalId={liberoLocalId}
          liberoVisitanteId={liberoVisitanteId}
          onLiberoLocalChange={setLiberoLocalId}
          onLiberoVisitanteChange={setLiberoVisitanteId}
          onVolver={() => setFase('seleccion-citados')}
          onJerseyChange={handleJerseyChange}
        />
        <div className="fixed bottom-4 right-4">
          <button
            onClick={() => setMostrarConfirmacionSalir(true)}
            className="p-2 bg-gray-700/80 text-gray-400 rounded-full text-sm"
          >
            ✕
          </button>
        </div>
        {mostrarConfirmacionSalir && (
          <ConfirmacionSalirModal
            onSalir={() => navigate(-1)}
            onCancelar={() => setMostrarConfirmacionSalir(false)}
          />
        )}
      </>
    );
  }

  // 7. Sin datos todavía
  if (!partido || !equipoLocal || !equipoVisitante) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-gray-400 text-sm">Cargando datos...</div>
      </div>
    );
  }

  // ── 8. Partido en juego (en_set / entre_sets) ──
  const esEnSet = fase === 'en_set';

  return (
    <div className="min-h-screen bg-gray-900 text-white flex flex-col select-none overflow-hidden">

      {/* Error toast */}
      {errorMostrar && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 bg-red-800 text-white text-xs px-4 py-2 rounded-xl shadow-lg max-w-xs text-center">
          {errorMostrar}
          <button onClick={() => setErrorLocal(null)} className="ml-2 text-red-300">✕</button>
        </div>
      )}

      {/* ── Header ── */}
      <header className="bg-gray-800 border-b border-gray-700 px-2 py-1.5 flex items-center justify-between shrink-0">

        {/* Botón salir */}
        <button
          onClick={() => setMostrarConfirmacionSalir(true)}
          className="text-gray-400 hover:text-white text-xs px-1"
        >
          ← Salir
        </button>

        {/* Marcador central */}
        <div className="flex items-center gap-2 sm:gap-4">
          <div className="text-center">
            <div className="text-[9px] sm:text-[10px] text-gray-400 truncate max-w-[60px] sm:max-w-[90px]">
              {equipoLocal.nombre_corto || equipoLocal.nombre}
            </div>
            <div className="text-2xl sm:text-4xl font-bold text-white leading-none tabular-nums">
              {computedStats.puntosLocal}
            </div>
          </div>

          <div className="flex flex-col items-center min-w-[50px]">
            <div className="text-[9px] text-gray-500">Set {computedStats.setActual}</div>
            <div className="text-sm sm:text-base font-bold text-gray-300">
              {computedStats.setsLocal}–{computedStats.setsVisitante}
            </div>
            <div className="flex gap-1 text-[8px] text-gray-600">
              {!online && <span title="Sin conexión">📵</span>}
              {pendientes > 0 && <span title={`${pendientes} pendientes`}>⚡{pendientes}</span>}
            </div>
          </div>

          <div className="text-center">
            <div className="text-[9px] sm:text-[10px] text-gray-400 truncate max-w-[60px] sm:max-w-[90px]">
              {equipoVisitante.nombre_corto || equipoVisitante.nombre}
            </div>
            <div className="text-2xl sm:text-4xl font-bold text-white leading-none tabular-nums">
              {computedStats.puntosVisitante}
            </div>
          </div>
        </div>

        {/* Controles */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setMostrarLog(p => !p)}
            className="text-gray-400 hover:text-white text-xs px-1"
            title="Ver acciones"
          >
            📋
          </button>
          {esEnSet && (
            <button
              onClick={() => handleFinalizarSet()}
              disabled={procesando}
              className="text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-1 bg-orange-700 hover:bg-orange-600 disabled:bg-gray-600 text-white rounded font-bold"
            >
              Fin Set
            </button>
          )}
          <button
            onClick={() => setMostrarSuspender(true)}
            className="text-[9px] sm:text-[10px] px-1.5 py-1 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded"
            title="Suspender partido"
          >
            ⏸
          </button>
        </div>
      </header>

      {/* Banner entre sets */}
      {fase === 'entre_sets' && (
        <div className="bg-blue-900/50 border-b border-blue-700 px-4 py-2 flex items-center justify-between shrink-0">
          <span className="text-blue-300 text-xs font-medium">
            Set {(computedStats.setActual - 1)} finalizado
          </span>
          <button
            onClick={() => setFase('alineacion')}
            className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg"
          >
            Alineación Set {computedStats.setActual} →
          </button>
        </div>
      )}

      {/* ── Cuerpo principal ── */}
      <main className="flex-1 flex flex-col md:flex-row gap-1.5 p-1.5 overflow-y-auto">

        {/* Panel equipo local */}
        <div className="flex-1 min-w-0 md:max-w-[280px]">
          <EquipoPanelVoley
            equipo={equipoLocal}
            jugadores={jugadoresLocalConStats}
            stats={computedStats}
            equipoId={equipoLocal.id}
            esLocal={true}
            tiemposSolicitados={computedStats.tiemposSolicitadosLocal}
            tiemposMaximo={config.tiempos_solicitados_por_set}
            sustitucionesUsadas={sustitucionesUsadasLocal}
            sustitucionesMaximo={config.sustituciones_max_por_set}
            procesando={procesando || !esEnSet}
            tipoPlanilla={partido.tipo_planilla ?? 'basica'}
            onPunto={handlePuntoLocal}
            onAnularUltimoPunto={handleAnularLocal}
            onTiempoSolicitado={handleTiempoLocal}
            onAbrirSustitucion={() => setMostrarSustitucionLocal(true)}
            onAbrirLibero={() => setMostrarLiberoLocal(true)}
            onAbrirSancion={() => setMostrarSancionLocal(true)}
            onRegistrarStat={(jugadorId, tipo) => handleRegistrarStat(equipoLocal.id, jugadorId, tipo)}
          />
        </div>

        {/* Centro */}
        <div className="flex flex-col gap-1.5 flex-1 min-w-0">

          {/* Cancha visual */}
          {accionesLoaded && (
            <CanchaVisual
              equipoLocal={equipoLocal}
              equipoVisitante={equipoVisitante}
              jugadoresLocal={jugadoresLocalConStats}
              jugadoresVisitante={jugadoresVisitanteConStats}
              stats={computedStats}
              equipoLocalId={equipoLocal.id}
              equipoVisitanteId={equipoVisitante.id}
            />
          )}

          {/* Puntos por set */}
          {computedStats.puntosPorSetLocal.length > 0 && (
            <div className="bg-gray-800/40 rounded-xl p-2">
              <div className="text-[8px] text-gray-500 text-center mb-1">RESULTADO POR SETS</div>
              <div className="space-y-0.5">
                {computedStats.puntosPorSetLocal.map((pts, i) => {
                  const ptsV = computedStats.puntosPorSetVisitante[i] ?? 0;
                  return (
                    <div key={i} className="flex items-center justify-between text-xs text-gray-300 px-1">
                      <span className="text-[10px] text-gray-500">Set {i + 1}</span>
                      <span className={`font-bold tabular-nums ${pts > ptsV ? 'text-green-400' : 'text-gray-400'}`}>
                        {pts}
                      </span>
                      <span className="text-gray-600 text-[10px]">–</span>
                      <span className={`font-bold tabular-nums ${ptsV > pts ? 'text-green-400' : 'text-gray-400'}`}>
                        {ptsV}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Log de acciones (colapsable) */}
          {mostrarLog && (
            <div className="bg-gray-800/80 rounded-xl p-2 max-h-48 overflow-y-auto">
              <LogAccionesVoley
                acciones={accionesComoLog}
                equipoLocalNombre={equipoLocal.nombre_corto || equipoLocal.nombre}
                equipoVisitanteNombre={equipoVisitante.nombre_corto || equipoVisitante.nombre}
              />
            </div>
          )}
        </div>

        {/* Panel equipo visitante */}
        <div className="flex-1 min-w-0 md:max-w-[280px]">
          <EquipoPanelVoley
            equipo={equipoVisitante}
            jugadores={jugadoresVisitanteConStats}
            stats={computedStats}
            equipoId={equipoVisitante.id}
            esLocal={false}
            tiemposSolicitados={computedStats.tiemposSolicitadosVisitante}
            tiemposMaximo={config.tiempos_solicitados_por_set}
            sustitucionesUsadas={sustitucionesUsadasVisitante}
            sustitucionesMaximo={config.sustituciones_max_por_set}
            procesando={procesando || !esEnSet}
            tipoPlanilla={partido.tipo_planilla ?? 'basica'}
            onPunto={handlePuntoVisitante}
            onAnularUltimoPunto={handleAnularVisitante}
            onTiempoSolicitado={handleTiempoVisitante}
            onAbrirSustitucion={() => setMostrarSustitucionVisitante(true)}
            onAbrirLibero={() => setMostrarLiberoVisitante(true)}
            onAbrirSancion={() => setMostrarSancionVisitante(true)}
            onRegistrarStat={(jugadorId, tipo) => handleRegistrarStat(equipoVisitante.id, jugadorId, tipo)}
          />
        </div>
      </main>

      {/* ════════════ MODALES ════════════ */}

      {/* Fin de set */}
      {mostrarFinSet && setFinalizado && (
        <FinSetModal
          set={setFinalizado.set}
          puntosLocal={setFinalizado.puntosLocal}
          puntosVisitante={setFinalizado.puntosVisitante}
          setsLocal={computedStats.setsLocal}
          setsVisitante={computedStats.setsVisitante}
          setsParaGanar={config.sets_para_ganar}
          equipoLocal={equipoLocal}
          equipoVisitante={equipoVisitante}
          onIniciarSiguienteSet={handleIniciarSiguienteSet}
          onFinalizarPartido={handleFinalizarDesdeModal}
        />
      )}

      {/* Confirmación fin de partido */}
      {mostrarConfirmacionFin && (
        <ConfirmacionFinModal
          partido={partido}
          equipoLocal={equipoLocal}
          equipoVisitante={equipoVisitante}
          setsLocal={computedStats.setsLocal}
          setsVisitante={computedStats.setsVisitante}
          onConfirmar={async (informe, protesta) => {
            setMostrarConfirmacionFin(false);
            await handleFinalizarPartido(informe, protesta, computedStats.playerStats);
          }}
          onCancelar={() => setMostrarConfirmacionFin(false)}
        />
      )}

      {/* Suspender */}
      {mostrarSuspender && (
        <SuspenderModal
          observaciones={observacionesSuspension}
          onObservacionesChange={setObservacionesSuspension}
          onConfirmar={handleSuspenderPartido}
          onCancelar={() => setMostrarSuspender(false)}
        />
      )}

      {/* Confirmar salir */}
      {mostrarConfirmacionSalir && (
        <ConfirmacionSalirModal
          onSalir={() => navigate(-1)}
          onCancelar={() => setMostrarConfirmacionSalir(false)}
        />
      )}

      {/* Líbero local */}
      {mostrarLiberoLocal && (
        <LiberoModal
          equipoId={equipoLocal.id}
          jugadores={jugadoresLocalConStats}
          stats={computedStats}
          onLiberoEntra={async (eqId, libId, parId) => {
            await handleLiberoEntra(eqId, libId, parId);
            setMostrarLiberoLocal(false);
          }}
          onLiberoSale={async (eqId, libId) => {
            await handleLiberoSale(eqId, libId);
            setMostrarLiberoLocal(false);
          }}
          onCerrar={() => setMostrarLiberoLocal(false)}
          procesando={procesando}
        />
      )}

      {/* Líbero visitante */}
      {mostrarLiberoVisitante && (
        <LiberoModal
          equipoId={equipoVisitante.id}
          jugadores={jugadoresVisitanteConStats}
          stats={computedStats}
          onLiberoEntra={async (eqId, libId, parId) => {
            await handleLiberoEntra(eqId, libId, parId);
            setMostrarLiberoVisitante(false);
          }}
          onLiberoSale={async (eqId, libId) => {
            await handleLiberoSale(eqId, libId);
            setMostrarLiberoVisitante(false);
          }}
          onCerrar={() => setMostrarLiberoVisitante(false)}
          procesando={procesando}
        />
      )}

      {/* Sustitución local */}
      {mostrarSustitucionLocal && (
        <SustitucionVoleyModal
          equipo={equipoLocal}
          equipoId={equipoLocal.id}
          jugadores={jugadoresLocalConStats}
          stats={computedStats}
          sustitucionesUsadas={sustitucionesUsadasLocal}
          sustitucionesMaximo={config.sustituciones_max_por_set}
          onConfirmar={async (eqId, entraId, saleId) => {
            await handleSustitucion(eqId, entraId, saleId);
            setMostrarSustitucionLocal(false);
          }}
          onCerrar={() => setMostrarSustitucionLocal(false)}
          procesando={procesando}
        />
      )}

      {/* Sustitución visitante */}
      {mostrarSustitucionVisitante && (
        <SustitucionVoleyModal
          equipo={equipoVisitante}
          equipoId={equipoVisitante.id}
          jugadores={jugadoresVisitanteConStats}
          stats={computedStats}
          sustitucionesUsadas={sustitucionesUsadasVisitante}
          sustitucionesMaximo={config.sustituciones_max_por_set}
          onConfirmar={async (eqId, entraId, saleId) => {
            await handleSustitucion(eqId, entraId, saleId);
            setMostrarSustitucionVisitante(false);
          }}
          onCerrar={() => setMostrarSustitucionVisitante(false)}
          procesando={procesando}
        />
      )}

      {/* Sanción local */}
      {mostrarSancionLocal && (
        <SancionVoleyModal
          equipo={equipoLocal}
          equipoId={equipoLocal.id}
          jugadores={jugadoresLocalConStats}
          onConfirmar={async (eqId, tipo, sanId, sanTipo) => {
            await handleSancion(eqId, tipo, sanId, sanTipo);
            setMostrarSancionLocal(false);
          }}
          onCerrar={() => setMostrarSancionLocal(false)}
          procesando={procesando}
        />
      )}

      {/* Sanción visitante */}
      {mostrarSancionVisitante && (
        <SancionVoleyModal
          equipo={equipoVisitante}
          equipoId={equipoVisitante.id}
          jugadores={jugadoresVisitanteConStats}
          onConfirmar={async (eqId, tipo, sanId, sanTipo) => {
            await handleSancion(eqId, tipo, sanId, sanTipo);
            setMostrarSancionVisitante(false);
          }}
          onCerrar={() => setMostrarSancionVisitante(false)}
          procesando={procesando}
        />
      )}
    </div>
  );
}
