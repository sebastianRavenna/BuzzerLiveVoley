// ============================================
// BuzzerLive Vóley - TypeScript Types
// Adaptado desde BuzzerLive Básquetbol
// Spec v1.0 — Marzo 2026
// ============================================

// ============================================
// Auth & Roles
// ============================================

export type RolUsuario = 'superadmin' | 'admin' | 'club';

export type PlanOrganizacion = 'basico' | 'profesional' | 'premium' | 'ilimitado';

// ============================================
// Database types (matching Supabase schema)
// ============================================

export type EstadoTorneo = 'PROGRAMADO' | 'EN_CURSO' | 'FINALIZADO' | 'ARCHIVADO' | 'CANCELADO';
export type EstadoPartido = 'PROGRAMADO' | 'EN_CURSO' | 'FINALIZADO' | 'SUSPENDIDO' | 'POSTERGADO' | 'CANCELADO';

// Tipos de acción para vóley (modelo de eventos inmutables, Sección 10.3 del spec)
export type TipoAccion =
  | 'PUNTO'               // Punto anotado por un equipo
  | 'ROTACION'            // Rotación de posiciones (generada automáticamente por PUNTO)
  | 'SUSTITUCION'         // Sustitución regular (entra/sale jugador)
  | 'LIBERO_ENTRA'        // Líbero entra a la cancha (no cuenta como sustitución)
  | 'LIBERO_SALE'         // Líbero sale de la cancha
  | 'SANCION'             // Sanción disciplinaria (tarjeta amarilla/roja/expulsión/W.O.)
  | 'TIEMPO_SOLICITADO'   // Tiempo técnico solicitado por un equipo
  | 'TIEMPO_TECNICO'      // Tiempo técnico automático (pts 8 o 16, si está configurado)
  | 'INICIO_SET'          // Inicio de set — registra hora y equipo que saca primero
  | 'FIN_SET'             // Fin de set — registra hora y resultado
  | 'WO'                  // Walkover de set o partido
  // ── Stats avanzadas (planilla avanzada, no afectan puntuación) ──
  | 'STAT_ACE'                 // Ace (saque punto directo)
  | 'STAT_ERROR_SAQUE'         // Error de saque
  | 'STAT_ATAQUE'              // Ataque (kill)
  | 'STAT_ATAQUE_POSITIVO'     // Ataque positivo (no kill pero coloca al rival en dificultad)
  | 'STAT_ERROR_ATAQUE'        // Error de ataque
  | 'STAT_BLOQUEO'             // Bloqueo efectivo
  | 'STAT_ERROR_BLOQUEO'       // Error de bloqueo
  | 'STAT_RECEPCION'           // Recepción regular
  | 'STAT_RECEPCION_EXCELENTE';// Recepción excelente (perfecto)

// Planilla Básica vs. Avanzada (Sección 2.1 del spec)
export type TipoPlanilla = 'basica' | 'avanzada';

// Posiciones en la cancha (I a VI en sentido horario, I = zona saque trasera derecha)
export type PosicionCancha = 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';

// Modo de control de rotaciones (Sección 5.1)
export type ControlRotaciones = 'solo_visual' | 'alerta_soft' | 'estricto';

// Numeración de camisetas (Sección 3)
export type NumeracionValida = 'libre' | '1-99' | '1-20';

// Tipos de sanción en el partido (Sección 7)
export type TipoSancionPartido =
  | 'AMARILLA'        // Advertencia — no genera punto
  | 'ROJA'            // Penalización — punto + saque para rival
  | 'AMARILLA_ROJA'   // Expulsión del set — abandona área del set
  | 'ROJA_ROJA'       // Descalificación — abandona el recinto
  | 'WO_SET'          // Walkover de set — resultado forzado
  | 'WO_PARTIDO';     // Walkover de partido — resultado forzado

// A quién aplica una sanción (vóley: jugador, entrenador, asistente DT, delegado, aficionado)
export type SancionadoTipo = 'jugador' | 'entrenador' | 'asistente' | 'delegado' | 'aficionado';

// Tipo de walkover
export type TipoWO = 'set' | 'partido';

// Estado del entrenador / técnico (para UI)
export interface TecnicoEstado {
  amarillas: number;
  rojas: number;
  expulsado_set: boolean;   // amarilla+roja: fuera del área por el set
  descalificado: boolean;    // roja+roja: fuera del recinto
}

// Base entity interface
export interface BaseEntity {
  id: string;
  created_at: string;
  updated_at?: string;
}

// ============================================
// Multi-Tenant Entities
// ============================================

