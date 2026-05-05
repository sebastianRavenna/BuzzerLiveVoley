import { logger } from '../utils/logger';
import { restDirect } from './supabase';
import { getTorneo, getTorneoEquipos, tieneFixture, updateTorneo, formatDateLocal, parseDateLocal, getNextDayOfWeek } from './torneo.crud.service';
import { getEquipoDireccionMap, humanizarErrorPartidos } from './torneo.copa.service';

// Opciones para generación de fixture
export interface FixtureOptions {
  idaVuelta: boolean;
  diaSemana: number | null; // 0=Domingo, 1=Lunes, ..., 6=Sábado, null=sin fecha
  horaInicio?: string; // Hora del primer partido (default: '20:00')
}

export interface FixtureMatch {
  jornada: number;
  localId: string;
  visitanteId: string;
  esDescanso: boolean;
}

export interface FixtureViolation {
  equipoId: string;
  jornada: number;
  consecutivos: number;
  rol: 'L' | 'V';
  esLimiteFrontera: boolean;
}

// ============================================
// Pure fixture structure generation (no DB calls)
// Used by both generarFixture() and grupo.service.ts's generarFixtureGrupo()
// ============================================

/**
 * Pure function: generates round-robin fixture structure using the circle method.
 * Returns index-based match pairs without any database interaction.
 * Handles odd team counts (adds BYE), ida/vuelta, and local/away optimization.
 *
 * Estrategia de localía basada en PATRONES IDEALES:
 *   Fase 1: Circle method → emparejamientos sin localía
 *   Fase 2: Asignar patrón ideal L-V-L-V... a cada equipo (desfasados entre sí)
 *   Fase 3: Para cada partido, resolver conflictos cuando ambos equipos
 *           quieren el mismo rol según su patrón
 *   Fase 4: Autocorrección para violaciones residuales
 *   Fase 5: Vuelta = espejo de ida
 */
