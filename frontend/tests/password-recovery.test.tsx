import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Login from '../src/pages/Login';
import RequestPasswordReset from '../src/pages/RequestPasswordReset';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}));

vi.mock('../src/context/CompanyContext', () => ({
  useCompany: () => ({ login: mocks.login, authError: null }),
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: { auth: { resetPasswordForEmail: mocks.resetPasswordForEmail } },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
});

describe('solicitação de recuperação de senha', () => {
  it('mostra o link de recuperação na tela de login', () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Esqueci minha senha' })).toHaveAttribute(
      'href',
      '/recuperar-senha',
    );
  });

  it('envia o e-mail com callback da origem atual e não revela se a conta existe', async () => {
    render(<MemoryRouter><RequestPasswordReset /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText('E-mail'), 'dilneysantos.developer@gmail.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link de recuperação' }));

    await waitFor(() => expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith(
      'dilneysantos.developer@gmail.com',
      { redirectTo: `${window.location.origin}/redefinir-senha` },
    ));
    expect(await screen.findByText(/Se o e-mail estiver cadastrado/)).toBeInTheDocument();
    expect(screen.queryByText('dilneysantos.developer@gmail.com')).not.toBeInTheDocument();
  });

  it('mostra erro de solicitação e permite tentar novamente', async () => {
    mocks.resetPasswordForEmail.mockResolvedValueOnce({ error: new Error('Auth indisponível') });
    render(<MemoryRouter><RequestPasswordReset /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText('E-mail'), 'admin@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link de recuperação' }));
    expect(await screen.findByText(/Não foi possível enviar/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar link de recuperação' })).toBeEnabled();
  });
});
