import { restDirect, signUpDirect } from './supabase';
import * as XLSX from 'xlsx';

export interface JugadorImport {
  nombre: string;
  apellido: string;
  numero_camiseta: number;
  dni?: string;
  fecha_nacimiento?: string;
  telefono?: string;
  email?: string;
  posicion?: string;
}

export interface ClubImport {
  nombre: string;
  nombre_corto?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  color_primario?: string;
  color_secundario?: string;
}

export interface UsuarioImport {
  email: string;
  nombre: string;
  apellido?: string;
  telefono?: string;
  rol: 'admin' | 'club';
  club_nombre?: string; // Para asociar al club por nombre
}

export interface ImportResult {
  success: number;
  errors: { row: number; error: string }[];
}

// Plantilla de ejemplo para descargar
const PLANTILLA_JUGADORES = [
  {
    nombre: 'Juan',
    apellido: 'Pérez',
    numero_camiseta: 10,
    dni: '12345678',
    fecha_nacimiento: '1995-05-15',
    telefono: '1155551234',
    email: 'juan@email.com',
    posicion: 'Base',
  },
  {
    nombre: 'Carlos',
    apellido: 'López',
    numero_camiseta: 23,
    dni: '23456789',
    fecha_nacimiento: '1998-10-20',
    telefono: '1155555678',
    email: 'carlos@email.com',
    posicion: 'Escolta',
  }
];

// Descargar plantilla de ejemplo
export function descargarPlantillaJugadores(): void {
  const ws = XLSX.utils.json_to_sheet(PLANTILLA_JUGADORES);
  
  // Ajustar ancho de columnas
  ws['!cols'] = [
    { wch: 15 }, // nombre
    { wch: 15 }, // apellido
    { wch: 8 },  // numero
    { wch: 12 }, // dni
    { wch: 12 }, // fecha_nacimiento
    { wch: 12 }, // telefono
    { wch: 25 }, // email
    { wch: 12 }, // posicion
  ];
  
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jugadores');
  
  XLSX.writeFile(wb, 'plantilla_jugadores.xlsx');
}

// Parsear archivo Excel
export async function parsearExcelJugadores(file: File): Promise<JugadorImport[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);
        
        const jugadores: JugadorImport[] = jsonData.map((row: any) => ({
          nombre: String(row.nombre || '').trim(),
          apellido: String(row.apellido || '').trim(),
          numero_camiseta: parseInt(row.numero_camiseta) || 0,
          dni: row.dni ? String(row.dni).trim() : undefined,
          fecha_nacimiento: row.fecha_nacimiento ? formatDate(row.fecha_nacimiento) : undefined,
          telefono: row.telefono ? String(row.telefono).trim() : undefined,
          email: row.email ? String(row.email).trim() : undefined,
          posicion: row.posicion ? String(row.posicion).trim() : undefined,
        }));
        
        resolve(jugadores);
      } catch (err) {
        reject(new Error('Error al leer el archivo Excel'));
      }
    };
    
    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsArrayBuffer(file);
  });
}

// Formatear fecha (Excel puede enviar número o string)
function formatDate(value: any): string | undefined {
  if (!value) return undefined;
  
  // Si es un número (serial de Excel)
  if (typeof value === 'number') {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) {
      return `${date.y}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`;
    }
  }
  
  // Si ya es string en formato YYYY-MM-DD
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  
  // Intentar parsear otros formatos
  const date = new Date(value);
  if (!isNaN(date.getTime())) {
    return date.toISOString().split('T')[0];
  }
  
  return undefined;
}

