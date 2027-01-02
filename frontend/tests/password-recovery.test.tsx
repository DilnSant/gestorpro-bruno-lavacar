import { render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Login from '../src/pages/Login';
import RequestPasswordReset from '../src/pages/RequestPasswordReset';
import ResetPassword from '../src/pages/ResetPassword';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  getSession: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  unsubscribe: vi.fn(),
  authStateCallback: vi.fn(),
}));

vi.mock('../src/context/CompanyContext', () => ({
  useCompany: () => ({ login: mocks.login, authError: null }),
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: mocks.resetPasswordForEmail,
      getSession: mocks.getSession,
      exchangeCodeForSession: mocks.exchangeCodeForSession,
      verifyOtp: mocks.verifyOtp,
      updateUser: mocks.updateUser,
      signOut: mocks.signOut,
      onAuthStateChange: vi.fn((callback) => {
        mocks.authStateCallback(callback);
        return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
      }),
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
  mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mocks.exchangeCodeForSession.mockImplementation(async () => ({
    data: (await mocks.getSession()).data,
    error: null,
  }));
  mocks.verifyOtp.mockImplementation(async () => ({ data: (await mocks.getSession()).data, error: null }));
  mocks.updateUser.mockResolvedValue({ error: null });
  mocks.signOut.mockResolvedValue({ error: null });
  window.history.replaceState({}, '', '/');
});

function LocationState() {
  const location = useLocation();
  return <output data-testid="login-state">{String(Boolean((location.state as { passwordReset?: boolean } | null)?.passwordReset))}</output>;
}

function renderResetRoute() {
  return render(
    <MemoryRouter initialEntries={['/redefinir-senha']}>
      <Routes>
        <Route path="/redefinir-senha" element={<ResetPassword />} />
        <Route path="/login" element={<><h1>Login</h1><LocationState /><Login /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('callback de recuperação de senha', () => {
  it('registra ambas as páginas como rotas públicas no App', () => {
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).toContain('<Route path="/recuperar-senha" element={<RequestPasswordReset />} />');
    expect(appSource).toContain('<Route path="/redefinir-senha" element={<ResetPassword />} />');
  });

  it('não mostra o formulário sem sessão e não altera senha em link expirado', async () => {
    renderResetRoute();
    expect(await screen.findByRole('alert')).toHaveTextContent(/link.*inválido ou expirado/i);
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('não envia senha fraca nem confirmação diferente', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'admin-1', email: 'admin-1@example.com' } } }, error: null });
    window.history.replaceState({}, '', '/redefinir-senha?code=valid-code');
    renderResetRoute();
    const password = await screen.findByLabelText('Nova senha');
    await userEvent.type(password, 'short');
    await userEvent.type(screen.getByLabelText('Confirmar nova senha'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/pelo menos 8 caracteres/i);
    expect(mocks.updateUser).not.toHaveBeenCalled();

    await userEvent.clear(password);
    await userEvent.type(password, 'SenhaForte123');
    await userEvent.clear(screen.getByLabelText('Confirmar nova senha'));
    await userEvent.type(screen.getByLabelText('Confirmar nova senha'), 'SenhaDiferente123');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/senhas não são iguais/i);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('atualiza senha, encerra sessão local, limpa tokens da URL e volta ao login', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'admin-1', email: 'admin-1@example.com' } } }, error: null });
    window.history.replaceState({}, '', '/redefinir-senha?code=secret#access_token=secret');
    renderResetRoute();
    await userEvent.type(await screen.findByLabelText('Nova senha'), 'SenhaForte123');
    await userEvent.type(screen.getByLabelText('Confirmar nova senha'), 'SenhaForte123');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'SenhaForte123' }));
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
    expect(screen.getByTestId('login-state')).toHaveTextContent('true');
    expect(screen.getByLabelText('E-mail')).toHaveValue('admin-1@example.com');
    expect(window.location.href).toBe(`${window.location.origin}/redefinir-senha`);
  });

  it('aceita a sessão emitida pelo evento PASSWORD_RECOVERY', async () => {
    const session = { user: { id: 'admin-1', email: 'admin@example.com' } };
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    window.history.replaceState({}, '', '/redefinir-senha#access_token=recovery-access-token');
    renderResetRoute();
    await waitFor(() => expect(mocks.authStateCallback).toHaveBeenCalled());
    const callback = mocks.authStateCallback.mock.calls[0]?.[0];
    callback?.('PASSWORD_RECOVERY', session);
    expect(await screen.findByLabelText('Nova senha')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('valida token_hash usando o tipo recovery', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'admin-1', email: 'admin-1@example.com' } } }, error: null });
    window.history.replaceState({}, '', '/redefinir-senha?token_hash=recovery-secret');
    renderResetRoute();
    expect(await screen.findByLabelText('Nova senha')).toBeInTheDocument();
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ token_hash: 'recovery-secret', type: 'recovery' });
    expect(window.location.href).toBe(`${window.location.origin}/redefinir-senha`);
  });

  it('rejeita token_hash expirado quando a validação falha', async () => {
    mocks.verifyOtp.mockResolvedValueOnce({ data: { session: null }, error: new Error('Token expired') });
    window.history.replaceState({}, '', '/redefinir-senha?token_hash=expired-token');
    renderResetRoute();
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível validar o link/i);
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
  });

  it('não aceita sessão existente sem callback de recuperação', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'admin-1', email: 'admin-1@example.com' } } }, error: null });
    window.history.replaceState({}, '', '/redefinir-senha');
    renderResetRoute();
    expect(await screen.findByRole('alert')).toHaveTextContent(/link.*inválido ou expirado/i);
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
  });
});

describe('solicitação de recuperação de senha', () => {
  it('mostra o link de recuperação na tela de login', () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Esqueci minha senha' })).toHaveAttribute(
      'href',
      '/recuperar-senha',
    );
    expect(screen.getByRole('link', { name: 'Esqueci minha senha' })).toHaveClass('text-white');
    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'password');
  });

  it('allows revealing and hiding the login password', async () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'password');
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
    expect(screen.getByRole('link', { name: 'Voltar para entrar' })).toHaveClass('text-white');
  });
});
