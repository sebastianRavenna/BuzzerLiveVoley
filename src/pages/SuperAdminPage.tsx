import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCurrentUser, logout, createAuthUser, onAuthChange, type Usuario as AuthUsuario } from '../services/auth.service';
import {
  getOrganizaciones,
  createOrganizacion,
  updateOrganizacion,
  deleteOrganizacion,
  getOrganizacionStats,
  getUsuariosOrganizacion,
  PLANES,
  type Organizacion,
  type OrgConfig
} from '../services/organizacion.service';
import { restDirect } from '../services/supabase';
import { useRefreshOnVisible } from '../contexts/VisibilityContext';
import { uploadOrgLogo } from '../services/storage.service';
import ImageUpload from '../components/common/ImageUpload';

type Tab = 'organizaciones' | 'stats';

interface OrgStats {
  torneos: number;
  clubes: number;
  jugadores: number;
  partidosEsteMes: number;
  partidosTotal: number;
  usuarios: number;
}

export default function SuperAdminPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUsuario | null>(getCurrentUser());
  const [tab, setTab] = useState<Tab>('organizaciones');
  const [organizaciones, setOrganizaciones] = useState<Organizacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  
  // Modal crear/editar organización
  const [showOrgModal, setShowOrgModal] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Organizacion | null>(null);
  const [orgForm, setOrgForm] = useState({
    nombre: '',
    slug: '',
    email: '',
    telefono: '',
    plan: 'basico',
    limite_torneos: 5,
    limite_clubes: 50,
    limite_jugadores: 500,
    logo_url: '',
    estadisticas_avanzadas_habilitadas: false,
    subdominio: '',
    dominio_propio: '',
    config: {} as Partial<OrgConfig>,
  });
  
  // Modal crear admin
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminOrgId, setAdminOrgId] = useState<string | null>(null);
  const [adminForm, setAdminForm] = useState({
    email: '',
    password: '',
    nombre: '',
    apellido: '',
    telefono: '',
  });
  
  // Stats de org seleccionada
  const [selectedOrgStats, setSelectedOrgStats] = useState<OrgStats | null>(null);
  const [selectedOrgUsers, setSelectedOrgUsers] = useState<any[]>([]);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [statsOrg, setStatsOrg] = useState<Organizacion | null>(null);

  // Suscribirse a cambios de auth
  useEffect(() => {
    const unsubscribe = onAuthChange((newUser) => {
      setUser(newUser);
    });
    return unsubscribe;
  }, []);

  // Función para cargar datos (memoizada para useRefreshOnVisible)
  const loadOrganizaciones = useCallback(async () => {
    setLoading(true);
    const orgs = await getOrganizaciones();
    setOrganizaciones(orgs);
    setLoading(false);
  }, []);

  // Cargar datos cuando usuario esté listo
  useEffect(() => {
    if (!user) {
      setLoading(true);
      return;
    }
    if (user.rol !== 'superadmin') {
      window.location.href = '/login';
      return;
    }
    if (!dataLoaded) {
      loadOrganizaciones();
      setDataLoaded(true);
    }
  }, [user, navigate, dataLoaded, loadOrganizaciones]);

  // Recargar datos cuando la app vuelve a ser visible (sin remontar componente)
  useRefreshOnVisible(loadOrganizaciones, [loadOrganizaciones]);

  const handleLogout = async () => {
    await logout();
    window.location.href = '/login';
  };

  const openCreateOrg = () => {
    setEditingOrg(null);
    setOrgForm({
      nombre: '',
      slug: '',
      email: '',
      telefono: '',
      plan: 'basico',
      limite_torneos: PLANES.basico.limite_torneos,
      limite_clubes: PLANES.basico.limite_clubes,
      limite_jugadores: 500,
      logo_url: '',
      estadisticas_avanzadas_habilitadas: false,
      subdominio: '',
      dominio_propio: '',
      config: {},
    });
    setShowOrgModal(true);
  };

  const openEditOrg = (org: Organizacion) => {
    setEditingOrg(org);
    setOrgForm({
      nombre: org.nombre,
      slug: org.slug,
      email: org.email || '',
      telefono: org.telefono || '',
      plan: org.plan,
      limite_torneos: org.limite_torneos,
      limite_clubes: org.limite_clubes,
      limite_jugadores: org.limite_jugadores,
      logo_url: org.logo_url || '',
      estadisticas_avanzadas_habilitadas: org.estadisticas_avanzadas_habilitadas || false,
      subdominio: org.subdominio || '',
      dominio_propio: org.dominio_propio || '',
      config: org.config || {},
    });
    setShowOrgModal(true);
  };

  const handleUploadOrgLogo = async (file: File) => {
    if (!editingOrg) return { url: null, error: 'Guarda la organización primero' };
    const result = await uploadOrgLogo(file, editingOrg.id);
    if (result.url) setOrgForm({ ...orgForm, logo_url: result.url });
    return result;
  };

  const handleSaveOrg = async () => {
    setError(null);

    const saveData = {
      ...orgForm,
      subdominio: orgForm.subdominio || undefined,
      dominio_propio: orgForm.dominio_propio || undefined,
      config: Object.keys(orgForm.config).length > 0 ? orgForm.config : undefined,
    };

    if (editingOrg) {
      const { error } = await updateOrganizacion(editingOrg.id, saveData);
      if (error) {
        setError(error);
        return;
      }
    } else {
      const { error } = await createOrganizacion(saveData);
      if (error) {
        setError(error);
        return;
      }
    }

    setShowOrgModal(false);
    loadOrganizaciones();
  };

  const handleDeleteOrg = async (org: Organizacion) => {
    if (!confirm(`¿Eliminar "${org.nombre}"? Esta acción no se puede deshacer.`)) return;
    
    const { error } = await deleteOrganizacion(org.id);
    if (error) {
      alert(error);
      return;
    }
    loadOrganizaciones();
  };

  const handleToggleActive = async (org: Organizacion) => {
    await updateOrganizacion(org.id, { activa: !org.activa });
    loadOrganizaciones();
  };

  const openCreateAdmin = (orgId: string) => {
    setAdminOrgId(orgId);
    setAdminForm({ email: '', password: '', nombre: '', apellido: '', telefono: '' });
    setShowAdminModal(true);
  };

  const handleCreateAdmin = async () => {
    if (!adminOrgId) return;
    setError(null);

    if (adminForm.password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres');
      return;
    }

    // Crear usuario en auth
    const { authId, error: authError } = await createAuthUser(adminForm.email, adminForm.password);
    if (authError || !authId) {
      setError(authError || 'Error al crear usuario');
      return;
    }
    
    // Crear registro en usuarios usando restDirect para evitar congelamiento
    const { error: insertError } = await restDirect('usuarios', {
      method: 'POST',
      body: {
        auth_id: authId,
        email: adminForm.email,
        nombre: adminForm.nombre,
        apellido: adminForm.apellido || null,
        telefono: adminForm.telefono || null,
        rol: 'admin',
        organizacion_id: adminOrgId,
        activo: true,
      },
    });

    if (insertError) {
      setError(insertError.message);
      return;
    }
    
    setShowAdminModal(false);
    alert('Admin creado exitosamente. Se envió email de confirmación.');
  };

  const openStats = async (org: Organizacion) => {
    setStatsOrg(org);
    const stats = await getOrganizacionStats(org.id);
    setSelectedOrgStats(stats);
    const users = await getUsuariosOrganizacion(org.id);
    setSelectedOrgUsers(users);
    setShowStatsModal(true);
  };

  const handlePlanChange = (plan: string) => {
    const planData = PLANES[plan as keyof typeof PLANES];
    setOrgForm({
      ...orgForm,
      plan,
      limite_torneos: planData.limite_torneos,
      limite_clubes: planData.limite_clubes,
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center">
        <div className="text-theme text-xl">Cargando...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-fondo)]">
      {/* Header */}
      <header className="bg-[var(--color-header)] border-b border-gray-700">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4 flex justify-between items-center">
          <div>
            <h1 className="text-lg sm:text-2xl font-bold text-theme">🏀 BuzzerLive</h1>
            <p className="text-xs sm:text-sm text-gray-400">SuperAdmin Panel</p>
          </div>

          {/* Desktop buttons */}
          <div className="hidden sm:flex items-center gap-4">
            <span className="text-gray-300 text-sm">{user?.email}</span>
            <button onClick={() => navigate('/')} className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm cursor-pointer">
              🏠 Inicio
            </button>
            <button onClick={handleLogout} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm cursor-pointer">
              Cerrar Sesión
            </button>
          </div>

          {/* Mobile hamburger button */}
          <button
            className="sm:hidden p-2 text-white"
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
          <div className="sm:hidden border-t border-gray-700 px-3 py-3">
            <div className="text-gray-400 text-xs mb-3 truncate">{user?.email}</div>

            {/* Mobile tabs */}
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                onClick={() => { setTab('organizaciones'); setMobileMenuOpen(false); }}
                className={`px-3 py-2 rounded-lg text-sm font-medium ${tab === 'organizaciones' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300'}`}
              >
                📋 Organizaciones
              </button>
              <button
                onClick={() => { setTab('stats'); setMobileMenuOpen(false); }}
                className={`px-3 py-2 rounded-lg text-sm font-medium ${tab === 'stats' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300'}`}
              >
                📊 Estadísticas
              </button>
            </div>

            {/* Mobile action buttons */}
            <div className="flex gap-2">
              <button
                onClick={() => { navigate('/'); }}
                className="flex-1 px-3 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm"
              >
                🏠 Inicio
              </button>
              <button
                onClick={() => { handleLogout(); setMobileMenuOpen(false); }}
                className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm"
              >
                Salir
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Current section indicator for mobile */}
      <div className="sm:hidden bg-gray-800/50 px-3 py-2 text-center text-gray-400 text-sm border-b border-gray-700">
        {tab === 'organizaciones' ? '📋 Organizaciones' : '📊 Estadísticas Globales'}
      </div>

      {/* Tabs - desktop only */}
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4">
        <div className="hidden sm:flex gap-2 mb-6">
          <button onClick={() => setTab('organizaciones')} className={`px-4 py-2 rounded-lg font-medium ${tab === 'organizaciones' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
            Organizaciones ({organizaciones.length})
          </button>
          <button onClick={() => setTab('stats')} className={`px-4 py-2 rounded-lg font-medium ${tab === 'stats' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
            Estadísticas Globales
          </button>
        </div>

        {tab === 'organizaciones' && (
          <>
            {/* Botón crear */}
            <div className="mb-3 sm:mb-4">
              <button onClick={openCreateOrg} className="w-full sm:w-auto px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium text-sm sm:text-base">
                + Nueva Organización
              </button>
            </div>

            {/* Lista de organizaciones */}
            <div className="grid gap-3 sm:gap-4">
              {organizaciones.map((org) => (
                <div key={org.id} className={`bg-[var(--color-header)] rounded-xl p-3 sm:p-4 border ${org.activa ? 'border-gray-700' : 'border-red-800 opacity-60'}`}>
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <h3 className="text-base sm:text-xl font-bold text-theme truncate">{org.nombre}</h3>
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          org.plan === 'premium' ? 'bg-yellow-600 text-white' :
                          org.plan === 'profesional' ? 'bg-blue-600 text-white' :
                          org.plan === 'ilimitado' ? 'bg-purple-600 text-white' :
                          'bg-gray-600 text-gray-300'
                        }`}>
                          {PLANES[org.plan as keyof typeof PLANES]?.nombre || org.plan}
                        </span>
                        {!org.activa && <span className="px-2 py-0.5 bg-red-600 text-white rounded text-xs">INACTIVA</span>}
                        {org.estadisticas_avanzadas_habilitadas && <span className="px-2 py-0.5 bg-green-600 text-white rounded text-xs">📊 Stats+</span>}
                      </div>
                      <p className="text-gray-400 text-xs sm:text-sm mb-2">/{org.slug}</p>
                      <div className="flex flex-wrap gap-3 sm:gap-6 text-xs sm:text-sm">
                        <span className="text-gray-400">Torneos activos: <span className="text-white">máx {org.limite_torneos}</span></span>
                        <span className="text-gray-400">Equipos (pool): <span className="text-white">máx {org.limite_clubes}</span></span>
                      </div>
                    </div>
                    {/* Desktop buttons */}
                    <div className="hidden sm:flex gap-2 flex-wrap">
                      <button onClick={() => navigate(`/${org.slug}`)} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-sm cursor-pointer">🚀 Ingresar</button>
                      <button onClick={() => openStats(org)} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm">📊 Datos</button>
                      <button onClick={() => openCreateAdmin(org.id)} className="px-3 py-1.5 bg-[var(--color-primario)] hover:brightness-90 text-white rounded text-sm">+ Admin</button>
                      <button onClick={() => openEditOrg(org)} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm">✏️ Editar</button>
                      <button onClick={() => handleToggleActive(org)} className={`px-3 py-1.5 rounded text-sm ${org.activa ? 'bg-yellow-600 hover:bg-yellow-700' : 'bg-green-600 hover:bg-green-700'} text-white`}>
                        {org.activa ? '⏸ Desactivar' : '▶ Activar'}
                      </button>
                      <button onClick={() => handleDeleteOrg(org)} className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-sm">🗑️</button>
                    </div>
                    {/* Mobile buttons */}
                    <div className="sm:hidden grid grid-cols-6 gap-1">
                      <button onClick={() => navigate(`/${org.slug}`)} className="p-2 bg-green-600 hover:bg-green-700 text-white rounded text-xs">🚀</button>
                      <button onClick={() => openStats(org)} className="p-2 bg-gray-700 hover:bg-gray-600 text-white rounded text-xs">📊</button>
                      <button onClick={() => openCreateAdmin(org.id)} className="p-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded text-xs">+👤</button>
                      <button onClick={() => openEditOrg(org)} className="p-2 bg-gray-700 hover:bg-gray-600 text-white rounded text-xs">✏️</button>
                      <button onClick={() => handleToggleActive(org)} className={`p-2 rounded text-xs ${org.activa ? 'bg-yellow-600 hover:bg-yellow-700' : 'bg-green-600 hover:bg-green-700'} text-white`}>
                        {org.activa ? '⏸' : '▶'}
                      </button>
                      <button onClick={() => handleDeleteOrg(org)} className="p-2 bg-red-600 hover:bg-red-700 text-white rounded text-xs">🗑️</button>
                    </div>
                  </div>
                </div>
              ))}

              {organizaciones.length === 0 && (
                <div className="text-center py-8 sm:py-12 text-gray-500 text-sm sm:text-base">
                  No hay organizaciones. Creá la primera.
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'stats' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-[var(--color-header)] rounded-xl p-4 sm:p-6 text-center">
              <div className="text-2xl sm:text-4xl font-bold text-theme mb-1 sm:mb-2">{organizaciones.length}</div>
              <div className="text-gray-400 text-xs sm:text-base">Organizaciones</div>
            </div>
            <div className="bg-[var(--color-header)] rounded-xl p-4 sm:p-6 text-center">
              <div className="text-2xl sm:text-4xl font-bold text-green-400 mb-1 sm:mb-2">{organizaciones.filter(o => o.activa).length}</div>
              <div className="text-gray-400 text-xs sm:text-base">Activas</div>
            </div>
            <div className="bg-[var(--color-header)] rounded-xl p-4 sm:p-6 text-center">
              <div className="text-2xl sm:text-4xl font-bold text-[var(--color-primario)] mb-1 sm:mb-2">{organizaciones.reduce((sum, o) => sum + o.clubes_count, 0)}</div>
              <div className="text-gray-400 text-xs sm:text-base">Clubes Total</div>
            </div>
            <div className="bg-[var(--color-header)] rounded-xl p-4 sm:p-6 text-center">
              <div className="text-2xl sm:text-4xl font-bold text-yellow-400 mb-1 sm:mb-2">{organizaciones.reduce((sum, o) => sum + o.jugadores_count, 0)}</div>
              <div className="text-gray-400 text-xs sm:text-base">Jugadores Total</div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Crear/Editar Organización */}
      {showOrgModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-theme mb-4">{editingOrg ? 'Editar Organización' : 'Nueva Organización'}</h2>
            
            <div className="space-y-4">
              {/* Logo de la organización */}
              {editingOrg && (
                <div className="flex justify-center">
                  <ImageUpload currentUrl={orgForm.logo_url} onUpload={handleUploadOrgLogo} placeholder="🏀" label="Escudo/Logo" size="lg" />
                </div>
              )}

              <div>
                <label className="block text-gray-300 text-sm mb-1">Nombre *</label>
                <input type="text" value={orgForm.nombre} onChange={(e) => setOrgForm({...orgForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Asociación de Básquet..." />
              </div>

              <div>
                <label className="block text-gray-300 text-sm mb-1">Slug (URL) *</label>
                <div className="flex items-center">
                  <span className="text-gray-500 mr-1">buzzerlive.app/</span>
                  <input type="text" value={orgForm.slug} onChange={(e) => setOrgForm({...orgForm, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')})} className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="mi-asociacion" />
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Email</label>
                  <input type="email" value={orgForm.email} onChange={(e) => setOrgForm({...orgForm, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Teléfono</label>
                  <input type="text" value={orgForm.telefono} onChange={(e) => setOrgForm({...orgForm, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>
              </div>
              
              <div>
                <label className="block text-gray-300 text-sm mb-1">Plan</label>
                <select value={orgForm.plan} onChange={(e) => handlePlanChange(e.target.value)} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white">
                  {Object.entries(PLANES).map(([key, plan]) => (
                    <option key={key} value={key}>{plan.nombre}</option>
                  ))}
                </select>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Torneos activos (máx)</label>
                  <input type="number" value={orgForm.limite_torneos} onChange={(e) => setOrgForm({...orgForm, limite_torneos: parseInt(e.target.value)})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                  <p className="text-gray-500 text-xs mt-1">Torneos simultáneos en curso</p>
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Equipos pool (máx)</label>
                  <input type="number" value={orgForm.limite_clubes} onChange={(e) => setOrgForm({...orgForm, limite_clubes: parseInt(e.target.value)})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                  <p className="text-gray-500 text-xs mt-1">Total inscripciones en torneos activos</p>
                </div>
              </div>

              {/* Estadísticas Avanzadas */}
              <div className="flex items-center gap-3 p-3 bg-gray-700/50 rounded-lg">
                <input
                  type="checkbox"
                  id="estadisticasAvanzadas"
                  checked={orgForm.estadisticas_avanzadas_habilitadas}
                  onChange={(e) => setOrgForm({...orgForm, estadisticas_avanzadas_habilitadas: e.target.checked})}
                  className="w-5 h-5 rounded"
                />
                <label htmlFor="estadisticasAvanzadas" className="flex-1">
                  <div className="text-white font-medium">Planilla Avanzada (Vóley)</div>
                  <div className="text-gray-400 text-sm">Habilita registro de aces, ataques, bloqueos, recepciones y errores por jugador en cada partido</div>
                </label>
              </div>

              {/* Personalización Visual */}
              <div className="border-t border-gray-700 pt-4 mt-4">
                <h4 className="font-bold text-theme mb-4">Personalización Visual</h4>

                {/* Subdominio */}
                <div className="mb-4">
                  <label className="block text-gray-300 text-sm mb-1">Subdominio</label>
                  <div className="flex items-center">
                    <input
                      type="text"
                      placeholder="abf"
                      value={orgForm.subdominio}
                      onChange={e => setOrgForm({...orgForm, subdominio: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')})}
                      className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded-l text-white"
                    />
                    <span className="p-2 bg-gray-600 border border-gray-600 rounded-r text-gray-400 text-sm">
                      .buzzerlive.vercel.app
                    </span>
                  </div>
                  <p className="text-gray-500 text-xs mt-1">Solo letras minúsculas, números y guiones</p>
                </div>

                {/* Dominio propio */}
                <div className="mb-4">
                  <label className="block text-gray-300 text-sm mb-1">Dominio Propio</label>
                  <input
                    type="text"
                    placeholder="tbabasquet.com.ar"
                    value={orgForm.dominio_propio}
                    onChange={e => setOrgForm({...orgForm, dominio_propio: e.target.value.toLowerCase().trim()})}
                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                  />
                  <p className="text-gray-500 text-xs mt-1">Dominio externo propio (sin https://). Ej: tbabasquet.com.ar</p>
                </div>

                {/* Colores */}
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Color Primario</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={orgForm.config?.color_primario || '#3b82f6'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_primario: e.target.value}})}
                        className="w-12 h-10 rounded cursor-pointer border-0"
                      />
                      <input
                        type="text"
                        value={orgForm.config?.color_primario || '#3b82f6'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_primario: e.target.value}})}
                        className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Color Secundario</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={orgForm.config?.color_secundario || '#f97316'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_secundario: e.target.value}})}
                        className="w-12 h-10 rounded cursor-pointer border-0"
                      />
                      <input
                        type="text"
                        value={orgForm.config?.color_secundario || '#f97316'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_secundario: e.target.value}})}
                        className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Color Fondo</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={orgForm.config?.color_fondo || '#111827'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_fondo: e.target.value}})}
                        className="w-12 h-10 rounded cursor-pointer border-0"
                      />
                      <input
                        type="text"
                        value={orgForm.config?.color_fondo || '#111827'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_fondo: e.target.value}})}
                        className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Color Header</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={orgForm.config?.color_header || '#1f2937'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_header: e.target.value}})}
                        className="w-12 h-10 rounded cursor-pointer border-0"
                      />
                      <input
                        type="text"
                        value={orgForm.config?.color_header || '#1f2937'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_header: e.target.value}})}
                        className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-1">Color Texto</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={orgForm.config?.color_texto || '#ffffff'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_texto: e.target.value}})}
                        className="w-12 h-10 rounded cursor-pointer border-0"
                      />
                      <input
                        type="text"
                        value={orgForm.config?.color_texto || '#ffffff'}
                        onChange={e => setOrgForm({...orgForm, config: {...orgForm.config, color_texto: e.target.value}})}
                        className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Preview de colores */}
                <div className="p-4 rounded-lg mb-4" style={{ backgroundColor: orgForm.config?.color_fondo || '#111827' }}>
                  <div className="p-3 rounded mb-2" style={{ backgroundColor: orgForm.config?.color_header || '#1f2937' }}>
                    <span className="text-sm" style={{ color: orgForm.config?.color_texto || '#ffffff' }}>Preview Header</span>
                  </div>
                  <p className="text-sm mb-2" style={{ color: orgForm.config?.color_texto || '#ffffff' }}>Texto de ejemplo</p>
                  <button
                    type="button"
                    className="px-4 py-2 rounded mr-2"
                    style={{ backgroundColor: orgForm.config?.color_primario || '#3b82f6', color: orgForm.config?.color_texto || '#ffffff' }}
                  >
                    Primario
                  </button>
                  <button
                    type="button"
                    className="px-4 py-2 rounded"
                    style={{ backgroundColor: orgForm.config?.color_secundario || '#f97316', color: orgForm.config?.color_texto || '#ffffff' }}
                  >
                    Secundario
                  </button>
                </div>
              </div>
            </div>
            
            {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
            
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowOrgModal(false)} className="flex-1 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg">Cancelar</button>
              <button onClick={handleSaveOrg} className="flex-1 py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg font-medium">{editingOrg ? 'Guardar' : 'Crear'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear Admin */}
      {showAdminModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full">
            <h2 className="text-xl font-bold text-theme mb-4">Crear Admin</h2>
            
            <div className="space-y-4">
              <div>
                <label className="block text-gray-300 text-sm mb-1">Email *</label>
                <input type="email" value={adminForm.email} onChange={(e) => setAdminForm({...adminForm, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Contraseña *</label>
                <input type="password" value={adminForm.password} onChange={(e) => setAdminForm({...adminForm, password: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="Mínimo 6 caracteres" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Nombre *</label>
                  <input type="text" value={adminForm.nombre} onChange={(e) => setAdminForm({...adminForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Apellido</label>
                  <input type="text" value={adminForm.apellido} onChange={(e) => setAdminForm({...adminForm, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
                </div>
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Teléfono</label>
                <input type="text" value={adminForm.telefono} onChange={(e) => setAdminForm({...adminForm, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" />
              </div>
            </div>
            
            {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
            
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowAdminModal(false)} className="flex-1 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg">Cancelar</button>
              <button onClick={handleCreateAdmin} disabled={!adminForm.email || !adminForm.password || !adminForm.nombre} className="flex-1 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 text-white rounded-lg font-medium">Crear Admin</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Stats */}
      {showStatsModal && statsOrg && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-4 sm:p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-base sm:text-xl font-bold text-theme mb-3 sm:mb-4">{statsOrg.nombre} - Estadísticas</h2>

            {selectedOrgStats && (
              <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-4 sm:mb-6">
                <div className="bg-gray-700 rounded-lg p-2 sm:p-4 text-center">
                  <div className="text-lg sm:text-2xl font-bold text-white">{selectedOrgStats.torneos}</div>
                  <div className="text-gray-400 text-xs sm:text-sm">Torneos</div>
                </div>
                <div className="bg-gray-700 rounded-lg p-2 sm:p-4 text-center">
                  <div className="text-lg sm:text-2xl font-bold text-white">{selectedOrgStats.clubes}</div>
                  <div className="text-gray-400 text-xs sm:text-sm">Clubes</div>
                </div>
                <div className="bg-gray-700 rounded-lg p-2 sm:p-4 text-center">
                  <div className="text-lg sm:text-2xl font-bold text-white">{selectedOrgStats.jugadores}</div>
                  <div className="text-gray-400 text-xs sm:text-sm">Jugadores</div>
                </div>
                <div className="bg-gray-700 rounded-lg p-2 sm:p-4 text-center">
                  <div className="text-lg sm:text-2xl font-bold text-white">{selectedOrgStats.partidosEsteMes}</div>
                  <div className="text-gray-400 text-xs sm:text-sm">Part. este mes</div>
                </div>
                <div className="bg-gray-700 rounded-lg p-2 sm:p-4 text-center">
                  <div className="text-lg sm:text-2xl font-bold text-white">{selectedOrgStats.partidosTotal}</div>
                  <div className="text-gray-400 text-xs sm:text-sm">Part. total</div>
                </div>
                <div className="bg-gray-700 rounded-lg p-2 sm:p-4 text-center">
                  <div className="text-lg sm:text-2xl font-bold text-white">{selectedOrgStats.usuarios}</div>
                  <div className="text-gray-400 text-xs sm:text-sm">Usuarios</div>
                </div>
              </div>
            )}

            <h3 className="text-base sm:text-lg font-bold text-white mb-2 sm:mb-3">Usuarios</h3>
            <div className="space-y-2">
              {selectedOrgUsers.map((u) => (
                <div key={u.id} className="flex flex-col sm:flex-row sm:justify-between sm:items-center bg-gray-700 rounded-lg p-2 sm:p-3 gap-1 sm:gap-0">
                  <div className="min-w-0">
                    <span className="text-white font-medium text-sm sm:text-base">{u.nombre} {u.apellido}</span>
                    <span className="text-gray-400 ml-2 text-xs sm:text-sm block sm:inline truncate">{u.email}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded text-xs ${u.rol === 'admin' ? 'bg-[var(--color-primario)]' : 'bg-green-600'} text-white`}>
                      {u.rol}
                    </span>
                    {u.club && <span className="text-gray-400 text-xs">{u.club.nombre_corto}</span>}
                    {!u.activo && <span className="px-2 py-0.5 bg-red-600 text-white rounded text-xs">Inactivo</span>}
                  </div>
                </div>
              ))}
              {selectedOrgUsers.length === 0 && <div className="text-gray-500 text-center py-4">Sin usuarios</div>}
            </div>
            
            <button onClick={() => setShowStatsModal(false)} className="w-full mt-6 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}