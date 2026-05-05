import { restDirect } from './supabase';
import type { Juez } from '../types';

export async function getJueces(organizacionId: string): Promise<Juez[]> {
  const { data } = await restDirect<Juez[]>('jueces', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: organizacionId },
    order: { column: 'apellido', ascending: true },
  });
  return data || [];
}

export async function getJuecesActivos(organizacionId: string): Promise<Juez[]> {
  const { data } = await restDirect<Juez[]>('jueces', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: organizacionId, activo: true },
    order: { column: 'apellido', ascending: true },
  });
  return data || [];
}