// Configuración visual de la organización (branding)
export interface OrgConfig {
  color_primario?: string;
  color_secundario?: string;
  color_fondo?: string;
  color_header?: string;
  color_texto?: string;
  logo_url?: string;
  favicon_url?: string;
  mostrar_powered_by?: boolean;
}

// Organización (Asociación/Federación)
export interface Organizacion extends BaseEntity {
  nombre: string;
  slug: string;
  subdominio?: string | null;
  dominio_propio?: string | null;
  descripcion?: string;
  logo_url?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  sitio_web?: string;
  activa: boolean;
  estadisticas_avanzadas_habilitadas?: boolean;
  config?: OrgConfig | null;
  // Límites del plan (match DB column names)
  limite_torneos: number;
  limite_clubes: number;
  limite_jugadores: number;
  limite_partidos_mes?: number;
  // Counters
  torneos_count?: number;
  clubes_count?: number;
  jugadores_count?: number;
  plan: PlanOrganizacion;
}

// Usuario del sistema
export interface Usuario extends BaseEntity {
  auth_id?: string;
  email: string;
  nombre: string;
  apellido?: string;
  telefono?: string;
  avatar_url?: string;
  rol: RolUsuario;
  organizacion_id?: string;
  club_id?: string;
  activo: boolean;
  ultimo_acceso?: string;
}

// Usuario con datos expandidos
export interface UsuarioConOrg extends Usuario {
  organizacion?: Organizacion;
}

// Categoría (definida por la organización con rangos de año de nacimiento)
export interface Categoria extends BaseEntity {
  organizacion_id: string;
  nombre: string;
  genero?: 'masculino' | 'femenino' | 'mixto';
  anio_nacimiento_desde?: number;
  anio_nacimiento_hasta?: number;
  activa: boolean;
  // Límites de jugadores
  max_jugadores_lista?: number;
  max_jugadores_partido?: number;
  jugadores_minimos?: number;
  // Configuración de refuerzos
  permite_refuerzos: boolean;
  refuerzo_anio_desde?: number;
  refuerzo_anio_hasta?: number;
  max_refuerzos_lista?: number;
  max_refuerzos_partido?: number;
  max_refuerzos_set?: number;        // máx en cancha por set (vóley)
  refuerzo_sets_consecutivos?: boolean;
  max_sets_refuerzo?: number;
}

// Resultado de detección automática de refuerzo
export type StatusJugadorCategoria = 'normal' | 'refuerzo' | 'rechazado';

export interface ResultadoStatusJugador {
  status: StatusJugadorCategoria;
  motivo?: string;
}

// Club
export interface Club extends BaseEntity {
  organizacion_id: string;
  nombre: string;
  nombre_corto?: string;
  escudo_url?: string;
  direccion?: string;
  maps_url?: string;
  telefono?: string;
  email?: string;
  sitio_web?: string;
  colores_primario: string;
  colores_secundario: string;
  fecha_fundacion?: string;
  activo: boolean;
}

// Club con estadísticas
export interface ClubConStats extends Club {
  organizacion_nombre?: string;
  jugadores_count: number;
  entrenadores_count: number;
  equipos_count: number;
}

// Relación usuario-club
export interface UsuarioClub extends BaseEntity {
  usuario_id: string;
  club_id: string;
  es_principal: boolean;
  puede_editar_plantilla: boolean;
  puede_operar_partidos: boolean;
}

// Entrenador
export interface Entrenador extends BaseEntity {
  equipo_id: string;
  organizacion_id: string;
  nombre: string;
  apellido: string;
  dni?: string;
  fecha_nacimiento?: string;
  telefono?: string;
  email?: string;
  foto_url?: string;
  licencia_entrenador?: string;
  licencia_vencimiento?: string;
  certificado_medico_url?: string;
  certificado_medico_vencimiento?: string;
  rol?: string; // 'principal' | 'asistente' | 'preparador_fisico'
  activo: boolean;
  licencia?: string; // Alias para licencia_entrenador
}

// ============================================
// Entidades de Torneo (Vóley)
// ============================================

// Tipo de torneo
export type TipoTorneo = 'liga' | 'copa';

// Configuración del torneo de vóley (Sección 3 del spec)
// Almacenada como JSONB en BD
export interface TorneoConfig {
  // ── REGLAMENTO GENERAL ──
  libero_activo: boolean;                     // ¿Se juega con líbero?
  cantidad_liberos: 1 | 2;                   // Cuántos líberos (si activo)
  sets_para_ganar: 2 | 3;                    // 2 de 3 ó 3 de 5
  puntos_set_regular: number;                // Default: 25
  puntos_set_decisivo: number;               // Default: 15
  diferencia_minima: 1 | 2;                  // Ventaja mínima para ganar (default: 2)