export function generarEstructuraLiga(
  equipoIds: string[],
  options: { idaVuelta: boolean }
): FixtureMatch[] {
  const ids = [...equipoIds];
  const tieneByePorImpar = ids.length % 2 !== 0;

  if (tieneByePorImpar) {
    ids.push('LIBRE');
  }

  const n = ids.length;
  const numJornadasIda = n - 1;

  // ═══════════════════════════════════════════════════════════
  // FASE 1: Circle Method — generar emparejamientos (sin localía)
  // ═══════════════════════════════════════════════════════════
  const fixed = ids[0];
  const rotating = ids.slice(1);

  const jornadasPares: { teamA: string; teamB: string; esDescanso: boolean }[][] = [];

  for (let round = 0; round < numJornadasIda; round++) {
    const pares: { teamA: string; teamB: string; esDescanso: boolean }[] = [];
    const current = [fixed, ...rotating];

    for (let i = 0; i < n / 2; i++) {
      const teamA = current[i];
      const teamB = current[n - 1 - i];
      const esDescanso = teamA === 'LIBRE' || teamB === 'LIBRE';
      pares.push({ teamA, teamB, esDescanso });
    }

    jornadasPares.push(pares);
    rotating.push(rotating.shift()!);
  }

  // ═══════════════════════════════════════════════════════════
  // FASE 2: Generar patrón ideal de L/V para cada equipo
  // ═══════════════════════════════════════════════════════════
  // Cada equipo recibe un patrón alternado L-V-L-V... pero desfasado.
  // La mitad empieza con L, la otra mitad con V.
  // Para equipos con LIBRE, el patrón solo cubre jornadas reales (sin descanso).
  //
  // Primero: determinar en qué jornadas descansa cada equipo
  const jornadasDescanso = new Map<string, Set<number>>();
  ids.forEach(id => jornadasDescanso.set(id, new Set()));
  for (let j = 0; j < jornadasPares.length; j++) {
    for (const par of jornadasPares[j]) {
      if (par.esDescanso) {
        const equipo = par.teamA === 'LIBRE' ? par.teamB : par.teamA;
        jornadasDescanso.get(equipo)!.add(j);
      }
    }
  }

  // Generar patrón ideal: para cada equipo, en sus jornadas reales, alternar L-V-L-V...
  // Los equipos pares (índice 0,2,4...) empiezan con L, los impares con V
  const realTeamIds = ids.filter(id => id !== 'LIBRE');
  const patronIdeal = new Map<string, Map<number, 'L' | 'V'>>();

  for (let t = 0; t < realTeamIds.length; t++) {
    const teamId = realTeamIds[t];
    const descansos = jornadasDescanso.get(teamId)!;
    const patron = new Map<number, 'L' | 'V'>();
    const empiezaConLocal = t % 2 === 0;
    let realMatchIdx = 0;

    for (let j = 0; j < numJornadasIda; j++) {
      if (descansos.has(j)) continue; // jornada de descanso, no asignar
      const rolIdeal: 'L' | 'V' = ((realMatchIdx % 2 === 0) === empiezaConLocal) ? 'L' : 'V';
      patron.set(j, rolIdeal);
      realMatchIdx++;
    }

    patronIdeal.set(teamId, patron);
  }

  // ═══════════════════════════════════════════════════════════
  // FASE 3: Asignar localía basándose en patrones ideales
  // ═══════════════════════════════════════════════════════════
  // Para cada partido: si un equipo quiere L y el otro V → perfecto.
  // Si ambos quieren lo mismo → resolver por: quién tiene más desbalance acumulado,
  // quién tiene racha más larga del rol que quiere evitar.
  const resultadoIda: FixtureMatch[] = [];
  const contadorLocal = new Map<string, number>();
  const contadorVisitante = new Map<string, number>();
  realTeamIds.forEach(id => { contadorLocal.set(id, 0); contadorVisitante.set(id, 0); });

  for (let j = 0; j < jornadasPares.length; j++) {
    const jornadaNum = j + 1;

    for (const par of jornadasPares[j]) {
      if (par.esDescanso) {
        resultadoIda.push({
          jornada: jornadaNum,
          localId: par.teamA,
          visitanteId: par.teamB,
          esDescanso: true,
        });
        continue;
      }

      const idealA = patronIdeal.get(par.teamA)?.get(j);
      const idealB = patronIdeal.get(par.teamB)?.get(j);

      let local: string;
      let visitante: string;

      if (idealA === 'L' && idealB === 'V') {
        // Patrón perfecto: A local, B visitante
        local = par.teamA;
        visitante = par.teamB;
      } else if (idealA === 'V' && idealB === 'L') {
        // Patrón perfecto: B local, A visitante
        local = par.teamB;
        visitante = par.teamA;
      } else {
        // Conflicto: ambos quieren el mismo rol
        // Desempatar: el que tiene MENOS locales va de local (o menos visitantes va de visitante)
        const balA = (contadorLocal.get(par.teamA) || 0) - (contadorVisitante.get(par.teamA) || 0);
        const balB = (contadorLocal.get(par.teamB) || 0) - (contadorVisitante.get(par.teamB) || 0);

        if (balA < balB) {
          // A tiene menos locales → A local
          local = par.teamA;
          visitante = par.teamB;
        } else if (balB < balA) {
          local = par.teamB;
          visitante = par.teamA;
        } else {
          // Empate total: el que tenga ideal 'L' va de local, sino teamA
          local = idealA === 'L' ? par.teamA : par.teamB;
          visitante = local === par.teamA ? par.teamB : par.teamA;
        }
      }

      contadorLocal.set(local, (contadorLocal.get(local) || 0) + 1);
      contadorVisitante.set(visitante, (contadorVisitante.get(visitante) || 0) + 1);
      resultadoIda.push({
        jornada: jornadaNum,
        localId: local,
        visitanteId: visitante,
        esDescanso: false,
      });
    }
  }

  // ═══════════════════════════════════════════════════════════
  // FASE 4: Autocorrección — arreglar violaciones residuales
  // ═══════════════════════════════════════════════════════════
  // Aunque los patrones ideales minimizan conflictos, pueden quedar
  // violaciones de 3+ consecutivos o desbalance por los conflictos resueltos.

  const MAX_ITER = 1000;
  for (let iter = 0; iter < MAX_ITER; iter++) {
    // Primero: corregir violaciones de consecutivos (prioridad máxima)
    const violations = verificarFixture(resultadoIda, numJornadasIda);
    if (violations.length > 0) {
      let swapped = false;
      for (const v of violations) {
        const idx = resultadoIda.findIndex(
          m => m.jornada === v.jornada &&
               (m.localId === v.equipoId || m.visitanteId === v.equipoId) &&
               !m.esDescanso
        );
        if (idx === -1) continue;

        const m = resultadoIda[idx];
        resultadoIda[idx] = { ...m, localId: m.visitanteId, visitanteId: m.localId };

        const newViolations = verificarFixture(resultadoIda, numJornadasIda);
        if (newViolations.length >= violations.length) {
          resultadoIda[idx] = m; // revertir: no mejoró
          continue;
        }

        swapped = true;
        break;
      }
      if (!swapped) break;
      continue;
    }

    // Segundo: mejorar alternancia
    const quiebresAntes = contarQuiebresAlternancia(resultadoIda);
    if (quiebresAntes > 0) {
      let alternanciaFixed = false;
      for (let idx = 0; idx < resultadoIda.length; idx++) {
        const m = resultadoIda[idx];
        if (m.esDescanso) continue;

        resultadoIda[idx] = { ...m, localId: m.visitanteId, visitanteId: m.localId };

        const newViolations = verificarFixture(resultadoIda, numJornadasIda);
        if (newViolations.length > 0) {
          resultadoIda[idx] = m;
          continue;
        }

        const quiebresDespues = contarQuiebresAlternancia(resultadoIda);
        if (quiebresDespues < quiebresAntes) {
          alternanciaFixed = true;
          break;
        }

        resultadoIda[idx] = m;
      }
      if (alternanciaFixed) continue;
    }

    // Tercero: corregir desbalance
    const desbalance = encontrarDesbalance(resultadoIda, realTeamIds);
    if (!desbalance) break;

    let balanceFixed = false;
    const matchesDelEquipo = resultadoIda
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) =>
        !m.esDescanso &&
        ((m.localId === desbalance.equipoId && desbalance.tieneExcesoDe === 'L') ||
         (m.visitanteId === desbalance.equipoId && desbalance.tieneExcesoDe === 'V'))
      );

    for (const { m, idx } of matchesDelEquipo) {
      resultadoIda[idx] = { ...m, localId: m.visitanteId, visitanteId: m.localId };

      const newViolations = verificarFixture(resultadoIda, numJornadasIda);
      if (newViolations.length > 0) {
        resultadoIda[idx] = m;
        continue;
      }

      const nuevoDesbalance = encontrarDesbalance(resultadoIda, realTeamIds);
      const quiebresDespues = contarQuiebresAlternancia(resultadoIda);
      // Revertir temporalmente para comparar alternancia
      resultadoIda[idx] = m;
      const quiebresAntesBal = contarQuiebresAlternancia(resultadoIda);
      // Re-aplicar swap
      resultadoIda[idx] = { ...m, localId: m.visitanteId, visitanteId: m.localId };

      if ((nuevoDesbalance && nuevoDesbalance.diferencia >= desbalance.diferencia) ||
          quiebresDespues > quiebresAntesBal) {
        resultadoIda[idx] = m;
        continue;
      }

      balanceFixed = true;
      break;
    }

    if (!balanceFixed) break;
  }

  // ═══════════════════════════════════════════════════════════
  // FASE 5: Construir resultado final — ida corregida + vuelta (espejo)
  // ═══════════════════════════════════════════════════════════
  const resultado: FixtureMatch[] = [...resultadoIda];

  if (options.idaVuelta) {
    for (const m of resultadoIda) {
      resultado.push({
        jornada: m.jornada + numJornadasIda,
        localId: m.visitanteId,
        visitanteId: m.localId,
        esDescanso: m.esDescanso,
      });
    }
  }

  return resultado;
}

