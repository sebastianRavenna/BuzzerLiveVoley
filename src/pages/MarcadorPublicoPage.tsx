import { logger } from '../utils/logger';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useKeepAwake } from '../hooks/useKeepAwake';
import { supabase, restDirect, getAnonKey } from '../services/supabase';
import { getTorneo } from '../services/torneo.service';
import { LogAccionesVoley } from '../components/common/LogAccionesVoley';
import type { AccionLog as VoleyAccionLog } from '../components/common/LogAccionesVoley';
import { computeStatsFromAcciones, type AccionLocal } from '../utils/computeStats';
import type { Partido, Equipo, Organizacion } from '../types';

export function MarcadorPublicoPage() {
  const { id } = useParams<{ id: string }>();

  const [partido, setPartido] = useState<Partido | null>(null);
  const [equipoLocal, setEquipoLocal] = useState<Equipo | null>(null);
  const [equipoVisitante, setEquipoVisitante] = useState<Equipo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Estado para estadísticas
  const [mostrarStats, setMostrarStats] = useState(false);

  // Acciones state for computing scores (single source of truth)
  const [acciones, setAcciones] = useState<AccionLocal[]>([]);
  const [accionesLoaded, setAccionesLoaded] = useState(false);

  // Tournament config: advanced stats mode
  const [estadisticasAvanzadas, setEstadisticasAvanzadas] = useState(false);

  // Org logo for image export
  const [_orgLogoUrl, setOrgLogoUrl] = useState<string | null>(null);

  // Toast de marcador para todas las acciones
  const [mostrarToast, setMostrarToast] = useState(false);
  const [toastAccion, setToastAccion] = useState<string>('');

  // Estado para modal "En Cancha"
  const [mostrarEnCancha, setMostrarEnCancha] = useState(false);
  const [loadingEnCancha, setLoadingEnCancha] = useState(false);
  const [jugadoresEnCancha, setJugadoresEnCancha] = useState<{
    local: { jugador_id: string; nombre: string; apellido: string; numero: number }[];
    visitante: { jugador_id: string; nombre: string; apellido: string; numero: number }[];
  } | null>(null);

  // Mantener pantalla activa mientras el partido está en curso
  useKeepAwake(partido?.estado === 'EN_CURSO');

  // Formatear tipo de acción para el toast
  const formatearAccion = (tipo: string, _valor?: number): string => {
    switch (tipo) {
      case 'PUNTO': return '🏐 PUNTO';
      case 'ACE': return '🎯 ACE';
      case 'SUSTITUCION': return 'CAMBIO';
      case 'LIBERO_ENTRA': return 'LÍBERO ENTRA';
      case 'LIBERO_SALE': return 'LÍBERO SALE';
      case 'SANCION': return '🟨 SANCIÓN';
      case 'TIEMPO_SOLICITADO': return '⏸ TIEMPO SOLICITADO';
      case 'TIEMPO_TECNICO': return '⏸ TIEMPO TÉCNICO';
      case 'INICIO_SET': return '🏐 INICIO SET';
      case 'FIN_SET': return '✅ FIN SET';
      case 'ROTACION': return 'ROTACIÓN';
      default: return tipo;
    }
  };

  // Cargar datos iniciales
  useEffect(() => {
    if (!id) return;

    let isMounted = true;

    async function cargarPartido() {
      try {
        const { data: partidoData, error: errorPartido } = await restDirect<Partido>('partidos', {
          method: 'GET',
          select: '*',
          filters: { id },
          single: true,
          skipAuth: true,
        });

        if (errorPartido) throw new Error(errorPartido.message);
        if (!partidoData) throw new Error('Partido no encontrado');

        if (isMounted) setPartido(partidoData);

        const [localResult, visitanteResult] = await Promise.all([
          restDirect<Equipo>('equipos', {
            method: 'GET',
            select: '*',
            filters: { id: partidoData.equipo_local_id },
            single: true,
            skipAuth: true,
          }),
          restDirect<Equipo>('equipos', {
            method: 'GET',
            select: '*',
            filters: { id: partidoData.equipo_visitante_id },
            single: true,
            skipAuth: true,
          }),
        ]);

        if (isMounted) {
          setEquipoLocal(localResult.data as Equipo);
          setEquipoVisitante(visitanteResult.data as Equipo);
        }

        if (partidoData.torneo_id) {
          try {
            const torneo = await getTorneo(partidoData.torneo_id, true);
            if (isMounted && torneo?.config?.estadisticas_avanzadas) {
              setEstadisticasAvanzadas(true);
            }
            if (torneo?.organizacion_id) {
              const { data: orgData } = await restDirect<Organizacion>('organizaciones', {
                method: 'GET',
                select: 'logo_url',
                filters: { id: torneo.organizacion_id },
                single: true,
                skipAuth: true,
              });
              if (isMounted && orgData?.logo_url) {
                setOrgLogoUrl(orgData.logo_url);
              }
            }
          } catch (err) {
            logger.error('Error loading torneo config:', err);
          }
        }

      } catch (err) {
        if (isMounted) setError(err instanceof Error ? err.message : 'Error al cargar partido');
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    cargarPartido();
    return () => { isMounted = false; };
  }, [id]);

  // Cargar acciones para computar marcador
  useEffect(() => {
    if (!id) return;
    let isMounted = true;

    async function cargarAcciones() {
      try {
        const { data, error: accError } = await restDirect<any[]>('acciones', {
          method: 'GET',
          select: 'id,tipo,numero_set,valor,equipo_id,jugador_id,timestamp_local,anulada',
          filters: { partido_id: id },
          order: { column: 'timestamp_local', ascending: false },
          skipAuth: true,
        });

        if (accError) throw new Error(accError.message);

        if (isMounted) {
          setAcciones((data || []).map((a: any) => ({
            id: a.id,
            equipo_id: a.equipo_id,
            jugador_id: a.jugador_id,
            tipo: a.tipo,
            numero_set: a.numero_set ?? 1,
            valor: a.valor || 1,
            timestamp_local: a.timestamp_local,
            anulada: a.anulada || false,
            _synced: true,
            _localId: a.id,
          })));
          setAccionesLoaded(true);
        }
      } catch (err) {
        logger.error('Error loading acciones for spectator:', err);
        if (isMounted) setAccionesLoaded(true);
      }
    }

    cargarAcciones();
    return () => { isMounted = false; };
  }, [id]);

  // Computar stats desde acciones (single source of truth)
  const computedStats = useMemo(() => {
    if (!partido || !accionesLoaded || !partido.equipo_local_id || !partido.equipo_visitante_id) return null;
    return computeStatsFromAcciones(acciones, partido.equipo_local_id, partido.equipo_visitante_id, partido.set_actual);
  }, [acciones, accionesLoaded, partido]);

  // Derived scores
  const puntosLocal = computedStats?.puntosLocal ?? 0;
  const puntosVisitante = computedStats?.puntosVisitante ?? 0;
  const setsLocal = computedStats?.setsLocal ?? partido?.sets_local ?? 0;
  const setsVisitante = computedStats?.setsVisitante ?? partido?.sets_visitante ?? 0;
  const setActual = computedStats?.setActual ?? partido?.set_actual ?? 1;

  // Suscribirse a cambios en tiempo real
  useEffect(() => {
    if (!id) return;

    let currentChannel: ReturnType<typeof supabase.channel> | null = null;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const anonKey = getAnonKey();
    if (anonKey) {
      supabase.realtime.setAuth(anonKey);
    }

    function subscribe() {
      if (cancelled) return;

      currentChannel = supabase
        .channel(`marcador-publico-${id}-${Date.now()}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'partidos', filter: `id=eq.${id}` },
          (payload) => { setPartido(prev => prev ? { ...prev, ...payload.new } : null); }
        )
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'acciones', filter: `partido_id=eq.${id}` },
          (payload) => {
            const raw = payload.new;
            if (!raw) return;

            const nuevaAccion: AccionLocal = {
              id: raw.id,
              equipo_id: raw.equipo_id,
              jugador_id: raw.jugador_id,
              tipo: raw.tipo,
              numero_set: raw.numero_set ?? 1,
              valor: raw.valor || 1,
              timestamp_local: raw.timestamp_local,
              anulada: raw.anulada || false,
              _synced: true,
              _localId: raw.id,
            };
            setAcciones(prev => [nuevaAccion, ...prev]);

            if (!raw.anulada) {
              setToastAccion(formatearAccion(raw.tipo, raw.valor));
              setMostrarToast(true);
              setTimeout(() => setMostrarToast(false), 2000);
            }
          }
        )
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'acciones', filter: `partido_id=eq.${id}` },
          (payload) => {
            if (payload.new) {
              setAcciones(prev => prev.map(a =>
                a.id === payload.new.id ? { ...a, anulada: payload.new.anulada ?? a.anulada } : a
              ));
            }
          }
        )
        .subscribe((status) => {
          if (cancelled) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            logger.warn(`Realtime channel ${status}, reconnecting in 3s...`);
            if (currentChannel) {
              supabase.removeChannel(currentChannel);
              currentChannel = null;
            }
            retryTimeout = setTimeout(subscribe, 3000);
          }
        });
    }

    subscribe();

    return () => {
      cancelled = true;
      if (retryTimeout) clearTimeout(retryTimeout);
      if (currentChannel) supabase.removeChannel(currentChannel);
      supabase.auth.getSession().then(({ data }) => {
        if (data.session?.access_token) {
          supabase.realtime.setAuth(data.session.access_token);
        }
      });
    };
  }, [id]);

  // Polling de fallback: re-fetch acciones cada 10s por si Realtime pierde eventos
  useEffect(() => {
    if (!id || !accionesLoaded) return;
    // Solo hacer polling si el partido está en curso
    if (partido?.estado !== 'EN_CURSO') return;

    const poll = async () => {
      try {
        const { data } = await restDirect<any[]>('acciones', {
          method: 'GET',
          select: 'id,tipo,numero_set,valor,equipo_id,jugador_id,timestamp_local,anulada',
          filters: { partido_id: id },
          order: { column: 'timestamp_local', ascending: false },
          skipAuth: true,
        });
        if (!data) return;
        const nuevas = data.map((a: any) => ({
          id: a.id,
          equipo_id: a.equipo_id,
          jugador_id: a.jugador_id,
          tipo: a.tipo,
          numero_set: a.numero_set ?? 1,
          valor: a.valor || 1,
          timestamp_local: a.timestamp_local,
          anulada: a.anulada || false,
          _synced: true,
          _localId: a.id,
        }));
        // Solo actualizar si hay acciones nuevas (más que las actuales)
        setAcciones(prev => nuevas.length > prev.length ? nuevas : prev);
      } catch {
        // Silent fail — el Realtime sigue activo como fuente principal
      }
    };

    const interval = setInterval(poll, 10000);
    return () => clearInterval(interval);
  }, [id, accionesLoaded, partido?.estado]);

  // Cargar jugadores en cancha
  const cargarEnCancha = useCallback(async () => {
    if (!id || !equipoLocal || !equipoVisitante) return;

    setLoadingEnCancha(true);
    try {
      const { data } = await restDirect<{
        jugador_id: string;
        equipo_id: string;
        jugador: { nombre: string; apellido: string; numero_camiseta: number };
      }[]>('participaciones_partido', {
        method: 'GET',
        select: 'jugador_id,equipo_id,jugador:jugadores!inner(nombre,apellido,numero_camiseta)',
        filters: { partido_id: id, participo: true },
        skipAuth: true,
      });

      const jugadores = data || [];
      setJugadoresEnCancha({
        local: jugadores
          .filter(j => j.equipo_id === equipoLocal.id)
          .map(j => ({ jugador_id: j.jugador_id, nombre: j.jugador.nombre, apellido: j.jugador.apellido, numero: j.jugador.numero_camiseta }))
          .sort((a, b) => a.numero - b.numero),
        visitante: jugadores
          .filter(j => j.equipo_id === equipoVisitante.id)
          .map(j => ({ jugador_id: j.jugador_id, nombre: j.jugador.nombre, apellido: j.jugador.apellido, numero: j.jugador.numero_camiseta }))
          .sort((a, b) => a.numero - b.numero),
      });
      setMostrarEnCancha(true);
    } catch (err) {
      logger.error('Error cargando jugadores en cancha:', err);
    } finally {
      setLoadingEnCancha(false);
    }
  }, [id, equipoLocal, equipoVisitante]);

  // Convertir acciones para LogAccionesVoley
  const accionesLog: VoleyAccionLog[] = useMemo(() => {
    if (!partido) return [];
    return acciones
      .filter(a => !a.anulada)
      .map(a => ({
        id: a.id,
        tipo: a.tipo,
        numero_set: a.numero_set ?? 1,
        valor: a.valor,
        equipo_nombre: a.equipo_id === partido.equipo_local_id
          ? (equipoLocal?.nombre_corto || equipoLocal?.nombre || '')
          : (equipoVisitante?.nombre_corto || equipoVisitante?.nombre || ''),
        jugador_numero: null,
        jugador_apellido: null,
        timestamp_local: a.timestamp_local,
        puntos_local: null,
        puntos_visitante: null,
        jugador_entra_numero: null,
        jugador_entra_apellido: null,
        jugador_sale_numero: null,
        jugador_sale_apellido: null,
        anulada: false,
        offline: false,
      }));
  }, [acciones, partido, equipoLocal, equipoVisitante]);

  // Estados de carga
  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center">
        <div className="text-white text-xl">Cargando marcador...</div>
      </div>
    );
  }

  if (error || !partido || !equipoLocal || !equipoVisitante) {
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center p-4">
        <div className="text-center">
          <div className="text-red-500 text-xl mb-4">{error || 'Partido no encontrado'}</div>
          <Link to="/" reloadDocument className="px-4 py-2 bg-[var(--color-primario)] text-white rounded-lg">
            Volver al inicio
          </Link>
        </div>
      </div>
    );
  }

  // Partido programado
  if (partido.estado === 'PROGRAMADO') {
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex flex-col">
        <header className="p-4">
          <Link to="/" reloadDocument className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Inicio
          </Link>
        </header>
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-8 max-w-lg w-full text-center">
            <div className="text-gray-400 text-sm uppercase tracking-wider mb-4">🏐 Próximo partido</div>
            <div className="flex items-center justify-center gap-6 mb-6">
              <div className="text-3xl font-bold text-theme">{equipoLocal.nombre_corto || equipoLocal.nombre}</div>
              <div className="text-2xl text-gray-500">vs</div>
              <div className="text-3xl font-bold text-theme">{equipoVisitante.nombre_corto || equipoVisitante.nombre}</div>
            </div>
            <div className="text-gray-400 space-y-1">
              <div className="text-lg">{partido.fecha}</div>
              <div className="text-2xl font-bold text-theme">{partido.hora}</div>
              <div>{partido.lugar}</div>
            </div>
            <div className="mt-8 text-sm text-gray-500">
              El marcador se actualizará automáticamente cuando comience el partido
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Partido finalizado
  if (partido.estado === 'FINALIZADO') {
    const ganoLocal = setsLocal > setsVisitante;
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex flex-col">
        <header className="p-4">
          <Link to="/" reloadDocument className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Inicio
          </Link>
        </header>
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-8 max-w-2xl w-full">
            <div className="text-center mb-6">
              <span className="inline-block px-4 py-1 bg-gray-700 text-gray-300 text-sm font-bold rounded-full">FINALIZADO</span>
            </div>
            <div className="flex items-center justify-between">
              <div className={`flex-1 text-center ${ganoLocal ? 'opacity-100' : 'opacity-60'}`}>
                {(equipoLocal.escudo_url || (equipoLocal as any).logo_url) && (
                  <img src={equipoLocal.escudo_url || (equipoLocal as any).logo_url} alt={equipoLocal.nombre}
                    className={`mx-auto mb-2 object-contain ${ganoLocal ? 'w-20 h-20' : 'w-14 h-14'}`} />
                )}
                <div className="text-lg text-gray-400 mb-2">{equipoLocal.nombre_corto || equipoLocal.nombre}</div>
                <div className="text-7xl font-bold text-theme">{setsLocal}</div>
                {ganoLocal && <div className="mt-2 text-green-500 font-bold">GANADOR 🏆</div>}
              </div>
              <div className="px-8 text-4xl text-gray-600">–</div>
              <div className={`flex-1 text-center ${!ganoLocal ? 'opacity-100' : 'opacity-60'}`}>
                {(equipoVisitante.escudo_url || (equipoVisitante as any).logo_url) && (
                  <img src={equipoVisitante.escudo_url || (equipoVisitante as any).logo_url} alt={equipoVisitante.nombre}
                    className={`mx-auto mb-2 object-contain ${!ganoLocal ? 'w-20 h-20' : 'w-14 h-14'}`} />
                )}
                <div className="text-lg text-gray-400 mb-2">{equipoVisitante.nombre_corto || equipoVisitante.nombre}</div>
                <div className="text-7xl font-bold text-theme">{setsVisitante}</div>
                {!ganoLocal && <div className="mt-2 text-green-500 font-bold">GANADOR 🏆</div>}
              </div>
            </div>

            {/* Puntos por set */}
            {computedStats && computedStats.puntosPorSetLocal.length > 0 && (
              <div className="mt-6 border-t border-gray-700 pt-4">
                <div className="text-xs text-gray-500 text-center mb-2 uppercase">Puntos por set</div>
                <div className="space-y-1">
                  {computedStats.puntosPorSetLocal.map((pts, i) => {
                    const ptsV = computedStats.puntosPorSetVisitante[i] ?? 0;
                    return (
                      <div key={i} className="flex items-center justify-center gap-4 text-sm">
                        <span className={`font-bold w-6 text-right ${pts > ptsV ? 'text-green-400' : 'text-gray-400'}`}>{pts}</span>
                        <span className="text-gray-600 text-xs">Set {i + 1}</span>
                        <span className={`font-bold w-6 ${ptsV > pts ? 'text-green-400' : 'text-gray-400'}`}>{ptsV}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-6 text-center">
              <button
                onClick={() => setMostrarStats(p => !p)}
                className="px-6 py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg font-medium transition-colors"
              >
                {mostrarStats ? 'Ocultar stats' : '📊 Ver Estadísticas'}
              </button>
            </div>

            {mostrarStats && computedStats && (
              <div className="mt-4 border-t border-gray-700 pt-4">
                <StatsEquipos
                  equipoLocal={equipoLocal}
                  equipoVisitante={equipoVisitante}
                  computedStats={computedStats}
                  mostrarAvanzadas={estadisticasAvanzadas}
                />
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 text-center text-gray-500 text-sm pb-4">
          {partido.fecha ? new Date(partido.fecha).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''}
        </div>
      </div>
    );
  }

  // Partido en curso
  const setTexto = `Set ${setActual}`;
  const tiemposSolLocal = computedStats?.tiemposSolicitadosLocal ?? 0;
  const tiemposSolVisitante = computedStats?.tiemposSolicitadosVisitante ?? 0;

  return (
    <div className="min-h-screen bg-[var(--color-fondo)] flex flex-col">
      {/* Header */}
      <header className="bg-[var(--color-header)] p-4 flex items-center justify-between">
        <Link to="/" reloadDocument className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          <span className="hidden sm:inline">Inicio</span>
        </Link>
        <div className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white text-sm font-bold rounded-full">
          <span className="w-2 h-2 bg-white rounded-full animate-pulse"></span>
          EN VIVO
        </div>
        <div className="w-16"></div>
      </header>

      {/* Marcador principal */}
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-4xl">
          {/* Set actual */}
          <div className="text-center mb-4">
            <div className="text-gray-500 text-sm uppercase tracking-wider">🏐 Vóley</div>
            <div className="text-3xl font-bold text-theme">{setTexto}</div>
            <div className="text-gray-400 text-sm mt-1">Sets: {setsLocal} – {setsVisitante}</div>
          </div>

          {/* Marcador del set actual */}
          <div className="flex items-center justify-between">
            {/* Equipo Local */}
            <div className="flex-1 text-center">
              <div className="text-xl md:text-2xl text-gray-400 mb-4">
                {equipoLocal.nombre_corto || equipoLocal.nombre}
              </div>
              <div className="text-8xl md:text-9xl font-bold text-theme leading-none">
                {puntosLocal}
              </div>
              <TiemposSolicitadosIndicator usados={tiemposSolLocal} />
            </div>

            {/* Separador */}
            <div className="px-4 md:px-8 text-4xl md:text-6xl text-gray-600">–</div>

            {/* Equipo Visitante */}
            <div className="flex-1 text-center">
              <div className="text-xl md:text-2xl text-gray-400 mb-4">
                {equipoVisitante.nombre_corto || equipoVisitante.nombre}
              </div>
              <div className="text-8xl md:text-9xl font-bold text-theme leading-none">
                {puntosVisitante}
              </div>
              <TiemposSolicitadosIndicator usados={tiemposSolVisitante} />
            </div>
          </div>

          {/* Puntos por set (historial) */}
          {computedStats && computedStats.puntosPorSetLocal.length > 0 && (
            <div className="mt-6 text-center">
              <div className="text-xs text-gray-500 uppercase mb-1">Sets anteriores</div>
              <div className="flex justify-center gap-4">
                {computedStats.puntosPorSetLocal.map((pts, i) => {
                  const ptsV = computedStats.puntosPorSetVisitante[i] ?? 0;
                  return (
                    <div key={i} className="text-xs text-gray-400">
                      <span className={pts > ptsV ? 'text-green-400 font-bold' : ''}>{pts}</span>
                      <span className="text-gray-600">–</span>
                      <span className={ptsV > pts ? 'text-green-400 font-bold' : ''}>{ptsV}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Botones */}
          <div className="mt-8 flex justify-center gap-3">
            <button
              onClick={cargarEnCancha}
              disabled={loadingEnCancha}
              className="px-5 py-2 bg-green-700 hover:bg-green-600 disabled:bg-gray-600 text-white rounded-lg font-medium transition-colors text-sm"
            >
              {loadingEnCancha ? 'Cargando...' : 'En Cancha'}
            </button>
            <button
              onClick={() => setMostrarStats(p => !p)}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors text-sm"
            >
              {mostrarStats ? 'Ocultar stats' : 'Estadísticas'}
            </button>
          </div>

          {/* Stats inline */}
          {mostrarStats && computedStats && (
            <div className="mt-6">
              <StatsEquipos
                equipoLocal={equipoLocal}
                equipoVisitante={equipoVisitante}
                computedStats={computedStats}
                mostrarAvanzadas={estadisticasAvanzadas}
              />
            </div>
          )}

          {/* Log de últimas acciones */}
          <div className="mt-8 max-w-md mx-auto">
            <LogAccionesVoley
              acciones={accionesLog}
              equipoLocalNombre={equipoLocal.nombre_corto || equipoLocal.nombre}
              equipoVisitanteNombre={equipoVisitante.nombre_corto || equipoVisitante.nombre}
              compact
            />
          </div>
        </div>
      </main>

      {/* Modal En Cancha */}
      {mostrarEnCancha && jugadoresEnCancha && computedStats && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-fondo)] rounded-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-4 border-b border-gray-700">
              <h2 className="text-lg font-bold text-theme">En Cancha</h2>
              <button onClick={() => setMostrarEnCancha(false)} className="text-gray-400 hover:text-white text-2xl">&times;</button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <div className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-2">
                  {equipoLocal?.nombre_corto || equipoLocal?.nombre}
                </div>
                <EnCanchaTableVoley jugadores={jugadoresEnCancha.local} playerStats={computedStats.playerStats} />
              </div>
              <div>
                <div className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-2">
                  {equipoVisitante?.nombre_corto || equipoVisitante?.nombre}
                </div>
                <EnCanchaTableVoley jugadores={jugadoresEnCancha.visitante} playerStats={computedStats.playerStats} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {mostrarToast && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
          <div className="bg-[var(--color-fondo)]/95 rounded-3xl shadow-2xl p-8 border-4 border-[var(--color-primario)] pointer-events-auto">
            <div className="text-center">
              <div className="text-yellow-400 text-2xl font-bold mb-4">{toastAccion}</div>
              <div className="text-gray-400 text-sm font-bold mb-2">MARCADOR</div>
              <div className="flex items-center gap-8 justify-center">
                <div className="text-center">
                  <div className="text-5xl font-bold text-theme mb-1">{puntosLocal}</div>
                  <div className="text-sm text-gray-400">{equipoLocal?.nombre_corto || equipoLocal?.nombre}</div>
                </div>
                <div className="text-4xl font-bold text-gray-500">–</div>
                <div className="text-center">
                  <div className="text-5xl font-bold text-theme mb-1">{puntosVisitante}</div>
                  <div className="text-sm text-gray-400">{equipoVisitante?.nombre_corto || equipoVisitante?.nombre}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="bg-[var(--color-header)]/50 p-4 text-center text-gray-500 text-sm">
        Powered by <span className="text-white font-medium">BuzzerLive 🏐</span>
      </footer>
    </div>
  );
}

// ── Indicador de tiempos solicitados ──
function TiemposSolicitadosIndicator({ usados }: { usados: number }) {
  const maximo = 2;
  return (
    <div className="mt-3">
      <div className="text-xs text-gray-500 uppercase tracking-wider mb-1">Tiempos</div>
      <div className="flex justify-center gap-1">
        {Array.from({ length: maximo }).map((_, i) => (
          <div key={i} className={`w-3 h-3 rounded-sm transition-colors ${i < (maximo - usados) ? 'bg-purple-500' : 'bg-gray-700'}`} />
        ))}
      </div>
    </div>
  );
}

// ── Tabla de jugadores en cancha (volleyball) ──
function EnCanchaTableVoley({ jugadores, playerStats }: {
  jugadores: { jugador_id: string; nombre: string; apellido: string; numero: number }[];
  playerStats: Record<string, import('../utils/computeStats').PlayerComputedStats>;
}) {
  if (jugadores.length === 0) {
    return <div className="text-gray-500 text-sm text-center py-2">Sin datos</div>;
  }
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-gray-500 text-xs uppercase">
          <th className="text-left py-1 font-medium">#</th>
          <th className="text-left py-1 font-medium">Jugador</th>
          <th className="text-center py-1 font-medium">Aces</th>
          <th className="text-center py-1 font-medium">Bloq</th>
        </tr>
      </thead>
      <tbody>
        {jugadores.map(j => {
          const ps = playerStats[j.jugador_id];
          return (
            <tr key={j.jugador_id} className="border-t border-gray-700/50">
              <td className="py-1.5 text-gray-400 font-medium">{j.numero}</td>
              <td className="py-1.5 text-white truncate max-w-[160px]">{j.apellido}</td>
              <td className="py-1.5 text-center text-yellow-400 font-bold">{ps?.aces ?? 0}</td>
              <td className="py-1.5 text-center text-blue-400 font-bold">{ps?.bloqueos ?? 0}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ── Stats por equipo (simplificadas para vista pública) ──
function StatsEquipos({ equipoLocal, equipoVisitante, computedStats, mostrarAvanzadas }: {
  equipoLocal: Equipo;
  equipoVisitante: Equipo;
  computedStats: import('../utils/computeStats').ComputedStats;
  mostrarAvanzadas: boolean;
}) {
  const equipos = [
    { equipo: equipoLocal, esLocal: true },
    { equipo: equipoVisitante, esLocal: false },
  ];

  return (
    <div className="space-y-4">
      {equipos.map(({ equipo }) => {
        const jugadoresStats = Object.entries(computedStats.playerStats)
          .filter(([, ps]) => ps.participo)
          .map(([jugadorId, ps]) => ({ jugadorId, ps }));

        if (jugadoresStats.length === 0) return null;

        return (
          <div key={equipo.id}>
            <div className="text-sm font-bold text-gray-400 uppercase mb-2">
              {equipo.nombre_corto || equipo.nombre}
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-500 uppercase">
                  <th className="text-left py-1">Jugador</th>
                  <th className="text-center py-1">Aces</th>
                  <th className="text-center py-1">Bloq</th>
                  <th className="text-center py-1">E.Saq</th>
                  {mostrarAvanzadas && <th className="text-center py-1">Ataques</th>}
                </tr>
              </thead>
              <tbody>
                {jugadoresStats.map(({ jugadorId, ps }) => (
                  <tr key={jugadorId} className="border-t border-gray-700/30">
                    <td className="py-1 text-gray-300">{jugadorId.slice(0, 8)}</td>
                    <td className="py-1 text-center text-yellow-400">{ps.aces}</td>
                    <td className="py-1 text-center text-blue-400">{ps.bloqueos}</td>
                    <td className="py-1 text-center text-red-400">{ps.errores_saque}</td>
                    {mostrarAvanzadas && <td className="py-1 text-center text-green-400">{ps.ataques}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