  // ── TIEMPOS Y SUSTITUCIONES ──
  tiempos_tecnicos_automaticos: boolean;     // TT automáticos en pts 8 y 16
  tiempos_solicitados_por_set: number;       // Default: 2
  sustituciones_max_por_set: number;         // Default: 6

  // ── CONTROL REGLAMENTARIO (solo Avanzada) ──
  control_rotaciones: ControlRotaciones;     // 'solo_visual' | 'alerta_soft' | 'estricto'
  validacion_posicion_libero: ControlRotaciones;
  libero_puede_sacar: boolean;              // Default: false

  // ── JUGADORES Y ESTADÍSTICAS ──
  numeracion_valida: NumeracionValida;      // 'libre' | '1-99' | '1-20'
  estadisticas_avanzadas: boolean;          // Requiere estadístico en mesa

  // ── PUNTAJE TABLA ──
  puntos_victoria: number;                  // Default: 3
  puntos_derrota: number;                   // Default: 0
  puntos_nopresentarse: number;             // Default: 0 (para el que no se presenta)
  score_nopresentarse_sets: number;         // Sets forzados para el ganador (default: 3)

  // ── COPA ──
  formato_copa?: 'eliminacion_simple' | 'series';
  partidos_por_serie?: 1 | 3 | 5 | 7;
  partidos_ida_vuelta: boolean;

  // ── ACUMULACIÓN DE SANCIONES ──
  rojas_para_suspension?: number;           // Tarjetas rojas en torneo → suspensión (default: 2)
  partidos_suspension_por_rojas?: number;   // Cuántos partidos suspendido (default: 1)
  descalificaciones_para_suspension?: number;
  partidos_suspension_por_descalificacion?: number;
  amarillas_para_roja_automatica?: number;  // Amarillas acumuladas entre partidos
}

// Torneo
export interface Torneo extends BaseEntity {
  organizacion_id?: string;
  nombre: string;
  tipo?: TipoTorneo;
  categoria: string;
  categoria_id?: string;
  temporada: string;
  descripcion?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  fecha_limite_inscripcion?: string;
  estado: EstadoTorneo;
  config?: TorneoConfig | null;
  puntos_victoria: number;
  puntos_derrota: number;
  // Grouped categories
  grupo_id?: string | null;
  liga_origen_id?: string | null;
}

// Equipo
export interface Equipo extends BaseEntity {
  organizacion_id?: string;
  torneo_id: string;
  club_id?: string;
  nombre: string;
  nombre_corto?: string;
  club?: string;
  escudo_url?: string;
  color_primario?: string;
  color_secundario?: string;
}

// Jugador
export interface Jugador extends BaseEntity {
  organizacion_id?: string;
  equipo_id: string;
  categoria_id?: string;
  credencial?: string;
  numero_camiseta: number;
  nombre: string;
  apellido: string;
  dni?: string;
  fecha_nacimiento?: string;
  telefono?: string;
  email?: string;
  direccion?: string;
  instagram?: string;
  foto_url?: string;
  dni_foto_url?: string;
  certificado_medico_url?: string;
  certificado_medico_vencimiento?: string;
  ficha_federativa?: string;
  categoria?: string;
  posicion?: string;           // posición preferida en la cancha
  altura?: number;
  peso?: number;
  es_capitan: boolean;
  es_vicecapitan?: boolean;
  es_libero?: boolean;         // Jugador registrado como líbero del equipo
  es_refuerzo: boolean;
  activo: boolean;
}

// ============================================
// Alineación y Rotaciones (Vóley)
// ============================================

// Alineación inicial de un set (posiciones I a VI)
export interface AlineacionSet {
  partido_id: string;
  equipo_id: string;
  numero_set: number;
  posicion_i: string;    // jugador_id (nombres en minúscula — PostgreSQL sin comillas)
  posicion_ii: string;
  posicion_iii: string;
  posicion_iv: string;
  posicion_v: string;
  posicion_vi: string;
  equipo_saca_primero: boolean;  // ¿Este equipo saca el primer punto del set?
}

// Estado de rotación actual durante el set (array de 6 jugador_ids en posiciones I-VI)
export type RotacionActual = [string, string, string, string, string, string];

// Estado del líbero durante el partido (Sección 5.2)
export interface LiberoState {
  jugador_id: string;          // ID del jugador líbero
  par_jugador_id: string | null; // Par fijado (null hasta primera entrada)
  en_cancha: boolean;
  posicion_actual: PosicionCancha | null;
  ultimo_rally_out: number;    // Número de acción en que salió (para validar rally mínimo)
  entradas: LiberoEntrada[];
}