// Importar jugadores a un equipo
export async function importarJugadores(
  organizacionId: string,
  equipoId: string,
  jugadores: JugadorImport[]
): Promise<ImportResult> {
  const result: ImportResult = { success: 0, errors: [] };
  
  for (let i = 0; i < jugadores.length; i++) {
    const j = jugadores[i];
    const rowNum = i + 2; // +2 porque Excel empieza en 1 y tiene header
    
    // Validar campos obligatorios
    if (!j.nombre) {
      result.errors.push({ row: rowNum, error: 'Nombre requerido' });
      continue;
    }
    if (!j.apellido) {
      result.errors.push({ row: rowNum, error: 'Apellido requerido' });
      continue;
    }
    if (!j.numero_camiseta || j.numero_camiseta < 0 || j.numero_camiseta > 99) {
      result.errors.push({ row: rowNum, error: 'Número de camiseta inválido (0-99)' });
      continue;
    }
    
    // Verificar que el número no esté duplicado en el equipo
    const { data: existente } = await restDirect('jugadores', {
      method: 'GET',
      select: 'id',
      filters: { equipo_id: equipoId, numero_camiseta: j.numero_camiseta },
      single: true
    });

    if (existente) {
      result.errors.push({ row: rowNum, error: `Número ${j.numero_camiseta} ya existe en el equipo` });
      continue;
    }

    // Insertar jugador
    const { error } = await restDirect('jugadores', {
      method: 'POST',
      body: {
        organizacion_id: organizacionId,
        equipo_id: equipoId,
        nombre: j.nombre,
        apellido: j.apellido,
        numero_camiseta: j.numero_camiseta,
        dni: j.dni || null,
        fecha_nacimiento: j.fecha_nacimiento || null,
        telefono: j.telefono || null,
        email: j.email || null,
        posicion: j.posicion || null,
        activo: false,
      }
    });
    
    if (error) {
      result.errors.push({ row: rowNum, error: error.message });
    } else {
      result.success++;
    }
  }
  
  return result;
}

// Exportar jugadores de un equipo a Excel
export async function exportarJugadoresEquipo(equipoId: string, nombreEquipo: string): Promise<void> {
  const { data: jugadores } = await restDirect<any[]>('jugadores', {
    method: 'GET',
    select: 'nombre,apellido,numero_camiseta,dni,fecha_nacimiento,telefono,email,posicion,activo',
    filters: { equipo_id: equipoId },
    order: { column: 'numero_camiseta', ascending: true }
  });
  
  if (!jugadores || jugadores.length === 0) {
    alert('No hay jugadores para exportar');
    return;
  }
  
  const dataExport = jugadores.map(j => ({
    nombre: j.nombre,
    apellido: j.apellido,
    numero_camiseta: j.numero_camiseta,
    dni: j.dni || '',
    fecha_nacimiento: j.fecha_nacimiento || '',
    telefono: j.telefono || '',
    email: j.email || '',
    posicion: j.posicion || '',
    activo: j.activo ? 'SI' : 'NO',
  }));
  
  const ws = XLSX.utils.json_to_sheet(dataExport);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jugadores');
  
  XLSX.writeFile(wb, `jugadores_${nombreEquipo.replace(/\s+/g, '_')}.xlsx`);
}

// Exportar jugadores con filtros combinados (club + categoría)
interface ExportFiltros {
  organizacion_id: string;
  equipo_id?: string;
  categoria_id?: string;
}

interface CatInfo {
  id: string;
  nombre: string;
}

export async function exportarJugadoresFiltrados(filtros: ExportFiltros, nombreArchivo: string, categorias: CatInfo[]): Promise<void> {
  const filters: Record<string, any> = { organizacion_id: filtros.organizacion_id };
  if (filtros.equipo_id) filters.equipo_id = filtros.equipo_id;
  if (filtros.categoria_id) filters.categoria_id = filtros.categoria_id;

  const { data: jugadores } = await restDirect<any[]>('jugadores', {
    method: 'GET',
    select: 'nombre,apellido,numero_camiseta,dni,fecha_nacimiento,telefono,email,posicion,categoria_id,activo,equipo:equipos(nombre_corto)',
    filters,
    order: { column: 'apellido', ascending: true }
  });

  if (!jugadores || jugadores.length === 0) {
    alert('No hay jugadores para exportar');
    return;
  }

  const catMap = new Map(categorias.map(c => [c.id, c.nombre]));

  const dataExport = jugadores.map(j => ({
    nombre: j.nombre,
    apellido: j.apellido,
    numero_camiseta: j.numero_camiseta,
    club: j.equipo?.nombre_corto || '',
    categoria: j.categoria_id ? (catMap.get(j.categoria_id) || '') : '',
    dni: j.dni || '',
    fecha_nacimiento: j.fecha_nacimiento || '',
    telefono: j.telefono || '',
    email: j.email || '',
    posicion: j.posicion || '',
    activo: j.activo ? 'SI' : 'NO',
  }));

  const ws = XLSX.utils.json_to_sheet(dataExport);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jugadores');

  XLSX.writeFile(wb, `${nombreArchivo.replace(/\s+/g, '_')}.xlsx`);
}

