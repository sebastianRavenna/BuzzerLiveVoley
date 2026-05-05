import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getCurrentUser, logout, onAuthChange, type Usuario as AuthUsuario } from '../services/auth.service';
import { useRefreshOnVisible } from '../contexts/VisibilityContext';
import { useToast } from '../components/common/Toast';
import { restDirect } from '../services/supabase';
import { getTorneos, type Torneo } from '../services/torneo.service';
import { getOrganizacionBySlug } from '../services/organizacion.service';
import {
  DashboardTab, TorneosTab, ClubesTab, JugadoresTab,
  PartidosTab, UsuariosTab, ConfiguracionTab,
  OficialesTab, JuecesTab, CategoriasTab, SancionesTab, GruposTab,
  type ClubLocal, type JugadorLocal, type PartidoLocal, type UsuarioLocal,
  type OficialLocal, type JuezLocal, type CategoriaLocal, type JugadorCategoriaLocal
} from '../components/admin';
import { contarSancionesPendientesAdmin } from '../services/sancion.service';
import { contarInformesPendientesAdmin } from '../services/informe.service';
import { contarPartidosEnRevision } from '../services/partido.service';

type Tab = 'dashboard' | 'torneos' | 'grupos' | 'categorias' | 'clubes' | 'jugadores' | 'partidos' | 'sanciones' | 'usuarios' | 'oficiales' | 'jueces' | 'configuracion';

