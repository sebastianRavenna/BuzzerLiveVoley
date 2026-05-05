import { supabase } from './supabase';
import type { Categoria } from '../types';
import { determinarStatusJugador } from './categoria.service';

export interface RefuerzoInfo {
  esRefuerzo: boolean;
  cuartosLimite: number | null;  // null = sin límite
  cuartosJugados: number[];
  puedeJugar: boolean;
}

// ============================================
// Helpers internos
// ============================================

/**
 * Determina si un jugador es refuerzo basándose en su fecha de nacimiento
 * y la configuración de la categoría.
 */
async function esJugadorRefuerzo(jugadorId: string): Promise<{ esRefuerzo: boolean; categoria: Categoria | null }> {
  const { data: jugador } = await supabase
    .from('jugadores')
    .select('fecha_nacimiento, categoria_id')
    .eq('id', jugadorId)
    .single();

  if (!jugador?.categoria_id || !jugador.fecha_nacimiento) {
    return { esRefuerzo: false, categoria: null };
  }

  const { data: categoria } = await supabase
    .from('categorias')
    .select('*')
    .eq('id', jugador.categoria_id)
    .single();

  if (!categoria || !categoria.permite_refuerzos) {
    return { esRefuerzo: false, categoria };
  }

  const resultado = determinarStatusJugador(jugador.fecha_nacimiento, categoria);
  return { esRefuerzo: resultado.status === 'refuerzo', categoria };
}

// ============================================
// Funciones principales
// ============================================

/**
 * Obtener info de refuerzo para un jugador en un partido.
 * Detecta automáticamente si es refuerzo por fecha de nacimiento vs categoría.
 */
export async function getRefuerzoInfo(
  partidoId: string,
  jugadorId: string,
  cuartoActual: number
): Promise<RefuerzoInfo> {
  const { esRefuerzo, categoria } = await esJugadorRefuerzo(jugadorId);

  if (!esRefuerzo || !categoria) {
    return { esRefuerzo: false, cuartosLimite: null, cuartosJugados: [], puedeJugar: true };
  }

  // Obtener cuartos ya jugados
  const { data: cuartos } = await supabase
    .from('jugador_cuartos')
    .select('cuarto')
    .eq('partido_id', partidoId)
    .eq('jugador_id', jugadorId);

  const cuartosJugados = cuartos?.map((c: any) => c.cuarto) || [];
  const limite = categoria.max_sets_refuerzo || null; // null = sin límite

  // Ya jugó este set? puede continuar
  const yaEnEsteCuarto = cuartosJugados.includes(cuartoActual);

  // Puede jugar si: ya está en este set O no llegó al límite (o no hay límite)
  const puedeJugar = yaEnEsteCuarto || !limite || cuartosJugados.length < limite;

  return {
    esRefuerzo: true,
    cuartosLimite: limite,
    cuartosJugados,
    puedeJugar,
  };
}

/**
 * Registrar que un jugador jugó en un cuarto.
 */
export async function registrarCuartoJugado(
  partidoId: string,
  jugadorId: string,
  cuarto: number
): Promise<{ success: boolean; error: string | null }> {
  const { error } = await supabase
    .from('jugador_cuartos')
    .upsert({
      partido_id: partidoId,
      jugador_id: jugadorId,
      cuarto,
    }, {
      onConflict: 'partido_id,jugador_id,cuarto'
    });

  if (error) {
    return { success: false, error: error.message };
  }
  return { success: true, error: null };
}

/**
 * Obtener todos los refuerzos de un equipo con sus cuartos jugados en un partido.
 * Detecta refuerzos automáticamente por fecha de nacimiento.
 */
export async function getRefuerzosEquipo(
  equipoId: string,
  partidoId: string
): Promise<Map<string, RefuerzoInfo>> {
  const result = new Map<string, RefuerzoInfo>();

  // Obtener jugadores del equipo con su categoría
  const { data: jugadores } = await supabase
    .from('jugadores')
    .select('id, fecha_nacimiento, categoria_id')
    .eq('equipo_id', equipoId)
    .eq('activo', true);

  if (!jugadores || jugadores.length === 0) return result;

  // Obtener categorías únicas
  const categoriaIds = [...new Set(jugadores.map((j: any) => j.categoria_id).filter(Boolean))];
  if (categoriaIds.length === 0) return result;

  const { data: categorias } = await supabase
    .from('categorias')
    .select('*')
    .in('id', categoriaIds);

  const categoriasMap = new Map<string, Categoria>();
  for (const cat of categorias || []) {
    categoriasMap.set(cat.id, cat);
  }

  // Filtrar solo los que son refuerzos
  const refuerzoIds: string[] = [];
  const refuerzoCategorias = new Map<string, Categoria>();

  for (const j of jugadores) {
    if (!j.categoria_id || !j.fecha_nacimiento) continue;
    const cat = categoriasMap.get(j.categoria_id);
    if (!cat || !cat.permite_refuerzos) continue;

    const status = determinarStatusJugador(j.fecha_nacimiento, cat);
    if (status.status === 'refuerzo') {
      refuerzoIds.push(j.id);
      refuerzoCategorias.set(j.id, cat);
    }
  }

  if (refuerzoIds.length === 0) return result;

  // Obtener cuartos jugados de todos los refuerzos
  const { data: cuartos } = await supabase
    .from('jugador_cuartos')
    .select('jugador_id, cuarto')
    .eq('partido_id', partidoId)
    .in('jugador_id', refuerzoIds);

  // Construir mapa
  for (const id of refuerzoIds) {
    const cat = refuerzoCategorias.get(id)!;
    const cuartosJugados = cuartos?.filter((c: any) => c.jugador_id === id).map((c: any) => c.cuarto) || [];
    const limite = cat.max_sets_refuerzo || null;
    result.set(id, {
      esRefuerzo: true,
      cuartosLimite: limite,
      cuartosJugados,
      puedeJugar: !limite || cuartosJugados.length < limite,
    });
  }

  return result;
}