// ============================================
// CLUBES (Equipos)
// ============================================

const PLANTILLA_CLUBES = [
  {
    nombre: 'Club Deportivo Ejemplo',
    nombre_corto: 'CDE',
    direccion: 'Av. Principal 123',
    telefono: '1155551234',
    email: 'contacto@clubejemplo.com',
    color_primario: '#0000FF',
    color_secundario: '#FFFFFF'
  },
  {
    nombre: 'Asociación Atlética Demo',
    nombre_corto: 'AAD',
    direccion: 'Calle Secundaria 456',
    telefono: '1155555678',
    email: 'info@aademo.com',
    color_primario: '#FF0000',
    color_secundario: '#000000'
  }
];

export function descargarPlantillaClubes(): void {
  const ws = XLSX.utils.json_to_sheet(PLANTILLA_CLUBES);

  ws['!cols'] = [
    { wch: 30 }, // nombre
    { wch: 10 }, // nombre_corto
    { wch: 30 }, // direccion
    { wch: 15 }, // telefono
    { wch: 30 }, // email
    { wch: 10 }, // color_primario
    { wch: 10 }, // color_secundario
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Clubes');

  XLSX.writeFile(wb, 'plantilla_clubes.xlsx');
}

export async function parsearExcelClubes(file: File): Promise<ClubImport[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });

        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);

        const clubes: ClubImport[] = jsonData.map((row: any) => ({
          nombre: String(row.nombre || '').trim(),
          nombre_corto: row.nombre_corto ? String(row.nombre_corto).trim() : undefined,
          direccion: row.direccion ? String(row.direccion).trim() : undefined,
          telefono: row.telefono ? String(row.telefono).trim() : undefined,
          email: row.email ? String(row.email).trim() : undefined,
          color_primario: row.color_primario ? String(row.color_primario).trim() : undefined,
          color_secundario: row.color_secundario ? String(row.color_secundario).trim() : undefined,
        }));

        resolve(clubes);
      } catch (err) {
        reject(new Error('Error al leer el archivo Excel'));
      }
    };

    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsArrayBuffer(file);
  });
}

export async function importarClubes(
  organizacionId: string,
  clubes: ClubImport[]
): Promise<ImportResult> {
  const result: ImportResult = { success: 0, errors: [] };

  // Load existing clubs once before the loop (instead of per-iteration)
  const checkResult = await restDirect('equipos', {
    method: 'GET',
    filters: { organizacion_id: organizacionId },
    select: 'id,nombre'
  });
  const existingNames = new Set(
    ((checkResult.data || []) as { id: string; nombre: string }[]).map(e => e.nombre.toLowerCase())
  );

  for (let i = 0; i < clubes.length; i++) {
    const c = clubes[i];
    const rowNum = i + 2;

    if (!c.nombre) {
      result.errors.push({ row: rowNum, error: 'Nombre requerido' });
      continue;
    }

    const existente = existingNames.has(c.nombre.toLowerCase());

    if (existente) {
      result.errors.push({ row: rowNum, error: `Club "${c.nombre}" ya existe` });
      continue;
    }

    const insertResult = await restDirect('equipos', {
      method: 'POST',
      body: {
        organizacion_id: organizacionId,
        nombre: c.nombre,
        nombre_corto: c.nombre_corto || c.nombre.substring(0, 3).toUpperCase(),
        direccion: c.direccion || null,
        telefono: c.telefono || null,
        email: c.email || null,
        color_primario: c.color_primario || null,
        color_secundario: c.color_secundario || null,
        activo: true,
      }
    });

    const error = insertResult.error;

    if (error) {
      result.errors.push({ row: rowNum, error: error.message });
    } else {
      result.success++;
      existingNames.add(c.nombre.toLowerCase()); // Prevent duplicates within same batch
    }
  }

  return result;
}

// ============================================
// USUARIOS
// ============================================

