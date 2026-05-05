import { logger } from '../utils/logger';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { restDirect, isSupabaseConfigured } from '../services/supabase';
import { getCurrentUser } from '../services/auth.service';
import type { MarcadorPartido, Organizacion } from '../types';

export function HomePage() {
  const configured = isSupabaseConfigured();
  const user = getCurrentUser();
  const [partidosEnVivo, setPartidosEnVivo] = useState<MarcadorPartido[]>([]);
  const [ultimosResultados, setUltimosResultados] = useState<MarcadorPartido[]>([]);
  const [organizaciones, setOrganizaciones] = useState<Organizacion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    async function fetchData() {
      try {
        if (!isMounted) return;

        // Usar restDirect en lugar de supabase.from() porque el cliente
        // puede quedar congelado después de minimizar la app
        // skipAuth: true para que usuarios logueados vean TODOS los datos públicos,
        // no solo los de su organización (las políticas RLS de authenticated filtran por org)
        const [enVivoResult, finalizadosResult, orgsResult] = await Promise.all([
          restDirect<MarcadorPartido[]>('marcador_partido', {
            method: 'GET',
            select: '*',
            filters: { estado: 'EN_CURSO' },
            order: { column: 'fecha', ascending: true },
            limit: 10,
            skipAuth: true,
          }),
          restDirect<MarcadorPartido[]>('marcador_partido', {
            method: 'GET',
            select: '*',
            filters: { estado: 'FINALIZADO' },
            order: { column: 'fecha', ascending: true },
            limit: 10,
            skipAuth: true,
          }),
          restDirect<Organizacion[]>('organizaciones', {
            method: 'GET',
            select: '*',
            filters: { activa: true },
            order: { column: 'nombre', ascending: true },
            skipAuth: true,
          }),
        ]);

        if (enVivoResult.error) {
          logger.error('Error cargando partidos en vivo:', enVivoResult.error);
        }
        if (finalizadosResult.error) {
          logger.error('Error cargando resultados:', finalizadosResult.error);
        }
        if (orgsResult.error) {
          logger.error('Error cargando organizaciones:', orgsResult.error);
        }

        if (!isMounted) return;

        setPartidosEnVivo(enVivoResult.data || []);
        setUltimosResultados(finalizadosResult.data || []);
        setOrganizaciones(orgsResult.data || []);
      } catch (error) {
        logger.error('Error en fetchData:', error);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [configured]);

  // Polling: refresh live games every 15 seconds for real-time score updates
  useEffect(() => {
    if (!configured || loading) return;

    const interval = setInterval(async () => {
      try {
        const [enVivoResult, finalizadosResult] = await Promise.all([
          restDirect<MarcadorPartido[]>('marcador_partido', {
            method: 'GET',
            select: '*',
            filters: { estado: 'EN_CURSO' },
            order: { column: 'fecha', ascending: true },
            limit: 10,
            skipAuth: true,
          }),
          restDirect<MarcadorPartido[]>('marcador_partido', {
            method: 'GET',
            select: '*',
            filters: { estado: 'FINALIZADO' },
            order: { column: 'fecha', ascending: true },
            limit: 10,
            skipAuth: true,
          }),
        ]);

        if (enVivoResult.data) setPartidosEnVivo(enVivoResult.data);
        if (finalizadosResult.data) setUltimosResultados(finalizadosResult.data);
      } catch (err) {
        logger.error('Error polling partidos:', err);
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [configured, loading]);

  const handleLoginClick = () => {
    // Usar window.location.href para forzar refresh completo y evitar desconexiones
    if (user) {
      if (user.rol === 'superadmin') window.location.href = '/superadmin';
      else if (user.rol === 'admin') window.location.href = `/${user.organizacion?.slug}`;
      else if (user.rol === 'club') window.location.href = `/${user.organizacion?.slug}/mi-club`;
    } else {
      window.location.href = '/login';
    }
  };

  const isStagingEnv = import.meta.env.VITE_ENV && import.meta.env.VITE_ENV !== 'production';

  return (
    <div className="min-h-[calc(100vh-64px)] flex flex-col overflow-y-auto bg-gray-100">
      {isStagingEnv && (
        <div className="bg-orange-500 text-white text-center py-3 px-4 font-bold text-2xl tracking-wide flex-shrink-0">
          ENTORNO DE DESARROLLO - {import.meta.env.VITE_ENV?.toUpperCase()}
        </div>
      )}

      {!configured && (
        <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded mx-4 mt-4 flex-shrink-0">
          <div className="flex">
            <div className="flex-shrink-0"><span className="text-2xl">⚠️</span></div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">Configuración pendiente</h3>
              <p className="mt-1 text-sm text-yellow-700">
                Necesitás configurar las variables de entorno de Supabase.
              </p>
              <pre className="mt-2 text-xs bg-yellow-100 p-2 rounded overflow-x-auto">
{`VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-anon-key`}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Hero compacto */}
      <section className="text-center py-4 px-4 flex-shrink-0">
        <img src="/logo_horizontal.png" className='w-100 mx-auto' alt="Logo BuzzerLive" />
        <p className="text-gray-600 text-sm max-w-xl mx-auto mb-3">
          Sistema de gestión de partidos de básquet con seguimiento en tiempo real
        </p>

        {/* Botón Login/Panel */}
        <button
          onClick={handleLoginClick}
          className="px-4 py-1.5 bg-[var(--color-primario)] hover:brightness-90 text-white font-semibold rounded-lg shadow transition-all hover:scale-105 cursor-pointer text-sm"
        >
          {user ? (
            <>👤 Ir a Mi Panel <span className="ml-1 text-xs opacity-75">({user.rol})</span></>
          ) : (
            <>🔐 Iniciar Sesión</>
          )}
        </button>

        {user && (
          <p className="mt-1 text-xs text-gray-500">
            Hola {user.nombre}{user.apellido ? ` ${user.apellido}` : ''}
          </p>
        )}
      </section>

      {/* Banner publicitario horizontal */}
      <AdBanner src="/ads/ad-banner-principal.webp" alt="Publicidad principal" href="https://www.medife.com.ar/" />

      {/* Fila 1: Organizaciones 100% ancho */}
      <section className="px-4 mb-4 flex-shrink-0">
        <div className="bg-white rounded-xl shadow-md p-4">
          <h2 className="text-lg font-bold text-gray-900 mb-3">🏆 Organizaciones</h2>
          {loading ? (
            <div className="flex items-center justify-center py-4"><div className="animate-spin text-2xl">🏀</div></div>
          ) : !configured ? (
            <p className="text-gray-500 text-center py-4 text-sm">Configurá Supabase</p>
          ) : organizaciones.length === 0 ? (
            <p className="text-gray-500 text-center py-4 text-sm">Sin organizaciones</p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {organizaciones.map((org) => (
                <a
                  key={org.id}
                  href={org.dominio_propio ? `https://${org.dominio_propio}` : `/${org.slug}/public`}
                  className="flex-shrink-0 p-3 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 hover:border-[var(--color-primario)] transition-all min-w-[200px]"
                >
                  <div className="flex items-center gap-3">
                    {org.logo_url ? (
                      <img src={org.logo_url} alt={org.nombre} className="w-10 h-10 object-contain" />
                    ) : (
                      <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center text-lg">🏀</div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-bold text-gray-900 truncate">{org.nombre}</h3>
                      <span className="text-[var(--color-primario)] text-xs">Ver Dashboard →</span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Fila 2: Publicidad | Partidos en Vivo | Publicidad */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 px-4 mb-4 flex-shrink-0">
        {/* Publicidad izquierda */}
        <div className="col-span-1 order-2 lg:order-1">
          <AdSidebar src="/ads/ad-sidebar-1.webp" alt="Publicidad 1" href="https://raven-net.com.ar/" />
        </div>

        {/* Partidos en Vivo (50%) */}
        <section className="col-span-2 order-1 lg:order-2 bg-white rounded-xl shadow-md p-4">
          <h2 className="text-lg font-bold text-gray-900 mb-3">🔴 Partidos en Vivo</h2>
          {loading ? (
            <div className="flex items-center justify-center py-8"><div className="animate-spin text-4xl">🏀</div></div>
          ) : !configured ? (
            <p className="text-gray-500 text-center py-8">Configurá Supabase para ver los partidos</p>
          ) : partidosEnVivo.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No hay partidos en vivo</p>
          ) : (
            <div className="space-y-3 max-h-[300px] overflow-y-auto">
              {partidosEnVivo.map((p) => <PartidoMiniCard key={p.partido_id} partido={p} />)}
            </div>
          )}
        </section>

        {/* Publicidad derecha */}
        <div className="col-span-1 order-3">
          <AdSidebar src="/ads/ad-sidebar-2.webp" alt="Publicidad 2" href="https://italcal.com.ar/" />
        </div>
      </div>

      {/* Fila 3: Publicidad | Últimos Resultados | Publicidad */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 px-4 pb-4 flex-shrink-0">
        {/* Publicidad izquierda */}
        <div className="col-span-1 order-2 lg:order-1">
          <AdSidebar src="/ads/ad-sidebar-3.webp" alt="Publicidad 3" href="https://tuneurodiagnostico.com/" />
        </div>

        {/* Últimos Resultados (50%) */}
        <section className="col-span-2 order-1 lg:order-2 bg-white rounded-xl shadow-md p-4">
          <h2 className="text-lg font-bold text-gray-900 mb-3">📅 Últimos Resultados</h2>
          {loading ? (
            <div className="flex items-center justify-center py-8"><div className="animate-spin text-4xl">🏀</div></div>
          ) : !configured ? (
            <p className="text-gray-500 text-center py-8">Configurá Supabase para ver los resultados</p>
          ) : ultimosResultados.length === 0 ? (
            <p className="text-gray-500 text-center py-8">Sin resultados</p>
          ) : (
            <div className="space-y-3 max-h-[300px] overflow-y-auto">
              {ultimosResultados.map((p) => <PartidoMiniCard key={p.partido_id} partido={p} />)}
            </div>
          )}
        </section>

        {/* Publicidad derecha */}
        <div className="col-span-1 order-3">
          <AdSidebar src="/ads/ad-sidebar-4.webp" alt="Publicidad 4" />
        </div>
      </div>
    </div>
  );
}

// Componente de publicidad lateral (cuadrada)
function AdSidebar({ src, alt, href }: { src: string; alt: string; href?: string }) {
  const img = (
    <img
      src={src}
      alt={alt}
      className="w-full h-full object-cover rounded-xl"
      loading="lazy"
    />
  );

  return (
    <div className="rounded-xl overflow-hidden aspect-square md:p-4 lg:p-6">
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer">{img}</a>
      ) : img}
    </div>
  );
}

// Componente de publicidad horizontal (banner)
function AdBanner({ src, alt, href }: { src: string; alt: string; href?: string }) {
  const img = (
    <img
      src={src}
      alt={alt}
      className="w-full h-full object-cover rounded-xl"
      loading="lazy"
    />
  );

  return (
    <div className="px-4 mb-4 flex-shrink-0">
      <div className="rounded-xl overflow-hidden">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">{img}</a>
        ) : img}
      </div>
    </div>
  );
}

function PartidoMiniCard({ partido }: { partido: MarcadorPartido }) {
  const esEnVivo = partido.estado === 'EN_CURSO';

  return (
    <Link
      to={`/partido/${partido.partido_id}`}
      reloadDocument
      className={`block p-3 rounded-lg border-2 transition-all hover:shadow-md ${esEnVivo ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="font-bold text-gray-900">{partido.local_nombre_corto || partido.local_nombre}</span>
            <span className="text-2xl font-bold text-gray-900">{partido.sets_local}</span>
          </div>
        </div>

        <div className="px-3">
          {esEnVivo ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-600 text-white text-xs font-bold rounded">
              <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse"></span>VIVO
            </span>
          ) : (
            <span className="text-gray-400 text-sm">Final</span>
          )}
        </div>

        <div className="flex-1 text-right">
          <div className="flex items-center justify-end gap-2">
            <span className="text-2xl font-bold text-gray-900">{partido.sets_visitante}</span>
            <span className="font-bold text-gray-900">{partido.visitante_nombre_corto || partido.visitante_nombre}</span>
          </div>
        </div>
      </div>

      <div className="text-xs text-gray-500 mt-2 text-center">
        {partido.torneo_nombre} • {new Date(partido.fecha + 'T00:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })}
      </div>
    </Link>
  );
}
