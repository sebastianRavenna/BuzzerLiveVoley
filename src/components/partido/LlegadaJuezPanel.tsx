import { useState, useEffect, useRef } from 'react';
import type { Juez, LlegadaJuez, RolJuez } from '../../types';
import { getLlegadasPartido, registrarLlegada, eliminarLlegada } from '../../services/llegadas-jueces.service';
import { restDirect } from '../../services/supabase';
import { logger } from '../../utils/logger';

interface Props {
  partidoId: string;
  organizacionId: string;
  juecesAsignados: { juez1: Juez | null; juez2: Juez | null; juez3: Juez | null };
  juecesDisponibles: Juez[];
  relojIniciado: boolean;
  horaPartido?: string; // e.g. "20:30"
  onClose: () => void;
  onJuezAsignado?: (rol: RolJuez, juez: Juez) => void;
}

const ROL_LABELS: Record<RolJuez, string> = {
  principal: 'Juez Principal',
  auxiliar_1: 'Juez Auxiliar 1',
  auxiliar_2: 'Juez Auxiliar 2',
};

function formatHora(isoString: string): string {
  const d = new Date(isoString);
  return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
}

/** Compare hora_llegada vs hora_partido to determine if the judge was late */
function esLlegadaTarde(horaLlegada: string, horaPartido?: string): boolean {
  if (!horaPartido) return false; // No scheduled time → can't be late
  try {
    const llegada = new Date(horaLlegada);
    const [hh, mm] = horaPartido.split(':').map(Number);
    // Build a Date for the scheduled time on the same day as the arrival
    const programado = new Date(llegada);
    programado.setHours(hh, mm, 0, 0);
    return llegada.getTime() > programado.getTime();
  } catch {
    return false;
  }
}

