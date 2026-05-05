import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock supabase antes de importar el módulo
vi.mock('../supabase', () => ({
  supabase: {},
  callRpcDirect: vi.fn(),
}));

import {
  getOfflineQueue,
  addToOfflineQueue,
  removeFromOfflineQueue,
  clearOfflineQueue,
  isOnline,
  onConnectionChange,
} from '../offlineQueue';

describe('offlineQueue', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('getOfflineQueue', () => {
    it('retorna array vacío cuando no hay cola', () => {
      expect(getOfflineQueue()).toEqual([]);
    });

    it('retorna array vacío si localStorage tiene datos corruptos', () => {
      localStorage.setItem('buzzer_offline_queue', 'datos-invalidos');
      expect(getOfflineQueue()).toEqual([]);
    });

    it('retorna las acciones guardadas', () => {
      const acciones = [{ id: 'test_1', partidoId: 'p1', tipo: 'PUNTO_2' }];
      localStorage.setItem('buzzer_offline_queue', JSON.stringify(acciones));
      expect(getOfflineQueue()).toEqual(acciones);
    });
  });

  describe('addToOfflineQueue', () => {
    it('agrega una acción a la cola', () => {
      const accion = addToOfflineQueue('partido1', 'equipo1', 'jugador1', 'PUNTO_2', 1);

      expect(accion.partidoId).toBe('partido1');
      expect(accion.equipoId).toBe('equipo1');
      expect(accion.jugadorId).toBe('jugador1');
      expect(accion.tipo).toBe('PUNTO_2');
      expect(accion.cuarto).toBe(1);
      expect(accion.esDescuento).toBe(false);
      expect(accion.intentos).toBe(0);
      expect(accion.id).toMatch(/^offline_/);

      const queue = getOfflineQueue();
      expect(queue).toHaveLength(1);
    });

    it('agrega múltiples acciones preservando el orden', () => {
      addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
      addToOfflineQueue('p1', 'e1', 'j2', 'PUNTO_3', 1);
      addToOfflineQueue('p1', 'e2', null, 'FALTA_PERSONAL', 2);

      const queue = getOfflineQueue();
      expect(queue).toHaveLength(3);
      expect(queue[0].tipo).toBe('PUNTO_2');
      expect(queue[1].tipo).toBe('PUNTO_3');
      expect(queue[2].tipo).toBe('FALTA_PERSONAL');
    });

    it('soporta jugador null', () => {
      const accion = addToOfflineQueue('p1', 'e1', null, 'TIEMPO_MUERTO', 1);
      expect(accion.jugadorId).toBeNull();
    });

    it('soporta esDescuento', () => {
      const accion = addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1, true);
      expect(accion.esDescuento).toBe(true);
    });
  });

  describe('removeFromOfflineQueue', () => {
    it('remueve una acción específica', () => {
      const a1 = addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
      addToOfflineQueue('p1', 'e1', 'j2', 'PUNTO_3', 1);

      removeFromOfflineQueue(a1.id);

      const queue = getOfflineQueue();
      expect(queue).toHaveLength(1);
      expect(queue[0].tipo).toBe('PUNTO_3');
    });

    it('no falla al intentar remover ID inexistente', () => {
      addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
      removeFromOfflineQueue('id_inexistente');

      const queue = getOfflineQueue();
      expect(queue).toHaveLength(1);
    });
  });

  describe('clearOfflineQueue', () => {
    it('limpia toda la cola', () => {
      addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
      addToOfflineQueue('p1', 'e1', 'j2', 'PUNTO_3', 1);

      clearOfflineQueue();
      expect(getOfflineQueue()).toEqual([]);
    });
  });

  describe('isOnline', () => {
    it('retorna el estado de navigator.onLine', () => {
      // En jsdom, navigator.onLine es true por defecto
      expect(typeof isOnline()).toBe('boolean');
    });
  });

  describe('onConnectionChange', () => {
    it('registra y limpia event listeners', () => {
      const callback = vi.fn();
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');

      const cleanup = onConnectionChange(callback);
      expect(addSpy).toHaveBeenCalledWith('online', expect.any(Function));
      expect(addSpy).toHaveBeenCalledWith('offline', expect.any(Function));

      cleanup();
      expect(removeSpy).toHaveBeenCalledWith('online', expect.any(Function));
      expect(removeSpy).toHaveBeenCalledWith('offline', expect.any(Function));

      addSpy.mockRestore();
      removeSpy.mockRestore();
    });
  });
});
