import { logger } from '../utils/logger';
import { restDirect } from './supabase';
import { getTorneo, getTorneoEquipos, tieneFixture, updateTorneo, formatDateLocal, parseDateLocal, getNextDayOfWeek } from './torneo.crud.service';
import { getEquiposSegunPosicionLiga } from './torneo.standings.service';

// Opciones específicas para Copa
export interface FixtureCopaOptions {
  modoCruce: 'sorteo' | 'manual' | 'desde_liga'; // sorteo aleatorio, manual, o desde posiciones de liga
  equiposOrdenados?: string[]; // IDs ordenados del 1° al último (solo si modo=manual)
  ligaOrigenId?: string; // ID del torneo Liga del cual tomar posiciones (solo si modo=desde_liga)
  cantidadClasificados?: number; // Cuántos equipos tomar de la liga (ej: top 8). Solo si modo=desde_liga
  diaSemana: number | null;
  horaInicio?: string;
  // Series
  formatoSerie?: 'eliminacion_simple' | 'series'; // default: eliminacion_simple
  partidosPorSerie?: 1 | 3 | 5 | 7; // Al mejor de X (default: 1)
  // Per-round series configuration (overrides partidosPorSerie per round)
  partidosPorRonda?: Record<string, 1 | 3 | 5 | 7>; // key = round name ("Final", "Semifinal", etc.)
}

// Interface para estado de una serie
export interface EstadoSerie {
  serieId: string;
  equipo1Id: string;
  equipo2Id: string;
  equipo1Nombre: string;
  equipo2Nombre: string;
  victorias1: number;
  victorias2: number;
  partidosJugados: number;
  totalPartidos: number;
  victoriasPara: number; // Victorias necesarias para ganar
  ganadorId: string | null;
  serieDecidida: boolean;
  partidosPendientes: string[]; // IDs de partidos aún no jugados
}

// Calcular la siguiente potencia de 2 (para brackets)
function siguientePotenciaDe2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

// Obtener nombre de la ronda según cantidad de equipos restantes
function getNombreRonda(equiposEnRonda: number): string {
  switch (equiposEnRonda) {
    case 2: return 'Final';
    case 4: return 'Semifinal';
    case 8: return 'Cuartos de Final';
    case 16: return 'Octavos de Final';
    case 32: return 'Dieciseisavos';
    default: return `Ronda de ${equiposEnRonda}`;
  }
}

// Generar un UUID v4 simple para serie_id
function generarSerieId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// Calcular victorias necesarias para ganar una serie
function victoriasNecesarias(partidosPorSerie: number): number {
  return Math.ceil(partidosPorSerie / 2);
}

// Traducir errores técnicos de Supabase/PostgREST a mensajes claros para el usuario
export function humanizarErrorPartidos(msg: string): string {
  if (!msg) return 'Error al crear los partidos. Intente nuevamente.';
  if (msg.includes('All object keys must match') || msg.includes('object keys'))
    return 'Error al crear los partidos: los datos de los partidos tienen un formato inconsistente. Intente nuevamente o contacte al soporte.';
  if (msg.includes('violates not-null constraint') || msg.includes('NOT NULL'))
    return 'Error al crear los partidos: faltan datos obligatorios (equipo local o visitante). Verifique que todos los equipos estén asignados.';
  if (msg.includes('violates foreign key') || msg.includes('foreign key'))
    return 'Error al crear los partidos: uno o más equipos no existen o fueron eliminados. Actualice la lista de equipos e intente nuevamente.';
  if (msg.includes('violates unique constraint') || msg.includes('duplicate key') || msg.includes('23505'))
    return 'Error al crear los partidos: ya existen partidos duplicados. Elimine el fixture anterior antes de generar uno nuevo.';
  if (msg.includes('value too long') || msg.includes('character varying'))
    return 'Error al crear los partidos: la dirección o URL del mapa de un club es demasiado larga. Acorte la dirección del club desde la configuración e intente nuevamente.';
  if (msg.includes('schema cache') || msg.includes('column'))
    return 'Error al crear los partidos: la base de datos necesita una actualización. Contacte al administrador del sistema.';
  if (msg.includes('JWT') || msg.includes('token') || msg.includes('401'))
    return 'Error de autenticación. Su sesión puede haber expirado. Vuelva a iniciar sesión e intente nuevamente.';
  if (msg.includes('permission') || msg.includes('403') || msg.includes('RLS'))
    return 'No tiene permisos para crear partidos en este torneo.';
  // If it's already a user-friendly message (starts with common Spanish words), keep it
  if (/^(Se necesitan|No se|La liga|Ningún|Debe|Torneo|Error al)/.test(msg)) return msg;
  return `Error al crear los partidos: ${msg}`;
}