export interface LiberoEntrada {
  accion_id: string;
  jugador_par_id: string;      // El jugador que reemplazó al entrar
  posicion: PosicionCancha;
  marcador_local: number;
  marcador_visitante: number;
  set: number;
}

// ============================================
// Partido (Vóley)
// ============================================

export interface Partido extends BaseEntity {
  organizacion_id?: string;
  torneo_id?: string;
  equipo_local_id: string | null;
  equipo_visitante_id: string | null;

  // ── Datos del partido ──
  fecha: string;
  hora?: string;
  lugar?: string;
  maps_url?: string;
  jornada?: number;
  fase?: string;
  estado: EstadoPartido;

  // ── Marcador ──
  set_actual: number;             // Set en curso (1-5)
  sets_local: number;             // Sets ganados por local
  sets_visitante: number;
  puntos_por_set: PuntosPorSet;   // Puntos de cada equipo en cada set

  // ── Tipo de planilla ──
  tipo_planilla: TipoPlanilla;    // 'basica' | 'avanzada'

  // ── Cuerpo arbitral y mesa (Sección 8) ──
  arbitro_principal?: string;         // Árbitro 1° (obligatorio para cerrar)
  arbitro_principal_matricula?: string;
  arbitro_2?: string;                 // Árbitro 2° (opcional)
  arbitro_2_matricula?: string;
  scorer_id?: string;                 // Usuario scorer (opcional)
  scorer_nombre?: string;             // Scorer oficial registrado en planilla
  asistente_scorer_nombre?: string;   // Para estadístico (planilla avanzada)
  juez_linea_1?: string;
  juez_linea_2?: string;
  juez_linea_3?: string;
  juez_linea_4?: string;
  delegado_mesa?: string;
  delegado_mesa_club?: string;

  // ── Horas de sets (Sección 9) ──
  hora_inicio_sets: string[];    // ISO timestamps por set [set1, set2, ...]
  hora_fin_sets: string[];       // ISO timestamps por set

  // ── Sorteo inicial ──
  lado_cancha_local?: 'norte' | 'sur' | 'este' | 'oeste' | null;

  // ── Seguridad ──
  clave_planilla?: string;        // PIN de 6 dígitos para acceso a planilla

  // ── Cierre y revisión ──
  observaciones?: string;
  informe_arbitral?: string;
  bajo_protesta?: string;
  resultado_en_revision?: boolean;

  // ── Walkover ──
  walkover?: 'local' | 'visitante' | null;

  // ── Copa/Series ──
  fase_copa?: string;
  numero_partido_copa?: number;
  serie_id?: string;
  numero_partido_serie?: number;

  // ── Oficiales de mesa (FK) ──
  planillero_oficial_id?: string;
  juez_1_id?: string;
  juez_2_id?: string;
  juez_3_id?: string;

  // ── Capitanes y entrenadores ──
  capitan_local_id?: string;
  capitan_visitante_id?: string;
  entrenador_local_id?: string;
  entrenador_visitante_id?: string;

  // ── Firmas de cierre ──
  firma_arbitro_principal?: boolean;
  firma_arbitro_2?: boolean;
  firma_scorer?: boolean;
  firma_capitan_local?: boolean;
  firma_capitan_visitante?: boolean;

  // ── Config del torneo (populated at load time from Torneo.config) ──
  config_torneo?: TorneoConfig | null;
}

// Puntos por set para ambos equipos
export interface PuntosPorSet {
  local: number[];      // Puntos del equipo local en cada set [set1, set2, ...]
  visitante: number[];  // Puntos del equipo visitante en cada set
}

// ============================================
// Acciones / Eventos (modelo inmutable, Sección 10.3)
// ============================================

export interface Accion extends BaseEntity {
  organizacion_id?: string;
  partido_id: string;
  equipo_id: string;
  jugador_id?: string | null;
  tipo: TipoAccion;
  numero_set: number;             // En qué set ocurrió (en vez de "cuarto")
  valor: number;                  // Uso genérico (puntos locales en PUNTO, etc.)
  timestamp_local: string;
  timestamp_servidor?: string;
  cliente_id?: string;
  anulada: boolean;
  notas?: string;

  // Campos específicos por tipo de acción:
  puntos_local?: number | null;       // Marcador al momento del evento
  puntos_visitante?: number | null;
  sets_local?: number | null;
  sets_visitante?: number | null;

  // SUSTITUCION
  jugador_entra_id?: string | null;
  jugador_sale_id?: string | null;

  // LIBERO_ENTRA
  jugador_libero_par_id?: string | null;   // El jugador par del líbero

