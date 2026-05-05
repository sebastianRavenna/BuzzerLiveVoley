import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Partido } from './types';

interface Props {
  partidos: Partido[];
  orgSlug: string | undefined;
  showSuccess?: (msg: string) => void;
}

const copiarPIN = (pin: string, showSuccess?: (msg: string) => void) => {
  navigator.clipboard.writeText(pin);
  showSuccess?.(`PIN ${pin} copiado`);
};

export function PartidosTab({ partidos, orgSlug, showSuccess }: Props) {
  const navigate = useNavigate();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showFinalizados, setShowFinalizados] = useState(false);
  const [filtroCategoria, setFiltroCategoria] = useState<string>('');

  // Extraer categorías únicas de los partidos
  const categoriasDisponibles = useMemo(() => {
    const cats = new Set<string>();
    for (const p of partidos) {
      if (p.torneo?.categoria) cats.add(p.torneo.categoria);
    }
    return [...cats].sort();
  }, [partidos]);

  const partidosFiltrados = partidos.filter(p => {
    const estadoOk = showFinalizados ? p.estado === 'FINALIZADO' : p.estado !== 'FINALIZADO';
    const categoriaOk = !filtroCategoria || p.torneo?.categoria === filtroCategoria;
    return estadoOk && categoriaOk;
  });

  return (
    <div className="space-y-2">
      {/* Filtros */}
      <div className="flex flex-wrap gap-2 mb-3">
        <button
          onClick={() => setShowFinalizados(false)}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${!showFinalizados ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
        >
          Pendientes
        </button>
        <button
          onClick={() => setShowFinalizados(true)}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${showFinalizados ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
        >
          Finalizados
        </button>
        {categoriasDisponibles.length > 1 && (
          <select
            value={filtroCategoria}
            onChange={e => setFiltroCategoria(e.target.value)}
            className="px-3 py-1.5 rounded-lg text-sm font-medium bg-gray-700 text-gray-300 border-none cursor-pointer"
          >
            <option value="">Todas las categorías</option>
            {categoriasDisponibles.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        )}
      </div>

      {partidosFiltrados.length === 0 && (
        <div className="text-center py-8 text-gray-400 text-sm">
          {showFinalizados ? 'No hay partidos finalizados' : 'No hay partidos pendientes'}
          {filtroCategoria && ' en esta categoría'}
        </div>
      )}

      {partidosFiltrados.map(p => (
        <div key={p.id} className="bg-[var(--color-header)] rounded-xl p-3 sm:p-4">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-0">
            <div>
              <span className="text-white font-medium text-sm sm:text-base">{p.equipo_local?.nombre_corto} vs {p.equipo_visitante?.nombre_corto}</span>
              {p.estado === 'FINALIZADO' && <span className="ml-2 text-green-400">{p.sets_local} - {p.sets_visitante}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className={`px-2 py-0.5 rounded text-xs ${p.estado === 'FINALIZADO' && p.resultado_en_revision ? 'bg-orange-500' : p.estado === 'FINALIZADO' ? 'bg-green-600' : p.estado === 'EN_CURSO' ? 'bg-red-600 animate-pulse' : 'bg-gray-600'} text-white`}>{p.estado === 'FINALIZADO' && p.resultado_en_revision ? '⚖️ En revisión' : p.estado}</span>
              <span className="text-gray-400 text-xs sm:text-sm">{new Date(p.fecha + 'T00:00:00').toLocaleDateString('es-AR')} {p.hora}</span>
              {p.lugar && (
                <a href={p.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.lugar)}`} target="_blank" rel="noopener noreferrer"
                  className="text-blue-400 hover:text-blue-300 text-xs inline-flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  Mapa
                </a>
              )}
              {p.clave_planilla && (p.estado === 'PROGRAMADO' || p.estado === 'EN_CURSO') && (
                <button
                  onClick={() => copiarPIN(p.clave_planilla!, showSuccess)}
                  className="px-2 py-0.5 bg-amber-600/20 border border-amber-500/50 text-amber-400 rounded text-xs font-mono hover:bg-amber-600/30 cursor-pointer"
                  title="Copiar PIN"
                >
                  🔑 {p.clave_planilla}
                </button>
              )}
              {p.estado !== 'FINALIZADO' && (
                <button onClick={() => navigate(`/${orgSlug}/partido/${p.id}/live`)} className="px-3 py-1.5 bg-[var(--color-primario)] hover:brightness-90 text-white rounded text-xs sm:text-sm cursor-pointer">
                  {p.estado === 'EN_CURSO' ? 'Continuar' : 'Planillar'}
                </button>
              )}
              {p.estado === 'FINALIZADO' && (
                <button onClick={() => navigate(`/${orgSlug}/partido/${p.id}/live`)} className="px-3 py-1.5 bg-[var(--color-primario)] hover:brightness-90 text-white rounded text-xs sm:text-sm cursor-pointer">
                  Ver
                </button>
              )}
              {p.estado === 'FINALIZADO' && (p.informe_arbitral || p.bajo_protesta) && (
                <button onClick={() => setExpandedId(expandedId === p.id ? null : p.id)} className="px-2 py-0.5 bg-yellow-600/20 border border-yellow-500/50 text-yellow-400 rounded text-xs hover:bg-yellow-600/30 cursor-pointer">
                  {expandedId === p.id ? 'Ocultar' : 'Informe'}
                </button>
              )}
            </div>
          </div>
          {/* Expanded info: informe arbitral & protesta */}
          {expandedId === p.id && (
            <div className="mt-3 pt-3 border-t border-gray-700 space-y-2">
              {p.informe_arbitral && (
                <div className="p-2 bg-yellow-900/20 border border-yellow-700/50 rounded">
                  <p className="text-yellow-400 text-xs font-medium mb-1">Informe Arbitral:</p>
                  <p className="text-gray-200 text-sm whitespace-pre-wrap">{p.informe_arbitral}</p>
                </div>
              )}
              {p.bajo_protesta && (
                <div className="p-2 bg-red-900/20 border border-red-700/50 rounded">
                  <p className="text-red-400 text-xs font-medium mb-1">Bajo Protesta:</p>
                  <p className="text-gray-200 text-sm whitespace-pre-wrap">{p.bajo_protesta}</p>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