/**
 * Cuenta la cantidad total de "quiebres de alternancia" en el fixture.
 * Un quiebre es cuando un equipo juega el mismo rol 2 veces seguidas
 * (excluyendo descansos/LIBRE). Menor = mejor. 0 = alternancia perfecta.
 */
function contarQuiebresAlternancia(matches: FixtureMatch[]): number {
  // Construir secuencia por equipo (solo partidos reales, ordenados por jornada)
  const teamRoles = new Map<string, { jornada: number; rol: 'L' | 'V' }[]>();

  for (const m of matches) {
    if (m.esDescanso || m.localId === 'LIBRE' || m.visitanteId === 'LIBRE') continue;

    if (!teamRoles.has(m.localId)) teamRoles.set(m.localId, []);
    teamRoles.get(m.localId)!.push({ jornada: m.jornada, rol: 'L' });

    if (!teamRoles.has(m.visitanteId)) teamRoles.set(m.visitanteId, []);
    teamRoles.get(m.visitanteId)!.push({ jornada: m.jornada, rol: 'V' });
  }

  let quiebres = 0;
  for (const [, entries] of teamRoles) {
    entries.sort((a, b) => a.jornada - b.jornada);
    for (let i = 1; i < entries.length; i++) {
      if (entries[i].rol === entries[i - 1].rol) {
        quiebres++;
      }
    }
  }

  return quiebres;
}

