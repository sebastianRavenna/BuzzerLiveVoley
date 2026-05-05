import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../../services/supabase';

const STORAGE_KEY = 'buzzerlive_selected_org';

/** True si la app corre como instalada: Capacitor nativo (Play Store) o PWA en standalone */
export function isInstalledApp(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return window.matchMedia('(display-mode: standalone)').matches;
}

interface OrgOption {
  slug: string;
  nombre: string;
  logo_url?: string | null;
}

interface AssociationSelectorProps {
  onSelected: (slug: string) => void;
}

export function AssociationSelector({ onSelected }: AssociationSelectorProps) {
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('organizaciones')
      .select('slug, nombre, logo_url')
      .eq('activa', true)
      .order('nombre')
      .then(({ data }) => {
        setOrgs(data || []);
        setLoading(false);
      });
  }, []);

  const handleSelect = (slug: string) => {
    localStorage.setItem(STORAGE_KEY, slug);
    onSelected(slug);
  };

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center px-6 py-12">
      {/* Logo */}
      <img src="/logo_blanco.png" alt="BuzzerLive" className="h-12 mb-8" />

      <h1 className="text-white text-2xl font-bold text-center mb-2">
        ¿De qué asociación sos?
      </h1>
      <p className="text-gray-400 text-sm text-center mb-8">
        Seleccioná tu liga o federación para continuar
      </p>

      {loading ? (
        <div className="text-gray-400 text-sm">Cargando...</div>
      ) : (
        <div className="w-full max-w-sm flex flex-col gap-3">
          {orgs.map((org) => (
            <button
              key={org.slug}
              onClick={() => handleSelect(org.slug)}
              className="flex items-center gap-4 w-full bg-gray-800 hover:bg-gray-700 active:bg-gray-600 rounded-2xl px-5 py-4 transition-colors text-left"
            >
              {org.logo_url ? (
                <img
                  src={org.logo_url}
                  alt={org.nombre}
                  className="w-10 h-10 rounded-full object-cover flex-shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-orange-500 flex items-center justify-center flex-shrink-0">
                  <span className="text-white font-bold text-lg">
                    {org.nombre.charAt(0).toUpperCase()}
                  </span>
                </div>
              )}
              <span className="text-white font-semibold text-base">{org.nombre}</span>
              <svg className="w-5 h-5 text-gray-500 ml-auto flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          ))}
        </div>
      )}

      <p className="text-gray-600 text-xs text-center mt-10">
        Podés cambiar tu asociación desde configuración
      </p>
    </div>
  );
}

/** Devuelve el slug guardado en localStorage, o null si no hay ninguno */
export function getSavedOrgSlug(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

/** Limpia la asociación guardada (para "cambiar asociación") */
export function clearSavedOrgSlug(): void {
  localStorage.removeItem(STORAGE_KEY);
}
