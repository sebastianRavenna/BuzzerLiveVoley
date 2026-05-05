import { describe, it, expect, beforeEach, vi } from 'vitest';

// vi.mock is hoisted — use vi.hoisted to define mocks safely
const { mockCallRpcDirect, mockRestDirect } = vi.hoisted(() => ({
  mockCallRpcDirect: vi.fn(),
  mockRestDirect: vi.fn(),
}));

vi.mock('../supabase', () => ({
  supabase: { from: vi.fn() },
  callRpcDirect: mockCallRpcDirect,
  restDirect: mockRestDirect,
}));

import {
  addToOfflineQueue,
  getOfflineQueue,
  clearOfflineQueue,
  syncOfflineQueue,
} from '../offlineQueue';

describe('syncOfflineQueue', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    // Set up a client ID for sync
    localStorage.setItem('buzzer_cliente_id', 'test-client-123');
  });

  it('retorna {0,0} si la cola está vacía', async () => {
    const result = await syncOfflineQueue();
    expect(result).toEqual({ success: 0, failed: 0, networkError: false });
  });

  it('sincroniza 3 acciones en orden correcto (PUNTO_2, PUNTO_3, FALTA_PERSONAL)', async () => {
    mockCallRpcDirect.mockResolvedValue({ data: {}, error: null });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
    addToOfflineQueue('p1', 'e1', 'j2', 'PUNTO_3', 1);
    addToOfflineQueue('p1', 'e2', 'j3', 'FALTA_PERSONAL', 2);

    expect(getOfflineQueue()).toHaveLength(3);

    const result = await syncOfflineQueue();

    expect(result.success).toBe(3);
    expect(result.failed).toBe(0);

    // Queue should be empty after successful sync
    expect(getOfflineQueue()).toHaveLength(0);

    // Verify RPC was called 3 times, in order
    expect(mockCallRpcDirect).toHaveBeenCalledTimes(3);

    // First call: PUNTO_2
    expect(mockCallRpcDirect.mock.calls[0][0]).toBe('registrar_accion');
    expect(mockCallRpcDirect.mock.calls[0][1]).toMatchObject({
      p_partido_id: 'p1',
      p_equipo_id: 'e1',
      p_jugador_id: 'j1',
      p_tipo: 'PUNTO_2',
      p_cuarto: 1,
    });

    // Second call: PUNTO_3
    expect(mockCallRpcDirect.mock.calls[1][1]).toMatchObject({
      p_tipo: 'PUNTO_3',
      p_jugador_id: 'j2',
    });

    // Third call: FALTA_PERSONAL
    expect(mockCallRpcDirect.mock.calls[2][1]).toMatchObject({
      p_tipo: 'FALTA_PERSONAL',
      p_equipo_id: 'e2',
      p_jugador_id: 'j3',
      p_cuarto: 2,
    });
  });

  it('cola queda vacía después de sync exitoso', async () => {
    mockCallRpcDirect.mockResolvedValue({ data: {}, error: null });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
    addToOfflineQueue('p1', 'e1', 'j2', 'PUNTO_3', 2);

    await syncOfflineQueue();

    expect(getOfflineQueue()).toEqual([]);
  });

  it('incrementa intentos en caso de fallo y mantiene acción en cola', async () => {
    mockCallRpcDirect.mockResolvedValueOnce({
      data: null,
      error: { message: 'Server error', code: '500' },
    });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);

    const result = await syncOfflineQueue();

    expect(result.success).toBe(0);
    expect(result.failed).toBe(1);

    // Action should still be in queue with incremented intentos
    const queue = getOfflineQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].intentos).toBe(1);
    expect(queue[0].tipo).toBe('PUNTO_2');
  });

  it('elimina acción después de 50 fallos de servidor (MAX_INTENTOS_SERVIDOR)', async () => {
    mockCallRpcDirect.mockResolvedValue({
      data: null,
      error: { message: 'Persistent error', code: '500' },
    });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);

    // Manually set intentos to 49 (next failure = 50th attempt)
    const queue = getOfflineQueue();
    queue[0].intentos = 49;
    localStorage.setItem('buzzer_offline_queue', JSON.stringify(queue));

    const result = await syncOfflineQueue();

    expect(result.success).toBe(0);
    expect(result.failed).toBe(1);

    // Action should be REMOVED from queue (max attempts reached)
    expect(getOfflineQueue()).toHaveLength(0);
  });

  it('sync parcial: bail-out al fallar para preservar orden', async () => {
    // First succeeds, second fails (server error) → bail-out, third NOT attempted
    mockCallRpcDirect
      .mockResolvedValueOnce({ data: {}, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'fail', code: '500' } });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
    addToOfflineQueue('p1', 'e1', 'j2', 'PUNTO_3', 1);
    addToOfflineQueue('p1', 'e1', 'j3', 'PUNTO_1', 2);

    const result = await syncOfflineQueue();

    // First succeeded, then bail-out on second (server error) — 2 remaining actions counted as failed
    expect(result.success).toBe(1);
    expect(result.failed).toBe(2);
    expect(result.networkError).toBe(false);

    // Action 2 and 3 should remain in queue (bail-out preserves ordering)
    const remaining = getOfflineQueue();
    expect(remaining).toHaveLength(2);
    expect(remaining[0].tipo).toBe('PUNTO_3');
    expect(remaining[0].intentos).toBe(1);
    // Action 3 was never attempted — intentos still 0
    expect(remaining[1].tipo).toBe('PUNTO_1');
    expect(remaining[1].intentos).toBe(0);
  });

  it('reporta progreso vía callback', async () => {
    mockCallRpcDirect.mockResolvedValue({ data: {}, error: null });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);
    addToOfflineQueue('p1', 'e1', 'j2', 'PUNTO_3', 1);

    const onProgress = vi.fn();
    await syncOfflineQueue(onProgress);

    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress).toHaveBeenNthCalledWith(1, 1, 2); // synced 1 of 2
    expect(onProgress).toHaveBeenNthCalledWith(2, 2, 2); // synced 2 of 2
  });

  it('incluye timestamp y cliente_id correcto en los parámetros RPC', async () => {
    mockCallRpcDirect.mockResolvedValue({ data: {}, error: null });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1);

    await syncOfflineQueue();

    const params = mockCallRpcDirect.mock.calls[0][1];
    expect(params.p_cliente_id).toBe('test-client-123');
    expect(params.p_timestamp_local).toBeDefined();
    // Should be a valid ISO timestamp
    expect(new Date(params.p_timestamp_local).toISOString()).toBe(params.p_timestamp_local);
  });

  it('acciones de descuento NO usan callRpcDirect (usan restDirect)', async () => {
    // For descuento actions, syncDescontarAccion uses restDirect() calls
    // First call: GET partido data, Second call: PATCH to update
    mockRestDirect
      .mockResolvedValueOnce({
        data: {
          id: 'p1',
          equipo_local_id: 'e1',
          equipo_visitante_id: 'e2',
          puntos_local: 10,
          puntos_visitante: 5,
          faltas_equipo_local: [2, 0, 0, 0, 0, 0],
        },
        error: null,
      })
      .mockResolvedValueOnce({ error: null });

    addToOfflineQueue('p1', 'e1', 'j1', 'PUNTO_2', 1, true); // esDescuento=true

    await syncOfflineQueue();

    // Key assertion: descuento path does NOT use callRpcDirect
    expect(mockCallRpcDirect).not.toHaveBeenCalled();
    // It uses restDirect() instead
    expect(mockRestDirect).toHaveBeenCalledTimes(2);
    expect(mockRestDirect.mock.calls[0][0]).toBe('partidos');
    expect(mockRestDirect.mock.calls[0][1]).toMatchObject({ method: 'GET' });
    expect(mockRestDirect.mock.calls[1][0]).toBe('partidos');
    expect(mockRestDirect.mock.calls[1][1]).toMatchObject({ method: 'PATCH' });
  });
});
