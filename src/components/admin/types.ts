import type { Usuario as AuthUsuario } from '../../services/auth.service';
import type { Torneo } from '../../services/torneo.service';

export interface ClubLocal { id: string; nombre: string; nombre_corto: string; escudo_url: string | null; activo: boolean; direccion: string | null; maps_url: string | null; telefono: string | null; email: string | null; club: string | null; torneo_id: string | null; }
export interface JugadorLocal { id: string; nombre: string; apellido: string; numero_camiseta: number; equipo_id: string; dni: string; fecha_nacimiento: string | null; certificado_medico_vencimiento: string | null; certificado_medico_url: string | null; foto_url: string | null; dni_foto_url: string | null; activo: boolean; es_refuerzo: boolean; es_libero: boolean; categoria_id: string | null; equipo?: { nombre_corto: string }; }
export interface PartidoLocal { id: string; fecha: string; hora: string; estado: string; equipo_local?: { nombre_corto: string } | null; equipo_visitante?: { nombre_corto: string } | null; equipo_local_id: string | null; equipo_visitante_id: string | null; sets_local: number; sets_visitante: number; torneo_id: string | null; torneo?: { nombre: string }; lugar?: string; maps_url?: string; jornada?: number; es_descanso?: boolean; clave_planilla?: string; fase_copa?: string; numero_partido_copa?: number; serie_id?: string; numero_partido_serie?: number; walkover?: string | null; presentacion_incompleta?: string | null; resultado_en_revision?: boolean; }
export interface UsuarioLocal { id: string; email: string; nombre: string; apellido: string | null; rol: string; activo: boolean; club_id: string | null; club?: { nombre_corto: string }; }
export interface CategoriaLocal { id: string; nombre: string; genero: string | null; anio_nacimiento_desde: number | null; anio_nacimiento_hasta: number | null; activa: boolean; max_jugadores_lista: number | null; max_jugadores_partido: number | null; jugadores_minimos: number | null; permite_refuerzos: boolean; refuerzo_anio_desde: number | null; refuerzo_anio_hasta: number | null; max_refuerzos_lista: number | null; max_refuerzos_partido: number | null; max_refuerzos_set: number | null; refuerzo_sets_consecutivos: boolean | null; max_sets_refuerzo: number | null; }

export interface AdminTabProps {
  user: AuthUsuario;
  orgSlug: string | undefined;
  loadData: () => void;
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
  showWarning: (msg: string) => void;
}

export interface JugadorCategoriaLocal {
  id: string;
  jugador_id: string;
  categoria_id: string;
  organizacion_id: string;
}

export type { AuthUsuario, Torneo };