  // ROTACION — array JSON con los 6 jugador_ids en orden I-VI
  posiciones_nuevas?: string | null;       // JSON: [jugId_I, jugId_II, ..., jugId_VI]

  // SANCION
  tipo_sancion?: TipoSancionPartido | null;
  sancionado_tipo?: SancionadoTipo | null;
  sancionado_id?: string | null;           // jugador_id o entrenador_id

  // INICIO_SET / FIN_SET
  hora_set?: string | null;                // HH:MM
  equipo_saca_id?: string | null;          // Quién saca en INICIO_SET

  // WO
  tipo_wo?: TipoWO | null;
  motivo_wo?: string | null;

  // TIEMPO_TECNICO
  punto_tecnico?: 8 | 16 | null;
}

// ============================================
// Participación en partido (estadísticas de vóley)
// ============================================

export interface ParticipacionPartido extends BaseEntity {
  partido_id: string;
  jugador_id: string;
  equipo_id: string;
  numero_set: number;       // Stats por set (o 0 = totales del partido)
  es_titular: boolean;
  es_libero: boolean;
  participo: boolean;

  // ── Stats básicas (disponibles en planilla Básica y Avanzada) ──
  sustituciones: number;

  // ── Stats planilla Básica: solo desde acciones de punto ──
  aces: number;              // Saques directos (punto con saque sin toque rival)
  errores_saque: number;     // Saques fallados (punto rival en saque propio)

  // ── Stats planilla Avanzada (requiere estadístico en mesa) ──
  ataques: number;
  ataques_positivos: number; // Puntos directos de ataque
  errores_ataque: number;
  bloqueos: number;          // Puntos directos de bloqueo
  errores_bloqueo: number;
  recepciones: number;
  recepciones_excelente: number;
  recepciones_positivas: number;
  recepciones_error: number;
  defensas: number;
  colocaciones: number;

  // ── Disciplina ──
  tarjetas_amarillas: number;
  tarjetas_rojas: number;
  expulsado_set: number | null;     // Número de set en que fue expulsado (amarilla+roja)
  descalificado: boolean;           // roja+roja: descalificado del partido

  // ── Sanciones recibidas por el rival (para estadísticas) ──
  puntos_por_sancion_rival?: number;
}

// ============================================
// Jugador en partido (UI — estado en vivo)
// ============================================

export interface JugadorEnPartido extends Jugador {
  // Estado de sanciones en este partido
  tarjetas_amarillas: number;
  tarjetas_rojas: number;
  expulsado_set: boolean;     // amarilla+roja en el set actual
  descalificado: boolean;     // roja+roja: fuera del partido

  // Stats básicas computadas desde acciones
  aces: number;
  errores_saque: number;

  // Stats avanzadas (solo planilla avanzada)
  ataques?: number;
  ataques_positivos?: number;
  errores_ataque?: number;
  bloqueos?: number;
  errores_bloqueo?: number;
  recepciones?: number;
  recepciones_excelente?: number;
  recepciones_positivas?: number;
  recepciones_error?: number;
  defensas?: number;
  colocaciones?: number;

  // Estado en cancha
  en_cancha: boolean;
  es_titular_set_actual: boolean;
  posicion_actual: PosicionCancha | null;
  es_libero_activo: boolean;     // Es el líbero designado para este partido

  participo: boolean;
}

// ============================================
// View types (para datos computados)
// ============================================

export interface TablaPosicion {
  equipo_id: string;
  torneo_id: string;
  equipo_nombre: string;
  escudo_url?: string;
  pj: number;
  pg: number;
  pp: number;
  ppi?: number;  // perdidos por presentación incompleta
  // Sets
  sets_favor: number;
  sets_contra: number;
  // Puntos
  pf: number;    // puntos favor (totales de todos los sets)
  pc: number;    // puntos contra
  dif: number;
  pts_deducidos?: number;
  pts: number;
  posicion: number;
}

export interface MarcadorPartido {
  partido_id: string;
  torneo_id?: string;
  estado: EstadoPartido;
  set_actual: number;
  fecha: string;
  hora?: string;
  lugar?: string;
  jornada?: string;
  observaciones?: string;

  local_id: string;
  local_nombre: string;
  local_nombre_corto?: string;
  local_escudo?: string;
  sets_local: number;
  puntos_set_actual_local: number;

  visitante_id: string;
  visitante_nombre: string;
  visitante_nombre_corto?: string;
  visitante_escudo?: string;
  sets_visitante: number;
  puntos_set_actual_visitante: number;

  puntos_por_set: PuntosPorSet;

  torneo_nombre?: string;
  torneo_categoria?: string;

  // Copa fields
  fase_copa?: string;
  numero_partido_copa?: number;
  serie_id?: string;
  numero_partido_serie?: number;