/**
 * Encuentra el equipo con mayor desbalance local/visitante en la ida.
 * Retorna null si todos están balanceados (diferencia <= 1).
 */
function encontrarDesbalance(
  matches: FixtureMatch[],
  equipoIds: string[]
): { equipoId: string; tieneExcesoDe: 'L' | 'V'; diferencia: number } | null {
  let peor: { equipoId: string; tieneExcesoDe: 'L' | 'V'; diferencia: number } | null = null;

  for (const eqId of equipoIds) {
    let locales = 0;
    let visitantes = 0;
    for (const m of matches) {
      if (m.esDescanso) continue;
      if (m.localId === eqId) locales++;
      if (m.visitanteId === eqId) visitantes++;
    }
    const diff = Math.abs(locales - visitantes);
    // Con N-1 jornadas y posibles descansos, diferencia de 1 es aceptable
    if (diff > 1 && (!peor || diff > peor.diferencia)) {
      peor = {
        equipoId: eqId,
        tieneExcesoDe: locales > visitantes ? 'L' : 'V',
        diferencia: diff,
      };
    }
  }

  return peor;
}

/**
 * Verifica el fixture completo buscando violaciones de localía.
 * Reglas:
 *   - Dentro de una rueda (ida o vuelta): máximo 2 consecutivos del mismo rol → viola en 3+
 *   - En la frontera ida/vuelta: tolera hasta 3 consecutivos → viola en 4+
 *   - Partidos LIBRE/descanso se excluyen (no cortan ni extienden rachas)
 * Retorna array de violaciones (vacío = fixture válido). Nunca lanza excepciones.
 */
export function verificarFixture(
  matches: FixtureMatch[],
  numJornadasIda: number
): FixtureViolation[] {
  const violations: FixtureViolation[] = [];

  // Construir historial por equipo: solo partidos reales (sin LIBRE ni descanso)
  const teamMatches = new Map<string, { jornada: number; rol: 'L' | 'V' }[]>();

  for (const m of matches) {
    if (m.esDescanso || m.localId === 'LIBRE' || m.visitanteId === 'LIBRE') continue;

    if (!teamMatches.has(m.localId)) teamMatches.set(m.localId, []);
    teamMatches.get(m.localId)!.push({ jornada: m.jornada, rol: 'L' });

    if (!teamMatches.has(m.visitanteId)) teamMatches.set(m.visitanteId, []);
    teamMatches.get(m.visitanteId)!.push({ jornada: m.jornada, rol: 'V' });
  }

  // Para cada equipo, escanear rachas consecutivas
  for (const [equipoId, entries] of teamMatches) {
    entries.sort((a, b) => a.jornada - b.jornada);

    let streakStart = 0;
    for (let i = 1; i <= entries.length; i++) {
      // Continúa la racha si mismo rol
      if (i < entries.length && entries[i].rol === entries[streakStart].rol) continue;

      // Racha terminó: entries[streakStart..i-1]
      const streakLen = i - streakStart;
      const rol = entries[streakStart].rol;

      if (streakLen >= 3) {
        // ¿La racha cruza la frontera ida/vuelta?
        const tieneIda = entries.slice(streakStart, i).some(e => e.jornada <= numJornadasIda);
        const tieneVuelta = entries.slice(streakStart, i).some(e => e.jornada > numJornadasIda);
        const cruzaFrontera = tieneIda && tieneVuelta;

        // Umbral: 3 dentro de rueda → viola; 4 en frontera → viola
        const umbral = cruzaFrontera ? 4 : 3;

        if (streakLen >= umbral) {
          // Reportar la jornada del partido que causa la violación (el que excede el umbral)
          const jornadaViolacion = entries[streakStart + umbral - 1].jornada;
          violations.push({
            equipoId,
            jornada: jornadaViolacion,
            consecutivos: streakLen,
            rol,
            esLimiteFrontera: cruzaFrontera,
          });
        }
      }

      streakStart = i;
    }
  }

  return violations;
}