export default function AdminPage() {
  const { orgSlug } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError, showWarning } = useToast();
  const [user, setUser] = useState<AuthUsuario | null>(getCurrentUser());
  const [tab, setTab] = useState<Tab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Para superadmin navegando orgs: orgId resuelto por slug
  const [resolvedOrgId, setResolvedOrgId] = useState<string | null>(null);
  const [resolvedOrgName, setResolvedOrgName] = useState<string | null>(null);
  const isSuperadminViewing = user?.rol === 'superadmin';

  const [torneos, setTorneos] = useState<Torneo[]>([]);
  const [clubes, setClubes] = useState<ClubLocal[]>([]);
  const [jugadores, setJugadores] = useState<JugadorLocal[]>([]);
  const [partidos, setPartidos] = useState<PartidoLocal[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioLocal[]>([]);
  const [oficiales, setOficiales] = useState<OficialLocal[]>([]);
  const [jueces, setJueces] = useState<JuezLocal[]>([]);
  const [categorias, setCategorias] = useState<CategoriaLocal[]>([]);
  const [jugadorCategorias, setJugadorCategorias] = useState<JugadorCategoriaLocal[]>([]);
  const [sancionesPendientes, setSancionesPendientes] = useState(0);

  // Suscribirse a cambios de autenticación
  useEffect(() => {
    const unsubscribe = onAuthChange((newUser) => {
      setUser(newUser);
    });
    return unsubscribe;
  }, []);

  // Función para cargar datos (memoizada para useRefreshOnVisible)
  // silently=true evita mostrar "Cargando..." al refrescar en segundo plano,
  // para no destruir el estado de formularios abiertos (modales, etc.)
  const loadData = useCallback(async (silently?: boolean) => {
    const orgId = user?.organizacion_id || resolvedOrgId;
    if (!orgId) return;
    if (!silently) setLoading(true);

    const [torneosData, clubesRes, jugadoresRes, partidosRes, usuariosRes, oficialesRes, juecesRes, categoriasRes, jcRes] = await Promise.all([
      getTorneos(orgId),
      restDirect<ClubLocal[]>('equipos', {
        method: 'GET',
        select: '*',
        filters: { organizacion_id: orgId },
        order: { column: 'nombre', ascending: true },
      }),
      restDirect<JugadorLocal[]>('jugadores', {
        method: 'GET',
        select: '*, equipo:equipos(nombre_corto)',
        filters: { organizacion_id: orgId },
        order: { column: 'apellido', ascending: true },
      }),
      restDirect<PartidoLocal[]>('partidos', {
        method: 'GET',
        select: '*, clave_planilla, equipo_local:equipos!equipo_local_id(nombre_corto), equipo_visitante:equipos!equipo_visitante_id(nombre_corto), torneo:torneos!inner(nombre, organizacion_id)',
        rawFilters: [`torneo.organizacion_id=eq.${orgId}`],
        order: { column: 'fecha', ascending: true },
        limit: 100,
      }),
      restDirect<UsuarioLocal[]>('usuarios', {
        method: 'GET',
        select: '*, club:equipos(nombre_corto)',
        filters: { organizacion_id: orgId },
        order: { column: 'nombre', ascending: true },
      }),
      restDirect<OficialLocal[]>('oficiales_mesa', {
        method: 'GET',
        select: '*',
        filters: { organizacion_id: orgId },
        order: { column: 'apellido', ascending: true },
      }),
      restDirect<JuezLocal[]>('jueces', {
        method: 'GET',
        select: '*',
        filters: { organizacion_id: orgId },
        order: { column: 'apellido', ascending: true },
      }),
      restDirect<CategoriaLocal[]>('categorias', {
        method: 'GET',
        select: '*',
        filters: { organizacion_id: orgId },
        order: { column: 'nombre', ascending: true },
      }),
      restDirect<JugadorCategoriaLocal[]>('jugador_categorias', {
        method: 'GET',
        select: '*',
        filters: { organizacion_id: orgId },
      }),
    ]);

    setTorneos(torneosData);
    setClubes(clubesRes.data || []);
    setJugadores(jugadoresRes.data || []);
    // Ordenar: 1ro EN_CURSO, 2do PROGRAMADO/SUSPENDIDO, 3ro FINALIZADO, cada uno cronológicamente
    const estadoPrio: Record<string, number> = { 'EN_CURSO': 0, 'PROGRAMADO': 1, 'SUSPENDIDO': 1, 'FINALIZADO': 2 };
    const partidosOrdenados = (partidosRes.data || []).sort((a: PartidoLocal, b: PartidoLocal) => {
      const prioA = estadoPrio[a.estado] ?? 9;
      const prioB = estadoPrio[b.estado] ?? 9;
      if (prioA !== prioB) return prioA - prioB;
      return new Date(a.fecha + 'T00:00:00').getTime() - new Date(b.fecha + 'T00:00:00').getTime();
    });
    setPartidos(partidosOrdenados);
    setUsuarios(usuariosRes.data || []);
    setOficiales(oficialesRes.data || []);
    setJueces(juecesRes.data || []);
    setCategorias(categoriasRes.data || []);
    setJugadorCategorias(jcRes.data || []);
    // Load sanciones + informes + partidos en revisión badge count (non-blocking)
    Promise.all([contarSancionesPendientesAdmin(orgId), contarInformesPendientesAdmin(orgId), contarPartidosEnRevision(orgId)])
      .then(([sanc, inf, rev]) => setSancionesPendientes(sanc + inf + rev));
    setLoading(false);
  }, [user?.organizacion_id, resolvedOrgId]);

  // Cargar datos cuando el usuario esté listo
  useEffect(() => {
    if (!user) {
      setLoading(true);
      return;
    }
    if (user.rol !== 'admin' && user.rol !== 'superadmin') {
      window.location.href = '/login';
      return;
    }
    if (user.rol === 'admin' && user.organizacion?.slug !== orgSlug) {
      window.location.href = `/${user.organizacion?.slug}`;
      return;
    }
    // Superadmin navegando una org: resolver orgId por slug
    if (user.rol === 'superadmin' && orgSlug && !user.organizacion_id) {
      getOrganizacionBySlug(orgSlug).then(org => {
        if (org) {
          setResolvedOrgId(org.id);
          setResolvedOrgName(org.nombre);
        } else {
          navigate('/superadmin');
        }
      });
      return; // loadData se ejecutará cuando resolvedOrgId cambie
    }
    loadData();
  }, [user, orgSlug, loadData, navigate]);

  // Cuando superadmin resuelve el orgId por slug, cargar datos
  useEffect(() => {
    if (resolvedOrgId) loadData();
  }, [resolvedOrgId, loadData]);

  // Recargar datos cuando la app vuelve a ser visible (sin mostrar "Cargando..."
  // para no destruir el estado de formularios/modales abiertos)
  const loadDataSilently = useCallback(() => loadData(true), [loadData]);
  useRefreshOnVisible(loadDataSilently, [loadDataSilently]);

  const handleLogout = async () => { try { await logout(); } catch { /* redirect regardless */ } window.location.href = '/login'; };

  // Equivalent tournament count: grouped formativas count as ceil(categories / 2)
  const torneosEquivalentes = useMemo(() => {
    const standalone = torneos.filter(t => !t.grupo_id).length;
    const grupoMap = new Map<string, number>();
    for (const t of torneos) {
      if (t.grupo_id) {
        grupoMap.set(t.grupo_id, (grupoMap.get(t.grupo_id) || 0) + 1);
      }
    }
    let grouped = 0;
    for (const count of grupoMap.values()) {
      grouped += Math.ceil(count / 2);
    }
    return standalone + grouped;
  }, [torneos]);

  if (loading) return <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center text-theme">Cargando...</div>;

  const org = user?.organizacion;
  const displayOrgName = org?.nombre || resolvedOrgName || 'Admin';

  // Para superadmin: crear un usuario "virtual" con organizacion_id del org visitado
  const effectiveUser = isSuperadminViewing && resolvedOrgId && !user!.organizacion_id
    ? { ...user!, organizacion_id: resolvedOrgId }
    : user!;

  // Shared tab props
  const tabProps = {
    user: effectiveUser,
    orgSlug,
    loadData,
    showSuccess,
    showError,
    showWarning,
  };

  return (
    <div className="min-h-screen bg-[var(--color-fondo)]">
      {/* Banner Superadmin navegando */}
      {isSuperadminViewing && (
        <div className="bg-purple-900/80 border-b border-purple-600 px-3 sm:px-4 py-2 flex items-center justify-between">
          <span className="text-purple-200 text-xs sm:text-sm">Estás viendo como SuperAdmin: <strong className="text-white">{displayOrgName}</strong></span>
          <button onClick={() => navigate('/superadmin')} className="px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded text-xs sm:text-sm cursor-pointer">
            Volver a SuperAdmin
          </button>
        </div>
      )}
      <header className="bg-[var(--color-header)] border-b border-gray-700">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-lg sm:text-2xl font-bold text-theme">{displayOrgName}</h1>
              <p className="text-xs sm:text-sm text-gray-400">Panel de Administración</p>
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              <span className="text-gray-300 text-xs sm:text-sm hidden md:inline">{user?.email}</span>
              <button onClick={() => navigate(`/${orgSlug}/public`)} className="px-2 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-sm cursor-pointer hidden sm:block">🏠 Inicio</button>
              <button onClick={handleLogout} className="px-2 sm:px-4 py-1.5 sm:py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs sm:text-sm cursor-pointer hidden sm:block">Salir</button>
              {/* Hamburger menu button - only on mobile */}
              <button
                className="sm:hidden p-2 text-theme"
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
          </div>

          {/* Mobile menu */}
          {mobileMenuOpen && (
            <nav className="sm:hidden mt-3 pt-3 border-t border-gray-700">
              <div className="grid grid-cols-2 gap-2 mb-3">
                {(['dashboard', 'torneos', 'grupos', 'categorias', 'clubes', 'jugadores', 'partidos', 'sanciones', 'usuarios', 'oficiales', 'jueces', 'configuracion'] as Tab[]).map(t => (
                  <button
                    key={t}
                    onClick={() => { setTab(t); setMobileMenuOpen(false); }}
                    className={`px-3 py-2 rounded-lg text-sm font-medium capitalize ${tab === t ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300'}`}
                  >
                    {t === 'configuracion' ? '⚙️ Mi Org' : t === 'torneos' ? 'Torneos' : t === 'grupos' ? 'Torneo Form' : t === 'categorias' ? 'Categorías' : t === 'oficiales' ? 'Oficiales' : t === 'jueces' ? 'Jueces' : t === 'sanciones' ? `Sanciones${sancionesPendientes > 0 ? ` (${sancionesPendientes})` : ''}` : t}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 pt-2 border-t border-gray-700">
                <button onClick={() => { navigate(`/${orgSlug}/public`); }} className="flex-1 px-3 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm">🏠 Inicio</button>
                <button onClick={handleLogout} className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm">Salir</button>
              </div>
            </nav>
          )}
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4">
        {/* Stats */}
        <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-8 gap-2 sm:gap-3 mb-4 sm:mb-6">
          {[
            { tab: 'torneos' as Tab, val: torneosEquivalentes, label: 'Torneos', color: 'text-white' },
            { tab: 'clubes' as Tab, val: clubes.length, label: 'Clubes', color: 'text-blue-400' },
            { tab: 'jugadores' as Tab, val: jugadores.length, label: 'Jugadores', color: 'text-green-400' },
            { tab: 'partidos' as Tab, val: partidos.length, label: 'Partidos', color: 'text-yellow-400' },
            { tab: 'usuarios' as Tab, val: usuarios.length, label: 'Usuarios', color: 'text-purple-400' },
            { tab: 'oficiales' as Tab, val: oficiales.length, label: 'Oficiales', color: 'text-cyan-400' },
            { tab: 'jueces' as Tab, val: jueces.length, label: 'Jueces', color: 'text-pink-400' },
          ].map(s => (
            <div key={s.tab} onClick={() => setTab(s.tab)} className="bg-gray-800 rounded-lg sm:rounded-xl p-2 sm:p-4 text-center cursor-pointer hover:bg-gray-700">
              <div className={`text-xl sm:text-3xl font-bold ${s.color}`}>{s.val}</div>
              <div className="text-gray-400 text-xs sm:text-sm">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Tabs - hidden on mobile (use hamburger menu instead) */}
        <div className="hidden sm:flex gap-1 sm:gap-2 mb-3 sm:mb-4 flex-wrap overflow-x-auto pb-1">
          {(['dashboard', 'torneos', 'grupos', 'categorias', 'clubes', 'jugadores', 'partidos', 'sanciones', 'usuarios', 'configuracion'] as Tab[]).map(t => (
            <button key={t} onClick={() => { setTab(t); }} className={`px-2 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium capitalize whitespace-nowrap ${tab === t ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
              {t === 'configuracion' ? '⚙️ Mi Org' : t === 'torneos' ? 'Torneos' : t === 'grupos' ? 'Torneo Form' : t === 'categorias' ? 'Categorías' : t === 'sanciones' ? `Sanciones${sancionesPendientes > 0 ? ` (${sancionesPendientes})` : ''}` : t}
            </button>
          ))}
        </div>

        {/* Current section indicator on mobile */}
        <div className="sm:hidden mb-3 text-center">
          <span className="text-gray-400 text-sm">Sección: </span>
          <span className="text-theme font-medium capitalize">{tab === 'configuracion' ? 'Mi Organización' : tab === 'torneos' ? 'Torneos' : tab === 'grupos' ? 'Torneo Form' : tab}</span>
        </div>

        {/* TAB CONTENT */}
        {tab === 'dashboard' && (
          <DashboardTab partidos={partidos} />
        )}

        {tab === 'torneos' && (
          <TorneosTab {...tabProps} torneos={torneos} clubes={clubes} categorias={categorias} />
        )}

        {tab === 'grupos' && (
          <GruposTab {...tabProps} clubes={clubes} categorias={categorias} />
        )}

        {tab === 'categorias' && (
          <CategoriasTab {...tabProps} categorias={categorias} />
        )}

        {tab === 'clubes' && (
          <ClubesTab {...tabProps} clubes={clubes} />
        )}

        {tab === 'jugadores' && (
          <JugadoresTab {...tabProps} jugadores={jugadores} clubes={clubes} categorias={categorias} jugadorCategorias={jugadorCategorias} />
        )}

        {tab === 'partidos' && (
          <PartidosTab {...tabProps} partidos={partidos} setPartidos={setPartidos} torneos={torneos} clubes={clubes} />
        )}

        {tab === 'sanciones' && (
          <SancionesTab {...tabProps} clubes={clubes} torneos={torneos} categorias={categorias} />
        )}

        {tab === 'usuarios' && (
          <UsuariosTab {...tabProps} usuarios={usuarios} clubes={clubes} />
        )}

        {tab === 'oficiales' && (
          <OficialesTab {...tabProps} oficiales={oficiales} />
        )}

        {tab === 'jueces' && (
          <JuecesTab {...tabProps} jueces={jueces} />
        )}

        {tab === 'configuracion' && (
          <ConfiguracionTab {...tabProps} />
        )}
      </div>
    </div>
  );
}
