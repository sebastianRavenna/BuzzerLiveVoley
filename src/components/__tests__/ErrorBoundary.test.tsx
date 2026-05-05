import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorBoundary } from '../common/ErrorBoundary';

// Componente que explota a propósito
function BrokenComponent(): never {
  throw new Error('Test error');
}

function WorkingComponent() {
  return <div>Funciona correctamente</div>;
}

describe('ErrorBoundary', () => {
  // Suprimir el console.error de React que aparece cuando un componente explota
  const originalError = console.error;
  beforeEach(() => {
    console.error = vi.fn();
  });
  afterEach(() => {
    console.error = originalError;
  });

  it('renderiza hijos normalmente cuando no hay error', () => {
    render(
      <ErrorBoundary>
        <WorkingComponent />
      </ErrorBoundary>
    );

    expect(screen.getByText('Funciona correctamente')).toBeInTheDocument();
  });

  it('muestra UI de error cuando un hijo explota', () => {
    render(
      <ErrorBoundary>
        <BrokenComponent />
      </ErrorBoundary>
    );

    expect(screen.getByText('Algo salió mal')).toBeInTheDocument();
    expect(screen.getByText('Recargar')).toBeInTheDocument();
    expect(screen.getByText('Ir al inicio')).toBeInTheDocument();
  });

  it('el botón Recargar llama a window.location.reload', async () => {
    const user = userEvent.setup();
    const reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: reloadMock },
      writable: true,
    });

    render(
      <ErrorBoundary>
        <BrokenComponent />
      </ErrorBoundary>
    );

    await user.click(screen.getByText('Recargar'));
    expect(reloadMock).toHaveBeenCalled();
  });
});
