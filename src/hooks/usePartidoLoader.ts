import { useState, useEffect, useRef } from 'react';
import { logger } from '../utils/logger';
import { getPartidoCompleto, suscribirseAPartido } from '../services/partido.service';
import { getTorneo } from '../services/torneo.service';
import { getEntrenadoresByClub } from '../services/club.service';
import { getOfflineQueue } from '../services/offlineQueue';
import { loadPartidoSnapshot, loadJerseyOverrides, applyJerseyOverrides } from '../services/localSnapshot';
import { restDirect } from '../services/supabase';
import type { Partido, Equipo, JugadorEnPartido, Entrenador } from '../types';

/**
 * Get jugador IDs that belong to a category via the junction table.
 * Returns all jugador_ids for the given categoria — the caller intersects
 * with the already-loaded team roster (filtered by equipo_id + activo).
 * Falls back to legacy jugadores.categoria_id if junction table is empty.
 */
async function getJugadorIdsEnCategoria(categoriaId: string, equipoId: string): Promise<Set<string>> {
  const { data: jcRows } = await restDirect<{ jugador_id: string }[]>('jugador_categorias', {
    method: 'GET',
    select: 'jugador_id',
    filters: { categoria_id: categoriaId },
  });

  if (jcRows && jcRows.length > 0) {
    return new Set(jcRows.map(r => r.jugador_id));
  }

  // Fallback: if junction table has no entries yet, use legacy categoria_id
  const { data: legacyRows } = await restDirect<{ id: string }[]>('jugadores', {
    method: 'GET',
    select: 'id',
    filters: { equipo_id: equipoId, categoria_id: categoriaId, activo: true },
  });
  return new Set((legacyRows || []).map(r => r.id));
}

export interface CategoriaPartido {
  max_jugadores_partido?: number | null;
  jugadores_minimos?: number | null;
}

export type Fase = 'cargando' | 'seleccion-oficiales' | 'seleccion-citados' | 'seleccion-titulares' | 'en-juego' | 'sincronizando' | 'finalizado';

/**
 * Handles initial data loading, realtime subscription, and visibility recovery
 * for a partido. Owns all "loaded data" state.
 */