// Fetch club address for each equipo (for auto-filling lugar on fixture generation)
// Returns a Map<equipoId, { lugar, maps_url }>
export async function getEquipoDireccionMap(equipoIds: string[]): Promise<Map<string, { lugar: string | null; maps_url: string | null }>> {
  const result = new Map<string, { lugar: string | null; maps_url: string | null }>();
  if (equipoIds.length === 0) return result;

  // Fetch equipos with their club reference and maps_url
  const { data: equiposData } = await restDirect<{ id: string; club: string | null; maps_url: string | null }[]>('equipos', {
    method: 'GET',
    select: 'id,club,maps_url',
    rawFilters: [`id=in.(${equipoIds.join(',')})`],
  });

  if (!equiposData) return result;

  // Collect club IDs to fetch their addresses
  const clubIds = equiposData
    .map(e => e.club)
    .filter((c): c is string => !!c);

  let clubMap = new Map<string, { direccion: string | null; maps_url: string | null }>();
  if (clubIds.length > 0) {
    const { data: clubesData } = await restDirect<{ id: string; direccion: string | null; maps_url: string | null }[]>('clubes', {
      method: 'GET',
      select: 'id,direccion,maps_url',
      rawFilters: [`id=in.(${clubIds.join(',')})`],
    });
    if (clubesData) {
      for (const club of clubesData) {
        clubMap.set(club.id, { direccion: club.direccion, maps_url: club.maps_url });
      }
    }
  }

  // Build the result map: equipo → address
  // lugar: prefer club.direccion, fallback to club.maps_url or equipo.maps_url
  // maps_url: prefer club.maps_url, fallback to equipo.maps_url, or generate from direccion
  for (const equipo of equiposData) {
    const club = equipo.club ? clubMap.get(equipo.club) : null;
    const lugar = club?.direccion || club?.maps_url || equipo.maps_url || null;
    const maps_url = club?.maps_url || equipo.maps_url || (club?.direccion ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(club.direccion)}` : null);
    result.set(equipo.id, { lugar, maps_url });
  }

  return result;
}

// Generar fixture de Copa (eliminación directa)
// Cruces: serpentina (1° vs último, 2° vs penúltimo, etc.)
// Posiciones vacías = "Clasificación Directa" (BYE ya finalizado)
export async function generarFixtureCopa(
  torneoId: string,
  options: FixtureCopaOptions
): Promise<{ partidos: number; error: string | null }> {
  const torneo = await getTorneo(torneoId);
  if (!torneo) {
    return { partidos: 0, error: 'Torneo no encontrado' };
  }

  // Check if copa fixture already exists
  const fixtureExistente = await tieneFixture(torneoId);
  if (fixtureExistente.tiene) {
    return { partidos: 0, error: 'FIXTURE_EXISTS' };
  }

  let equiposDB = await getTorneoEquipos(torneoId);

  // Determinar orden de equipos según modo
  let equiposOrdenados: string[];

  if (options.modoCruce === 'sorteo') {
    if (equiposDB.length < 2) {
      return { partidos: 0, error: 'Se necesitan al menos 2 equipos' };
    }
    // Sorteo aleatorio (Fisher-Yates shuffle)
    equiposOrdenados = equiposDB.map(e => e.equipo_id);
    for (let i = equiposOrdenados.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [equiposOrdenados[i], equiposOrdenados[j]] = [equiposOrdenados[j], equiposOrdenados[i]];
    }
  } else if (options.modoCruce === 'desde_liga') {
    // Desde posiciones de liga - usar standings de otro torneo
    const ligaOrigenId = options.ligaOrigenId;
    if (!ligaOrigenId) {
      return { partidos: 0, error: 'Debe seleccionar un torneo de liga de origen' };
    }
    const { equipoIds: ligaEquipoIds } = await getEquiposSegunPosicionLiga(ligaOrigenId);
    if (ligaEquipoIds.length === 0) {
      return { partidos: 0, error: 'La liga seleccionada no tiene tabla de posiciones' };
    }
    // Apply cantidadClasificados filter if specified
    const clasificados = options.cantidadClasificados && options.cantidadClasificados > 0
      ? ligaEquipoIds.slice(0, options.cantidadClasificados)
      : ligaEquipoIds;
    equiposOrdenados = clasificados;
    if (equiposOrdenados.length < 2) {
      return { partidos: 0, error: `Se necesitan al menos 2 equipos clasificados (hay ${equiposOrdenados.length})` };
    }

    // Auto-add classified teams to the copa tournament if not already present
    const existingIds = new Set(equiposDB.map(e => e.equipo_id));
    const newTeamIds = equiposOrdenados.filter(id => !existingIds.has(id));
    if (newTeamIds.length > 0) {
      await restDirect('torneo_equipos', {
        method: 'POST',
        body: newTeamIds.map(equipo_id => ({ torneo_id: torneoId, equipo_id, grupo: null })),
      });
      equiposDB = await getTorneoEquipos(torneoId);
    }

    // Store liga_origen_id on the torneo for cross-tournament stats
    await restDirect('torneos', {
      method: 'PATCH',
      filters: { id: torneoId },
      body: { liga_origen_id: ligaOrigenId },
    });
  } else {
    // Manual - usar el orden proporcionado
    if (equiposDB.length < 2) {
      return { partidos: 0, error: 'Se necesitan al menos 2 equipos' };
    }
    if (!options.equiposOrdenados || options.equiposOrdenados.length !== equiposDB.length) {
      return { partidos: 0, error: 'Debe proporcionar todos los equipos ordenados en modo manual' };
    }
    equiposOrdenados = options.equiposOrdenados;
  }

  // Fetch club addresses for auto-filling lugar
  const equipoDireccion = await getEquipoDireccionMap(equiposOrdenados);

  const n = equiposOrdenados.length;
  const bracketSize = siguientePotenciaDe2(n);

  const fechaBase = torneo.fecha_inicio ? parseDateLocal(torneo.fecha_inicio) : new Date();
  const horaInicio = options.horaInicio || '20:00';

  let fechaJornada: Date;
  if (options.diaSemana !== null) {
    fechaJornada = getNextDayOfWeek(fechaBase, options.diaSemana);
  } else {
    fechaJornada = new Date(fechaBase);
  }

  // Configuración de series
  const esSerie = options.formatoSerie === 'series';
  const defaultPartidosPorSerie = esSerie ? (options.partidosPorSerie || 3) : 1;

  const partidos: Record<string, any>[] = [];

  // Track BYE advances: team should be placed directly in next round
  const byeAdvances: { teamId: string; sourceSlot: number }[] = [];

  // Track how many partidos per slot in each round (for BYE advancement indexing)
  const roundStartIdx: number[] = [];  // index into partidos[] where each round starts
  const roundPartidosPerSlot: number[] = []; // partidos per slot (series count)

  // Calcular cuántas rondas hay
  const numRondas = Math.log2(bracketSize);

  // Generar partidos por ronda
  let equiposRondaActual = bracketSize;
  let jornada = 1;
  let partidoNumero = 1;

  for (let ronda = 0; ronda < numRondas; ronda++) {
    const nombreRonda = getNombreRonda(equiposRondaActual);
    const partidosEnRonda = equiposRondaActual / 2;

    // Per-round series config: use specific config for this round if available
    const partidosPorSerieRonda = esSerie
      ? (options.partidosPorRonda?.[nombreRonda] || defaultPartidosPorSerie)
      : 1;

    roundStartIdx.push(partidos.length);
    roundPartidosPerSlot.push(partidosPorSerieRonda);

    for (let i = 0; i < partidosEnRonda; i++) {
      // En la primera ronda, aplicar BYEs
      if (ronda === 0) {
        // Serpentina: posición i se enfrenta a posición (bracketSize - 1 - i)
        const posLocal = i;
        const posVisitante = bracketSize - 1 - i;

        const localId = posLocal < n ? equiposOrdenados[posLocal] : null;
        const visitanteId = posVisitante < n ? equiposOrdenados[posVisitante] : null;

        // Si ambos son null (no debería pasar)
        if (!localId && !visitanteId) {
          continue;
        }

        // BYE: crear partido FINALIZADO con "Clasificación Directa"
        // El equipo real gana y avanza automáticamente
        if (!localId || !visitanteId) {
          const survivingTeamId = localId || visitanteId;
          if (survivingTeamId) {
            byeAdvances.push({ teamId: survivingTeamId, sourceSlot: i });
          }
          // Crear el partido BYE como FINALIZADO para que aparezca en el bracket
          partidos.push({
            torneo_id: torneoId,
            organizacion_id: torneo.organizacion_id,
            equipo_local_id: localId,
            equipo_visitante_id: visitanteId,
            fecha: formatDateLocal(fechaJornada),
            hora: horaInicio,
            jornada,
            fase: nombreRonda,
            estado: 'FINALIZADO',
            set_actual: 0,
            sets_local: localId ? 1 : 0,
            sets_visitante: visitanteId ? 1 : 0,
            fase_copa: nombreRonda,
            numero_partido_copa: partidoNumero,
            serie_id: null,
            numero_partido_serie: null,
            lugar: null,
            maps_url: null,
            observaciones: 'Clasificación Directa',
          });
          partidoNumero++;
          continue;
        }

        // Partido(s) real(es) - puede ser serie o partido único
        const serieId = esSerie ? generarSerieId() : undefined;

        for (let numPartido = 1; numPartido <= partidosPorSerieRonda; numPartido++) {
          const fechaPartido = new Date(fechaJornada);
          if (numPartido > 1) {
            fechaPartido.setDate(fechaPartido.getDate() + (numPartido - 1) * 2);
          }

          // Alternar local/visitante: L-V-L-V-L-V-L (pares invierten)
          const alternarLocal = esSerie && numPartido % 2 === 0;
          const equipoLocalPartido = alternarLocal ? visitanteId : localId;
          const equipoVisitantePartido = alternarLocal ? localId : visitanteId;

          const localDir = equipoLocalPartido ? equipoDireccion.get(equipoLocalPartido) : undefined;
          partidos.push({
            torneo_id: torneoId,
            organizacion_id: torneo.organizacion_id,
            equipo_local_id: equipoLocalPartido,
            equipo_visitante_id: equipoVisitantePartido,
            fecha: formatDateLocal(fechaPartido),
            hora: horaInicio,
            jornada,
            fase: nombreRonda,
            estado: 'PROGRAMADO',
            set_actual: 0,
            sets_local: 0,
            sets_visitante: 0,
            fase_copa: nombreRonda,
            numero_partido_copa: partidoNumero,
            serie_id: serieId || null,
            numero_partido_serie: esSerie ? numPartido : null,
            lugar: localDir?.lugar || null,
            maps_url: localDir?.maps_url || null,
            observaciones: null,
          });
          partidoNumero++;
        }
      } else {
        // Rondas posteriores: los ganadores se determinan después
        // Creamos partidos con equipos null que se llenarán cuando se conozcan los ganadores
        const serieId = esSerie ? generarSerieId() : undefined;

        for (let numPartido = 1; numPartido <= partidosPorSerieRonda; numPartido++) {
          const fechaPartido = new Date(fechaJornada);
          if (numPartido > 1) {
            fechaPartido.setDate(fechaPartido.getDate() + (numPartido - 1) * 2);
          }

          partidos.push({
            torneo_id: torneoId,
            organizacion_id: torneo.organizacion_id,
            equipo_local_id: null,
            equipo_visitante_id: null,
            fecha: formatDateLocal(fechaPartido),
            hora: horaInicio,
            jornada,
            fase: nombreRonda,
            estado: 'PROGRAMADO',
            set_actual: 0,
            sets_local: 0,
            sets_visitante: 0,
            fase_copa: nombreRonda,
            numero_partido_copa: partidoNumero,
            serie_id: serieId || null,
            numero_partido_serie: esSerie ? numPartido : null,
            lugar: null,
            maps_url: null,
            observaciones: null,
          });
          partidoNumero++;
        }
      }
    }

    // Avanzar fecha para siguiente ronda
    fechaJornada = new Date(fechaJornada);
    fechaJornada.setDate(fechaJornada.getDate() + 7);
    jornada++;
    equiposRondaActual = equiposRondaActual / 2;
  }

  if (partidos.length === 0) {
    return { partidos: 0, error: 'No se generaron partidos' };
  }

  // Process BYE advances: place surviving teams into next round slots
  if (byeAdvances.length > 0 && roundStartIdx.length > 1) {
    for (const bye of byeAdvances) {
      const targetSlot = Math.floor(bye.sourceSlot / 2);
      // BYE teams always advance as LOCAL (better seed = home advantage)
      const campo = 'equipo_local_id';

      // Find all partidos in round 1 at targetSlot
      const round1Start = roundStartIdx[1];
      const pps = roundPartidosPerSlot[1];
      const startIdx = round1Start + targetSlot * pps;
      const endIdx = startIdx + pps;

      for (let j = startIdx; j < endIdx && j < partidos.length; j++) {
        partidos[j][campo] = bye.teamId;
        // Set lugar from the advancing team's address (BYE = local)
        const dir = equipoDireccion.get(bye.teamId);
        if (dir) {
          partidos[j].lugar = dir.lugar || null;
          partidos[j].maps_url = dir.maps_url || null;
        }
      }
    }
  }

  // Try inserting with all copa fields first
  const { error } = await restDirect('partidos', {
    method: 'POST',
    body: partidos
  });

  if (error) {
    // If it failed because of copa-specific columns not existing in the DB,
    // retry without those columns (migration not yet applied)
    const errorMsg = error.message || error.details || '';
    const isSchemaError = errorMsg.includes('schema cache') || errorMsg.includes('fase_copa')
      || errorMsg.includes('serie_id') || errorMsg.includes('numero_partido_copa')
      || errorMsg.includes('numero_partido_serie');

    if (isSchemaError) {
      logger.warn('Copa columns not found in DB - retrying without copa-specific fields. Run migration 20260216_copa_bracket_support.sql');
      // Strip copa-specific columns and retry
      const partidosSinCopa = partidos.map(p => {
        const { fase_copa, numero_partido_copa, serie_id, numero_partido_serie, ...rest } = p;
        return rest;
      });

      const { error: error2 } = await restDirect('partidos', {
        method: 'POST',
        body: partidosSinCopa,
      });

      if (error2) {
        // If it still fails (likely NOT NULL constraint on equipo_local_id/equipo_visitante_id),
        // only insert first-round matches (where teams are known)
        const errorMsg2 = error2.message || error2.details || '';
        const isNullConstraint = errorMsg2.includes('null') || errorMsg2.includes('NOT NULL')
          || errorMsg2.includes('violates') || errorMsg2.includes('400');

        if (isNullConstraint) {
          logger.warn('NOT NULL constraint on team IDs - inserting only first-round matches. Run migration 20260216_copa_bracket_support.sql');
          const primeraRonda = partidosSinCopa.filter(p => p.equipo_local_id && p.equipo_visitante_id);

          if (primeraRonda.length === 0) {
            return { partidos: 0, error: 'No se pudieron generar los partidos de la copa. La base de datos necesita una actualización. Contacte al administrador del sistema.' };
          }

          const { error: error3 } = await restDirect('partidos', {
            method: 'POST',
            body: primeraRonda,
          });

          if (error3) {
            logger.error('Error al insertar partidos copa (solo primera ronda):', error3);
            return { partidos: 0, error: humanizarErrorPartidos(error3.message || error3.details || '') };
          }

          await updateTorneo(torneoId, { estado: 'PROGRAMADO' });
          return { partidos: primeraRonda.length, error: null };
        }

        logger.error('Error al insertar partidos copa (sin campos copa):', error2);
        return { partidos: 0, error: humanizarErrorPartidos(error2.message || error2.details || '') };
      }

      await updateTorneo(torneoId, { estado: 'PROGRAMADO' });
      return { partidos: partidosSinCopa.length, error: null };
    }

    logger.error('Error al insertar partidos copa:', error);
    return { partidos: 0, error: humanizarErrorPartidos(error.message || error.details || '') };
  }

  // Actualizar estado del torneo
  await updateTorneo(torneoId, { estado: 'PROGRAMADO' });

  return { partidos: partidos.length, error: null };
}

// ============================================
// SERIES - Tracking y auto-cancelación
// ============================================

// Obtener estado de una serie por su ID
export async function getEstadoSerie(serieId: string): Promise<EstadoSerie | null> {
  const { data: partidos, error } = await restDirect<any[]>('partidos', {
    method: 'GET',
    select: '*, equipo_local:equipos!equipo_local_id(id, nombre, nombre_corto), equipo_visitante:equipos!equipo_visitante_id(id, nombre, nombre_corto)',
    filters: { serie_id: serieId },
    order: { column: 'numero_partido_serie', ascending: true },
  });

  if (error || !partidos || partidos.length === 0) {
    return null;
  }

  // Encontrar los dos equipos de la serie
  const primerPartido = partidos.find(p => p.equipo_local_id && p.equipo_visitante_id);
  if (!primerPartido) return null;

  const equipo1Id = primerPartido.equipo_local_id;
  const equipo2Id = primerPartido.equipo_visitante_id;
  const equipo1Nombre = primerPartido.equipo_local?.nombre_corto || primerPartido.equipo_local?.nombre || 'Equipo 1';
  const equipo2Nombre = primerPartido.equipo_visitante?.nombre_corto || primerPartido.equipo_visitante?.nombre || 'Equipo 2';

  // Contar victorias
  let victorias1 = 0;
  let victorias2 = 0;
  let partidosJugados = 0;
  const partidosPendientes: string[] = [];

  for (const p of partidos) {
    if (p.estado === 'FINALIZADO') {
      partidosJugados++;
      // Determinar ganador del partido
      if (p.sets_local > p.sets_visitante) {
        // Ganó el local
        if (p.equipo_local_id === equipo1Id) victorias1++;
        else victorias2++;
      } else if (p.sets_visitante > p.sets_local) {
        // Ganó el visitante
        if (p.equipo_visitante_id === equipo1Id) victorias1++;
        else victorias2++;
      }
      // Empate no cuenta como victoria
    } else if (p.estado === 'PROGRAMADO' || p.estado === 'EN_CURSO') {
      partidosPendientes.push(p.id);
    }
  }

  const totalPartidos = partidos.length;
  const victoriasPara = victoriasNecesarias(totalPartidos);
  const ganadorId = victorias1 >= victoriasPara ? equipo1Id : (victorias2 >= victoriasPara ? equipo2Id : null);
  const serieDecidida = ganadorId !== null;

  return {
    serieId,
    equipo1Id,
    equipo2Id,
    equipo1Nombre,
    equipo2Nombre,
    victorias1,
    victorias2,
    partidosJugados,
    totalPartidos,
    victoriasPara,
    ganadorId,
    serieDecidida,
    partidosPendientes,
  };
}

// Verificar y cancelar partidos pendientes si la serie está decidida
export async function verificarYCancelarSerie(serieId: string): Promise<{ cancelados: number; error: string | null }> {
  const estado = await getEstadoSerie(serieId);

  if (!estado) {
    return { cancelados: 0, error: 'Serie no encontrada' };
  }

  if (!estado.serieDecidida) {
    return { cancelados: 0, error: null }; // Serie aún no decidida, nada que hacer
  }

  if (estado.partidosPendientes.length === 0) {
    return { cancelados: 0, error: null }; // No hay partidos pendientes
  }

  // Cancelar partidos pendientes
  const { error } = await restDirect('partidos', {
    method: 'PATCH',
    filters: { serie_id: serieId, estado: 'PROGRAMADO' },
    body: {
      estado: 'CANCELADO',
      observaciones: `Serie decidida: ${estado.equipo1Nombre} ${estado.victorias1} - ${estado.victorias2} ${estado.equipo2Nombre}`,
    },
  });

  if (error) {
    return { cancelados: 0, error: error.message };
  }

  return { cancelados: estado.partidosPendientes.length, error: null };
}

// Avanzar ganador al siguiente partido del bracket
// Cuando un partido (o serie) de copa se decide, asigna al ganador en la ronda siguiente
export async function avanzarGanadorEnBracket(
  torneoId: string,
  partidoId: string,
  ganadorId: string
): Promise<{ avanzado: boolean; error: string | null }> {
  // Obtener el partido que se acaba de decidir
  const { data: partido, error: errPartido } = await restDirect<any>('partidos', {
    method: 'GET',
    filters: { id: partidoId },
    single: true,
  });

  if (errPartido || !partido || !partido.fase_copa) {
    return { avanzado: false, error: null }; // No es partido de copa
  }

  // Obtener TODOS los partidos del torneo con campos copa
  const { data: todosPartidos, error: errAll } = await restDirect<any[]>('partidos', {
    method: 'GET',
    select: 'id, jornada, fase_copa, numero_partido_copa, serie_id, equipo_local_id, equipo_visitante_id',
    filters: { torneo_id: torneoId },
    order: { column: 'numero_partido_copa', ascending: true },
  });

  if (errAll || !todosPartidos) {
    return { avanzado: false, error: 'No se pudieron obtener los partidos del torneo' };
  }

  // Agrupar por jornada para identificar rondas
  const rondas = new Map<number, any[]>();
  for (const p of todosPartidos) {
    if (!p.jornada) continue;
    // Deduplicar por serie: solo tomar un representante por serie_id
    if (!rondas.has(p.jornada)) rondas.set(p.jornada, []);
    const ronda = rondas.get(p.jornada)!;
    if (!ronda.some(r => (r.serie_id && r.serie_id === p.serie_id) || r.id === p.id)) {
      ronda.push(p);
    }
  }

  // Ordenar slots dentro de cada ronda por numero_partido_copa
  for (const [, slots] of rondas) {
    slots.sort((a: any, b: any) => (a.numero_partido_copa || 0) - (b.numero_partido_copa || 0));
  }

  // Encontrar la ronda y posición del partido actual
  const jornadaActual = partido.jornada;
  const slotsRondaActual = rondas.get(jornadaActual);
  if (!slotsRondaActual) return { avanzado: false, error: null };

  const slotIndex = slotsRondaActual.findIndex(
    (s: any) => s.serie_id ? s.serie_id === partido.serie_id : s.id === partido.id
  );
  if (slotIndex === -1) return { avanzado: false, error: null };

  // Encontrar la siguiente ronda
  const jornadaSiguiente = jornadaActual + 1;
  const slotsRondaSiguiente = rondas.get(jornadaSiguiente);
  if (!slotsRondaSiguiente) {
    return { avanzado: false, error: null }; // Es la final, no hay siguiente ronda
  }

  // El slot i en ronda R alimenta al slot floor(i/2) en ronda R+1
  const nextSlotIndex = Math.floor(slotIndex / 2);
  if (nextSlotIndex >= slotsRondaSiguiente.length) {
    return { avanzado: false, error: null };
  }

  const nextSlot = slotsRondaSiguiente[nextSlotIndex];

  // Determinar si es local o visitante: par → local, impar → visitante
  const esLocal = slotIndex % 2 === 0;
  const campo = esLocal ? 'equipo_local_id' : 'equipo_visitante_id';

  // Actualizar todos los partidos del slot siguiente (serie completa o partido único)
  const filterForUpdate: Record<string, any> = { torneo_id: torneoId, jornada: jornadaSiguiente };
  if (nextSlot.serie_id) {
    filterForUpdate.serie_id = nextSlot.serie_id;
  } else {
    filterForUpdate.id = nextSlot.id;
  }

  const { error: errUpdate } = await restDirect('partidos', {
    method: 'PATCH',
    filters: filterForUpdate,
    body: { [campo]: ganadorId },
  });

  if (errUpdate) {
    return { avanzado: false, error: errUpdate.message };
  }

  logger.debug(`Bracket: ganador ${ganadorId} avanzó a jornada ${jornadaSiguiente} slot ${nextSlotIndex} como ${esLocal ? 'local' : 'visitante'}`);
  return { avanzado: true, error: null };
}

// Obtener todas las series de un torneo con su estado
export async function getSeriesTorneo(torneoId: string): Promise<EstadoSerie[]> {
  const { data: partidos, error } = await restDirect<any[]>('partidos', {
    method: 'GET',
    select: 'serie_id',
    filters: { torneo_id: torneoId },
  });

  if (error || !partidos) {
    return [];
  }

  // Obtener IDs únicos de series
  const serieIds = [...new Set(partidos.map(p => p.serie_id).filter(Boolean))];

  // Obtener estado de cada serie
  const series: EstadoSerie[] = [];
  for (const serieId of serieIds) {
    const estado = await getEstadoSerie(serieId);
    if (estado) {
      series.push(estado);
    }
  }

  return series;
}

// Formatear estado de serie para mostrar (ej: "2-1" o "Serie 2-1")
export function formatearEstadoSerie(estado: EstadoSerie, incluirNombres = false): string {
  const marcador = `${estado.victorias1}-${estado.victorias2}`;

  if (incluirNombres) {
    return `${estado.equipo1Nombre} ${marcador} ${estado.equipo2Nombre}`;
  }

  return marcador;
}