const PLANTILLA_USUARIOS = [
  {
    email: 'admin@ejemplo.com',
    nombre: 'Juan',
    apellido: 'Pérez',
    telefono: '1155551234',
    rol: 'admin',
    club_nombre: ''
  },
  {
    email: 'club@ejemplo.com',
    nombre: 'Carlos',
    apellido: 'López',
    telefono: '1155555678',
    rol: 'club',
    club_nombre: 'Club Deportivo Ejemplo'
  }
];

export function descargarPlantillaUsuarios(): void {
  const ws = XLSX.utils.json_to_sheet(PLANTILLA_USUARIOS);

  ws['!cols'] = [
    { wch: 30 }, // email
    { wch: 15 }, // nombre
    { wch: 15 }, // apellido
    { wch: 15 }, // telefono
    { wch: 10 }, // rol
    { wch: 30 }, // club_nombre
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Usuarios');

  XLSX.writeFile(wb, 'plantilla_usuarios.xlsx');
}

export async function parsearExcelUsuarios(file: File): Promise<UsuarioImport[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });

        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);

        const usuarios: UsuarioImport[] = jsonData.map((row: any) => ({
          email: String(row.email || '').trim().toLowerCase(),
          nombre: String(row.nombre || '').trim(),
          apellido: row.apellido ? String(row.apellido).trim() : undefined,
          telefono: row.telefono ? String(row.telefono).trim() : undefined,
          rol: (String(row.rol || '').trim().toLowerCase() === 'admin' ? 'admin' : 'club') as 'admin' | 'club',
          club_nombre: row.club_nombre ? String(row.club_nombre).trim() : undefined,
        }));

        resolve(usuarios);
      } catch (err) {
        reject(new Error('Error al leer el archivo Excel'));
      }
    };

    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsArrayBuffer(file);
  });
}

// Generate a unique temporary password per user (8 chars from a UUID).
// The admin receives the password in the import result to share with the user.
function generateTempPassword(): string {
  return crypto.randomUUID().slice(0, 8);
}

export interface ImportResultWithCredentials extends ImportResult {
  credentials: { email: string; tempPassword: string }[];
}

export async function importarUsuarios(
  organizacionId: string,
  usuarios: UsuarioImport[]
): Promise<ImportResultWithCredentials> {
  const result: ImportResultWithCredentials = { success: 0, errors: [], credentials: [] };

  // Cargar clubes de la organización para mapeo por nombre (usando restDirect para evitar freeze)
  const clubesResult = await restDirect('equipos', {
    method: 'GET',
    filters: { organizacion_id: organizacionId, activo: true },
    select: 'id,nombre'
  });

  const clubesMap = new Map((clubesResult.data || []).map((c: any) => [c.nombre.toLowerCase(), c.id]));

  for (let i = 0; i < usuarios.length; i++) {
    const u = usuarios[i];
    const rowNum = i + 2;

    // Validaciones
    if (!u.email) {
      result.errors.push({ row: rowNum, error: 'Email requerido' });
      continue;
    }
    if (!u.nombre) {
      result.errors.push({ row: rowNum, error: 'Nombre requerido' });
      continue;
    }
    if (!u.email.includes('@')) {
      result.errors.push({ row: rowNum, error: 'Email inválido' });
      continue;
    }

    // Si es rol club, debe tener club asociado
    let clubId: string | null = null;
    if (u.rol === 'club') {
      if (!u.club_nombre) {
        result.errors.push({ row: rowNum, error: 'Usuarios con rol "club" deben tener club_nombre' });
        continue;
      }
      clubId = clubesMap.get(u.club_nombre.toLowerCase()) as string || null;
      if (!clubId) {
        result.errors.push({ row: rowNum, error: `Club "${u.club_nombre}" no encontrado. Primero cargá el club o usá un nombre existente` });
        continue;
      }
    }

    // Verificar que no exista usuario con mismo email (usando restDirect)
    const checkResult = await restDirect('usuarios', {
      method: 'GET',
      filters: { email: u.email },
      select: 'id'
    });

    if (checkResult.data && checkResult.data.length > 0) {
      result.errors.push({ row: rowNum, error: `Email "${u.email}" ya registrado` });
      continue;
    }

    // Crear usuario en Supabase Auth con password temporal único
    const tempPassword = generateTempPassword();
    const { authId, error: authError } = await signUpDirect(u.email, tempPassword);

    if (authError || !authId) {
      result.errors.push({ row: rowNum, error: authError || 'Error creando auth user' });
      continue;
    }

    // Crear registro en tabla usuarios (usando restDirect)
    const insertResult = await restDirect('usuarios', {
      method: 'POST',
      body: {
        auth_id: authId,
        email: u.email,
        nombre: u.nombre,
        apellido: u.apellido || null,
        telefono: u.telefono || null,
        rol: u.rol,
        organizacion_id: organizacionId,
        club_id: clubId,
        activo: true,
      }
    });

    if (insertResult.error) {
      result.errors.push({ row: rowNum, error: insertResult.error.message });
    } else {
      result.success++;
      result.credentials.push({ email: u.email, tempPassword });
    }
  }

  return result;
}