  resultado_en_revision?: boolean;
}

// Stats para SuperAdmin
export interface StatsGlobales {
  total_organizaciones: number;
  total_usuarios: number;
  total_clubes: number;
  total_torneos: number;
  partidos_en_curso: number;
  partidos_finalizados: number;
  total_jugadores: number;
}

// Stats de organización
export interface OrganizacionConStats extends Organizacion {
  usuarios_count: number;
  clubes_count: number;
  torneos_count: number;
  jugadores_count: number;
  partidos_en_curso: number;
}

// ============================================
// UI / App types
// ============================================

// Para el selector de equipo activo
export type EquipoActivo = 'local' | 'visitante';

// Estado de conexión
export type ConnectionStatus = 'online' | 'offline' | 'syncing';

// Acción pendiente de sincronización (offline queue)
export interface AccionPendiente {
  id: string;
  accion: Omit<Accion, 'id' | 'created_at' | 'timestamp_servidor'>;
  timestamp: number;
  intentos: number;
}

// Respuesta de función RPC
export interface RegistrarAccionParams {
  p_partido_id: string;
  p_equipo_id: string;
  p_jugador_id: string | null;
  p_tipo: TipoAccion;
  p_numero_set: number;
  p_timestamp_local: string;
  p_cliente_id?: string;
}

// Helper: nombre del set para mostrar en UI
export function getNombreSet(numeroSet: number): string {
  return `Set ${numeroSet}`;
}

// ============================================
// Auth Context
// ============================================

export interface AuthState {
  usuario: Usuario | null;
  organizacion: Organizacion | null;
  clubes: Club[];
  loading: boolean;
  error: string | null;
}

// ============================================
// Form types
// ============================================

export interface CreateOrganizacionForm {
  nombre: string;
  slug: string;
  descripcion?: string;
  email?: string;
  telefono?: string;
  direccion?: string;
  sitio_web?: string;
  limite_torneos?: number;
  limite_clubes?: number;
  limite_jugadores?: number;
  limite_partidos_mes?: number;
  plan?: PlanOrganizacion;
}

export interface CreateUsuarioForm {
  email: string;
  password: string;
  nombre: string;
  apellido?: string;
  telefono?: string;
  rol: RolUsuario;
  organizacion_id?: string;
}

export interface CreateClubForm {
  organizacion_id: string;
  nombre: string;
  nombre_corto?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  sitio_web?: string;
  colores_primario?: string;
  colores_secundario?: string;
  fecha_fundacion?: string;
}

export interface CreateEntrenadorForm {
  equipo_id: string;
  organizacion_id: string;
  nombre: string;
  apellido: string;
  dni?: string;
  fecha_nacimiento?: string;
  telefono?: string;
  email?: string;
  licencia_entrenador?: string;
  licencia_vencimiento?: string;
  rol?: string;
}

export interface CreateCategoriaForm {
  organizacion_id: string;
  nombre: string;
  genero?: 'masculino' | 'femenino' | 'mixto';
  anio_nacimiento_desde?: number;
  anio_nacimiento_hasta?: number;
  jugadores_minimos?: number;
  permite_refuerzos?: boolean;
  refuerzo_anio_desde?: number;
  refuerzo_anio_hasta?: number;
  max_refuerzos_lista?: number;
  max_refuerzos_partido?: number;
  max_refuerzos_set?: number;
  refuerzo_sets_consecutivos?: boolean;
  max_sets_refuerzo?: number;
}

export interface CreateTorneoForm {
  organizacion_id?: string;
  nombre: string;
  categoria: string;
  categoria_id?: string;
  temporada: string;
  descripcion?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  fecha_limite_inscripcion?: string;
  tipo_planilla?: TipoPlanilla;
}

export interface CreateEquipoForm {
  torneo_id: string;
  club_id?: string;
  nombre: string;
  nombre_corto?: string;
  color_primario?: string;
  color_secundario?: string;
}

export interface CreateJugadorForm {
  equipo_id: string;
  organizacion_id?: string;
  categoria_id?: string;
  numero_camiseta: number;
  nombre: string;
  apellido: string;
  credencial?: string;
  dni: string;
  fecha_nacimiento: string;
  telefono?: string;
  email?: string;
  es_capitan?: boolean;
  es_vicecapitan?: boolean;
  es_libero?: boolean;
  es_refuerzo?: boolean;
}

export interface CreatePartidoForm {
  torneo_id: string;
  equipo_local_id: string;
  equipo_visitante_id: string;
  fecha: string;
  hora?: string;
  lugar?: string;
  jornada?: number;
  fase?: string;
  organizacion_id?: string;
  tipo_planilla?: TipoPlanilla;
}

