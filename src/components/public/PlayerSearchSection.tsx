import { useState, useEffect, useRef, useCallback } from 'react';
import {
  buscarJugadoresPublic,
  getEquiposPublic,
  getCategoriasPublic,
  getJugadoresPorEquipo,
  type JugadorSearchResult,
  type EquipoPublic,
  type CategoriaPublic,
} from '../../services/jugador-public.service';
import { PlayerStatsModal } from './PlayerStatsModal';

interface Props {
  orgId: string;
  orgLogoUrl?: string;
}

const FAV_KEY_PREFIX = 'buzzer_favs_';
const MAX_FAVS = 10;

interface Favorito {
  jugadorId: string;
  nombre: string;
  apellido: string;
  fotoUrl?: string | null;
}

function loadFavoritos(orgId: string): Favorito[] {
  try {
    const raw = localStorage.getItem(FAV_KEY_PREFIX + orgId);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveFavoritos(orgId: string, favs: Favorito[]) {
  localStorage.setItem(FAV_KEY_PREFIX + orgId, JSON.stringify(favs.slice(0, MAX_FAVS)));
}

interface SelectedPlayer {
  jugadorId: string;
  nombre: string;
  apellido: string;
  fotoUrl?: string | null;
  equipoNombre?: string;
}

export function PlayerSearchSection({ orgId, orgLogoUrl }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<JugadorSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<SelectedPlayer | null>(null);
  const [favoritos, setFavoritos] = useState<Favorito[]>(() => loadFavoritos(orgId));
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Equipo/Category filters
  const [equipos, setEquipos] = useState<EquipoPublic[]>([]);
  const [categorias, setCategorias] = useState<CategoriaPublic[]>([]);
  const [selectedEquipo, setSelectedEquipo] = useState<string>('');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');
  const [equipoPlayers, setEquipoPlayers] = useState<JugadorSearchResult[]>([]);
  const [loadingEquipoPlayers, setLoadingEquipoPlayers] = useState(false);
  const [loadingEquipos, setLoadingEquipos] = useState(true);

  // Load equipos and categories on mount
  useEffect(() => {
    setLoadingEquipos(true);
    Promise.all([
      getEquiposPublic(orgId).then(setEquipos),
      getCategoriasPublic(orgId).then(setCategorias),
    ]).finally(() => setLoadingEquipos(false));
  }, [orgId]);

  // Search by name
  const doSearch = useCallback(async (q: string) => {
    if (q.trim().length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const data = await buscarJugadoresPublic(orgId, q);
    setResults(data);
    setSearching(false);
  }, [orgId]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => doSearch(query), 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, doSearch]);

  // Load players when equipo/category filter changes
  useEffect(() => {
    if (!selectedEquipo) {
      setEquipoPlayers([]);
      return;
    }
    setLoadingEquipoPlayers(true);
    getJugadoresPorEquipo(orgId, selectedEquipo, selectedCategoriaId || undefined)
      .then(setEquipoPlayers)
      .finally(() => setLoadingEquipoPlayers(false));
  }, [orgId, selectedEquipo, selectedCategoriaId]);

  const toggleFavorito = (player: JugadorSearchResult | Favorito) => {
    const jugadorId = 'jugador_id' in player ? player.jugador_id : player.jugadorId;
    const nombre = 'jugador_nombre' in player ? player.jugador_nombre : player.nombre;
    const apellido = 'jugador_apellido' in player ? player.jugador_apellido : player.apellido;
    const fotoUrl = 'jugador_id' in player ? player.foto_url : player.fotoUrl;

    setFavoritos(prev => {
      const exists = prev.some(f => f.jugadorId === jugadorId);
      const updated = exists
        ? prev.filter(f => f.jugadorId !== jugadorId)
        : [...prev, { jugadorId, nombre, apellido, fotoUrl }].slice(0, MAX_FAVS);
      saveFavoritos(orgId, updated);
      return updated;
    });
  };

  const isFav = (jugadorId: string) => favoritos.some(f => f.jugadorId === jugadorId);

  const openPlayer = (player: JugadorSearchResult) => {
    setSelectedPlayer({
      jugadorId: player.jugador_id,
      nombre: player.jugador_nombre,
      apellido: player.jugador_apellido,
      fotoUrl: player.foto_url,
      equipoNombre: player.equipo_nombre,
    });
  };

  const openFavorito = (fav: Favorito) => {
    setSelectedPlayer({
      jugadorId: fav.jugadorId,
      nombre: fav.nombre,
      apellido: fav.apellido,
      fotoUrl: fav.fotoUrl,
    });
  };

  return (
    <div className="space-y-4">
      {/* Favorites */}
      {favoritos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {favoritos.map(fav => (
            <button
              key={fav.jugadorId}
              onClick={() => openFavorito(fav)}
              className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-900 text-sm px-3 py-1.5 rounded-full transition-colors cursor-pointer"
            >
              {fav.fotoUrl ? (
                <img src={fav.fotoUrl} alt="" className="w-5 h-5 rounded-full object-cover flex-shrink-0" />
              ) : (
                <span className="text-amber-500 text-xs">&#9733;</span>
              )}
              <span>{fav.apellido} {fav.nombre}</span>
              <span
                onClick={e => { e.stopPropagation(); toggleFavorito(fav); }}
                className="text-gray-400 hover:text-red-500 ml-1 text-xs cursor-pointer"
              >
                &times;
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Search input */}
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Buscar jugador por nombre..."
          className="w-full bg-gray-50 text-gray-900 placeholder-gray-400 rounded-lg px-4 py-3 pl-10 text-sm border border-gray-300 focus:border-blue-500 focus:outline-none"
        />
        <svg className="absolute left-3 top-3.5 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        {searching && (
          <div className="absolute right-3 top-3.5 text-xs text-gray-400">Buscando...</div>
        )}
      </div>

      {/* Search results */}
      {query.trim().length >= 2 && !searching && results.length === 0 && (
        <div className="text-center text-gray-400 text-sm py-4">
          No se encontraron jugadores
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-2">
          {results.map(player => (
            <PlayerRow
              key={player.jugador_id}
              player={player}
              isFav={isFav(player.jugador_id)}
              onToggleFav={() => toggleFavorito(player)}
              onClick={() => openPlayer(player)}
            />
          ))}
        </div>
      )}

      {/* Divider */}
      <hr className="border-gray-200" />

      {/* Equipo/Category filters */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-700">Filtrar por Equipo</h3>
        {loadingEquipos ? (
          <div className="text-center text-gray-400 text-sm py-4">Cargando equipos...</div>
        ) : equipos.length === 0 ? (
          <div className="text-center text-gray-400 text-sm py-4">No hay equipos disponibles</div>
        ) : (
          <>
            <div className="flex gap-2 flex-col sm:flex-row">
              <select
                value={selectedEquipo}
                onChange={e => { setSelectedEquipo(e.target.value); setSelectedCategoriaId(''); }}
                className="flex-1 bg-gray-50 text-gray-900 rounded-lg px-3 py-2 text-sm border border-gray-300 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Seleccionar equipo...</option>
                {equipos.map(e => (
                  <option key={e.nombre} value={e.nombre}>{e.nombre}</option>
                ))}
              </select>
              {categorias.length > 0 && selectedEquipo && (
                <select
                  value={selectedCategoriaId}
                  onChange={e => setSelectedCategoriaId(e.target.value)}
                  className="flex-1 bg-gray-50 text-gray-900 rounded-lg px-3 py-2 text-sm border border-gray-300 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Todas las categorías</option>
                  {categorias.map(c => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              )}
            </div>

            {/* Equipo players list */}
            {loadingEquipoPlayers && (
              <div className="text-center text-gray-400 text-sm py-4">Cargando jugadores...</div>
            )}

            {selectedEquipo && !loadingEquipoPlayers && equipoPlayers.length === 0 && (
              <div className="text-center text-gray-400 text-sm py-4">
                No se encontraron jugadores para este equipo
              </div>
            )}

            {equipoPlayers.length > 0 && (
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {equipoPlayers.map(player => (
                  <PlayerRow
                    key={player.jugador_id}
                    player={player}
                    isFav={isFav(player.jugador_id)}
                    onToggleFav={() => toggleFavorito(player)}
                    onClick={() => openPlayer(player)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Stats Modal */}
      {selectedPlayer && (
        <PlayerStatsModal
          orgId={orgId}
          orgLogoUrl={orgLogoUrl}
          jugadorId={selectedPlayer.jugadorId}
          jugadorNombre={selectedPlayer.nombre}
          jugadorApellido={selectedPlayer.apellido}
          jugadorFotoUrl={selectedPlayer.fotoUrl}
          equipoNombre={selectedPlayer.equipoNombre}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
    </div>
  );
}

// ── Reusable player row ──

function PlayerRow({ player, isFav, onToggleFav, onClick }: {
  player: JugadorSearchResult;
  isFav: boolean;
  onToggleFav: () => void;
  onClick: () => void;
}) {
  const hasStats = (player.partidos_jugados || 0) > 0;

  return (
    <div
      onClick={onClick}
      className="flex items-center justify-between bg-gray-50 hover:bg-gray-100 rounded-lg p-3 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-3 flex-1 min-w-0">
        {player.foto_url ? (
          <img src={player.foto_url} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
        ) : (
          <div className="w-9 h-9 rounded-full bg-gray-200 flex items-center justify-center text-xs text-gray-500 flex-shrink-0">
            {player.jugador_apellido?.charAt(0)}{player.jugador_nombre?.charAt(0)}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-gray-900 font-medium text-sm">
            {player.jugador_apellido}, {player.jugador_nombre}
          </div>
          <div className="text-xs text-gray-500 mt-0.5 truncate">
            {player.equipo_nombre}
            {hasStats && (
              <span> &middot; {player.partidos_jugados} PJ &middot; {player.aces ?? 0} Aces</span>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 ml-2 flex-shrink-0">
        {hasStats && (
          <div className="text-right text-sm">
            <div className="text-gray-900 font-semibold">
              {((player.aces || 0) / (player.partidos_jugados || 1)).toFixed(1)} Aces/PJ
            </div>
          </div>
        )}
        <button
          onClick={e => { e.stopPropagation(); onToggleFav(); }}
          className={`text-lg cursor-pointer ${isFav ? 'text-amber-500' : 'text-gray-300 hover:text-amber-500'} transition-colors`}
        >
          {isFav ? '\u2605' : '\u2606'}
        </button>
      </div>
    </div>
  );
}
