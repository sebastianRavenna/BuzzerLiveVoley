import { logger } from '../utils/logger';
import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { restDirect } from '../services/supabase';
import { clearSavedOrgSlug, isInstalledApp } from '../components/common/AssociationSelector';
import { getTablaPosiciones, getTorneoLeaders, type TorneoLeaders, type FaseFilter } from '../services/torneo.service';
import { getGruposConTorneos, getTablaGeneral } from '../services/grupo.service';
import { getCurrentUser, logout, onAuthChange, type Usuario } from '../services/auth.service';
import { StatsEquipoTorneoModal } from '../components/common/StatsEquipoTorneoModal';
import { BracketCopa } from '../components/common/BracketCopa';
import { PlayerSearchSection } from '../components/public/PlayerSearchSection';
import type { Organizacion, Torneo, MarcadorPartido, GrupoCategorias, GrupoCategoriaTorneo, TablaGeneralPosicion } from '../types';

// Grupo with expanded torneos from the service
interface GrupoConTorneos extends GrupoCategorias {
  torneos: GrupoCategoriaTorneo[];
}

// Tipo para posiciones (coincide con lo que retorna getTablaPosiciones)
interface PosicionEquipo {
  equipo_id: string;
  nombre: string;
  nombre_corto: string;
  escudo_url: string | null;
  pj: number;
  pg: number;
  pe: number;
  pp: number;
  pf: number;
  pc: number;
  dif: number;
  pts: number;
}