// ============================================
// Oficiales de Mesa y Jueces
// ============================================

export interface OficialMesa extends BaseEntity {
  organizacion_id: string;
  nombre: string;
  apellido: string;
  dni?: string;
  telefono?: string;
  email?: string;
  activo: boolean;
}

export interface Juez extends BaseEntity {
  organizacion_id: string;
  nombre: string;
  apellido: string;
  dni?: string;
  telefono?: string;
  email?: string;
  matricula?: string;
  categoria?: string;
  activo: boolean;
}

export interface CreateOficialMesaForm {
  organizacion_id?: string;
  nombre: string;
  apellido: string;
  dni?: string;
  telefono?: string;
  email?: string;
}

export interface CreateJuezForm {
  organizacion_id?: string;
  nombre: string;
  apellido: string;
  dni?: string;
  telefono?: string;
  email?: string;
  matricula?: string;
  categoria?: string;
}

// ============================================
// Llegadas de Jueces (Judge Arrivals)
// ============================================

export type RolJuez = 'principal' | 'auxiliar_1' | 'auxiliar_2';

export interface LlegadaJuez extends BaseEntity {
  organizacion_id: string;
  partido_id: string;
  juez_id: string;
  rol: RolJuez;
  hora_llegada: string;
  partido_iniciado: boolean;
  registrado_por?: string;
}

export interface LlegadaJuezConDatos extends LlegadaJuez {
  juez?: { nombre: string; apellido: string; matricula?: string; categoria?: string };
  partido?: { fecha: string; hora?: string; estado: EstadoPartido; equipo_local: { nombre_corto?: string; nombre: string }; equipo_visitante: { nombre_corto?: string; nombre: string } };
}

// ============================================
// Sanciones Disciplinarias (entre torneos)
// ============================================

export type EstadoSancion = 'PENDIENTE_REVISION' | 'NOTIFICADA' | 'DESCARGO_PRESENTADO' | 'RESUELTA' | 'CUMPLIDA' | 'ANULADA';
export type OrigenSancion = 'AUTOMATICA' | 'MANUAL';
export type TipoSancion = 'SUSPENSION' | 'AMONESTACION' | 'DEDUCCION_PUNTOS';

export interface Sancion extends BaseEntity {
  organizacion_id: string;
  partido_id?: string;
  torneo_id?: string;
  categoria_id?: string;
  jugador_id?: string;
  entrenador_id?: string;
  equipo_id: string;
  tipo: TipoSancion;
  motivo: string;
  origen: OrigenSancion;
  partidos_sancion: number;
  partidos_cumplidos: number;
  puntos_sancion?: number;
  estado: EstadoSancion;
  notificacion_texto?: string;
  fecha_notificacion?: string;
  plazo_descargo?: string;
  descargo?: string;
  fecha_descargo?: string;
  resolucion?: string;
  fecha_resolucion?: string;
}

export interface SancionConDatos extends Sancion {
  jugador?: { nombre: string; apellido: string; numero_camiseta?: number };
  entrenador?: { nombre: string; apellido: string };
  equipo?: { nombre: string; nombre_corto?: string; escudo_url?: string };
  partido?: { fecha: string; equipo_local: { nombre_corto: string }; equipo_visitante: { nombre_corto: string } };
  torneo?: { nombre: string };
  categoria?: { nombre: string };
}

// ============================================
// Informes Arbitrales
// ============================================

export type EstadoInforme = 'BORRADOR' | 'NOTIFICADO' | 'RESUELTO' | 'ARCHIVADO';
export type OrigenInforme = 'PLANILLA' | 'MANUAL';

export interface InformeArbitral extends BaseEntity {
  organizacion_id: string;
  partido_id?: string;
  origen: OrigenInforme;
  titulo: string;
  descripcion: string;
  estado: EstadoInforme;
  equipo_1_id?: string;
  equipo_2_id?: string;
  arbitro_nombre?: string;
  descargo_equipo_1?: string;
  fecha_descargo_equipo_1?: string;
  descargo_equipo_2?: string;
  fecha_descargo_equipo_2?: string;
  fecha_notificacion?: string;
  plazo_descargo?: string;
  resolucion?: string;
  fecha_resolucion?: string;
}

export interface InformeConDatos extends InformeArbitral {
  partido?: { id: string; fecha: string; sets_local: number; sets_visitante: number; resultado_en_revision?: boolean; equipo_local: { nombre_corto: string }; equipo_visitante: { nombre_corto: string } };
  equipo_1?: { nombre: string; nombre_corto?: string };
  equipo_2?: { nombre: string; nombre_corto?: string };
}

