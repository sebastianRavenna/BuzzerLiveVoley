import { useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { usePartidoStore } from '../../store/partidoStore';
import { getCurrentUser, logout } from '../../services/auth.service';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';

export function Layout() {
  const location = useLocation();
  const connectionStatus = usePartidoStore((state) => state.connectionStatus);
  const user = getCurrentUser();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { canInstall, install } = useInstallPrompt();

  // Don't show header on live scoring page (fullscreen)
  const isLivePage = location.pathname.includes('/live');

  // Detectar si el color del header es oscuro para elegir logo y colores de texto
  const headerColor = getComputedStyle(document.documentElement).getPropertyValue('--color-header').trim() || '#1f2937';
  const isHeaderDark = (() => {
    const hex = headerColor.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
  })();
  const headerLogo = isHeaderDark ? '/logo_blanco.png' : '/logo_horizontal.png';
  const headerTextClass = isHeaderDark ? 'text-theme' : 'text-gray-900';
  const headerNavClass = isHeaderDark ? 'text-gray-200 hover:text-theme' : 'text-gray-600 hover:text-gray-900';
  const headerBorderClass = isHeaderDark ? 'border-gray-700' : 'border-gray-200';
  const footerTextClass = isHeaderDark ? 'text-gray-400' : 'text-gray-500';

  const handlePanelClick = () => {
    // Usar window.location.href para forzar refresh completo y evitar desconexiones
    if (user?.rol === 'superadmin') window.location.href = '/superadmin';
    else if (user?.rol === 'admin') window.location.href = `/${user.organizacion?.slug}`;
    else if (user?.rol === 'club') window.location.href = `/${user.organizacion?.slug}/mi-club`;
  };

  const handleLogout = async () => {
    await logout();
    window.location.href = '/';
  };

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      {/* Offline Banner — hidden on live scoring page to avoid distracting the user */}
      {!isLivePage && connectionStatus === 'offline' && (
        <div className="fixed top-0 left-0 right-0 bg-yellow-500 text-black text-center py-2 font-semibold z-50">
          ⚠️ Sin conexión - Los datos se sincronizarán cuando vuelvas a estar online
        </div>
      )}

      {!isLivePage && connectionStatus === 'syncing' && (
        <div className="fixed top-0 left-0 right-0 bg-blue-500 text-white text-center py-2 font-semibold z-50">
          🔄 Sincronizando...
        </div>
      )}

      {/* Header */}
      {!isLivePage && (
        <header className={`bg-[var(--color-header)] ${headerTextClass} shadow-lg`}>
          <div className="container mx-auto px-4">
            <div className="flex items-center justify-between h-16">
              {/* Logo - se adapta al color del header */}
              <a href="https://www.buzzerlive.com.ar" className="flex items-center gap-2">
                <img src={headerLogo} className='h-10' alt="Logo BuzzerLive" />
              </a>

              {/* Navigation */}
              <nav className="hidden md:flex items-center gap-4">
                {!user && (
                  <NavLink to="/login" navClass={headerNavClass}>Login</NavLink>
                )}
                {user && (
                  <>
                    <button
                      onClick={handlePanelClick}
                      className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${headerNavClass}`}
                    >
                      Mi Panel
                    </button>
                    <button
                      onClick={handleLogout}
                      className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${headerNavClass}`}
                    >
                      Salir
                    </button>
                  </>
                )}
              </nav>

              {/* Mobile menu button */}
              <button
                className="md:hidden p-2"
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
              <nav className={`md:hidden py-4 border-t ${headerBorderClass}`}>
                <div className="flex flex-col gap-2">
                  {!user && (
                    <MobileNavLink to="/login" navClass={headerNavClass} onClick={() => setMobileMenuOpen(false)}>
                      Login
                    </MobileNavLink>
                  )}
                  {user && (
                    <>
                      <button
                        onClick={() => {
                          handlePanelClick();
                          setMobileMenuOpen(false);
                        }}
                        className={`px-3 py-2 text-left text-sm font-medium transition-colors ${headerNavClass} rounded-md`}
                      >
                        Mi Panel
                      </button>
                      <button
                        onClick={() => {
                          handleLogout();
                          setMobileMenuOpen(false);
                        }}
                        className={`px-3 py-2 text-left text-sm font-medium transition-colors ${headerNavClass} rounded-md`}
                      >
                        Salir
                      </button>
                    </>
                  )}
                </div>
              </nav>
            )}
          </div>
        </header>
      )}

      {/* Main content */}
      <main className={`flex-1 ${!isLivePage ? 'container mx-auto px-4 py-6' : ''}`}>
        <Outlet />
      </main>

      {/* Footer */}
      {!isLivePage && (
        <footer className={`bg-[var(--color-header)] ${footerTextClass} py-4`}>
          <div className="container mx-auto px-4 text-center text-sm">
            <p>BuzzerLive © 2026 - By <a href="https://raven-net.com.ar" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-300">Raven-Net</a></p>
            {canInstall && (
              <button
                onClick={install}
                className={`hidden lg:inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 text-xs rounded-md border transition-colors ${
                  isHeaderDark
                    ? 'border-gray-600 hover:border-gray-400 hover:text-gray-200'
                    : 'border-gray-300 hover:border-gray-500 hover:text-gray-700'
                }`}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Descargar app de escritorio
              </button>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}

// Nav link component with active state - usa reloadDocument para refresh completo
function NavLink({ to, children, navClass }: { to: string; children: React.ReactNode; navClass?: string }) {
  const location = useLocation();
  const isActive = location.pathname === to;

  return (
    <Link
      to={to}
      reloadDocument
      className={`
        px-3 py-2 rounded-md text-sm font-medium transition-colors
        ${isActive
          ? 'bg-[var(--color-primario)] text-white'
          : navClass || 'text-gray-200 hover:text-white'
        }
      `}
    >
      {children}
    </Link>
  );
}

// Mobile nav link component - usa reloadDocument para refresh completo
function MobileNavLink({ to, children, onClick, navClass }: { to: string; children: React.ReactNode; onClick?: () => void; navClass?: string }) {
  const location = useLocation();
  const isActive = location.pathname === to;

  return (
    <Link
      to={to}
      reloadDocument
      onClick={onClick}
      className={`
        px-3 py-2 rounded-md text-sm font-medium transition-colors block
        ${isActive
          ? 'bg-[var(--color-primario)] text-white'
          : navClass || 'text-gray-200 hover:text-white'
        }
      `}
    >
      {children}
    </Link>
  );
}
