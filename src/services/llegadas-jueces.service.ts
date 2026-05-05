import { restDirect } from './supabase';
import type { LlegadaJuez, LlegadaJuezConDatos, RolJuez } from '../types';

/**
 * Get all judge arrivals for a specific match
 */
export async function getLlegadasPartido(partidoId: string): Promise<LlegadaJuez[]> {
  const { data } = await restDirect<LlegadaJuez[]>('llegadas_jueces', {
    method: 'GET',
    select: '*',
    filters: { partido_id: partidoId },
    order: { column: 'hora_llegada', ascending: true },
  });
  return data || [];
}

/**
 * Register a judge arrival for a match
 */
export async function registrarLlegada(params: {
  organizacionId: string;
  partidoId: string;
  juezId: string;
  rol: RolJuez;
  horaLlegada: string;
  partidoIniciado: boolean;
}): Promise<{ data: LlegadaJuez | null; error: any }> {
  return restDirect<LlegadaJuez>('llegadas_jueces', {
    method: 'POST',
    body: {
      organizacion_id: params.organizacionId,
      partido_id: params.partidoId,
      juez_id: params.juezId,
      rol: params.rol,
      hora_llegada: params.horaLlegada,
      partido_iniciado: params.partidoIniciado,
    },
    upsert: true,
    onConflict: 'partido_id,juez_id',
  });
}

/**
 * Delete a judge arrival record (only before match starts)
 */
export async function eliminarLlegada(llegadaId: string): Promise<{ error: any }> {
  return restDirect('llegadas_jueces', {
    method: 'DELETE',
    filters: { id: llegadaId },
  });
}

/**
 * Get arrival history for a specific judge (with match details)
 */
export async function getHistorialLlegadasJuez(juezId: string): Promise<LlegadaJuezConDatos[]> {
  const { data } = await restDirect<LlegadaJuezConDatos[]>('llegadas_jueces', {
    method: 'GET',
    select: '*, juez:jueces(nombre, apellido, matricula, categoria), partido:partidos(fecha, hora, estado, equipo_local:equipos!partidos_equipo_local_id_fkey(nombre, nombre_corto), equipo_visitante:equipos!partidos_equipo_visitante_id_fkey(nombre, nombre_corto))',
    filters: { juez_id: juezId },
    order: { column: 'created_at', ascending: false },
  });
  return data || [];
}
