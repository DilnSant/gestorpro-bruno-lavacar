import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StartupErrorBoundary } from '../src/components/StartupErrorBoundary';

function FailingApp(): never {
  throw new Error('VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY são obrigatórias.');
}

describe('falha de inicialização do aplicativo', () => {
  it('mostra uma mensagem operacional quando o aplicativo não consegue iniciar', () => {
    render(
      <StartupErrorBoundary>
        <FailingApp />
      </StartupErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível iniciar o Gestor Pro');
    expect(screen.getByRole('alert')).toHaveTextContent('VITE_SUPABASE_URL');
  });
});
