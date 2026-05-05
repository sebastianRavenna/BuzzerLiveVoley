// ============================================
// BuzzerLive - Categoria Service
// CRUD y validaciones de categorías
// ============================================

import { supabase } from './supabase';
import type { Categoria, CreateCategoriaForm, ResultadoStatusJugador } from '../types';

// ============================================
// CRUD
// ============================================

export async function getCategorias(organizacionId: string): Promise<Categoria[]> {
  const { data, error } = await supabase
    .from('categorias')
    .select('*')
    .eq('organizacion_id', organizacionId)
    .eq('activa', true)
    .order('nombre');

  if (error) throw error;
  return data || [];
}

export async function getAllCategorias(organizacionId: string): Promise<Categoria[]> {
  const { data, error } = await supabase
    .from('categorias')
    .select('*')
    .eq('organizacion_id', organizacionId)
    .order('nombre');

  if (error) throw error;
  return data || [];
}

export async function createCategoria(form: CreateCategoriaForm): Promise<Categoria> {
  const { data, error } = await supabase
    .from('categorias')
    .insert({
      organizacion_id: form.organizacion_id,
      nombre: form.nombre,
      genero: form.genero || null,
      anio_nacimiento_desde: form.anio_nacimiento_desde || null,
      anio_nacimiento_hasta: form.anio_nacimiento_hasta || null,
      activa: true,
      // Configuración de refuerzos
      permite_refuerzos: form.permite_refuerzos ?? false,
      refuerzo_anio_desde: form.refuerzo_anio_desde || null,
      refuerzo_anio_hasta: form.refuerzo_anio_hasta || null,
      max_refuerzos_lista: form.max_refuerzos_lista ?? 3,
      max_refuerzos_partido: form.max_refuerzos_partido ?? 3,
      max_sets_refuerzo: form.max_sets_refuerzo || null,
      refuerzo_sets_consecutivos: form.refuerzo_sets_consecutivos ?? true,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateCategoria(
  id: string,
  updates: Partial<Pick<Categoria,
    | 'nombre' | 'genero' | 'anio_nacimiento_desde' | 'anio_nacimiento_hasta' | 'activa'
    | 'permite_refuerzos' | 'refuerzo_anio_desde' | 'refuerzo_anio_hasta'
    | 'max_refuerzos_lista' | 'max_refuerzos_partido' | 'max_sets_refuerzo'
    | 'refuerzo_sets_consecutivos'
  >>
): Promise<Categoria> {
  const { data, error } = await supabase
    .from('categorias')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteCategoria(id: string): Promise<void> {
  const { error } = await supabase
    .from('categorias')
    .update({ activa: false })
    .eq('id', id);

  if (error) throw error;
}

// ============================================
// Validaciones
// ============================================

/**
 * Determina el status de un jugador en una categoría según su fecha de nacimiento.
 * - 'normal': nació dentro del rango de la categoría
 * - 'refuerzo': nació fuera del rango pero dentro del rango de refuerzos permitido
 * - 'rechazado': no puede participar en esta categoría
 */
export function determinarStatusJugador(
  fechaNacimiento: string,
  categoria: Categoria
): ResultadoStatusJugador {
  if (!fechaNacimiento) {
    return { status: 'rechazado', motivo: 'Fecha de nacimiento requerida' };
  }

  const anioNac = new Date(fechaNacimiento).getFullYear();

  // Verificar si está dentro del rango de la categoría → jugador normal
  const dentroDesde = !categoria.anio_nacimiento_desde || anioNac <= categoria.anio_nacimiento_desde;
  const dentroHasta = !categoria.anio_nacimiento_hasta || anioNac >= categoria.anio_nacimiento_hasta;

  if (dentroDesde && dentroHasta) {
    return { status: 'normal' };
  }

  // Fuera del rango de la categoría → verificar si puede ser refuerzo
  if (!categoria.permite_refuerzos) {
    if (!dentroDesde) {
      return {
        status: 'rechazado',
        motivo: `Nació en ${anioNac}, la categoría "${categoria.nombre}" acepta nacidos hasta ${categoria.anio_nacimiento_desde} (es muy joven)`,
      };
    }
    return {
      status: 'rechazado',
      motivo: `Nació en ${anioNac}, la categoría "${categoria.nombre}" acepta nacidos desde ${categoria.anio_nacimiento_hasta} (es muy grande)`,
    };
  }

  // Verificar si está dentro del rango de refuerzos
  const refDesde = categoria.refuerzo_anio_desde;
  const refHasta = categoria.refuerzo_anio_hasta;

  // Si no hay rango de refuerzos configurado, cualquier jugador fuera del rango puede ser refuerzo
  if (!refDesde && !refHasta) {
    return {
      status: 'refuerzo',
      motivo: `Nació en ${anioNac}, fuera del rango ${categoria.anio_nacimiento_hasta || '?'}-${categoria.anio_nacimiento_desde || '?'} de la categoría`,
    };
  }

  const dentroRefDesde = !refDesde || anioNac <= refDesde;
  const dentroRefHasta = !refHasta || anioNac >= refHasta;

  if (dentroRefDesde && dentroRefHasta) {
    return {
      status: 'refuerzo',
      motivo: `Nació en ${anioNac}, fuera del rango de categoría pero dentro del rango de refuerzos (${refHasta || '?'}-${refDesde || '?'})`,
    };
  }

  // Fuera de ambos rangos
  return {
    status: 'rechazado',
    motivo: `Nació en ${anioNac}, fuera del rango de la categoría y del rango de refuerzos permitido (${refHasta || '?'}-${refDesde || '?'})`,
  };
}

/**
 * Valida que la fecha de nacimiento del jugador esté dentro del rango de la categoría
 * o del rango de refuerzos. Retorna null si es válido (normal o refuerzo), o un mensaje de error.
 * @deprecated Usar determinarStatusJugador() para obtener el status completo.
 */
export function validarEdadCategoria(
  fechaNacimiento: string,
  categoria: Categoria
): string | null {
  const resultado = determinarStatusJugador(fechaNacimiento, categoria);
  if (resultado.status === 'rechazado') {
    return resultado.motivo || 'No se puede agregar a esta categoría';
  }
  return null;
}

/**
 * Verifica si un jugador con ese DNI ya está registrado en la misma categoría
 * en otro club. Retorna null si está libre, o un mensaje con el club donde está.
 */
export async function verificarDniEnCategoria(
  dni: string,
  categoriaId: string,
  organizacionId: string,
  jugadorIdActual?: string
): Promise<string | null> {
  if (!dni || !categoriaId) return null;

  let query = supabase
    .from('jugadores')
    .select(`
      id,
      equipo:equipos(nombre)
    `)
    .eq('organizacion_id', organizacionId)
    .eq('dni', dni)
    .eq('categoria_id', categoriaId)
    .eq('activo', true);

  if (jugadorIdActual) {
    query = query.neq('id', jugadorIdActual);
  }

  const { data, error } = await query;

  if (error) throw error;

  if (data && data.length > 0) {
    const equipoNombre = (data[0] as any).equipo?.nombre || 'otro club';
    return `Este DNI ya está registrado en "${equipoNombre}" para esta categoría. Un jugador no puede estar en la misma categoría en dos clubes.`;
  }

  return null;
}