// ============================================
// OFICIALES DE MESA (Planilleros / Relojeros)
// ============================================

export interface OficialMesaImport {
  nombre: string;
  apellido: string;
  dni?: string;
  telefono?: string;
  email?: string;
}

const PLANTILLA_OFICIALES = [
  {
    nombre: 'María',
    apellido: 'González',
    dni: '30123456',
    telefono: '1155551234',
    email: 'maria@email.com',
  },
  {
    nombre: 'Pedro',
    apellido: 'Rodríguez',
    dni: '31234567',
    telefono: '1155555678',
    email: 'pedro@email.com',
  },
];

export function descargarPlantillaOficiales(): void {
  const ws = XLSX.utils.json_to_sheet(PLANTILLA_OFICIALES);
  ws['!cols'] = [
    { wch: 15 }, // nombre
    { wch: 15 }, // apellido
    { wch: 12 }, // dni
    { wch: 15 }, // telefono
    { wch: 25 }, // email
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Oficiales');
  XLSX.writeFile(wb, 'plantilla_oficiales.xlsx');
}

export async function parsearExcelOficiales(file: File): Promise<OficialMesaImport[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);

        const oficiales: OficialMesaImport[] = jsonData.map((row: any) => ({
          nombre: String(row.nombre || '').trim(),
          apellido: String(row.apellido || '').trim(),
          dni: row.dni ? String(row.dni).trim() : undefined,
          telefono: row.telefono ? String(row.telefono).trim() : undefined,
          email: row.email ? String(row.email).trim() : undefined,
        }));
        resolve(oficiales);
      } catch {
        reject(new Error('Error al leer el archivo Excel'));
      }
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsArrayBuffer(file);
  });
}

export async function importarOficiales(
  organizacionId: string,
  oficiales: OficialMesaImport[]
): Promise<ImportResult> {
  const result: ImportResult = { success: 0, errors: [] };

  for (let i = 0; i < oficiales.length; i++) {
    const o = oficiales[i];
    const rowNum = i + 2;

    if (!o.nombre) { result.errors.push({ row: rowNum, error: 'Nombre requerido' }); continue; }
    if (!o.apellido) { result.errors.push({ row: rowNum, error: 'Apellido requerido' }); continue; }

    const { error } = await restDirect('oficiales_mesa', {
      method: 'POST',
      body: {
        organizacion_id: organizacionId,
        nombre: o.nombre,
        apellido: o.apellido,
        dni: o.dni || null,
        telefono: o.telefono || null,
        email: o.email || null,
        activo: true,
      }
    });

    if (error) {
      result.errors.push({ row: rowNum, error: error.message });
    } else {
      result.success++;
    }
  }
  return result;
}

export async function exportarOficiales(organizacionId: string): Promise<void> {
  const { data: oficiales } = await restDirect<any[]>('oficiales_mesa', {
    method: 'GET',
    select: 'nombre,apellido,dni,telefono,email,activo',
    filters: { organizacion_id: organizacionId },
    order: { column: 'apellido', ascending: true }
  });

  if (!oficiales || oficiales.length === 0) {
    alert('No hay oficiales para exportar');
    return;
  }

  const dataExport = oficiales.map(o => ({
    nombre: o.nombre,
    apellido: o.apellido,
    dni: o.dni || '',
    telefono: o.telefono || '',
    email: o.email || '',
    activo: o.activo ? 'SI' : 'NO',
  }));

  const ws = XLSX.utils.json_to_sheet(dataExport);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Oficiales');
  XLSX.writeFile(wb, 'oficiales_mesa.xlsx');
}

