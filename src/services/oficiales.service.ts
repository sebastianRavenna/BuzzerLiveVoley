import { restDirect } from './supabase';
import type { OficialMesa } from '../types';

export async function getOficiales(organizacionId: string): Promise<OficialMesa[]> {
  const { data } = await restDirect<OficialMesa[]>('oficiales_mesa', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: organizacionId },
    order: { column: 'apellido', ascending: true },
  });
  return data || [];
}

export async function getOficialesActivos(organizacionId: string): Promise<OficialMesa[]> {
  const { data } = await restDirect<OficialMesa[]>('oficiales_mesa', {
    method: 'GET',
    select: '*',
    filters: { organizacion_id: organizacionId, activo: true },
    order: { column: 'apellido', ascending: true },
  });
  return data || [];
}