// Validar que el fixture cumple todas las reglas estructurales
function validarEstructuraFixture(
  partidos: { jornada: number; equipo_local_id: string | null; equipo_visitante_id: string | null; es_descanso: boolean }[],
  equipoIds: string[]
): string | null {
  // Agrupar partidos por jornada
  const porJornada: Map<number, typeof partidos> = new Map();
  partidos.forEach(p => {
    if (!porJornada.has(p.jornada)) porJornada.set(p.jornada, []);
    porJornada.get(p.jornada)!.push(p);
  });

  // Regla 1: Cada equipo juega exactamente un partido por jornada
  for (const [jornada, partidosJornada] of porJornada) {
    const equiposEnJornada: Set<string> = new Set();

    for (const p of partidosJornada) {
      if (p.es_descanso) {
        const equipo = p.equipo_local_id || p.equipo_visitante_id;
        if (equipo) {
          if (equiposEnJornada.has(equipo)) {
            return `Jornada ${jornada}: ${equipo} aparece más de una vez`;
          }
          equiposEnJornada.add(equipo);
        }
      } else {
        if (p.equipo_local_id) {
          if (equiposEnJornada.has(p.equipo_local_id)) {
            return `Jornada ${jornada}: ${p.equipo_local_id} aparece más de una vez`;
          }
          equiposEnJornada.add(p.equipo_local_id);
        }
        if (p.equipo_visitante_id) {
          if (equiposEnJornada.has(p.equipo_visitante_id)) {
            return `Jornada ${jornada}: ${p.equipo_visitante_id} aparece más de una vez`;
          }
          equiposEnJornada.add(p.equipo_visitante_id);
        }
      }
    }
  }

  // Regla 2: Verificar que cada par de equipos se enfrenta la cantidad correcta de veces
  const enfrentamientos: Map<string, number> = new Map();
  for (const p of partidos) {
    if (p.es_descanso) continue;
    if (!p.equipo_local_id || !p.equipo_visitante_id) continue;

    const key = [p.equipo_local_id, p.equipo_visitante_id].sort().join('-');
    enfrentamientos.set(key, (enfrentamientos.get(key) || 0) + 1);
  }

  // Calcular cuántas ruedas hay (1 si solo ida, 2 si ida y vuelta)
  const maxJornada = Math.max(...partidos.map(p => p.jornada));
  const jornadasPorRueda = equipoIds.length % 2 === 0 ? equipoIds.length - 1 : equipoIds.length;
  const numRuedas = Math.ceil(maxJornada / jornadasPorRueda);

  for (const [key, count] of enfrentamientos) {
    if (count !== numRuedas) {
      return `Enfrentamiento ${key} ocurre ${count} veces, debería ser ${numRuedas}`;
    }
  }

  return null; // Sin errores
}