// ============================================
// JUECES (Árbitros)
// ============================================

export interface JuezImport {
  nombre: string;
  apellido: string;
  dni?: string;
  telefono?: string;
  email?: string;
  matricula?: string;
  categoria?: string;
}

const PLANTILLA_JUECES = [
  {
    nombre: 'Roberto',
    apellido: 'Fernández',
    dni: '28123456',
    telefono: '1155551234',
    email: 'roberto@email.com',
    matricula: 'ARB-001',
    categoria: 'Nacional',
  },
  {
    nombre: 'Laura',
    apellido: 'Martínez',
    dni: '32234567',
    telefono: '1155555678',
    email: 'laura@email.com',
    matricula: 'ARB-002',
    categoria: 'Regional',
  },
];

export function descargarPlantillaJueces(): void {
  const ws = XLSX.utils.json_to_sheet(PLANTILLA_JUECES);
  ws['!cols'] = [
    { wch: 15 }, // nombre
    { wch: 15 }, // apellido
    { wch: 12 }, // dni
    { wch: 15 }, // telefono
    { wch: 25 }, // email
    { wch: 12 }, // matricula
    { wch: 12 }, // categoria
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jueces');
  XLSX.writeFile(wb, 'plantilla_jueces.xlsx');
}

export async function parsearExcelJueces(file: File): Promise<JuezImport[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);

        const jueces: JuezImport[] = jsonData.map((row: any) => ({
          nombre: String(row.nombre || '').trim(),
          apellido: String(row.apellido || '').trim(),
          dni: row.dni ? String(row.dni).trim() : undefined,
          telefono: row.telefono ? String(row.telefono).trim() : undefined,
          email: row.email ? String(row.email).trim() : undefined,
          matricula: row.matricula ? String(row.matricula).trim() : undefined,
          categoria: row.categoria ? String(row.categoria).trim() : undefined,
        }));
        resolve(jueces);
      } catch {
        reject(new Error('Error al leer el archivo Excel'));
      }
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsArrayBuffer(file);
  });
}

export async function importarJueces(
  organizacionId: string,
  jueces: JuezImport[]
): Promise<ImportResult> {
  const result: ImportResult = { success: 0, errors: [] };

  for (let i = 0; i < jueces.length; i++) {
    const j = jueces[i];
    const rowNum = i + 2;

    if (!j.nombre) { result.errors.push({ row: rowNum, error: 'Nombre requerido' }); continue; }
    if (!j.apellido) { result.errors.push({ row: rowNum, error: 'Apellido requerido' }); continue; }

    const { error } = await restDirect('jueces', {
      method: 'POST',
      body: {
        organizacion_id: organizacionId,
        nombre: j.nombre,
        apellido: j.apellido,
        dni: j.dni || null,
        telefono: j.telefono || null,
        email: j.email || null,
        matricula: j.matricula || null,
        categoria: j.categoria || null,
        activo: true,
      }
    });

    if (error) {
      result.errors.push({ row: rowNum, error: error.message });
    } else {
      result.success++;
    }
  }
  return result;
}

export async function exportarJueces(organizacionId: string): Promise<void> {
  const { data: jueces } = await restDirect<any[]>('jueces', {
    method: 'GET',
    select: 'nombre,apellido,dni,telefono,email,matricula,categoria,activo',
    filters: { organizacion_id: organizacionId },
    order: { column: 'apellido', ascending: true }
  });

  if (!jueces || jueces.length === 0) {
    alert('No hay jueces para exportar');
    return;
  }

  const dataExport = jueces.map(j => ({
    nombre: j.nombre,
    apellido: j.apellido,
    dni: j.dni || '',
    telefono: j.telefono || '',
    email: j.email || '',
    matricula: j.matricula || '',
    categoria: j.categoria || '',
    activo: j.activo ? 'SI' : 'NO',
  }));

  const ws = XLSX.utils.json_to_sheet(dataExport);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jueces');
  XLSX.writeFile(wb, 'jueces.xlsx');
}