// ============================================
// Grupo de Categorías Formativas
// ============================================

export interface GrupoCategorias extends BaseEntity {
  organizacion_id: string;
  nombre: string;
  temporada?: string;
  descripcion?: string;
  tipo: TipoTorneo;
  estado: EstadoTorneo;
  participacion_obligatoria: boolean;
  config?: TorneoConfig | null;
  fecha_inicio?: string;
  fecha_fin?: string;
}

export interface GrupoCategoriaTorneo {
  id: string;
  grupo_id: string;
  torneo_id: string;
  categoria_id: string;
  orden: number;
  cuenta_para_general: boolean;
  hora_inicio?: string;
  torneo?: Torneo;
  categoria?: { id: string; nombre: string };
}

export interface TablaGeneralPosicion {
  grupo_id: string;
  equipo_id: string;
  equipo_nombre: string;
  nombre_corto: string;
  escudo_url?: string | null;
  pj: number;
  pg: number;
  pp: number;
  pf: number;
  pc: number;
  dif: number;
  pts: number;
  posicion: number;
  por_categoria?: {
    categoria_nombre: string;
    torneo_id: string;
    pts: number;
    pj: number;
    pg: number;
    pp: number;
  }[];
}

export interface CreateGrupoCategoriasForm {
  nombre: string;
  tipo: TipoTorneo;
  descripcion?: string;
  participacion_obligatoria: boolean;
  fecha_inicio?: string;
  fecha_fin?: string;
  config?: Partial<TorneoConfig>;
  categorias: {
    categoria_id: string;
    cuenta_para_general: boolean;
    orden: number;
    hora_inicio?: string;
  }[];
}

// ============================================
// Estadísticas Acumuladas (cross-tournament)
// ============================================

export interface EstadisticasTorneoJugador {
  id: string;
  organizacion_id: string;
  torneo_id: string | null;
  torneo_nombre: string;
  temporada: string | null;
  categoria: string | null;
  categoria_id: string | null;
  equipo_nombre: string;
  jugador_dni: string;
  jugador_nombre: string;
  jugador_apellido: string;
  partidos_jugados: number;
  // Stats básicas vóley
  aces: number;
  errores_saque: number;
  // Stats avanzadas vóley
  ataques: number;
  ataques_positivos: number;
  errores_ataque: number;
  bloqueos: number;
  errores_bloqueo: number;
  recepciones: number;
  recepciones_excelente: number;
  recepciones_positivas: number;
  recepciones_error: number;
  defensas: number;
  colocaciones: number;
  // Disciplina
  tarjetas_amarillas: number;
  tarjetas_rojas: number;
  created_at: string;
}

export interface EstadisticasAcumuladasJugador {
  id: string;
  organizacion_id: string;
  jugador_dni: string;
  jugador_nombre: string;
  jugador_apellido: string;
  torneos_jugados: number;
  partidos_jugados: number;
  aces: number;
  errores_saque: number;
  ataques: number;
  ataques_positivos: number;
  errores_ataque: number;
  bloqueos: number;
  errores_bloqueo: number;
  recepciones: number;
  recepciones_excelente: number;
  recepciones_positivas: number;
  recepciones_error: number;
  defensas: number;
  colocaciones: number;
  tarjetas_amarillas: number;
  tarjetas_rojas: number;
  ultimo_torneo_nombre: string | null;
  updated_at: string;
}

// ============================================
// Helpers
// ============================================

// Genera URL de Google Maps desde una dirección
export function generarMapsUrl(direccion: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`;
}

// Devuelve el config de torneo con valores por defecto si no hay config
export function getConfigTorneo(config?: TorneoConfig | null): TorneoConfig {
  return {
    libero_activo: false,
    cantidad_liberos: 1,
    sets_para_ganar: 2,
    puntos_set_regular: 25,
    puntos_set_decisivo: 15,
    diferencia_minima: 2,
    tiempos_tecnicos_automaticos: false,
    tiempos_solicitados_por_set: 2,
    sustituciones_max_por_set: 6,
    control_rotaciones: 'solo_visual',
    validacion_posicion_libero: 'solo_visual',
    libero_puede_sacar: false,
    numeracion_valida: 'libre',
    estadisticas_avanzadas: false,
    puntos_victoria: 3,
    puntos_derrota: 0,
    puntos_nopresentarse: 0,
    score_nopresentarse_sets: 3,
    partidos_ida_vuelta: false,
    rojas_para_suspension: 2,
    partidos_suspension_por_rojas: 1,
    descalificaciones_para_suspension: 1,
    partidos_suspension_por_descalificacion: 1,
    ...config,
  };
}