export function LlegadaJuezPanel({
  partidoId,
  organizacionId,
  juecesAsignados,
  juecesDisponibles,
  relojIniciado,
  horaPartido,
  onClose,
  onJuezAsignado,
}: Props) {
  const [llegadas, setLlegadas] = useState<LlegadaJuez[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadLlegadas();
  }, [partidoId]);

  const loadLlegadas = async () => {
    try {
      const data = await getLlegadasPartido(partidoId);
      setLlegadas(data);
    } catch (err) {
      logger.error('Error loading llegadas:', err);
    } finally {
      setLoading(false);
    }
  };

  // Quick-register arrival for an assigned judge
  const handleMarcarLlegada = async (juez: Juez, rol: RolJuez) => {
    try {
      await registrarLlegada({
        organizacionId,
        partidoId,
        juezId: juez.id,
        rol,
        horaLlegada: new Date().toISOString(),
        partidoIniciado: relojIniciado,
      });
      await loadLlegadas();
    } catch (err) {
      logger.error('Error registering arrival:', err);
    }
  };

  const handleEliminar = async (llegada: LlegadaJuez) => {
    try {
      await eliminarLlegada(llegada.id);
      await loadLlegadas();
    } catch (err) {
      logger.error('Error deleting arrival:', err);
    }
  };

  const getLlegadaForJuez = (juezId: string) => llegadas.find(l => l.juez_id === juezId);

  // Build list of assigned judges with their roles
  const asignados: { juez: Juez; rol: RolJuez }[] = [];
  if (juecesAsignados.juez1) asignados.push({ juez: juecesAsignados.juez1, rol: 'principal' });
  if (juecesAsignados.juez2) asignados.push({ juez: juecesAsignados.juez2, rol: 'auxiliar_1' });
  if (juecesAsignados.juez3) asignados.push({ juez: juecesAsignados.juez3, rol: 'auxiliar_2' });

  // Determine which roles are occupied
  const rolesOcupados: RolJuez[] = asignados.map(a => a.rol);

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-[var(--color-header)] rounded-2xl p-5 max-w-md w-full max-h-[90vh] overflow-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-white">Llegada de Jueces</h2>
          {relojIniciado && (
            <span className="px-2 py-0.5 bg-green-600/30 text-green-400 text-xs rounded-full font-medium">
              Partido en curso
            </span>
          )}
        </div>

        {loading ? (
          <p className="text-gray-400 text-sm text-center py-4">Cargando...</p>
        ) : (
          <>
            {/* Assigned judges */}
            <div className="space-y-3 mb-4">
              {asignados.map(({ juez, rol }) => {
                const llegada = getLlegadaForJuez(juez.id);
                const tarde = llegada ? esLlegadaTarde(llegada.hora_llegada, horaPartido) : false;

                return (
                  <div key={juez.id} className="p-3 bg-gray-900/50 rounded-xl border border-gray-700">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs text-purple-400 font-medium">{ROL_LABELS[rol]}</span>
                        <p className="text-white text-sm font-medium">
                          {juez.apellido}, {juez.nombre}
                        </p>
                      </div>
                      {llegada ? (
                        <div className="flex items-center gap-2">
                          <span className="text-green-400 text-sm font-medium">
                            {formatHora(llegada.hora_llegada)}
                          </span>
                          {tarde && (
                            <span className="text-amber-400 text-[10px]" title="Llegó después de la hora del partido">tarde</span>
                          )}
                          <button
                            onClick={() => handleEliminar(llegada)}
                            className="text-gray-500 hover:text-red-400 text-xs transition-colors"
                            title="Eliminar registro"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleMarcarLlegada(juez, rol)}
                          className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white text-xs rounded-lg font-medium transition-colors cursor-pointer"
                        >
                          Marcar llegada
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {asignados.length === 0 && (
                <p className="text-gray-500 text-sm text-center py-2">No hay jueces asignados al partido</p>
              )}
            </div>

            {/* Button to add arrival for unassigned judge */}
            <button
              onClick={() => setShowAddModal(true)}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-xl font-medium transition-colors cursor-pointer mb-3"
            >
              + Agregar llegada de juez
            </button>
          </>
        )}

        <button
          onClick={onClose}
          className="w-full py-2 bg-gray-600 hover:bg-gray-500 text-white text-sm rounded-xl font-medium transition-colors cursor-pointer"
        >
          Cerrar
        </button>

        {/* Modal to add arrival for a non-assigned judge */}
        {showAddModal && (
          <AddLlegadaModal
            juecesDisponibles={juecesDisponibles}
            juecesYaRegistrados={llegadas.map(l => l.juez_id)}
            rolesOcupados={rolesOcupados}
            organizacionId={organizacionId}
            partidoId={partidoId}
            relojIniciado={relojIniciado}
            horaPartido={horaPartido}
            onSave={async (juez, rol) => {
              await loadLlegadas();
              setShowAddModal(false);
              // Assign judge to partido if a vacant slot was filled
              if (onJuezAsignado && juez) {
                onJuezAsignado(rol, juez);
              }
            }}
            onClose={() => setShowAddModal(false)}
          />
        )}
      </div>
    </div>
  );
}

// Sub-modal for adding a late arrival
function AddLlegadaModal({
  juecesDisponibles,
  juecesYaRegistrados,
  rolesOcupados,
  organizacionId,
  partidoId,
  relojIniciado,
  horaPartido,
  onSave,
  onClose,
}: {
  juecesDisponibles: Juez[];
  juecesYaRegistrados: string[];
  rolesOcupados: RolJuez[];
  organizacionId: string;
  partidoId: string;
  relojIniciado: boolean;
  horaPartido?: string;
  onSave: (juez: Juez | null, rol: RolJuez) => void;
  onClose: () => void;
}) {
  const [selectedJuezId, setSelectedJuezId] = useState<string | null>(null);

  // Available (vacant) roles only
  const allRoles: RolJuez[] = ['principal', 'auxiliar_1', 'auxiliar_2'];
  const rolesVacantes = allRoles.filter(r => !rolesOcupados.includes(r));
  const [selectedRol, setSelectedRol] = useState<RolJuez>(rolesVacantes[0] || 'principal');

  const [horaManual, setHoraManual] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setDropdownOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Filter: exclude judges already registered and allow searching
  const juecesFiltered = juecesDisponibles.filter(j => {
    if (juecesYaRegistrados.includes(j.id)) return false;
    if (!query) return true;
    const q = query.toLowerCase();
    return j.nombre.toLowerCase().includes(q) || j.apellido.toLowerCase().includes(q);
  });

  const selectedJuez = juecesDisponibles.find(j => j.id === selectedJuezId) || null;

  const handleSave = async () => {
    if (!selectedJuezId) return;
    setSaving(true);
    try {
      // Build ISO timestamp from manual time
      const [h, m] = horaManual.split(':').map(Number);
      const now = new Date();
      now.setHours(h, m, 0, 0);

      await registrarLlegada({
        organizacionId,
        partidoId,
        juezId: selectedJuezId,
        rol: selectedRol,
        horaLlegada: now.toISOString(),
        partidoIniciado: relojIniciado,
      });

      // Assign judge to the partido (update FK)
      if (rolesVacantes.includes(selectedRol)) {
        const fieldMap: Record<RolJuez, string> = {
          principal: 'juez_1_id',
          auxiliar_1: 'juez_2_id',
          auxiliar_2: 'juez_3_id',
        };
        const textFieldMap: Record<RolJuez, string> = {
          principal: 'arbitro_principal',
          auxiliar_1: 'arbitro_auxiliar',
          auxiliar_2: 'arbitro_auxiliar', // No dedicated text field for aux 2
        };
        const updates: Record<string, unknown> = {
          [fieldMap[selectedRol]]: selectedJuezId,
        };
        // Update text field for backwards compat (only principal & auxiliar_1 have text fields)
        if (selectedJuez && (selectedRol === 'principal' || selectedRol === 'auxiliar_1')) {
          updates[textFieldMap[selectedRol]] = `${selectedJuez.apellido}, ${selectedJuez.nombre}`;
        }
        await restDirect('partidos', {
          method: 'PATCH',
          filters: { id: partidoId },
          body: updates,
        });
      }

      onSave(rolesVacantes.includes(selectedRol) ? selectedJuez : null, selectedRol);
    } catch (err) {
      logger.error('Error registering arrival:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
      <div className="bg-gray-800 rounded-2xl p-5 max-w-sm w-full">
        <h3 className="text-white font-bold mb-4">Registrar llegada</h3>

        {/* Judge selector */}
        <div ref={ref} className="relative mb-4">
          <label className="block text-gray-300 text-sm mb-1">Juez</label>
          <input
            type="text"
            value={dropdownOpen ? query : (selectedJuez ? `${selectedJuez.apellido}, ${selectedJuez.nombre}` : '')}
            onChange={e => { setQuery(e.target.value); if (!dropdownOpen) setDropdownOpen(true); }}
            onFocus={() => { setDropdownOpen(true); setQuery(''); }}
            placeholder="Buscar juez..."
            className="w-full p-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white"
          />
          {dropdownOpen && (
            <div className="absolute z-50 w-full mt-1 bg-gray-900 border border-gray-600 rounded-lg shadow-xl max-h-40 overflow-auto">
              {juecesFiltered.length === 0 ? (
                <div className="px-3 py-2 text-gray-500 text-sm">Sin resultados</div>
              ) : (
                juecesFiltered.map(j => (
                  <button
                    key={j.id}
                    onClick={() => { setSelectedJuezId(j.id); setDropdownOpen(false); setQuery(''); }}
                    className={`w-full text-left px-3 py-2 hover:bg-gray-700 text-sm transition-colors ${selectedJuezId === j.id ? 'bg-blue-600/20 text-blue-300' : 'text-white'}`}
                  >
                    <span className="font-medium">{j.apellido}, {j.nombre}</span>
                    {j.matricula && <span className="text-gray-400 ml-2 text-xs">{j.matricula}</span>}
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Role selector - only vacant roles */}
        <div className="mb-4">
          <label className="block text-gray-300 text-sm mb-1">Rol</label>
          {rolesVacantes.length > 0 ? (
            <select
              value={selectedRol}
              onChange={e => setSelectedRol(e.target.value as RolJuez)}
              className="w-full p-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white"
            >
              {rolesVacantes.map(r => (
                <option key={r} value={r}>{ROL_LABELS[r]}</option>
              ))}
            </select>
          ) : (
            <p className="text-amber-400 text-xs p-2">Todos los roles ya tienen juez asignado</p>
          )}
        </div>

        {/* Time input */}
        <div className="mb-4">
          <label className="block text-gray-300 text-sm mb-1">Hora de llegada</label>
          <input
            type="time"
            value={horaManual}
            onChange={e => setHoraManual(e.target.value)}
            className="w-full p-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white"
          />
          {horaPartido && (
            <p className="text-gray-500 text-xs mt-1">Hora del partido: {horaPartido}</p>
          )}
        </div>

        <div className="flex gap-3 mt-1">
          <button
            onClick={onClose}
            className="flex-1 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm cursor-pointer"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={!selectedJuezId || saving || rolesVacantes.length === 0}
            className="flex-1 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg text-sm font-medium cursor-pointer"
          >
            {saving ? 'Guardando...' : 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  );
}
