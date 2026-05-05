export interface Club {
  id: string;
  club_id: string | null;
  organizacion_id: string;
  nombre: string;
  nombre_corto: string;
  escudo_url: string | null;
  direccion: string | null;
  maps_url: string | null;
  telefono: string | null;
  email: string | null;
  color_primario: string | null;
  color_secundario: string | null;
}

export interface Jugador {
  id: string;
  nombre: string;
  apellido: string;
  numero_camiseta: number;
  foto_url: string | null;
  dni_foto_url: string | null;
  dni: string | null;
  fecha_nacimiento: string | null;
  telefono: string | null;
  email: string | null;
  posicion: string | null;
  altura: number | null;
  peso: number | null;
  certificado_medico_url: string | null;
  certificado_medico_vencimiento: string | null;
  categoria_id: string | null;
  activo: boolean;
}

export interface CategoriaLocal {
  id: string;
  nombre: string;
  genero: string | null;
  anio_nacimiento_desde: number | null;
  anio_nacimiento_hasta: number | null;
  activa: boolean;
  max_jugadores_lista: number | null;
  max_jugadores_partido: number | null;
  permite_refuerzos: boolean;
  refuerzo_anio_desde: number | null;
  refuerzo_anio_hasta: number | null;
  max_refuerzos_lista: number | null;
  max_refuerzos_partido: number | null;
  max_refuerzos_set: number | null;
  refuerzo_sets_consecutivos: boolean | null;
  max_sets_refuerzo: number | null;
}

export interface JugadorCategoria {
  id: string;
  jugador_id: string;
  categoria_id: string;
  organizacion_id: string;
}

export interface Entrenador {
  id: string;
  nombre: string;
  apellido: string;
  dni: string | null;
  telefono: string | null;
  email: string | null;
  foto_url: string | null;
  rol: string;
  licencia_entrenador: string | null;
  certificado_medico_vencimiento: string | null;
  activo: boolean;
}

export interface Partido {
  id: string;
  fecha: string;
  hora: string;
  estado: string;
  equipo_local: { nombre_corto: string };
  equipo_visitante: { nombre_corto: string };
  sets_local: number;
  sets_visitante: number;
  clave_planilla?: string;
  informe_arbitral?: string;
  bajo_protesta?: string;
  lugar?: string;
  maps_url?: string;
  resultado_en_revision?: boolean;
  torneo?: { nombre: string; categoria: string | null };
}