// Generar fixture automático con algoritmo round-robin (método del círculo)
// Reglas implementadas:
// 1. Cada equipo juega exactamente UN partido por jornada
// 2. Cada equipo enfrenta a todos los demás exactamente 1 vez por rueda
// 3. Máximo 2 partidos consecutivos de local o visitante (excepto entre ruedas)
// 4. En ida/vuelta se intercambian localías
// 5. Equipos LIBRE se guardan en la BD para mostrar en el fixture
export async function generarFixture(
  torneoId: string,
  organizacionId: string,
  options: FixtureOptions = { idaVuelta: true, diaSemana: null }
): Promise<{ partidos: number; error: string | null }> {
  const equipos = await getTorneoEquipos(torneoId);

  if (equipos.length < 2) {
    return { partidos: 0, error: 'Se necesitan al menos 2 equipos' };
  }

  const torneo = await getTorneo(torneoId);
  if (!torneo) {
    return { partidos: 0, error: 'Torneo no encontrado' };
  }

  // Check if fixture already exists
  const fixtureExistente = await tieneFixture(torneoId);
  if (fixtureExistente.tiene) {
    return { partidos: 0, error: 'FIXTURE_EXISTS' };
  }

  // Preparar lista de equipos
  const equipoIds = equipos.map(e => e.equipo_id);

  // Fetch club addresses for each local team (to auto-fill lugar)
  const equipoDireccion = await getEquipoDireccionMap(equipoIds);

  // === GENERAR ESTRUCTURA USANDO FUNCIÓN PURA ===
  const estructura = generarEstructuraLiga(equipoIds, { idaVuelta: options.idaVuelta });

  // === GENERAR PARTIDOS CON FECHAS ===
  const fechaBase = torneo.fecha_inicio ? parseDateLocal(torneo.fecha_inicio) : new Date();
  const horaInicio = options.horaInicio || '20:00';

  let fechaJornada: Date;
  if (options.diaSemana !== null) {
    fechaJornada = getNextDayOfWeek(fechaBase, options.diaSemana);
  } else {
    fechaJornada = new Date(fechaBase);
  }

  // Map jornada → fecha
  const jornadaFechas = new Map<number, string>();
  const jornadas = [...new Set(estructura.map(m => m.jornada))].sort((a, b) => a - b);
  const tempFecha = new Date(fechaJornada);
  for (const jornada of jornadas) {
    jornadaFechas.set(jornada, formatDateLocal(tempFecha));
    tempFecha.setDate(tempFecha.getDate() + 7);
  }

  const partidos = estructura.map(m => {
    const localDir = m.localId !== 'LIBRE' ? equipoDireccion.get(m.localId) : undefined;
    return {
      torneo_id: torneoId,
      organizacion_id: organizacionId,
      equipo_local_id: m.localId === 'LIBRE' ? null : m.localId,
      equipo_visitante_id: m.visitanteId === 'LIBRE' ? null : m.visitanteId,
      fecha: jornadaFechas.get(m.jornada) || formatDateLocal(new Date()),
      hora: horaInicio,
      jornada: m.jornada,
      estado: 'PROGRAMADO',
      set_actual: 0,
      sets_local: 0,
      sets_visitante: 0,
      es_descanso: m.esDescanso,
      lugar: localDir?.lugar || null,
      maps_url: localDir?.maps_url || null,
    };
  });

  // Filtrar partidos LIBRE (no se pueden insertar por constraint NOT NULL)
  const partidosReales = partidos.filter(p => !p.es_descanso);

  if (partidosReales.length === 0) {
    return { partidos: 0, error: 'No se generaron partidos' };
  }

  // Validar fixture antes de insertar (solo partidos reales)
  const validacionError = validarEstructuraFixture(partidosReales, equipoIds.filter(e => e !== 'LIBRE'));
  if (validacionError) {
    logger.error('Error de validación del fixture:', validacionError);
    return { partidos: 0, error: validacionError };
  }

  // Insertar solo partidos reales (sin es_descanso en el body para evitar errores si la columna no existe)
  const partidosParaInsertar = partidosReales.map(({ es_descanso, ...resto }) => resto);

  const { error } = await restDirect('partidos', {
    method: 'POST',
    body: partidosParaInsertar
  });

  if (error) {
    logger.error('Error al insertar partidos:', error);
    return { partidos: 0, error: humanizarErrorPartidos(error.message || error.details || '') };
  }

  // Actualizar estado del torneo
  await updateTorneo(torneoId, { estado: 'PROGRAMADO' });

  return { partidos: partidosReales.length, error: null };
}
