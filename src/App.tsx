import { logger } from './utils/logger';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Layout } from './components/common/Layout';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { HomePage } from './pages/HomePage';
import { PosicionesPage } from './pages/PosicionesPage';
import { UpdatePrompt } from './components/common/UpdatePrompt';
import { GlobalOfflineSync } from './components/common/GlobalOfflineSync';
import { VisibilityProvider } from './contexts/VisibilityContext';
import { ToastProvider } from './components/common/Toast';
import { AssociationSelector, getSavedOrgSlug, isInstalledApp } from './components/common/AssociationSelector';
import { AppBanner } from './components/common/AppBanner';
import LoginPage from './pages/LoginPage';

// Lazy-loaded pages (code-split for smaller initial bundle)
const PartidoLivePage = lazy(() => import('./pages/PartidoLivePage').then(m => ({ default: m.PartidoLivePage })));
const MarcadorPublicoPage = lazy(() => import('./pages/MarcadorPublicoPage').then(m => ({ default: m.MarcadorPublicoPage })));
const PublicDashboardPage = lazy(() => import('./pages/PublicDashboardPage').then(m => ({ default: m.PublicDashboardPage })));
const SuperAdminPage = lazy(() => import('./pages/SuperAdminPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const ClubPage = lazy(() => import('./pages/ClubPage'));
const PrivacidadPage = lazy(() => import('./pages/PrivacidadPage'));
const TerminosPage = lazy(() => import('./pages/TerminosPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const InscripcionEquipoPage = lazy(() => import('./pages/InscripcionEquipoPage'));
import { initAuth, getCurrentUser, onAuthChange, type Usuario } from './services/auth.service';
import { detectarYAplicarTema } from './services/theme.service';

/** Redirige /:orgSlug al dashboard público en vez de /login */
function PublicRedirect() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <Navigate to={`/${orgSlug}/public`} replace />;
}

/** Redirige la raíz al dashboard de la org cuando se accede desde dominio propio */
function RootRedirect({ orgSlug }: { orgSlug: string | null }) {
  if (orgSlug) return <Navigate to={`/${orgSlug}/public`} replace />;
  return <Layout />;
}

function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<Usuario | null>(null);
  const [detectedOrgSlug, setDetectedOrgSlug] = useState<string | null>(null);
  // Mostrar selector de asociación si: es app nativa y no hay org guardada
  const [showAssociationSelector, setShowAssociationSelector] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      try {
        // En app nativa, verificar si hay una asociación guardada
        if (isInstalledApp()) {
          const savedSlug = getSavedOrgSlug();
          if (!savedSlug) {
            // Primera vez: mostrar selector
            if (isMounted) {
              setShowAssociationSelector(true);
              setLoading(false);
            }
            return;
          }
          // Org guardada: si estamos en raíz, redirigir a esa org
          if (window.location.pathname === '/' || window.location.pathname === '') {
            window.location.replace(`/${savedSlug}/public`);
            return;
          }
        }

        // Detectar organización y aplicar tema
        const { orgSlug } = await detectarYAplicarTema();

        await initAuth();
        const currentUser = getCurrentUser();
        if (isMounted) {
          setDetectedOrgSlug(orgSlug);
          setUser(currentUser);
          setLoading(false);
        }
      } catch (error) {
        logger.error("Error inicializando:", error);
        if (isMounted) setLoading(false);
      }
    };

    init();

    const unsubscribe = onAuthChange((u) => {
      if (isMounted) {
        setUser(u);
      }
    });

    return () => {
      isMounted = false;
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-white text-xl">Cargando...</div>
      </div>
    );
  }

  // Primera vez en app nativa: mostrar selector de asociación
  if (showAssociationSelector) {
    return (
      <AssociationSelector
        onSelected={(slug) => {
          setShowAssociationSelector(false);
          window.location.href = `/${slug}/public`;
        }}
      />
    );
  }

  return (
    <ErrorBoundary>
    <ToastProvider>
      <VisibilityProvider>
        <BrowserRouter>
        <Suspense fallback={<div className="min-h-screen bg-gray-900 flex items-center justify-center"><div className="text-white text-xl">Cargando...</div></div>}>
        <Routes>
          {/* Rutas públicas legales */}
          <Route path="/privacidad" element={<PrivacidadPage />} />
          <Route path="/terminos" element={<TerminosPage />} />

          {/* Rutas de autenticación */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Panel SuperAdmin */}
          <Route path="/superadmin" element={
            user?.rol === 'superadmin' ? <SuperAdminPage /> : <Navigate to="/login" />
          } />

          {/* Panel Admin por organización — sin auth redirige al dashboard público */}
          <Route path="/:orgSlug" element={
            user?.rol === 'admin' || user?.rol === 'superadmin' ? <AdminPage /> : <PublicRedirect />
          } />

          {/* Panel Club */}
          <Route path="/:orgSlug/mi-club" element={
            user?.rol === 'club' ? <ErrorBoundary><ClubPage /></ErrorBoundary> : <Navigate to="/login" />
          } />

          {/* Panel Club visto por Admin/SuperAdmin */}
          <Route path="/:orgSlug/club/:clubId" element={
            user?.rol === 'admin' || user?.rol === 'superadmin' ? <ErrorBoundary><ClubPage /></ErrorBoundary> : <Navigate to="/login" />
          } />

          {/* Inscripción pública de jugadores */}
          <Route path="/:orgSlug/inscripcion/:clubId" element={<InscripcionEquipoPage />} />

          {/* Rutas de partido dentro de organización */}
          <Route path="/:orgSlug/partido/:id/live" element={<ErrorBoundary><PartidoLivePage /></ErrorBoundary>} />
          <Route path="/:orgSlug/partido/:id" element={<ErrorBoundary><MarcadorPublicoPage /></ErrorBoundary>} />

          {/* Dashboard público por organización */}
          <Route path="/:orgSlug/public" element={<PublicDashboardPage />} />

          {/* Raíz: redirige a org si se detectó dominio propio, sino muestra HomePage legacy */}
          <Route path="/" element={<RootRedirect orgSlug={detectedOrgSlug} />}>
            <Route index element={<HomePage />} />
            <Route path="posiciones" element={<PosicionesPage />} />
          </Route>
          <Route path="/partido/:id/live" element={<ErrorBoundary><PartidoLivePage /></ErrorBoundary>} />
          <Route path="/partido/:id" element={<ErrorBoundary><MarcadorPublicoPage /></ErrorBoundary>} />
        </Routes>
        </Suspense>

        {/* Sincronización global de datos offline */}
        <GlobalOfflineSync />

        {/* Notificación de actualización */}
        <UpdatePrompt />

        {/* Banner "Descargar App" para usuarios en mobile web */}
        <AppBanner />
        </BrowserRouter>
      </VisibilityProvider>
    </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;