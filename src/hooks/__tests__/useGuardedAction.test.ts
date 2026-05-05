import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGuardedAction } from '../useGuardedAction';

describe('useGuardedAction', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ejecuta la acción y retorna su resultado', async () => {
    const { result } = renderHook(() => useGuardedAction());

    let value: string | undefined;
    await act(async () => {
      value = await result.current(async () => 'ok');
    });

    expect(value).toBe('ok');
  });

  it('doble tap rápido (<100ms): solo ejecuta la primera acción', async () => {
    const { result } = renderHook(() => useGuardedAction());
    const action = vi.fn(async () => {
      await new Promise(r => setTimeout(r, 200));
      return 'done';
    });

    let firstResult: string | undefined;
    let secondResult: string | undefined;

    // Launch both calls in rapid succession (simulates double-tap)
    await act(async () => {
      const p1 = result.current(action);
      const p2 = result.current(action); // immediate second tap

      // The second call should resolve to undefined immediately
      secondResult = await p2;

      // Advance time so the first action completes
      vi.advanceTimersByTime(300);
      firstResult = await p1;
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(firstResult).toBe('done');
    expect(secondResult).toBeUndefined();
  });

  it('triple tap rápido: solo ejecuta 1 acción', async () => {
    const { result } = renderHook(() => useGuardedAction());
    const action = vi.fn(async () => {
      await new Promise(r => setTimeout(r, 100));
      return 'ok';
    });

    let r1: string | undefined;
    let r2: string | undefined;
    let r3: string | undefined;

    await act(async () => {
      const p1 = result.current(action);
      r2 = await result.current(action);
      r3 = await result.current(action);

      vi.advanceTimersByTime(200);
      r1 = await p1;
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(r1).toBe('ok');
    expect(r2).toBeUndefined();
    expect(r3).toBeUndefined();
  });

  it('libera el guard después de que la acción termina', async () => {
    const { result } = renderHook(() => useGuardedAction());
    const action1 = vi.fn(async () => 'first');
    const action2 = vi.fn(async () => 'second');

    let v1: string | undefined;
    let v2: string | undefined;

    // First action
    await act(async () => {
      v1 = await result.current(action1);
    });

    // Advance past the 300ms debounce window
    await act(async () => {
      vi.advanceTimersByTime(350);
    });

    // Second action (guard should be free)
    await act(async () => {
      v2 = await result.current(action2);
    });

    expect(action1).toHaveBeenCalledTimes(1);
    expect(action2).toHaveBeenCalledTimes(1);
    expect(v1).toBe('first');
    expect(v2).toBe('second');
  });

  it('libera el guard por timeout de seguridad (15s) si la acción cuelga', async () => {
    const { result } = renderHook(() => useGuardedAction());

    // Action that never resolves (simulates hung request)
    const hangingAction = vi.fn(() => new Promise<string>(() => {}));
    const followUpAction = vi.fn(async () => 'recovered');

    await act(async () => {
      // Start hanging action (don't await it)
      result.current(hangingAction);
    });

    // Before timeout: guard is active
    let blocked: string | undefined;
    await act(async () => {
      blocked = await result.current(followUpAction);
    });
    expect(blocked).toBeUndefined();
    expect(followUpAction).not.toHaveBeenCalled();

    // Advance past the 15s timeout
    await act(async () => {
      vi.advanceTimersByTime(15_001);
    });

    // After timeout: guard should be released
    let recovered: string | undefined;
    await act(async () => {
      recovered = await result.current(followUpAction);
    });

    expect(followUpAction).toHaveBeenCalledTimes(1);
    expect(recovered).toBe('recovered');
  });

  it('libera el guard si la acción lanza un error', async () => {
    const { result } = renderHook(() => useGuardedAction());

    const failingAction = vi.fn(async () => {
      throw new Error('network error');
    });
    const nextAction = vi.fn(async () => 'ok');

    // First action fails
    await act(async () => {
      try {
        await result.current(failingAction);
      } catch {
        // expected
      }
    });

    // Advance past the 300ms debounce window
    await act(async () => {
      vi.advanceTimersByTime(350);
    });

    // Guard should be free
    let value: string | undefined;
    await act(async () => {
      value = await result.current(nextAction);
    });

    expect(nextAction).toHaveBeenCalledTimes(1);
    expect(value).toBe('ok');
  });

  it('guard con RPC lento (>2s): botón permanece bloqueado durante ejecución', async () => {
    const { result } = renderHook(() => useGuardedAction());

    const slowAction = vi.fn(async () => {
      await new Promise(r => setTimeout(r, 3000));
      return 'slow-done';
    });
    const impatientTap = vi.fn(async () => 'impatient');

    await act(async () => {
      // Start slow action
      const p = result.current(slowAction);

      // Tap again at 1s and 2s — both should be blocked
      vi.advanceTimersByTime(1000);
      const r1 = await result.current(impatientTap);
      expect(r1).toBeUndefined();

      vi.advanceTimersByTime(1000);
      const r2 = await result.current(impatientTap);
      expect(r2).toBeUndefined();

      // Complete the slow action
      vi.advanceTimersByTime(1500);
      await p;
    });

    expect(slowAction).toHaveBeenCalledTimes(1);
    expect(impatientTap).not.toHaveBeenCalled();
  });
});
