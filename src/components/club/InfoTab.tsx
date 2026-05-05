import type { Club } from './types';

interface Props {
  club: Club;
}

export function InfoTab({ club }: Props) {
  return (
    <div className="bg-[var(--color-header)] rounded-xl p-4 sm:p-6">
      <h2 className="text-base sm:text-xl font-bold text-theme mb-4 sm:mb-6">Información del Club</h2>

      {club.escudo_url && (
        <div className="flex justify-center mb-6">
          <img src={club.escudo_url} alt="Escudo" className="w-24 h-24 sm:w-32 sm:h-32 rounded-full object-cover" />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
        <div><span className="text-gray-400 text-xs sm:text-sm">Nombre:</span><p className="text-white text-sm sm:text-lg">{club.nombre}</p></div>
        <div><span className="text-gray-400 text-xs sm:text-sm">Nombre Corto:</span><p className="text-white text-sm sm:text-lg">{club.nombre_corto}</p></div>
        <div><span className="text-gray-400 text-xs sm:text-sm">Color de Local:</span><p className="text-white text-sm">{club.color_primario || '-'}</p></div>
        <div><span className="text-gray-400 text-xs sm:text-sm">Color de Visitante:</span><p className="text-white text-sm">{club.color_secundario || '-'}</p></div>
        <div><span className="text-gray-400 text-xs sm:text-sm">Teléfono:</span><p className="text-white text-sm">{club.telefono || '-'}</p></div>
        <div><span className="text-gray-400 text-xs sm:text-sm">Email:</span><p className="text-white text-sm break-all">{club.email || '-'}</p></div>
        <div className="sm:col-span-2">
          <span className="text-gray-400 text-xs sm:text-sm">Dirección:</span>
          {club.direccion ? (
            <div className="flex items-center gap-2">
              <p className="text-white text-sm">{club.direccion}</p>
              {(club.maps_url || club.direccion) && (
                <a href={club.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(club.direccion)}`} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 bg-blue-600/20 text-blue-400 hover:text-blue-300 rounded text-xs flex-shrink-0">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  Ver mapa
                </a>
              )}
            </div>
          ) : (
            <p className="text-white text-sm">-</p>
          )}
        </div>
      </div>
    </div>
  );
}