export function usePartidoLoader(id: string | undefined) {
  // Core data
  const [partido, setPartido] = useState<Partido | null>(null);
  const [equipoLocal, setEquipoLocal] = useState<Equipo | null>(null);
  const [equipoVisitante, setEquipoVisitante] = useState<Equipo | null>(null);
  const [jugadoresLocal, setJugadoresLocal] = useState<JugadorEnPartido[]>([]);
  const [jugadoresVisitante, setJugadoresVisitante] = useState<JugadorEnPartido[]>([]);

  // Entrenadores (loaded once)
  const [entrenadoresLocal, setEntrenadoresLocal] = useState<Entrenador[]>([]);
  const [entrenadoresVisitante, setEntrenadoresVisitante] = useState<Entrenador[]>([]);
  const [entrenadoresSeleccionadosLocal, setEntrenadoresSeleccionadosLocal] = useState<Set<string>>(new Set());
  const [entrenadoresSeleccionadosVisitante, setEntrenadoresSeleccionadosVisitante] = useState<Set<string>>(new Set());

  // Citados & titulares (set during load for EN_CURSO recovery)
  const [citadosLocal, setCitadosLocal] = useState<Set<string>>(new Set());
  const [citadosVisitante, setCitadosVisitante] = useState<Set<string>>(new Set());
  const [titularesLocal, setTitularesLocal] = useState<Set<string>>(new Set());
  const [titularesVisitante, setTitularesVisitante] = useState<Set<string>>(new Set());

  // Capitán
  const [capitanLocal, setCapitanLocal] = useState<string | null>(null);
  const [capitanVisitante, setCapitanVisitante] = useState<string | null>(null);

  // UI state derived from loading
  const [fase, setFase] = useState<Fase>('cargando');
  const [error, setError] = useState<string | null>(null);
  const [estadisticasAvanzadas, setEstadisticasAvanzadas] = useState(false);
  const [categoria, setCategoria] = useState<CategoriaPartido | null>(null);

  // Ref para mantener el filtro de categoría entre re-cargas (visibilidad, etc.)
  const categoriaIdRef = useRef<string | null>(null);

  // === Cargar datos del partido ===
  useEffect(() => {
    if (!id) return;

    let isMounted = true;

    async function cargarPartido() {
      try {
        const data = await getPartidoCompleto(id!);
        let maxCitadosFallback = 12; // se actualiza al cargar la categoria

        // Si hay acciones offline pendientes para este partido, restaurar el snapshot local
        // para no perder el estado que el usuario acumuló offline
        const hasPendingOffline = getOfflineQueue().some(a => a.partidoId === id);
        if (hasPendingOffline) {
          const snapshot = loadPartidoSnapshot(id!);
          if (snapshot) {
            logger.debug('📦 [PartidoLoader] Restaurando snapshot local - hay acciones offline pendientes');
            data.partido = snapshot.partido;
            data.jugadoresLocal = snapshot.jugadoresLocal;
            data.jugadoresVisitante = snapshot.jugadoresVisitante;
          }
        }

        if (isMounted) {
          setPartido(data.partido);
          setEquipoLocal(data.equipoLocal);
          setEquipoVisitante(data.equipoVisitante);

          // Cargar entrenadores
          if (data.partido.equipo_local_id) {
            try {
              const entrenadoresL = await getEntrenadoresByClub(data.partido.equipo_local_id);
              if (isMounted) setEntrenadoresLocal(entrenadoresL);
            } catch (error) {
              logger.error('❌ Error cargando entrenadores locales:', error);
              if (isMounted) setEntrenadoresLocal([]);
            }
          }

          if (data.partido.equipo_visitante_id) {
            try {
              const entrenadoresV = await getEntrenadoresByClub(data.partido.equipo_visitante_id);
              if (isMounted) setEntrenadoresVisitante(entrenadoresV);
            } catch (error) {
              logger.error('❌ Error cargando entrenadores visitantes:', error);
              if (isMounted) setEntrenadoresVisitante([]);
            }
          }

          // Cargar config del torneo para estadísticas avanzadas y filtro por categoría
          if (data.partido.torneo_id) {
            try {
              const torneo = await getTorneo(data.partido.torneo_id);
              if (isMounted && torneo) {
                if (torneo.config?.estadisticas_avanzadas) {
                  setEstadisticasAvanzadas(true);
                  // Propagar al partido para que todos los hooks y componentes lo lean
                  data.partido = { ...data.partido, tipo_planilla: 'avanzada' };
                }
                // Propagar config del torneo al partido para que los hooks lo usen
                if (torneo.config) {
                  data.partido = { ...data.partido, config_torneo: torneo.config };
                }
                // Filtrar jugadores por categoría del torneo (filtrar data in-place
                // ANTES de setear estado, para que citados también quede filtrado)
                if (torneo.categoria_id) {
                  const catId = torneo.categoria_id;
                  categoriaIdRef.current = catId;
                  // Filter by junction table so players in multiple categories appear in all of them
                  const localIds = data.partido.equipo_local_id ? await getJugadorIdsEnCategoria(catId, data.partido.equipo_local_id) : new Set<string>();
                  const visitanteIds = data.partido.equipo_visitante_id ? await getJugadorIdsEnCategoria(catId, data.partido.equipo_visitante_id) : new Set<string>();
                  data.jugadoresLocal = data.jugadoresLocal.filter(j => localIds.has(j.id));
                  data.jugadoresVisitante = data.jugadoresVisitante.filter(j => visitanteIds.has(j.id));
                  // Load categoria limits for match player selection
                  try {
                    const catRes = await restDirect<{ max_jugadores_partido: number | null; jugadores_minimos: number | null }>('categorias', {
                      method: 'GET',
                      filters: { id: catId },
                      select: 'max_jugadores_partido,jugadores_minimos',
                      single: true,
                    });
                    if (catRes.data) {
                      const maxPartido = catRes.data.max_jugadores_partido ?? 12;
                      maxCitadosFallback = maxPartido;
                      if (isMounted) setCategoria({ max_jugadores_partido: catRes.data.max_jugadores_partido, jugadores_minimos: catRes.data.jugadores_minimos });
                    }
                  } catch {
                    // Non-critical: limits will default to 12
                  }
                }
              }
            } catch (error) {
              logger.error('❌ Error cargando config de torneo:', error);
            }
          }

          // Re-setear partido si se actualizó tipo_planilla o config_torneo al cargar torneo
          // (el primer setPartido es en línea ~106 con datos básicos, antes de cargar torneo)
          if (isMounted) setPartido(data.partido);

          // Aplicar overrides de número de camiseta (editados antes/durante el partido)
          const jerseyOverrides = loadJerseyOverrides(id!);
          data.jugadoresLocal = applyJerseyOverrides(data.jugadoresLocal, jerseyOverrides);
          data.jugadoresVisitante = applyJerseyOverrides(data.jugadoresVisitante, jerseyOverrides);

          // Setear jugadores DESPUÉS de filtrar por categoría y aplicar overrides
          setJugadoresLocal(data.jugadoresLocal);
          setJugadoresVisitante(data.jugadoresVisitante);

          // Lógica de Estado
          if (data.partido.estado === 'PROGRAMADO') {
            // No auto-seleccionar jugadores — el planillero siempre elige manualmente.
            // Esto evita incluir jugadores suspendidos.
            // Si ya tiene oficiales asignados, ir directo a citados
            if (data.partido.planillero_oficial_id && data.partido.juez_1_id) {
              setFase('seleccion-citados');
            } else {
              setFase('seleccion-oficiales');
            }
          } else if (data.partido.estado === 'EN_CURSO') {
            // Recuperar citados desde participaciones
            const citadosLocalIds = data.jugadoresLocal.filter(j => j.participo).map(j => j.id);
            const citadosVisitanteIds = data.jugadoresVisitante.filter(j => j.participo).map(j => j.id);

            if (citadosLocalIds.length > 0) {
              setCitadosLocal(new Set(citadosLocalIds));
            } else {
              setCitadosLocal(new Set(data.jugadoresLocal.slice(0, maxCitadosFallback).map(j => j.id)));
            }
            if (citadosVisitanteIds.length > 0) {
              setCitadosVisitante(new Set(citadosVisitanteIds));
            } else {
              setCitadosVisitante(new Set(data.jugadoresVisitante.slice(0, maxCitadosFallback).map(j => j.id)));
            }

            // Función auxiliar para recuperar titulares
            const obtenerTitulares = (jugadores: JugadorEnPartido[]) => {
              const participaron = jugadores.filter(j => j.participo);
              if (participaron.length >= 6) return new Set(participaron.slice(0, 6).map(j => j.id));
              const ids = new Set(participaron.map(j => j.id));
              for (const j of jugadores) {
                if (ids.size >= 6) break;
                ids.add(j.id);
              }
              return ids;
            };

            setTitularesLocal(obtenerTitulares(data.jugadoresLocal));
            setTitularesVisitante(obtenerTitulares(data.jugadoresVisitante));
            setFase('en-juego');

            // Restaurar entrenadores seleccionados (primero de localStorage, fallback a DB)
            try {
              const storedLocal = localStorage.getItem(`entrenadores_${id}_local`);
              const storedVisitante = localStorage.getItem(`entrenadores_${id}_visitante`);
              if (storedLocal) {
                setEntrenadoresSeleccionadosLocal(new Set(JSON.parse(storedLocal)));
              } else if (data.partido.entrenador_local_id) {
                setEntrenadoresSeleccionadosLocal(new Set([data.partido.entrenador_local_id]));
              }
              if (storedVisitante) {
                setEntrenadoresSeleccionadosVisitante(new Set(JSON.parse(storedVisitante)));
              } else if (data.partido.entrenador_visitante_id) {
                setEntrenadoresSeleccionadosVisitante(new Set([data.partido.entrenador_visitante_id]));
              }
            } catch {
              // Fallback to DB single coach
              if (data.partido.entrenador_local_id) {
                setEntrenadoresSeleccionadosLocal(new Set([data.partido.entrenador_local_id]));
              }
              if (data.partido.entrenador_visitante_id) {
                setEntrenadoresSeleccionadosVisitante(new Set([data.partido.entrenador_visitante_id]));
              }
            }
          } else {
            // FINALIZADO: populate citados from participaciones so stats are visible
            const citadosLocalIds = data.jugadoresLocal.filter(j => j.participo).map(j => j.id);
            const citadosVisitanteIds = data.jugadoresVisitante.filter(j => j.participo).map(j => j.id);
            if (citadosLocalIds.length > 0) setCitadosLocal(new Set(citadosLocalIds));
            if (citadosVisitanteIds.length > 0) setCitadosVisitante(new Set(citadosVisitanteIds));
            setFase('finalizado');
          }
        }
      } catch (err) {
        if (isMounted) setError(err instanceof Error ? err.message : 'Error al cargar partido');
      }
    }

    cargarPartido();

    return () => { isMounted = false; };
  }, [id]);

  // === Suscribirse a cambios en tiempo real ===
  useEffect(() => {
    if (!id) return;

    const unsubscribe = suscribirseAPartido(id!, (cambios) => {
      // No pisar el estado local mientras haya acciones offline pendientes
      if (getOfflineQueue().some(a => a.partidoId === id)) {
        logger.debug('⏭ [Realtime] Ignorando actualización del servidor - hay acciones offline pendientes');
        return;
      }
      // Excluir campos manejados localmente (el cliente es la fuente de verdad durante el juego).
      // El RPC registrar_accion no actualiza estos campos, por lo que el servidor envía
      // valores desactualizados que sobreescriben los valores locales correctos.
      const {
        faltas_equipo_local: _f1,
        faltas_equipo_visitante: _f2,
        tiempos_muertos_local: _t1,
        tiempos_muertos_visitante: _t2,
        ...serverFields
      } = cambios as any;
      setPartido(prev => prev ? { ...prev, ...serverFields } : null);
    });

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [id]);

  // === Sistema de recuperación cuando la app vuelve de segundo plano ===
  useEffect(() => {
    if (!id) return;

    let isMounted = true;
    let hiddenTime: number | null = null;
    let isRefreshing = false;

    const actualizarDatosPartido = async () => {
      if (!isMounted || isRefreshing) return;

      // No pisar el estado local mientras haya acciones offline pendientes
      if (getOfflineQueue().some(a => a.partidoId === id)) {
        logger.debug('⏭ [Visibility] Omitiendo recarga del servidor - hay acciones offline pendientes');
        return;
      }

      isRefreshing = true;

      try {
        logger.debug('🔄 [PartidoLive] Actualizando datos después de volver visible...');
        const data = await getPartidoCompleto(id);
        if (isMounted) {
          setPartido(data.partido);
          setEquipoLocal(data.equipoLocal);
          setEquipoVisitante(data.equipoVisitante);
          // Re-aplicar filtro de categoría si existe (using junction table)
          if (categoriaIdRef.current) {
            const catId = categoriaIdRef.current;
            const localEquipoId = data.equipoLocal?.id;
            const visitanteEquipoId = data.equipoVisitante?.id;
            const [localIds, visitanteIds] = await Promise.all([
              localEquipoId ? getJugadorIdsEnCategoria(catId, localEquipoId) : Promise.resolve(new Set<string>()),
              visitanteEquipoId ? getJugadorIdsEnCategoria(catId, visitanteEquipoId) : Promise.resolve(new Set<string>()),
            ]);
            data.jugadoresLocal = data.jugadoresLocal.filter(j => localIds.has(j.id));
            data.jugadoresVisitante = data.jugadoresVisitante.filter(j => visitanteIds.has(j.id));
          }
          // Re-aplicar overrides de número de camiseta editados para este partido
          const jerseyOverrides = loadJerseyOverrides(id);
          data.jugadoresLocal = applyJerseyOverrides(data.jugadoresLocal, jerseyOverrides);
          data.jugadoresVisitante = applyJerseyOverrides(data.jugadoresVisitante, jerseyOverrides);
          setJugadoresLocal(data.jugadoresLocal);
          setJugadoresVisitante(data.jugadoresVisitante);
          logger.debug('✅ [PartidoLive] Datos actualizados correctamente');
        }
      } catch (err) {
        logger.warn('⚠️ [PartidoLive] Error actualizando datos:', err);
      } finally {
        setTimeout(() => { isRefreshing = false; }, 2000);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenTime = Date.now();
        logger.debug('⚽ [PartidoLive] Minimizada');
      } else if (document.visibilityState === 'visible') {
        logger.debug('⚽ [PartidoLive] Vuelve a ser visible');

        if (hiddenTime && Date.now() - hiddenTime > 3000) {
          const secondsHidden = Math.floor((Date.now() - hiddenTime) / 1000);
          logger.debug(`🔄 [PartidoLive] Estuvo minimizada ${secondsHidden}s - Actualizando datos...`);
          actualizarDatosPartido();
        }

        hiddenTime = null;
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [id]);

  return {
    // Core data
    partido, setPartido,
    equipoLocal, equipoVisitante,
    jugadoresLocal, setJugadoresLocal,
    jugadoresVisitante, setJugadoresVisitante,
    // Entrenadores
    entrenadoresLocal, entrenadoresVisitante,
    entrenadoresSeleccionadosLocal, setEntrenadoresSeleccionadosLocal,
    entrenadoresSeleccionadosVisitante, setEntrenadoresSeleccionadosVisitante,
    // Citados & titulares
    citadosLocal, setCitadosLocal,
    citadosVisitante, setCitadosVisitante,
    titularesLocal, setTitularesLocal,
    titularesVisitante, setTitularesVisitante,
    // Capitán
    capitanLocal, setCapitanLocal,
    capitanVisitante, setCapitanVisitante,
    // UI
    fase, setFase,
    error, setError,
    estadisticasAvanzadas,
    // Categoría del torneo (para límites de planilla)
    categoria,
  };
}