/**
 * Verificar si un jugador puede entrar en cancha.
 * Valida: límite de cuartos, cuartos consecutivos, máx refuerzos por cuarto.
 */
export async function verificarEntradaCancha(
  partidoId: string,
  jugadorId: string,
  equipoId: string,
  cuartoActual: number
): Promise<{ permitido: boolean; mensaje?: string }> {
  const { esRefuerzo, categoria } = await esJugadorRefuerzo(jugadorId);

  if (!esRefuerzo || !categoria) {
    return { permitido: true };
  }

  // 1. Verificar límite de cuartos por partido
  const { data: cuartos } = await supabase
    .from('jugador_cuartos')
    .select('cuarto')
    .eq('partido_id', partidoId)
    .eq('jugador_id', jugadorId);

  const cuartosJugados = cuartos?.map((c: any) => c.cuarto) || [];
  const yaEnEsteCuarto = cuartosJugados.includes(cuartoActual);

  if (!yaEnEsteCuarto) {
    // Verificar máx cuartos por partido
    const maxSets = categoria.max_sets_refuerzo;
    if (maxSets && cuartosJugados.length >= maxSets) {
      return {
        permitido: false,
        mensaje: `Refuerzo ya jugó ${cuartosJugados.length}/${maxSets} sets permitidos`,
      };
    }

    // Verificar sets consecutivos
    if (!categoria.refuerzo_sets_consecutivos && cuartoActual > 1) {
      const setAnterior = cuartoActual - 1;
      if (cuartosJugados.includes(setAnterior)) {
        return {
          permitido: false,
          mensaje: `Refuerzo no puede jugar sets consecutivos (ya jugó S${setAnterior})`,
        };
      }
    }
  }

  // 2. Verificar máx refuerzos en cancha por set
  if (categoria.max_refuerzos_set) {
    const refuerzosEquipo = await getRefuerzosEquipo(equipoId, partidoId);

    // Contar cuántos refuerzos ya están registrados en este set (excluyendo al actual)
    let refuerzosEnSet = 0;
    for (const [id, info] of refuerzosEquipo) {
      if (id !== jugadorId && info.cuartosJugados.includes(cuartoActual)) {
        refuerzosEnSet++;
      }
    }

    if (!yaEnEsteCuarto && refuerzosEnSet >= categoria.max_refuerzos_set) {
      return {
        permitido: false,
        mensaje: `Ya hay ${refuerzosEnSet}/${categoria.max_refuerzos_set} refuerzos en este set`,
      };
    }
  }

  return { permitido: true };
}

/**
 * Al poner un jugador en cancha, registrar el cuarto si es refuerzo.
 */
export async function registrarEntradaCancha(
  partidoId: string,
  jugadorId: string,
  cuarto: number
): Promise<void> {
  const { esRefuerzo } = await esJugadorRefuerzo(jugadorId);
  if (esRefuerzo) {
    await registrarCuartoJugado(partidoId, jugadorId, cuarto);
  }
}

/**
 * Verificar si se pueden citar más refuerzos a un partido.
 * Valida contra max_refuerzos_partido de la categoría.
 */
export async function verificarCitacionRefuerzo(
  equipoId: string,
  categoriaId: string,
  jugadorIdNuevo?: string
): Promise<{ permitido: boolean; mensaje?: string; refuerzosActuales: number }> {
  const { data: categoria } = await supabase
    .from('categorias')
    .select('*')
    .eq('id', categoriaId)
    .single();

  if (!categoria || !categoria.permite_refuerzos) {
    return { permitido: true, refuerzosActuales: 0 };
  }

  // Contar refuerzos actuales en el equipo
  const { data: jugadores } = await supabase
    .from('jugadores')
    .select('id, fecha_nacimiento')
    .eq('equipo_id', equipoId)
    .eq('categoria_id', categoriaId)
    .eq('activo', true);

  let refuerzosActuales = 0;
  for (const j of jugadores || []) {
    if (j.id === jugadorIdNuevo) continue;
    if (!j.fecha_nacimiento) continue;
    const status = determinarStatusJugador(j.fecha_nacimiento, categoria);
    if (status.status === 'refuerzo') refuerzosActuales++;
  }

  const maxLista = categoria.max_refuerzos_lista ?? 3;
  if (refuerzosActuales >= maxLista) {
    return {
      permitido: false,
      mensaje: `El equipo ya tiene ${refuerzosActuales}/${maxLista} refuerzos en lista de buena fe`,
      refuerzosActuales,
    };
  }

  return { permitido: true, refuerzosActuales };
}
