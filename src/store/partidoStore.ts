import { create } from 'zustand';
import type {
  Partido,
  Equipo,
  Accion,
  EquipoActivo,
  JugadorEnPartido,
  ConnectionStatus
} from '../types';

interface PartidoState {
  // Data
  partido: Partido | null;
  equipoLocal: Equipo | null;
  equipoVisitante: Equipo | null;
  jugadoresLocal: JugadorEnPartido[];
  jugadoresVisitante: JugadorEnPartido[];
  acciones: Accion[];

  // UI State
  equipoActivo: EquipoActivo;
  jugadorSeleccionado: JugadorEnPartido | null;
  connectionStatus: ConnectionStatus;
  isLoading: boolean;
  error: string | null;

  // Actions
  setPartido: (partido: Partido) => void;
  setEquipos: (local: Equipo, visitante: Equipo) => void;
  setJugadores: (local: JugadorEnPartido[], visitante: JugadorEnPartido[]) => void;
  setAcciones: (acciones: Accion[]) => void;
  addAccion: (accion: Accion) => void;

  setEquipoActivo: (equipo: EquipoActivo) => void;
  setJugadorSeleccionado: (jugador: JugadorEnPartido | null) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;

  // Computed helpers
  getJugadoresEquipoActivo: () => JugadorEnPartido[];
  getEquipoActivo: () => Equipo | null;

  // Reset
  reset: () => void;
}

const initialState = {
  partido: null,
  equipoLocal: null,
  equipoVisitante: null,
  jugadoresLocal: [],
  jugadoresVisitante: [],
  acciones: [],
  equipoActivo: 'local' as EquipoActivo,
  jugadorSeleccionado: null,
  connectionStatus: 'online' as ConnectionStatus,
  isLoading: false,
  error: null,
};

export const usePartidoStore = create<PartidoState>((set, get) => ({
  ...initialState,

  // Setters
  setPartido: (partido) => set({ partido }),

  setEquipos: (local, visitante) => set({
    equipoLocal: local,
    equipoVisitante: visitante
  }),

  setJugadores: (local, visitante) => set({
    jugadoresLocal: local,
    jugadoresVisitante: visitante
  }),

  setAcciones: (acciones) => set({ acciones }),

  addAccion: (accion) => set((state) => ({
    acciones: [...state.acciones, accion]
  })),

  setEquipoActivo: (equipo) => set({
    equipoActivo: equipo,
    jugadorSeleccionado: null // Reset selection when changing team
  }),

  setJugadorSeleccionado: (jugador) => set({ jugadorSeleccionado: jugador }),

  setConnectionStatus: (status) => set({ connectionStatus: status }),

  setLoading: (loading) => set({ isLoading: loading }),

  setError: (error) => set({ error }),

  // Computed helpers
  getJugadoresEquipoActivo: () => {
    const state = get();
    return state.equipoActivo === 'local'
      ? state.jugadoresLocal
      : state.jugadoresVisitante;
  },

  getEquipoActivo: () => {
    const state = get();
    return state.equipoActivo === 'local'
      ? state.equipoLocal
      : state.equipoVisitante;
  },

  reset: () => set(initialState),
}));