export function PublicDashboardPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();

  const [org, setOrg] = useState<Organizacion | null>(null);
  const [torneos, setTorneos] = useState<Torneo[]>([]);
  const [selectedTorneo, setSelectedTorneo] = useState<Torneo | null>(null);
  const [posiciones, setPosiciones] = useState<PosicionEquipo[]>([]);
  const [partidos, setPartidos] = useState<MarcadorPartido[]>([]);
  const [partidosEnVivo, setPartidosEnVivo] = useState<MarcadorPartido[]>([]);
  const [proximosPartidos, setProximosPartidos] = useState<MarcadorPartido[]>([]);
  const [ultimosResultados, setUltimosResultados] = useState<MarcadorPartido[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<Usuario | null>(getCurrentUser());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [statsEquipoId, setStatsEquipoId] = useState<string | null>(null);
  const allTorneoIdsRef = useRef<string[]>([]);

  // Grupos state
  const [grupos, setGrupos] = useState<GrupoConTorneos[]>([]);
  const [selectedGrupo, setSelectedGrupo] = useState<GrupoConTorneos | null>(null);
  const [tablaGeneral, setTablaGeneral] = useState<TablaGeneralPosicion[]>([]);
  const [grupoCatTab, setGrupoCatTab] = useState<string>('general'); // 'general' or torneo_id

  // Leaders state
  const [leaders, setLeaders] = useState<TorneoLeaders | null>(null);
  const [showLeaders, setShowLeaders] = useState(false);
  const [leadersLoading, setLeadersLoading] = useState(false);

  // Phase filter for copa tournaments linked to a liga (via liga_origen_id)
  const [faseFilter, setFaseFilter] = useState<FaseFilter>('completo');

  // Main view tab: 'torneos' or 'jugadores'
  const [mainTab, setMainTab] = useState<'torneos' | 'jugadores'>('torneos');

  // Suscribirse a cambios de auth
  useEffect(() => {
    const unsubscribe = onAuthChange((newUser) => {
      setUser(newUser);
    });
    return unsubscribe;
  }, []);

  const handleLogout = async () => {
    await logout();
    setUser(null);
  };

  const handleLoginClick = () => {
    if (user) {
      if (user.rol === 'superadmin') window.location.href = '/superadmin';
      else if (user.rol === 'admin') window.location.href = `/${user.organizacion?.slug}`;
      else if (user.rol === 'club') window.location.href = `/${user.organizacion?.slug}/mi-club`;
    } else {
      window.location.href = '/login';
    }
  };

  // Cargar organización, torneos y partidos
  useEffect(() => {
    async function loadData() {
      if (!orgSlug) {
        setError('Organización no especificada');
        setLoading(false);
        return;
      }

      try {
        // Obtener organización (skipAuth para acceso público sin restricciones RLS)
        const { data: orgData, error: orgError } = await restDirect<Organizacion>('organizaciones', {
          method: 'GET',
          select: '*',
          filters: { slug: orgSlug },
          single: true,
          skipAuth: true,
        });

        if (orgError) throw new Error(orgError.message);
        if (!orgData) {
          setError('Organización no encontrada');
          setLoading(false);
          return;
        }

        setOrg(orgData);

        // Obtener torneos activos
        const { data: torneosData, error: torneosError } = await restDirect<Torneo[]>('torneos', {
          method: 'GET',
          select: '*',
          filters: { organizacion_id: orgData.id },
          rawFilters: ['estado=in.(EN_CURSO,FINALIZADO)'],
          order: { column: 'created_at', ascending: false },
          skipAuth: true,
        });

        if (torneosError) throw new Error(torneosError.message);

        const torneosActivos = torneosData || [];

        // Fetch grupos for this org (skipAuth not supported in grupo service, use restDirect)
        let gruposData: GrupoConTorneos[] = [];
        try {
          gruposData = await getGruposConTorneos(orgData.id, true);
          // Filter only active grupos
          gruposData = gruposData.filter(g => g.estado === 'EN_CURSO' || g.estado === 'FINALIZADO');
        } catch { /* ignore - grupos feature may not have migration applied */ }

        setGrupos(gruposData);

        // Collect sub-torneo IDs from grupos to hide them from standalone list
        const subTorneoIds = new Set<string>();
        for (const g of gruposData) {
          for (const gt of g.torneos) {
            subTorneoIds.add(gt.torneo_id);
          }
        }

        // Filter out sub-torneos from the standalone list
        const standaloneTorneos = torneosActivos.filter(t => !subTorneoIds.has(t.id));
        setTorneos(standaloneTorneos);

        // Obtener partidos en vivo y últimos resultados de esta org
        // Usar marcador_partido view (que hace JOINs internamente) en vez de
        // partidos con FK embedding, porque el GRANT column-level en partidos
        // para anon rompe el resource embedding de PostgREST
        if (torneosActivos.length > 0) {
          const torneoIds = torneosActivos.map(t => t.id);
          // También incluir torneos finalizados para los últimos resultados
          const { data: allTorneosData } = await restDirect<Torneo[]>('torneos', {
            method: 'GET',
            select: 'id',
            filters: { organizacion_id: orgData.id },
            skipAuth: true,
          });
          const allTorneoIds = allTorneosData?.map(t => t.id) || torneoIds;
          allTorneoIdsRef.current = allTorneoIds;

          const [enVivoResult, proximosResult, finalizadosResult] = await Promise.all([
            restDirect<MarcadorPartido[]>('marcador_partido', {
              method: 'GET',
              select: '*',
              rawFilters: [
                'estado=eq.EN_CURSO',
                `torneo_id=in.(${allTorneoIds.join(',')})`,
              ],
              order: { column: 'fecha', ascending: true },
              limit: 10,
              skipAuth: true,
            }),
            restDirect<MarcadorPartido[]>('marcador_partido', {
              method: 'GET',
              select: '*',
              rawFilters: [
                'estado=eq.PROGRAMADO',
                `torneo_id=in.(${allTorneoIds.join(',')})`,
              ],
              order: { column: 'fecha', ascending: true },
              limit: 10,
              skipAuth: true,
            }),
            restDirect<MarcadorPartido[]>('marcador_partido', {
              method: 'GET',
              select: '*',
              rawFilters: [
                'estado=eq.FINALIZADO',
                `torneo_id=in.(${allTorneoIds.join(',')})`,
              ],
              order: { column: 'fecha', ascending: true },
              limit: 10,
              skipAuth: true,
            }),
          ]);

          if (enVivoResult.data) {
            setPartidosEnVivo(enVivoResult.data);
          }
          if (proximosResult.data) {
            setProximosPartidos(proximosResult.data);
          }
          if (finalizadosResult.data) {
            setUltimosResultados(finalizadosResult.data);
          }
        }
      } catch (err) {
        logger.error('Error cargando datos:', err);
        setError('Error al cargar los datos');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [orgSlug]);

  // Polling: refresh live games every 15 seconds for real-time score updates
  useEffect(() => {
    if (allTorneoIdsRef.current.length === 0) return;

    const interval = setInterval(async () => {
      const ids = allTorneoIdsRef.current;
      if (ids.length === 0) return;

      try {
        const [enVivoResult, proximosResult, finalizadosResult] = await Promise.all([
          restDirect<MarcadorPartido[]>('marcador_partido', {
            method: 'GET',
            select: '*',
            rawFilters: [
              'estado=eq.EN_CURSO',
              `torneo_id=in.(${ids.join(',')})`,
            ],
            order: { column: 'fecha', ascending: true },
            limit: 10,
            skipAuth: true,
          }),
          restDirect<MarcadorPartido[]>('marcador_partido', {
            method: 'GET',
            select: '*',
            rawFilters: [
              'estado=eq.PROGRAMADO',
              `torneo_id=in.(${ids.join(',')})`,
            ],
            order: { column: 'fecha', ascending: true },
            limit: 10,
            skipAuth: true,
          }),
          restDirect<MarcadorPartido[]>('marcador_partido', {
            method: 'GET',
            select: '*',
            rawFilters: [
              'estado=eq.FINALIZADO',
              `torneo_id=in.(${ids.join(',')})`,
            ],
            order: { column: 'fecha', ascending: true },
            limit: 10,
            skipAuth: true,
          }),
        ]);

        if (enVivoResult.data) setPartidosEnVivo(enVivoResult.data);
        if (proximosResult.data) setProximosPartidos(proximosResult.data);
        if (finalizadosResult.data) setUltimosResultados(finalizadosResult.data);
      } catch (err) {
        logger.error('Error polling partidos:', err);
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [loading]); // Re-run when initial load completes (loading → false)

  // Cargar datos del torneo seleccionado
  useEffect(() => {
    async function loadTorneoData() {
      if (!selectedTorneo) {
        setPosiciones([]);
        setPartidos([]);
        return;
      }

      // For copa with liga_origen_id + filter='liga', load the source liga standings
      const hasLinkedLiga = selectedTorneo.tipo === 'copa' && selectedTorneo.liga_origen_id;
      const posicionesTorneoId = hasLinkedLiga && faseFilter === 'liga'
        ? selectedTorneo.liga_origen_id!
        : selectedTorneo.id;

      try {
        const posicionesData = await getTablaPosiciones(posicionesTorneoId, true);
        setPosiciones(posicionesData);

        // Usar marcador_partido view para evitar problemas con FK embedding + column-level GRANT
        const { data: partidosData, error: partidosError } = await restDirect<MarcadorPartido[]>('marcador_partido', {
          method: 'GET',
          select: '*',
          filters: { torneo_id: selectedTorneo.id },
          order: { column: 'fecha', ascending: true },
          skipAuth: true,
        });

        if (partidosError) throw new Error(partidosError.message);

        const partidosFormateados = (partidosData || []).map(p => ({
          ...p,
          torneo_nombre: p.torneo_nombre || selectedTorneo.nombre,
          torneo_categoria: p.torneo_categoria || selectedTorneo.categoria || '',
        }));

        // Ordenar: 1ro EN_CURSO, 2do PROGRAMADO/SUSPENDIDO, 3ro FINALIZADO, cada uno cronológicamente
        const estadoPrioridad: Record<string, number> = { 'EN_CURSO': 0, 'PROGRAMADO': 1, 'SUSPENDIDO': 1, 'FINALIZADO': 2 };
        partidosFormateados.sort((a, b) => {
          const prioA = estadoPrioridad[a.estado] ?? 9;
          const prioB = estadoPrioridad[b.estado] ?? 9;
          if (prioA !== prioB) return prioA - prioB;
          return new Date(a.fecha + 'T00:00:00').getTime() - new Date(b.fecha + 'T00:00:00').getTime();
        });

        setPartidos(partidosFormateados);
      } catch (err) {
        logger.error('Error cargando datos del torneo:', err);
      }
    }

    loadTorneoData();
  }, [selectedTorneo, faseFilter]);

  // Reload leaders when faseFilter changes (if leaders panel is open)
  useEffect(() => {
    const hasLinkedLiga = selectedTorneo?.tipo === 'copa' && selectedTorneo?.liga_origen_id;
    if (showLeaders && hasLinkedLiga) {
      (async () => {
        setLeadersLoading(true);
        try {
          const ids = getStatsTorneoIds();
          const data = await getTorneoLeaders(ids, true);
          setLeaders(data);
        } catch {
          setLeaders(null);
        } finally {
          setLeadersLoading(false);
        }
      })();
    }
  }, [faseFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-gray-600 text-xl">Cargando...</div>
      </div>
    );
  }

  if (error || !org) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-500 text-xl mb-4">{error || 'Error al cargar'}</div>
          <button
            onClick={() => navigate('/')}
            className="px-4 py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg cursor-pointer"
          >
            Volver al inicio
          </button>
        </div>
      </div>
    );
  }

  const getEstadoBadgeColor = (estado: string) => {
    switch (estado) {
      case 'EN_CURSO': return 'bg-green-600 text-white';
      case 'PROGRAMADO': return 'bg-blue-600 text-white';

      case 'FINALIZADO': return 'bg-gray-600 text-white';
      case 'SUSPENDIDO': return 'bg-orange-600 text-white';
      case 'CANCELADO': return 'bg-red-600 text-white';
      default: return 'bg-blue-600 text-white';
    }
  };

  const getEstadoTexto = (estado: string) => {
    switch (estado) {
      case 'EN_CURSO': return 'En Curso';
      case 'PROGRAMADO': return 'Programado';

      case 'FINALIZADO': return 'Finalizado';
      case 'SUSPENDIDO': return 'Suspendido';
      case 'CANCELADO': return 'Cancelado';
      default: return estado;
    }
  };

  // Selection handlers: selecting a grupo deselects torneo and vice versa
  const handleSelectGrupo = async (grupo: GrupoConTorneos | null) => {
    setSelectedTorneo(null);
    setPosiciones([]);
    setPartidos([]);
    setStatsEquipoId(null);
    setGrupoCatTab('general');
    setLeaders(null);
    setShowLeaders(false);

    if (!grupo) {
      setSelectedGrupo(null);
      setTablaGeneral([]);
      return;
    }

    setSelectedGrupo(grupo);

    // Load general standings
    try {
      const tabla = await getTablaGeneral(grupo.id, true);
      setTablaGeneral(tabla);
    } catch (err) {
      logger.error('Error loading tabla general:', err);
      setTablaGeneral([]);
    }

    // Load combined fixture (all sub-torneos)
    try {
      const subTorneoIds = grupo.torneos.map(gt => gt.torneo_id);
      if (subTorneoIds.length > 0) {
        const { data: partidosData } = await restDirect<MarcadorPartido[]>('marcador_partido', {
          method: 'GET',
          select: '*',
          rawFilters: [`torneo_id=in.(${subTorneoIds.join(',')})`],
          order: { column: 'fecha', ascending: true },
          skipAuth: true,
        });

        const estadoPrioridad: Record<string, number> = { 'EN_CURSO': 0, 'PROGRAMADO': 1, 'SUSPENDIDO': 1, 'FINALIZADO': 2 };
        const sorted = (partidosData || []).sort((a, b) => {
          const prioA = estadoPrioridad[a.estado] ?? 9;
          const prioB = estadoPrioridad[b.estado] ?? 9;
          if (prioA !== prioB) return prioA - prioB;
          return new Date(a.fecha + 'T00:00:00').getTime() - new Date(b.fecha + 'T00:00:00').getTime();
        });
        setPartidos(sorted);
      }
    } catch (err) {
      logger.error('Error loading grupo partidos:', err);
    }
  };

  const handleSelectTorneo = (torneo: Torneo | null) => {
    setSelectedGrupo(null);
    setTablaGeneral([]);
    setGrupoCatTab('general');
    setSelectedTorneo(torneo);
    setLeaders(null);
    setShowLeaders(false);
    setFaseFilter('completo');
  };

  // When grupo category tab changes, load that category's standings
  const handleGrupoCatTabChange = async (tab: string) => {
    setGrupoCatTab(tab);
    setStatsEquipoId(null);
    setLeaders(null);
    setShowLeaders(false);

    if (tab === 'general' && selectedGrupo) {
      try {
        const tabla = await getTablaGeneral(selectedGrupo.id, true);
        setTablaGeneral(tabla);
      } catch { /* ignore */ }
      setPosiciones([]);
    } else {
      // tab is a torneo_id - load that individual torneo's standings
      try {
        const pos = await getTablaPosiciones(tab, true);
        setPosiciones(pos);
      } catch { /* ignore */ }
    }
  };

  // Get tournament ID(s) for stats based on phase filter
  const getStatsTorneoIds = (): string | string[] => {
    if (!selectedTorneo) return '';
    const hasLinkedLiga = selectedTorneo.tipo === 'copa' && selectedTorneo.liga_origen_id;
    if (!hasLinkedLiga) return selectedTorneo.id;
    if (faseFilter === 'liga') return selectedTorneo.liga_origen_id!;
    if (faseFilter === 'playoff') return selectedTorneo.id;
    // 'completo': both tournaments
    return [selectedTorneo.liga_origen_id!, selectedTorneo.id];
  };

  // Load leaders for a specific torneo
  const handleLoadLeaders = async (overrideTorneoId?: string) => {
    if (showLeaders) {
      setShowLeaders(false);
      return;
    }
    setLeadersLoading(true);
    setShowLeaders(true);
    try {
      const leaderTorneoIds = overrideTorneoId || getStatsTorneoIds();
      const data = await getTorneoLeaders(leaderTorneoIds, true);
      setLeaders(data);
    } catch {
      setLeaders(null);
    } finally {
      setLeadersLoading(false);
    }
  };

  // Detectar si el color del header es oscuro para elegir el logo correcto
  const headerColor = getComputedStyle(document.documentElement).getPropertyValue('--color-header').trim() || '#1f2937';
  const isHeaderDark = (() => {
    const hex = headerColor.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    // Fórmula de luminancia relativa
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.5;
  })();
  const headerLogo = isHeaderDark ? '/logo_blanco.png' : '/logo_horizontal.png';
  const headerTextClass = isHeaderDark ? 'text-theme' : 'text-gray-900';
  const headerNavClass = isHeaderDark ? 'text-gray-200 hover:text-theme' : 'text-gray-600 hover:text-gray-900';
  const headerBorderClass = isHeaderDark ? 'border-gray-700' : 'border-gray-200';
  const footerTextClass = isHeaderDark ? 'text-gray-400' : 'text-gray-500';

  return (
    <div className="min-h-screen flex flex-col bg-gray-100">
      {/* Header - BuzzerLive branding */}
      <header className={`bg-[var(--color-header)] ${headerTextClass} shadow-lg sticky top-0 z-10`}>
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex items-center justify-between h-14">
            {/* BuzzerLive Logo - se adapta al color del header */}
            <a href="https://www.buzzerlive.com.ar" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2">
              <img src={headerLogo} className="h-10" alt="BuzzerLive" />
            </a>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-3">
              <button
                onClick={() => navigate(`/${orgSlug}/public`)}
                className={`px-3 py-1.5 text-sm font-medium ${headerNavClass} transition-colors rounded-md cursor-pointer`}
              >
                Inicio
              </button>
              {isInstalledApp() && (
                <button
                  onClick={() => { clearSavedOrgSlug(); window.location.replace('/'); }}
                  className={`lg:hidden px-3 py-1.5 text-sm font-medium ${headerNavClass} transition-colors rounded-md cursor-pointer`}
                >
                  Cambiar asociación
                </button>
              )}
              {user ? (
                <>
                  <button
                    onClick={handleLoginClick}
                    className={`px-3 py-1.5 text-sm font-medium ${headerNavClass} transition-colors rounded-md cursor-pointer`}
                  >
                    Mi Panel
                  </button>
                  <button
                    onClick={handleLogout}
                    className={`px-3 py-1.5 text-sm font-medium ${headerNavClass} transition-colors rounded-md cursor-pointer`}
                  >
                    Salir
                  </button>
                </>
              ) : (
                <button
                  onClick={() => window.location.href = '/login'}
                  className={`px-3 py-1.5 text-sm font-medium ${headerNavClass} transition-colors rounded-md cursor-pointer`}
                >
                  Iniciar Sesión
                </button>
              )}
            </nav>

            {/* Mobile hamburger */}
            <button
              className="md:hidden p-2 cursor-pointer"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
            >
              {mobileMenuOpen ? (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>

          {/* Mobile menu */}
          {mobileMenuOpen && (
            <nav className={`md:hidden py-3 border-t ${headerBorderClass}`}>
              <div className="flex flex-col gap-2">
                <button
                  onClick={() => { navigate(`/${orgSlug}/public`); }}
                  className={`px-3 py-2 text-left text-sm font-medium ${headerNavClass} rounded-md cursor-pointer`}
                >
                  🏠 Inicio
                </button>
                {isInstalledApp() && (
                  <button
                    onClick={() => { clearSavedOrgSlug(); window.location.replace('/'); }}
                    className={`px-3 py-2 text-left text-sm font-medium ${headerNavClass} rounded-md cursor-pointer`}
                  >
                    🔄 Cambiar asociación
                  </button>
                )}
                {user ? (
                  <>
                    <button
                      onClick={() => { handleLoginClick(); setMobileMenuOpen(false); }}
                      className={`px-3 py-2 text-left text-sm font-medium ${headerNavClass} rounded-md cursor-pointer`}
                    >
                      📋 Mi Panel
                    </button>
                    <button
                      onClick={() => { handleLogout(); setMobileMenuOpen(false); }}
                      className={`px-3 py-2 text-left text-sm font-medium ${headerNavClass} rounded-md cursor-pointer`}
                    >
                      🚪 Salir
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => { window.location.href = '/login'; }}
                    className={`px-3 py-2 text-left text-sm font-medium ${headerNavClass} rounded-md cursor-pointer`}
                  >
                    🔑 Iniciar Sesión
                  </button>
                )}
              </div>
            </nav>
          )}
        </div>
      </header>

      {/* Contenido principal - container único */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-4">

      {/* Hero - Logo de la organización */}
      <section className="text-center py-6 mb-4">
        {org.logo_url ? (
          <img src={org.logo_url} className="w-28 h-28 sm:w-36 sm:h-36 mx-auto object-contain mb-3" alt={org.nombre} />
        ) : (
          <div className="w-28 h-28 sm:w-36 sm:h-36 mx-auto bg-gray-200 rounded-full flex items-center justify-center text-5xl mb-3">🏀</div>
        )}
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">{org.nombre}</h1>
      </section>

      {/* Main tabs: Torneos | Jugadores */}
      <div className="flex gap-1 mb-4 bg-gray-100 rounded-lg p-1">
        <button
          onClick={() => setMainTab('torneos')}
          className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors ${
            mainTab === 'torneos'
              ? 'bg-white shadow text-gray-900'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Torneos
        </button>
        <button
          onClick={() => setMainTab('jugadores')}
          className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors ${
            mainTab === 'jugadores'
              ? 'bg-white shadow text-gray-900'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Jugadores
        </button>
      </div>

      {/* Jugadores search tab */}
      {mainTab === 'jugadores' && (
        <section className="mb-4">
          <div className="bg-white rounded-xl shadow-md p-4">
            <h2 className="text-lg font-bold text-gray-900 mb-3">Buscar Jugador</h2>
            <p className="text-sm text-gray-500 mb-4">
              Buscá un jugador por nombre o filtrá por equipo para ver sus estadísticas.
            </p>
            <PlayerSearchSection orgId={org.id} orgLogoUrl={org.logo_url} />
          </div>
        </section>
      )}

      {/* Torneos y Grupos (hidden when jugadores tab is active) */}
      {mainTab === 'torneos' && <>
      <section className="mb-4">
          <div className="bg-white rounded-xl shadow-md p-4">
            <h2 className="text-lg font-bold text-gray-900 mb-3">🏆 Torneos</h2>
            {torneos.length === 0 && grupos.length === 0 ? (
              <p className="text-gray-500 text-center py-4 text-sm">No hay torneos activos</p>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-2">
                {/* Grupo buttons */}
                {grupos.map((grupo) => (
                  <button
                    key={`grupo-${grupo.id}`}
                    onClick={() => handleSelectGrupo(selectedGrupo?.id === grupo.id ? null : grupo)}
                    className={`flex-shrink-0 p-3 rounded-lg border-2 bg-gray-50 hover:bg-gray-100 transition-all min-w-[220px] text-left cursor-pointer ${
                      selectedGrupo?.id === grupo.id
                        ? 'border-[var(--color-primario)] ring-1 ring-[var(--color-primario)]'
                        : 'border-gray-200 hover:border-[var(--color-primario)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h3 className="text-sm font-bold text-gray-900 line-clamp-2">{grupo.nombre}</h3>
                      <span className={`text-xs px-1.5 py-0.5 rounded flex-shrink-0 ${getEstadoBadgeColor(grupo.estado)}`}>
                        {getEstadoTexto(grupo.estado)}
                      </span>
                    </div>
                    <p className="text-gray-500 text-xs">{grupo.torneos.map(t => t.categoria?.nombre).filter(Boolean).join(', ')}</p>
                    <div className="mt-2 text-[var(--color-primario)] text-xs font-medium">
                      {selectedGrupo?.id === grupo.id ? '▼ Ver menos' : '▶ Ver posiciones y fixture'}
                    </div>
                  </button>
                ))}
                {/* Standalone torneo buttons */}
                {torneos.map((torneo) => (
                  <button
                    key={torneo.id}
                    onClick={() => handleSelectTorneo(selectedTorneo?.id === torneo.id ? null : torneo)}
                    className={`flex-shrink-0 p-3 rounded-lg border-2 bg-gray-50 hover:bg-gray-100 transition-all min-w-[220px] text-left cursor-pointer ${
                      selectedTorneo?.id === torneo.id
                        ? 'border-[var(--color-primario)] ring-1 ring-[var(--color-primario)]'
                        : 'border-gray-200 hover:border-[var(--color-primario)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h3 className="text-sm font-bold text-gray-900 line-clamp-2">{torneo.nombre}</h3>
                      <span className={`text-xs px-1.5 py-0.5 rounded flex-shrink-0 ${getEstadoBadgeColor(torneo.estado)}`}>
                        {getEstadoTexto(torneo.estado)}
                      </span>
                    </div>
                    <p className="text-gray-500 text-xs">{torneo.categoria}</p>
                    {torneo.temporada && <p className="text-gray-400 text-xs">{torneo.temporada}</p>}
                    <div className="mt-2 text-[var(--color-primario)] text-xs font-medium">
                      {selectedTorneo?.id === torneo.id ? '▼ Ver menos' : '▶ Ver posiciones y fixture'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
      </section>

      {/* Detalle del grupo seleccionado */}
      {selectedGrupo && (
        <>
        {/* Category tabs */}
        <div className="mb-4">
          <div className="bg-white rounded-xl shadow-md p-4">
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button
                onClick={() => handleGrupoCatTabChange('general')}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer ${
                  grupoCatTab === 'general'
                    ? 'bg-[var(--color-primario)] text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                General
              </button>
              {selectedGrupo.torneos.map(gt => (
                <button
                  key={gt.torneo_id}
                  onClick={() => handleGrupoCatTabChange(gt.torneo_id)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer ${
                    grupoCatTab === gt.torneo_id
                      ? 'bg-[var(--color-primario)] text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {gt.categoria?.nombre || gt.torneo?.categoria || gt.torneo?.nombre || 'Categoría'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* General standings */}
        {grupoCatTab === 'general' && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
            <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
            <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
              <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-3 flex-shrink-0">
                📊 Tabla General - {selectedGrupo.nombre}
              </h3>
              {tablaGeneral.length === 0 ? (
                <p className="text-gray-500 text-center py-4 text-sm">No hay datos de posiciones disponibles</p>
              ) : (
                <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0 -mx-4 px-4 sm:mx-0 sm:px-0">
                  <table className="w-full min-w-[400px]">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left text-gray-500 text-xs py-2 px-1 sm:px-2">#</th>
                        <th className="text-left text-gray-500 text-xs py-2 px-1 sm:px-2">Club</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PJ</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PG</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PP</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 hidden sm:table-cell">PF</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 hidden sm:table-cell">PC</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">Dif</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 font-bold">Pts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tablaGeneral.map((t, index) => (
                        <tr
                          key={t.equipo_id}
                          className={`border-b border-gray-100 ${
                            index < 3 ? 'bg-green-50/50' : ''
                          }`}
                        >
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 sm:px-2 font-medium">{t.posicion}</td>
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 sm:px-2">
                            <div className="flex items-center gap-1 sm:gap-2">
                              {t.escudo_url && <img src={t.escudo_url} alt="" className="w-5 h-5 sm:w-6 sm:h-6 object-contain flex-shrink-0" />}
                              <span className="truncate max-w-[80px] sm:max-w-none">{t.nombre_corto}</span>
                            </div>
                          </td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{t.pj}</td>
                          <td className="text-green-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{t.pg}</td>
                          <td className="text-red-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{t.pp}</td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center hidden sm:table-cell">{t.pf}</td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center hidden sm:table-cell">{t.pc}</td>
                          <td className={`text-xs sm:text-sm py-2 sm:py-3 px-1 text-center ${t.dif > 0 ? 'text-green-600' : t.dif < 0 ? 'text-red-600' : 'text-gray-600'}`}>
                            {t.dif > 0 ? '+' : ''}{t.dif}
                          </td>
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center font-bold">{t.pts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
          </div>
        )}

        {/* Category-specific standings */}
        {grupoCatTab !== 'general' && (
          <>
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
            <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
            <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
              <div className="flex items-center justify-between mb-3 flex-shrink-0">
                <h3 className="text-base sm:text-lg font-bold text-gray-900">
                  Posiciones - {selectedGrupo.torneos.find(gt => gt.torneo_id === grupoCatTab)?.categoria?.nombre || selectedGrupo.torneos.find(gt => gt.torneo_id === grupoCatTab)?.torneo?.categoria || ''}
                </h3>
                <button
                  onClick={() => handleLoadLeaders(grupoCatTab)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-yellow-50 text-yellow-700 hover:bg-yellow-100 border border-yellow-200 transition-colors cursor-pointer"
                >
                  {showLeaders ? 'Ocultar' : 'Ver'} Lideres
                </button>
              </div>
              {posiciones.length === 0 ? (
                <p className="text-gray-500 text-center py-4 text-sm">No hay datos de posiciones disponibles</p>
              ) : (
                <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0 -mx-4 px-4 sm:mx-0 sm:px-0">
                  <table className="w-full min-w-[400px]">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left text-gray-500 text-xs py-2 px-1 sm:px-2">#</th>
                        <th className="text-left text-gray-500 text-xs py-2 px-1 sm:px-2">Equipo</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PJ</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PG</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PP</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 hidden sm:table-cell">PF</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 hidden sm:table-cell">PC</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">Dif</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 font-bold">Pts</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {posiciones.map((pos, index) => (
                        <tr
                          key={pos.equipo_id}
                          className={`border-b border-gray-100 ${
                            index < 3 ? 'bg-green-50/50' : ''
                          }`}
                        >
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 sm:px-2 font-medium">{index + 1}</td>
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 sm:px-2">
                            <div className="flex items-center gap-1 sm:gap-2">
                              {pos.escudo_url && <img src={pos.escudo_url} alt="" className="w-5 h-5 sm:w-6 sm:h-6 object-contain flex-shrink-0" />}
                              <span className="truncate max-w-[80px] sm:max-w-none">{pos.nombre_corto || pos.nombre}</span>
                            </div>
                          </td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{pos.pj}</td>
                          <td className="text-green-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{pos.pg}</td>
                          <td className="text-red-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{pos.pp}</td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center hidden sm:table-cell">{pos.pf}</td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center hidden sm:table-cell">{pos.pc}</td>
                          <td className={`text-xs sm:text-sm py-2 sm:py-3 px-1 text-center ${pos.dif > 0 ? 'text-green-600' : pos.dif < 0 ? 'text-red-600' : 'text-gray-600'}`}>
                            {pos.dif > 0 ? '+' : ''}{pos.dif}
                          </td>
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center font-bold">{pos.pts}</td>
                          <td className="py-2 sm:py-3 px-1 text-center">
                            <button
                              onClick={() => setStatsEquipoId(pos.equipo_id)}
                              className="text-[var(--color-primario)] hover:bg-gray-100 rounded p-1 cursor-pointer"
                              title="Ver estadísticas"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
          </div>

          {/* Leaders modal is rendered at the bottom of the page */}
          </>
        )}

        {/* Fixture for the grupo */}
        {(() => {
          let fixturePartidos: MarcadorPartido[];
          let resultadosPartidos: MarcadorPartido[] = [];
          if (grupoCatTab === 'general') {
            // Deduplicate: group by (jornada + local_nombre_corto + visitante_nombre_corto)
            const seen = new Set<string>();
            fixturePartidos = partidos
              .filter(p => p.estado === 'PROGRAMADO')
              .filter(p => {
                const key = `${p.jornada || p.fecha}-${(p.local_nombre_corto || p.local_nombre).toLowerCase()}-${(p.visitante_nombre_corto || p.visitante_nombre).toLowerCase()}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              });
          } else {
            fixturePartidos = partidos.filter(p => p.torneo_id === grupoCatTab && p.estado !== 'FINALIZADO');
            resultadosPartidos = partidos.filter(p => p.torneo_id === grupoCatTab && p.estado === 'FINALIZADO');
          }

          return (
            <>
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
              <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
              <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
                <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-3 flex-shrink-0">📅 Fixture</h3>
                {fixturePartidos.length === 0 ? (
                  <p className="text-gray-500 text-center py-4 text-sm flex-1 flex items-center justify-center">No hay partidos programados</p>
                ) : (
                  <div className="space-y-2 sm:space-y-3 flex-1 overflow-y-auto min-h-0">
                    {fixturePartidos.map((partido) => (
                      <FixtureCard key={partido.partido_id} partido={partido} orgSlug={orgSlug || ''} navigate={navigate} />
                    ))}
                  </div>
                )}
              </div>
              <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
            </div>

            {/* Resultados - solo para tab de categoría específica */}
            {grupoCatTab !== 'general' && (
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
                <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
                <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
                  <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-3 flex-shrink-0">📊 Resultados</h3>
                  {resultadosPartidos.length === 0 ? (
                    <p className="text-gray-500 text-center py-4 text-sm flex-1 flex items-center justify-center">No hay resultados disponibles</p>
                  ) : (
                    <div className="space-y-2 sm:space-y-3 flex-1 overflow-y-auto min-h-0">
                      {resultadosPartidos.map((partido) => (
                        <FixtureCard key={partido.partido_id} partido={partido} orgSlug={orgSlug || ''} navigate={navigate} />
                      ))}
                    </div>
                  )}
                </div>
                <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
              </div>
            )}
            </>
          );
        })()}
        </>
      )}

      {/* Detalle del torneo seleccionado */}
      {selectedTorneo && (
        <>
        {/* Copa/Playoff: bracket instead of positions table */}
        {selectedTorneo.tipo === 'copa' && partidos.some(p => p.fase_copa) ? (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
            <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
            <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
              <div className="flex items-center justify-between mb-3 flex-shrink-0">
                <h3 className="text-base sm:text-lg font-bold text-gray-900">
                  Play Off - {selectedTorneo.nombre}
                </h3>
                <button
                  onClick={() => handleLoadLeaders(selectedTorneo.id)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-yellow-50 text-yellow-700 hover:bg-yellow-100 border border-yellow-200 transition-colors cursor-pointer"
                >
                  {showLeaders ? 'Ocultar' : 'Ver'} Lideres
                </button>
              </div>
              <div className="flex-1 overflow-auto min-h-0">
                <BracketCopa partidos={partidos} onTeamStats={(equipoId) => setStatsEquipoId(equipoId)} />
              </div>
            </div>
            <div className="hidden lg:block lg:col-span-1"><AdPlaceholder /></div>
          </div>
        ) : (
        /* Liga: Posiciones table */
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
          <div className="hidden lg:block lg:col-span-1">
            <AdPlaceholder />
          </div>
          <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
              <div className="flex items-center justify-between mb-3 flex-shrink-0">
                <h3 className="text-base sm:text-lg font-bold text-gray-900">
                  Posiciones - {selectedTorneo.nombre}
                </h3>
                <button
                  onClick={() => handleLoadLeaders(selectedTorneo.id)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-yellow-50 text-yellow-700 hover:bg-yellow-100 border border-yellow-200 transition-colors cursor-pointer"
                >
                  {showLeaders ? 'Ocultar' : 'Ver'} Lideres
                </button>
              </div>

              {posiciones.length === 0 ? (
                <p className="text-gray-500 text-center py-4 text-sm">
                  No hay datos de posiciones disponibles
                </p>
              ) : (
                <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0 -mx-4 px-4 sm:mx-0 sm:px-0">
                  <table className="w-full min-w-[400px]">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left text-gray-500 text-xs py-2 px-1 sm:px-2">#</th>
                        <th className="text-left text-gray-500 text-xs py-2 px-1 sm:px-2">Equipo</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PJ</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PG</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">PP</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 hidden sm:table-cell">PF</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 hidden sm:table-cell">PC</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1">Dif</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1 font-bold">Pts</th>
                        <th className="text-center text-gray-500 text-xs py-2 px-1"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {posiciones.map((pos, index) => (
                        <tr
                          key={pos.equipo_id}
                          className={`border-b border-gray-100 ${
                            index < 3 ? 'bg-green-50/50' : ''
                          }`}
                        >
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 sm:px-2 font-medium">
                            {index + 1}
                          </td>
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 sm:px-2">
                            <div className="flex items-center gap-1 sm:gap-2">
                              {pos.escudo_url && (
                                <img
                                  src={pos.escudo_url}
                                  alt={pos.nombre_corto || pos.nombre}
                                  className="w-5 h-5 sm:w-6 sm:h-6 object-contain flex-shrink-0"
                                />
                              )}
                              <span className="truncate max-w-[80px] sm:max-w-none">{pos.nombre_corto || pos.nombre}</span>
                            </div>
                          </td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{pos.pj}</td>
                          <td className="text-green-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{pos.pg}</td>
                          <td className="text-red-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center">{pos.pp}</td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center hidden sm:table-cell">{pos.pf}</td>
                          <td className="text-gray-600 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center hidden sm:table-cell">{pos.pc}</td>
                          <td className={`text-xs sm:text-sm py-2 sm:py-3 px-1 text-center ${
                            pos.dif > 0 ? 'text-green-600' : pos.dif < 0 ? 'text-red-600' : 'text-gray-600'
                          }`}>
                            {pos.dif > 0 ? '+' : ''}{pos.dif}
                          </td>
                          <td className="text-gray-900 text-xs sm:text-sm py-2 sm:py-3 px-1 text-center font-bold">
                            {pos.pts}
                          </td>
                          <td className="py-2 sm:py-3 px-1 text-center">
                            <button
                              onClick={() => setStatsEquipoId(pos.equipo_id)}
                              className="text-[var(--color-primario)] hover:bg-gray-100 rounded p-1 cursor-pointer"
                              title="Ver estadísticas"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </div>
          <div className="hidden lg:block lg:col-span-1">
            <AdPlaceholder />
          </div>
        </div>
        )}

        {/* Fixture - solo partidos PROGRAMADOS y EN_CURSO */}
        {(() => {
          const partidosFixture = partidos.filter(p => p.estado !== 'FINALIZADO');
          return (
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
              <div className="hidden lg:block lg:col-span-1">
                <AdPlaceholder />
              </div>
              <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
                <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-3 flex-shrink-0">📅 Fixture</h3>
                {partidosFixture.length === 0 ? (
                  <p className="text-gray-500 text-center py-4 text-sm flex-1 flex items-center justify-center">
                    No hay partidos programados
                  </p>
                ) : (
                  <div className="space-y-2 sm:space-y-3 flex-1 overflow-y-auto min-h-0">
                    {partidosFixture.map((partido) => (
                      <FixtureCard key={partido.partido_id} partido={partido} orgSlug={orgSlug || ''} navigate={navigate} />
                    ))}
                  </div>
                )}
              </div>
              <div className="hidden lg:block lg:col-span-1">
                <AdPlaceholder />
              </div>
            </div>
          );
        })()}

        {/* Resultados - solo partidos FINALIZADOS */}
        {(() => {
          const partidosResultados = partidos.filter(p => p.estado === 'FINALIZADO');
          return (
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
              <div className="hidden lg:block lg:col-span-1">
                <AdPlaceholder />
              </div>
              <div className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[400px] lg:max-h-none lg:h-[400px]">
                <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-3 flex-shrink-0">📊 Resultados</h3>
                {partidosResultados.length === 0 ? (
                  <p className="text-gray-500 text-center py-4 text-sm flex-1 flex items-center justify-center">
                    No hay resultados disponibles
                  </p>
                ) : (
                  <div className="space-y-2 sm:space-y-3 flex-1 overflow-y-auto min-h-0">
                    {partidosResultados.map((partido) => (
                      <FixtureCard key={partido.partido_id} partido={partido} orgSlug={orgSlug || ''} navigate={navigate} />
                    ))}
                  </div>
                )}
              </div>
              <div className="hidden lg:block lg:col-span-1">
                <AdPlaceholder />
              </div>
            </div>
          );
        })()}
        </>
      )}

      {/* Modal de Lideres del Torneo */}
      {showLeaders && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowLeaders(false)}>
          <div className="max-w-2xl w-full max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="relative">
              <button
                onClick={() => setShowLeaders(false)}
                className="absolute top-3 right-3 z-10 bg-gray-100 hover:bg-gray-200 rounded-full p-1.5 cursor-pointer"
              >
                <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
              <LeadersSection
                leaders={leaders}
                loading={leadersLoading}
                showPhaseFilter={!!(selectedTorneo?.tipo === 'copa' && selectedTorneo?.liga_origen_id)}
                faseFilter={faseFilter}
                onFaseFilterChange={async (filter) => {
                  setFaseFilter(filter);
                  setLeadersLoading(true);
                  try {
                    // Compute IDs for the selected filter
                    const ids = filter === 'liga' ? selectedTorneo!.liga_origen_id!
                      : filter === 'playoff' ? selectedTorneo!.id
                      : [selectedTorneo!.liga_origen_id!, selectedTorneo!.id];
                    const data = await getTorneoLeaders(ids, true);
                    setLeaders(data);
                  } catch {
                    setLeaders(null);
                  } finally {
                    setLeadersLoading(false);
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Partidos en Vivo, Próximos y Resultados - se ocultan cuando hay torneo/grupo seleccionado */}
      {!selectedTorneo && !selectedGrupo && (
      <>
      {/* Partidos en Vivo (con publicidad a los lados) */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
        {/* Publicidad izquierda - oculta en mobile */}
        <div className="hidden lg:block lg:col-span-1">
          <AdPlaceholder />
        </div>

        {/* Partidos en Vivo */}
        <section className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[350px] lg:max-h-none lg:h-[350px]">
          <h2 className="text-lg font-bold text-gray-900 mb-3 flex-shrink-0">🔴 Partidos en Vivo</h2>
          {partidosEnVivo.length === 0 ? (
            <p className="text-gray-500 text-center py-8 text-sm flex-1 flex items-center justify-center">No hay partidos en vivo</p>
          ) : (
            <div className="space-y-3 flex-1 overflow-y-auto min-h-0">
              {partidosEnVivo.map((p) => <PartidoMiniCard key={p.partido_id} partido={p} orgSlug={orgSlug || ''} />)}
            </div>
          )}
        </section>

        {/* Publicidad derecha - oculta en mobile */}
        <div className="hidden lg:block lg:col-span-1">
          <AdPlaceholder />
        </div>
      </div>

      {/* Próximos Partidos (con publicidad a los lados) */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
        {/* Publicidad izquierda - oculta en mobile */}
        <div className="hidden lg:block lg:col-span-1">
          <AdPlaceholder />
        </div>

        {/* Próximos Partidos */}
        <section className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[350px] lg:max-h-none lg:h-[350px]">
          <h2 className="text-lg font-bold text-gray-900 mb-3 flex-shrink-0">📆 Próximos Partidos</h2>
          {proximosPartidos.length === 0 ? (
            <p className="text-gray-500 text-center py-8 text-sm flex-1 flex items-center justify-center">No hay partidos programados</p>
          ) : (
            <div className="space-y-3 flex-1 overflow-y-auto min-h-0">
              {proximosPartidos.map((p) => <PartidoMiniCard key={p.partido_id} partido={p} orgSlug={orgSlug || ''} isProximo />)}
            </div>
          )}
        </section>

        {/* Publicidad derecha - oculta en mobile */}
        <div className="hidden lg:block lg:col-span-1">
          <AdPlaceholder />
        </div>
      </div>

      {/* Últimos Resultados (con publicidad a los lados) */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
        {/* Publicidad izquierda - oculta en mobile */}
        <div className="hidden lg:block lg:col-span-1">
          <AdPlaceholder />
        </div>

        {/* Últimos Resultados */}
        <section className="lg:col-span-2 bg-white rounded-xl shadow-md p-4 flex flex-col overflow-hidden max-h-[350px] lg:max-h-none lg:h-[350px]">
          <h2 className="text-lg font-bold text-gray-900 mb-3 flex-shrink-0">📅 Últimos Resultados</h2>
          {ultimosResultados.length === 0 ? (
            <p className="text-gray-500 text-center py-8 text-sm flex-1 flex items-center justify-center">Sin resultados</p>
          ) : (
            <div className="space-y-3 flex-1 overflow-y-auto min-h-0">
              {ultimosResultados.map((p) => <PartidoMiniCard key={p.partido_id} partido={p} orgSlug={orgSlug || ''} />)}
            </div>
          )}
        </section>

        {/* Publicidad derecha - oculta en mobile */}
        <div className="hidden lg:block lg:col-span-1">
          <AdPlaceholder />
        </div>
      </div>
      </>
      )}

      </>}

      </main>

      {/* Footer */}
      <footer className={`mt-auto bg-[var(--color-header)] ${footerTextClass} py-4`}>
        <div className="max-w-7xl mx-auto px-4 text-center text-sm">
          <p>BuzzerLive © 2026 - By <a href="https://raven-net.com.ar" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-300">Raven-Net</a></p>
        </div>
      </footer>

      {/* Modal de Estadísticas de Equipo */}
      {statsEquipoId && selectedTorneo && (
        <StatsEquipoTorneoModal
          torneoId={selectedTorneo.id}
          equipoId={statsEquipoId}
          torneoNombre={selectedTorneo.nombre}
          onClose={() => setStatsEquipoId(null)}
          skipAuth={true}
          ligaOrigenId={selectedTorneo.liga_origen_id}
          torneoTipo={selectedTorneo.tipo}
        />
      )}
      {statsEquipoId && selectedGrupo && grupoCatTab !== 'general' && (
        <StatsEquipoTorneoModal
          torneoId={grupoCatTab}
          equipoId={statsEquipoId}
          torneoNombre={selectedGrupo.torneos.find(gt => gt.torneo_id === grupoCatTab)?.categoria?.nombre || selectedGrupo.nombre}
          onClose={() => setStatsEquipoId(null)}
          skipAuth={true}
        />
      )}
    </div>
  );
}

// Leaders section component
const LEADER_CATEGORIES = [
  { key: 'pir' as const, label: 'PIR', unit: '' },
  { key: 'puntos' as const, label: 'Puntos', unit: 'pts' },
  { key: 't2_convertidos' as const, label: 'Dobles Conv.', unit: '' },
  { key: 't3_convertidos' as const, label: 'Triples Conv.', unit: '' },
  { key: 'rebotes' as const, label: 'Rebotes', unit: 'reb' },
  { key: 'asistencias' as const, label: 'Asistencias', unit: 'ast' },
  { key: 'robos' as const, label: 'Robos', unit: 'rob' },
  { key: 'bloqueos' as const, label: 'Bloqueos', unit: 'blq' },
];

const MEDAL_COLORS = ['bg-yellow-400 text-yellow-900', 'bg-gray-300 text-gray-700', 'bg-amber-600 text-white'];

function LeadersSection({ leaders, loading, showPhaseFilter, faseFilter, onFaseFilterChange }: {
  leaders: TorneoLeaders | null;
  loading: boolean;
  showPhaseFilter?: boolean;
  faseFilter?: FaseFilter;
  onFaseFilterChange?: (filter: FaseFilter) => void;
}) {
  const phaseFilterUI = showPhaseFilter && faseFilter && onFaseFilterChange ? (
    <div className="flex justify-center mb-3">
      <div className="inline-flex rounded-lg bg-gray-200 p-1">
        {([
          { value: 'completo' as FaseFilter, label: 'Completo' },
          { value: 'liga' as FaseFilter, label: 'Liga' },
          { value: 'playoff' as FaseFilter, label: 'Playoff' },
        ]).map(opt => (
          <button
            key={opt.value}
            onClick={() => onFaseFilterChange(opt.value)}
            className={`px-4 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              faseFilter === opt.value
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  ) : null;

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-md p-4">
        {phaseFilterUI}
        <div className="text-center text-gray-500 text-sm">Cargando lideres...</div>
      </div>
    );
  }

  if (!leaders) {
    return (
      <div className="bg-white rounded-xl shadow-md p-4">
        {phaseFilterUI}
        <div className="text-center text-gray-500 text-sm">No hay datos de lideres disponibles (se necesitan partidos finalizados)</div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-md p-4">
      <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-4">Lideres del Torneo</h3>
      {phaseFilterUI}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {LEADER_CATEGORIES.map(cat => {
          const entries = leaders[cat.key];
          if (!entries || entries.length === 0) return null;

          return (
            <div key={cat.key} className="bg-gray-50 rounded-lg p-3">
              <h4 className="text-sm font-semibold text-gray-700 mb-2 border-b border-gray-200 pb-1">{cat.label}</h4>
              <div className="space-y-2">
                {entries.map((leader, idx) => (
                  <div key={leader.jugador_id} className="flex items-center gap-2">
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${MEDAL_COLORS[idx] || 'bg-gray-100 text-gray-500'}`}>
                      {idx + 1}
                    </span>
                    {leader.foto_url ? (
                      <img src={leader.foto_url} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-xs text-gray-500 flex-shrink-0">
                        {leader.numero}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-gray-900 truncate">
                        {idx === 0 ? `${leader.nombre} ${leader.apellido}` : `${leader.apellido}`}
                      </div>
                      <div className="flex items-center gap-1 text-xs text-gray-500">
                        {leader.equipo_escudo && <img src={leader.equipo_escudo} alt="" className="w-3 h-3 object-contain" />}
                        <span className="truncate">{leader.equipo_nombre_corto || leader.equipo_nombre}</span>
                      </div>
                    </div>
                    <span className={`text-sm font-bold flex-shrink-0 ${idx === 0 ? 'text-yellow-600' : 'text-gray-700'}`}>
                      {leader.valor}{cat.unit ? ` ${cat.unit}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Placeholder para espacios de publicidad
function AdPlaceholder() {
  return (
    <div className="bg-gray-200 rounded-xl border-2 border-dashed border-gray-300 h-full flex items-center justify-center">
      <p className="text-gray-400 text-sm text-center px-4">Espacio para Publicidad</p>
    </div>
  );
}

// Helper: resolve location to a Google Maps URL
function getMapsUrl(lugar: string): string {
  if (lugar.startsWith('http://') || lugar.startsWith('https://')) return lugar;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lugar)}`;
}

// Mini card de partido (estilo HomePage)
function PartidoMiniCard({ partido, orgSlug, isProximo }: { partido: MarcadorPartido; orgSlug: string; isProximo?: boolean }) {
  const esEnVivo = partido.estado === 'EN_CURSO';
  const fechaStr = new Date(partido.fecha + 'T00:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
  const horaStr = partido.hora ? partido.hora.slice(0, 5) + ' Hs' : '';

  const content = (
    <>
      <div className="flex items-center justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="font-bold text-gray-900">{partido.local_nombre_corto || partido.local_nombre}</span>
            {!isProximo && <span className="text-2xl font-bold text-gray-900">{partido.sets_local}</span>}
          </div>
        </div>

        <div className="px-3 flex flex-col items-center gap-1">
          {esEnVivo ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-600 text-white text-xs font-bold rounded">
              <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse"></span>VIVO
            </span>
          ) : isProximo ? (
            <div className="text-center">
              <div className="text-xs text-gray-500">{fechaStr}</div>
              {horaStr && <div className="text-xs font-medium text-gray-700">{horaStr}</div>}
            </div>
          ) : (
            <span className="text-gray-400 text-sm">Final</span>
          )}
          {isProximo && partido.lugar && (
            <a
              href={getMapsUrl(partido.lugar)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-blue-500 hover:text-blue-700 cursor-pointer"
              title={partido.lugar}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            </a>
          )}
        </div>

        <div className="flex-1 text-right">
          <div className="flex items-center justify-end gap-2">
            {!isProximo && <span className="text-2xl font-bold text-gray-900">{partido.sets_visitante}</span>}
            <span className="font-bold text-gray-900">{partido.visitante_nombre_corto || partido.visitante_nombre}</span>
          </div>
        </div>
      </div>

      <div className="text-xs text-gray-500 mt-2 text-center">
        {partido.torneo_nombre} {!isProximo && <>• {fechaStr}</>}
      </div>
    </>
  );

  if (isProximo) {
    return (
      <div className={`block p-3 rounded-lg border-2 border-gray-200 bg-gray-50`}>
        {content}
      </div>
    );
  }

  return (
    <a
      href={`/${orgSlug}/partido/${partido.partido_id}`}
      className={`block p-3 rounded-lg border-2 transition-all hover:shadow-md cursor-pointer ${esEnVivo ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
    >
      {content}
    </a>
  );
}

// Fixture/Result card for tournament detail page
function FixtureCard({ partido, orgSlug, navigate }: { partido: MarcadorPartido; orgSlug: string; navigate: (path: string) => void }) {
  const esEnVivo = partido.estado === 'EN_CURSO';
  const esFinalizado = partido.estado === 'FINALIZADO';
  const esEnRevision = esFinalizado && !!partido.resultado_en_revision;
  const isClickable = esEnVivo || esFinalizado;
  const fecha = new Date(partido.fecha + 'T00:00:00').toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const horaFormatted = partido.hora ? partido.hora.slice(0, 5) + ' Hs' : '';
  const jornadaLabel = partido.fase_copa
    ? <><span className="font-bold text-gray-700">{partido.fase_copa}{partido.numero_partido_serie ? ` - J${partido.numero_partido_serie}` : ''}</span>{' '}</>
    : partido.jornada ? <><span className="font-bold text-gray-700">Fecha {partido.jornada}</span>{' '}</> : null;

  const mapsButton = partido.lugar ? (
    <a
      href={getMapsUrl(partido.lugar)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 text-blue-500 hover:text-blue-700 text-xs cursor-pointer"
      title={partido.lugar}
    >
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
      Ubicación
    </a>
  ) : null;

  return (
    <div
      onClick={() => { if (isClickable) navigate(`/${orgSlug}/partido/${partido.partido_id}`); }}
      className={`bg-gray-50 rounded-lg p-3 sm:p-4 ${
        esEnVivo ? 'cursor-pointer hover:bg-green-50 border-2 border-green-500' :
        esFinalizado ? 'cursor-pointer hover:bg-gray-100 border border-gray-200' :
        'border border-gray-200'
      }`}
    >
      {/* Fecha y hora */}
      <div className="text-xs text-gray-500 mb-2 text-center sm:text-left flex items-center gap-1 justify-center sm:justify-start flex-wrap">
        {jornadaLabel}<span>{fecha}{horaFormatted ? ` - ${horaFormatted}` : ''}</span>{mapsButton}
      </div>

      {/* Mobile layout */}
      <div className="sm:hidden">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {partido.local_escudo && (
              <img src={partido.local_escudo} alt="" className="w-5 h-5 object-contain flex-shrink-0" />
            )}
            <span className="text-gray-900 font-medium text-sm">
              {partido.local_nombre_corto || partido.local_nombre} vs {partido.visitante_nombre_corto || partido.visitante_nombre}
            </span>
            {partido.visitante_escudo && (
              <img src={partido.visitante_escudo} alt="" className="w-5 h-5 object-contain flex-shrink-0" />
            )}
            {(esFinalizado || esEnVivo) && (
              <span className="text-green-600 font-bold text-sm">
                {partido.sets_local}-{partido.sets_visitante}
              </span>
            )}
          </div>
          {mapsButton && <div className="mt-1">{mapsButton}</div>}
        </div>

        <div className="flex items-center justify-between mt-2">
          <span className={`text-xs px-2 py-0.5 rounded font-medium ${
            esEnVivo ? 'bg-green-600 text-white' :
            esEnRevision ? 'bg-orange-500 text-white' :
            esFinalizado ? 'bg-gray-600 text-white' :
            'bg-blue-600 text-white'
          }`}>
            {esEnVivo && '🔴 '}
            {esEnVivo ? 'EN VIVO' : esEnRevision ? '⚖️ En revisión' : esFinalizado ? 'FINALIZADO' : 'PROGRAMADO'}
          </span>
          {esEnVivo && (
            <span className="text-xs text-green-600">Ver marcador en vivo</span>
          )}
          {esFinalizado && (
            <button
              onClick={(e) => { e.stopPropagation(); navigate(`/${orgSlug}/partido/${partido.partido_id}`); }}
              className="text-xs px-2 py-0.5 rounded-full font-medium bg-[var(--color-primario)] text-white hover:brightness-90 cursor-pointer"
            >
              Ver
            </button>
          )}
        </div>
      </div>

      {/* Desktop layout */}
      <div className="hidden sm:flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {partido.local_escudo && (
            <img src={partido.local_escudo} alt="" className="w-8 h-8 object-contain flex-shrink-0" />
          )}
          <span className="text-gray-900 font-medium truncate">
            {partido.local_nombre_corto || partido.local_nombre}
          </span>
        </div>

        <div className="flex flex-col items-center gap-1 px-4 flex-shrink-0">
          <div className="flex items-center gap-3">
            {esFinalizado || esEnVivo ? (
              <>
                <span className="text-2xl font-bold text-gray-900">{partido.sets_local}</span>
                <span className="text-gray-400">-</span>
                <span className="text-2xl font-bold text-gray-900">{partido.sets_visitante}</span>
              </>
            ) : (
              <span className="text-gray-400 font-medium">vs</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-1 min-w-0 justify-end">
          <span className="text-gray-900 font-medium truncate text-right">
            {partido.visitante_nombre_corto || partido.visitante_nombre}
          </span>
          {partido.visitante_escudo && (
            <img src={partido.visitante_escudo} alt="" className="w-8 h-8 object-contain flex-shrink-0" />
          )}
        </div>

        <div className="flex-shrink-0 flex items-center gap-2">
          <span className={`text-xs px-3 py-1 rounded-full font-medium ${
            esEnVivo ? 'bg-green-600 text-white' :
            esEnRevision ? 'bg-orange-500 text-white' :
            esFinalizado ? 'bg-gray-600 text-white' :
            'bg-blue-600 text-white'
          }`}>
            {esEnVivo && '🔴 '}
            {esEnVivo ? 'EN VIVO' : esEnRevision ? '⚖️ En revisión' : esFinalizado ? 'FINALIZADO' : 'PROGRAMADO'}
          </span>
          {esFinalizado && (
            <button
              onClick={(e) => { e.stopPropagation(); navigate(`/${orgSlug}/partido/${partido.partido_id}`); }}
              className="text-xs px-3 py-1 rounded-full font-medium bg-[var(--color-primario)] text-white hover:brightness-90 cursor-pointer"
            >
              Ver
            </button>
          )}
        </div>
      </div>

      {esEnVivo && (
        <div className="hidden sm:block mt-2 text-center text-xs text-green-600">
          Click para ver marcador en vivo
        </div>
      )}
    </div>
  );
}
