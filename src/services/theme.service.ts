import { supabase } from './supabase';

export interface OrgConfig {
  color_primario: string;
  color_secundario: string;
  color_fondo: string;
  color_header: string;
  color_texto: string;
  logo_url?: string;
  favicon_url?: string;
  mostrar_powered_by: boolean;
}

const DEFAULT_CONFIG: OrgConfig = {
  color_primario: '#3b82f6',
  color_secundario: '#f97316',
  color_fondo: '#111827',
  color_header: '#1f2937',
  color_texto: '#ffffff',
  mostrar_powered_by: true,
};

export function aplicarTema(config: Partial<OrgConfig>): OrgConfig {
  const tema = { ...DEFAULT_CONFIG, ...config };

  const root = document.documentElement;
  root.style.setProperty('--color-primario', tema.color_primario);
  root.style.setProperty('--color-secundario', tema.color_secundario);
  root.style.setProperty('--color-fondo', tema.color_fondo);
  root.style.setProperty('--color-header', tema.color_header);
  root.style.setProperty('--color-texto', tema.color_texto);

  // Cambiar favicon si existe
  if (tema.favicon_url) {
    const favicon = document.querySelector("link[rel='icon']") as HTMLLinkElement;
    if (favicon) favicon.href = tema.favicon_url;
  }

  return tema;
}

export function obtenerConfigDefault(): OrgConfig {
  return DEFAULT_CONFIG;
}

// Detectar organización por subdominio o slug en URL
export async function detectarYAplicarTema(): Promise<{ orgId: string | null; orgSlug: string | null; config: OrgConfig }> {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;

  const isBuzzerliveDomain = /buzzerlive\.(vercel\.app|com\.ar)|localhost/.test(hostname);
  // Normalizar: quitar "www." para buscar siempre sin prefijo (ej: www.tbabasquet.com.ar → tbabasquet.com.ar)
  const hostnameNorm = hostname.replace(/^www\./, '');

  // 0. Dominio propio externo (ej: tbabasquet.com.ar) — cuando los DNS estén activos
  if (!isBuzzerliveDomain) {
    const { data } = await supabase
      .from('organizaciones')
      .select('id, slug, config')
      .eq('dominio_propio', hostnameNorm)
      .single();

    if (data) {
      const config = aplicarTema(data.config || {});
      return { orgId: data.id, orgSlug: data.slug, config };
    }
  }

  // 1. Verificar si es subdominio de buzzerlive (ej: tba.buzzerlive.com.ar)
  const subdominioMatch = hostname.match(/^([^.]+)\.(?:buzzerlive\.vercel\.app|buzzerlive\.com\.ar|localhost)/);

  if (subdominioMatch && subdominioMatch[1] !== 'www') {
    const subdominio = subdominioMatch[1];

    const { data } = await supabase
      .from('organizaciones')
      .select('id, slug, config')
      .eq('subdominio', subdominio)
      .single();

    if (data) {
      const config = aplicarTema(data.config || {});
      return { orgId: data.id, orgSlug: data.slug, config };
    }
  }

  // 2. Extraer slug de la URL (/:orgSlug/...)
  const match = pathname.match(/^\/([^/]+)/);
  if (match) {
    const orgSlug = match[1];

    // Ignorar rutas conocidas que no son orgs
    const rutasIgnorar = ['login', 'superadmin', 'partido', 'posiciones', 'partidos'];
    if (!rutasIgnorar.includes(orgSlug)) {
      const { data } = await supabase
        .from('organizaciones')
        .select('id, slug, config')
        .eq('slug', orgSlug)
        .single();

      if (data) {
        const config = aplicarTema(data.config || {});
        return { orgId: data.id, orgSlug: data.slug, config };
      }
    }
  }

  // 3. Si no hay org específica, usar tema default
  const config = aplicarTema({});
  return { orgId: null, orgSlug: null, config };
}
