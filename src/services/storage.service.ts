import { logger } from '../utils/logger';
import { supabase, restDirect } from './supabase';
import imageCompression from 'browser-image-compression';

export type StorageBucket = 'logos' | 'fotos' | 'certificados';

// Configuración de compresión por tipo de bucket
const COMPRESSION_CONFIG: Record<StorageBucket, { maxSizeMB: number; maxWidthOrHeight: number }> = {
  logos: { maxSizeMB: 0.2, maxWidthOrHeight: 400 },     // 200KB, 400px - logos pequeños
  fotos: { maxSizeMB: 0.5, maxWidthOrHeight: 800 },     // 500KB, 800px - fotos de perfil
  certificados: { maxSizeMB: 1, maxWidthOrHeight: 1600 }, // 1MB, 1600px - certificados legibles
};

export interface UploadResult {
  url: string | null;
  error: string | null;
}

const ALLOWED_EXTENSIONS: Record<StorageBucket, string[]> = {
  logos: ['jpg', 'jpeg', 'png', 'webp'],
  fotos: ['jpg', 'jpeg', 'png', 'webp'],
  certificados: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
};

const BUCKET_CONFIG: Record<StorageBucket, { maxSize: number; types: string[] }> = {
  logos: { maxSize: 2 * 1024 * 1024, types: ['image/jpeg', 'image/png', 'image/webp'] },
  fotos: { maxSize: 5 * 1024 * 1024, types: ['image/jpeg', 'image/png', 'image/webp'] },
  certificados: { maxSize: 10 * 1024 * 1024, types: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] },
};

export function getFileExtension(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  // Sanitizar: solo letras y números
  return ext.replace(/[^a-z0-9]/g, '');
}

export function validateFile(file: File, bucket: StorageBucket): string | null {
  const config = BUCKET_CONFIG[bucket];
  if (file.size > config.maxSize) return `Máximo ${config.maxSize / (1024 * 1024)}MB`;
  if (!config.types.includes(file.type)) return `Tipo no permitido`;
  const ext = getFileExtension(file.name);
  if (!ext || !ALLOWED_EXTENSIONS[bucket].includes(ext)) {
    return `Extensión no permitida. Permitidas: ${ALLOWED_EXTENSIONS[bucket].join(', ')}`;
  }
  return null;
}

// Comprimir imagen a WebP para ahorrar espacio
async function compressImage(file: File, bucket: StorageBucket): Promise<File> {
  // No comprimir PDFs
  if (file.type === 'application/pdf') return file;

  const config = COMPRESSION_CONFIG[bucket];

  try {
    const compressedFile = await imageCompression(file, {
      maxSizeMB: config.maxSizeMB,
      maxWidthOrHeight: config.maxWidthOrHeight,
      useWebWorker: false, // disabled: CDN worker script blocked by CSP
      fileType: 'image/webp',
    });

    // Crear nuevo archivo con extensión .webp
    const webpFile = new File(
      [compressedFile],
      file.name.replace(/\.[^.]+$/, '.webp'),
      { type: 'image/webp' }
    );

    logger.debug(`Compresión: ${(file.size / 1024).toFixed(1)}KB → ${(webpFile.size / 1024).toFixed(1)}KB (${((1 - webpFile.size / file.size) * 100).toFixed(0)}% reducido)`);

    return webpFile;
  } catch (error) {
    logger.error('Error comprimiendo imagen:', error);
    return file; // En caso de error, usar archivo original
  }
}

export function generatePath(prefix: string, file: File): string {
  const ts = Date.now();
  const ext = getFileExtension(file.name) || 'bin';
  return `${prefix}/${ts}.${ext}`;
}

export async function uploadFile(file: File, bucket: StorageBucket, prefix: string): Promise<UploadResult> {
  // Validar archivo original primero
  const validationError = validateFile(file, bucket);
  if (validationError) return { url: null, error: validationError };

  // Comprimir imagen a WebP (excepto PDFs)
  const processedFile = await compressImage(file, bucket);

  const path = generatePath(prefix, processedFile);

  try {
    const { error } = await supabase.storage.from(bucket).upload(path, processedFile, { cacheControl: '31536000', upsert: true });

    if (error) {
      logger.error('Error subiendo archivo a storage:', error);
      return { url: null, error: error.message };
    }
  } catch (err: any) {
    logger.error('Error de red subiendo archivo:', err);
    return { url: null, error: 'Error de conexión al subir archivo. Intentá de nuevo.' };
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return { url: data.publicUrl, error: null };
}

export async function deleteFile(bucket: StorageBucket, url: string): Promise<boolean> {
  const path = url.split(`${bucket}/`)[1];
  if (!path) return false;
  const { error } = await supabase.storage.from(bucket).remove([path]);
  return !error;
}

// Funciones específicas
export async function uploadClubLogo(file: File, clubId: string): Promise<UploadResult> {
  const result = await uploadFile(file, 'logos', `clubes/${clubId}`);
  if (result.url) await restDirect('equipos', { method: 'PATCH', filters: { id: clubId }, body: { escudo_url: result.url } });
  return result;
}

export async function uploadOrgLogo(file: File, orgId: string): Promise<UploadResult> {
  const result = await uploadFile(file, 'logos', `orgs/${orgId}`);
  if (result.url) await restDirect('organizaciones', { method: 'PATCH', filters: { id: orgId }, body: { logo_url: result.url } });
  return result;
}

export async function uploadJugadorFoto(file: File, jugadorId: string): Promise<UploadResult> {
  const result = await uploadFile(file, 'fotos', `jugadores/${jugadorId}`);
  if (result.url) await restDirect('jugadores', { method: 'PATCH', filters: { id: jugadorId }, body: { foto_url: result.url } });
  return result;
}

export async function uploadEntrenadorFoto(file: File, entrenadorId: string): Promise<UploadResult> {
  const result = await uploadFile(file, 'fotos', `entrenadores/${entrenadorId}`);
  if (result.url) await restDirect('entrenadores', { method: 'PATCH', filters: { id: entrenadorId }, body: { foto_url: result.url } });
  return result;
}

export async function uploadJugadorCertificado(file: File, jugadorId: string): Promise<UploadResult> {
  const result = await uploadFile(file, 'certificados', `jugadores/${jugadorId}`);
  if (result.url) await restDirect('jugadores', { method: 'PATCH', filters: { id: jugadorId }, body: { certificado_medico_url: result.url } });
  return result;
}

export async function uploadEntrenadorCertificado(file: File, entrenadorId: string): Promise<UploadResult> {
  const result = await uploadFile(file, 'certificados', `entrenadores/${entrenadorId}`);
  if (result.url) await restDirect('entrenadores', { method: 'PATCH', filters: { id: entrenadorId }, body: { certificado_medico_url: result.url } });
  return result;
}

export async function uploadJugadorDniFoto(file: File, jugadorId: string): Promise<UploadResult> {
  const result = await uploadFile(file, 'fotos', `jugadores_dni/${jugadorId}`);
  if (result.url) await restDirect('jugadores', { method: 'PATCH', filters: { id: jugadorId }, body: { dni_foto_url: result.url } });
  return result;
}
