import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getCurrentUser, logout, onAuthChange, type Usuario as AuthUsuario } from '../services/auth.service';
import { restDirect } from '../services/supabase';
import { useRefreshOnVisible } from '../contexts/VisibilityContext';
import { useToast } from '../components/common/Toast';
import {
  InfoTab, JugadoresTab, EntrenadoresTab, PartidosTab,
  EstadisticasTab, ConfiguracionTab,
  type Club, type Jugador, type Entrenador, type Partido,
} from '../components/club';
import { CategoriasTab } from '../components/club/CategoriasTab';
import { SancionesTab } from '../components/club/SancionesTab';
import { contarSancionesPendientesClub } from '../services/sancion.service';
import { contarInformesPendientesClub } from '../services/informe.service';
import type { CategoriaLocal, JugadorCategoria } from '../components/club/types';

type Tab = 'info' | 'jugadores' | 'entrenadores' | 'categorias' | 'partidos' | 'sanciones' | 'estadisticas' | 'configuracion';

export default function ClubPage() {
  const navigate = useNavigate();
  const { orgSlug, clubId: clubIdParam } = useParams();
  const [user, setUser] = useState<AuthUsuario | null>(getCurrentUser());
  const [tab, setTab] = useState<Tab>('info');
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Admin/Superadmin viendo un club desde /:orgSlug/club/:clubId
  const isAdminViewing = !!clubIdParam && (user?.rol === 'admin' || user?.rol === 'superadmin');

  const { showSuccess, showError } = useToast();

  const [club, setClub] = useState<Club | null>(null);
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [entrenadores, setEntrenadores] = useState<Entrenador[]>([]);
  const [partidos, setPartidos] = useState<Partido[]>([]);
  const [categorias, setCategorias] = useState<CategoriaLocal[]>([]);
  const [jugadorCategorias, setJugadorCategorias] = useState<JugadorCategoria[]>([]);
  const [sancionesPendientes, setSancionesPendientes] = useState(0);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthChange((newUser) => { setUser(newUser); });
    return unsubscribe;
  }, []);

  // Data loading
  const hasLoadedOnce = useRef(false);
  const effectiveClubId = clubIdParam || user?.club_id;
  const effectiveOrgId = user?.organizacion_id || null;

  const loadData = useCallback(async () => {
    if (!effectiveClubId) return;
    // Solo mostrar spinner en la carga inicial; en recargas no desmontar
    // los tabs para no perder estado interno (ej: modal de agregar jugador)
    if (!hasLoadedOnce.current) setLoading(true);

    // Primero obtener el club para saber su organizacion_id (necesario para admin/superadmin)
    const clubRes = await restDirect<Club>('equipos', { method: 'GET', select: '*', filters: { id: effectiveClubId }, single: true });
    const orgId = effectiveOrgId || clubRes.data?.organizacion_id;
    if (!orgId) { setLoading(false); return; }

    const [jugadoresRes, entrenadoresRes, partidosRes, categoriasRes, jcRes] = await Promise.all([
      restDirect<Jugador[]>('jugadores', { method: 'GET', select: '*', filters: { equipo_id: effectiveClubId }, order: { column: 'numero_camiseta', ascending: true } }),
      restDirect<Entrenador[]>('entrenadores', { method: 'GET', select: '*', filters: { equipo_id: effectiveClubId }, order: { column: 'rol', ascending: true } }),
      restDirect<Partido[]>('partidos', {
        method: 'GET',
        select: '*, clave_planilla, informe_arbitral, bajo_protesta, lugar, maps_url, resultado_en_revision, equipo_local:equipos!equipo_local_id(nombre_corto), equipo_visitante:equipos!equipo_visitante_id(nombre_corto), torneo:torneos(nombre, categoria)',
        rawFilters: [`or=(equipo_local_id.eq.${effectiveClubId},equipo_visitante_id.eq.${effectiveClubId})`],
        order: { column: 'fecha', ascending: true }, limit: 100,
      }),
      restDirect<CategoriaLocal[]>('categorias', {
        method: 'GET', select: '*',
        filters: { organizacion_id: orgId, activa: true },
        order: { column: 'nombre', ascending: true },
      }),
      restDirect<JugadorCategoria[]>('jugador_categorias', {
        method: 'GET', select: '*',
        filters: { organizacion_id: orgId },
      }),
    ]);

    setClub(clubRes.data);
    setJugadores(jugadoresRes.data || []);
    setEntrenadores(entrenadoresRes.data || []);
    setCategorias(categoriasRes.data || []);
    setJugadorCategorias(jcRes.data || []);
    // Load sanciones + informes badge count (non-blocking)
    Promise.all([contarSancionesPendientesClub(effectiveClubId), contarInformesPendientesClub(effectiveClubId)])
      .then(([sanc, inf]) => setSancionesPendientes(sanc + inf));

    const estadoPrio: Record<string, number> = { 'EN_CURSO': 0, 'PROGRAMADO': 1, 'SUSPENDIDO': 1, 'FINALIZADO': 2 };
    const partidosOrdenados = (partidosRes.data || []).sort((a: Partido, b: Partido) => {
      const prioA = estadoPrio[a.estado] ?? 9;
      const prioB = estadoPrio[b.estado] ?? 9;
      if (prioA !== prioB) return prioA - prioB;
      return new Date(a.fecha + 'T00:00:00').getTime() - new Date(b.fecha + 'T00:00:00').getTime();
    });
    setPartidos(partidosOrdenados);
    setLoading(false);
    hasLoadedOnce.current = true;
  }, [effectiveClubId, effectiveOrgId]);

  useEffect(() => {
    if (!user) { setLoading(true); return; }
    // Admin/Superadmin viendo un club por URL
    if (clubIdParam && (user.rol === 'admin' || user.rol === 'superadmin')) {
      loadData();
      return;
    }
    // Club user normal
    if (user.rol !== 'club' || !user.club_id) { window.location.href = '/login'; return; }
    loadData();
  }, [user, navigate, loadData, clubIdParam]);

  useRefreshOnVisible(loadData, [loadData]);

  const handleLogout = async () => {
    await logout();
    window.location.href = '/login';
  };

  if (loading) {
    return <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center"><div className="text-theme text-xl">Cargando...</div></div>;
  }

  return (
    <div className="min-h-screen bg-[var(--color-fondo)]">
      {/* Banner Admin/Superadmin navegando */}
      {isAdminViewing && (
        <div className="bg-purple-900/80 border-b border-purple-600 px-3 sm:px-4 py-2 flex items-center justify-between">
          <span className="text-purple-200 text-xs sm:text-sm">Viendo club: <strong className="text-white">{club?.nombre || 'Club'}</strong></span>
          <button onClick={() => navigate(`/${orgSlug}`)} className="px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded text-xs sm:text-sm cursor-pointer">
            Volver al Admin
          </button>
        </div>
      )}
      {/* Header */}
      <header className="bg-[var(--color-header)] border-b border-gray-700">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-3 sm:py-4 flex justify-between items-center">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            {club?.escudo_url && <img src={club.escudo_url} alt="" className="w-10 h-10 sm:w-12 sm:h-12 rounded-full object-cover flex-shrink-0" />}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-bold text-theme truncate">{club?.nombre}</h1>
              <p className="text-xs sm:text-sm text-gray-400">Panel del Club</p>
            </div>
          </div>

          {/* Desktop buttons */}
          <div className="hidden sm:flex items-center gap-4">
            <span className="text-gray-300 text-sm">{user?.nombre}</span>
            <button onClick={() => navigate(`/${orgSlug}/public`)} className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm cursor-pointer">🏠 Inicio</button>
            <button onClick={handleLogout} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm cursor-pointer">Salir</button>
          </div>

          {/* Mobile hamburger */}
          <button className="sm:hidden p-2 text-theme" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}>
            {mobileMenuOpen ? (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            ) : (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
            )}
          </button>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="sm:hidden border-t border-gray-700 px-3 py-3">
            <div className="text-gray-400 text-xs mb-3 truncate">{user?.nombre}</div>
            <div className="grid grid-cols-3 gap-2 mb-3">
              {([['info', '📋 Datos'], ['jugadores', '👥 Jugadores'], ['entrenadores', '👔 C. Técnico'], ['categorias', '🏷️ Categorías'], ['partidos', '🏀 Partidos'], ['sanciones', `⚠️ Sanciones${sancionesPendientes > 0 ? ` (${sancionesPendientes})` : ''}`], ['estadisticas', '📊 Estadísticas'], ['configuracion', '⚙️ Mi Club']] as [Tab, string][]).map(([t, label]) => (
                <button key={t} onClick={() => { setTab(t); setMobileMenuOpen(false); }} className={`px-2 py-2 rounded-lg text-xs font-medium ${tab === t ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => navigate(`/${orgSlug}/public`)} className="flex-1 px-3 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm">🏠 Inicio</button>
              <button onClick={() => { handleLogout(); setMobileMenuOpen(false); }} className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm">Salir</button>
            </div>
          </div>
        )}
      </header>

      {/* Mobile section indicator */}
      <div className="sm:hidden bg-gray-800/50 px-3 py-2 text-center text-gray-400 text-sm border-b border-gray-700">
        {tab === 'info' ? '📋 Datos del Club' : tab === 'jugadores' ? '👥 Jugadores' : tab === 'entrenadores' ? '👔 C. Técnico' : tab === 'categorias' ? '🏷️ Categorías' : tab === 'partidos' ? '🏀 Partidos' : tab === 'sanciones' ? '⚠️ Sanciones' : tab === 'estadisticas' ? '📊 Estadísticas' : '⚙️ Mi Club'}
      </div>

      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-3 sm:py-4">
        {/* Stats cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 mb-4 sm:mb-6">
          <div className="bg-gray-800 rounded-xl p-3 sm:p-4 text-center">
            <div className="text-xl sm:text-3xl font-bold text-green-400">{jugadores.filter(j => j.activo).length}</div>
            <div className="text-gray-400 text-xs sm:text-sm">Jugadores Activos</div>
          </div>
          <div className="bg-gray-800 rounded-xl p-3 sm:p-4 text-center">
            <div className="text-xl sm:text-3xl font-bold text-blue-400">{entrenadores.length}</div>
            <div className="text-gray-400 text-xs sm:text-sm">Cuerpo Técnico</div>
          </div>
          <div className="bg-gray-800 rounded-xl p-3 sm:p-4 text-center">
            <div className="text-xl sm:text-3xl font-bold text-yellow-400">{partidos.filter(p => p.estado === 'PROGRAMADO').length}</div>
            <div className="text-gray-400 text-xs sm:text-sm">Partidos Pendientes</div>
          </div>
          <div className="bg-gray-800 rounded-xl p-3 sm:p-4 text-center">
            <div className="text-xl sm:text-3xl font-bold text-red-400">{jugadores.filter(j => j.activo && !j.certificado_medico_url).length}</div>
            <div className="text-gray-400 text-xs sm:text-sm">Sin Cert. Médico</div>
          </div>
        </div>

        {/* Desktop tabs */}
        <div className="hidden sm:flex gap-2 mb-4">
          {(['info', 'jugadores', 'entrenadores', 'categorias', 'partidos', 'sanciones', 'estadisticas', 'configuracion'] as Tab[]).map(t => (
            <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-lg font-medium capitalize ${tab === t ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
              {t === 'info' ? 'Datos' : t === 'entrenadores' ? 'C. Técnico' : t === 'categorias' ? 'Categorías' : t === 'sanciones' ? `Sanciones${sancionesPendientes > 0 ? ` (${sancionesPendientes})` : ''}` : t === 'estadisticas' ? '📊 Estadísticas' : t === 'configuracion' ? '⚙️ Mi Club' : t}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {tab === 'info' && club && (
          <InfoTab club={club} />
        )}
        {tab === 'jugadores' && effectiveClubId && club?.organizacion_id && (
          <JugadoresTab jugadores={jugadores} jugadorCategorias={jugadorCategorias} clubId={effectiveClubId} organizacionId={club.organizacion_id} realClubId={effectiveClubId} orgSlug={orgSlug} loadData={loadData} showSuccess={showSuccess} showError={showError} />
        )}
        {tab === 'entrenadores' && effectiveClubId && club?.organizacion_id && (
          <EntrenadoresTab entrenadores={entrenadores} clubId={effectiveClubId} organizacionId={club.organizacion_id} loadData={loadData} />
        )}
        {tab === 'categorias' && effectiveClubId && club?.organizacion_id && (
          <CategoriasTab categorias={categorias} jugadores={jugadores} jugadorCategorias={jugadorCategorias} clubId={effectiveClubId} organizacionId={club.organizacion_id} loadData={loadData} showSuccess={showSuccess} showError={showError} />
        )}
        {tab === 'partidos' && (
          <PartidosTab partidos={partidos} orgSlug={orgSlug} showSuccess={showSuccess} />
        )}
        {tab === 'sanciones' && effectiveClubId && (
          <SancionesTab clubId={effectiveClubId} showSuccess={showSuccess} showError={showError} />
        )}
        {tab === 'estadisticas' && effectiveClubId && (
          <EstadisticasTab clubId={effectiveClubId} />
        )}
        {tab === 'configuracion' && club && user && (
          <ConfiguracionTab club={club} user={user} loadData={loadData} />
        )}
      </div>
    </div>
  );
}
