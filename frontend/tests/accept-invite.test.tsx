import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import AcceptInvite from '../src/pages/AcceptInvite';
import Login from '../src/pages/Login';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  login: vi.fn(),
}));

vi.mock('../src/lib/supabase', () => ({ supabase: { auth } }));
vi.mock('../src/context/CompanyContext', () => ({ useCompany: () => ({ login: auth.login, authError: null }) }));

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderInvite(entry: string) {
  window.history.replaceState({}, '', entry);
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/aceitar-convite" element={<AcceptInvite />} />
        <Route path="/dashboard" element={<p>Dashboard</p>} />
        <Route path="/login" element={<Login />} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );
}

describe('aceitação de convite', () => {
  beforeEach(() => {
    auth.getSession.mockReset();
    auth.verifyOtp.mockReset();
    auth.updateUser.mockReset();
    auth.signOut.mockReset().mockResolvedValue({ error: null });
    auth.login.mockReset();
  });

  it('does_not_consume_the_invite_until_the_user_clicks_accept', () => {
    renderInvite('/aceitar-convite?token_hash=one-time-token&type=invite');

    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Aceitar convite' })).toBeInTheDocument();
  });

  it('verifies_on_click_sets_the_initial_password_and_continues', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: 'staff-1', email: 'membro@example.com', user_metadata: { display_name: 'Ana Silva', company_name: 'Empresa Um', company_logo_url: 'https://storage.test/company-logo.png' } } }, error: null });
    auth.updateUser.mockResolvedValue({ data: { user: { id: 'staff-1' } }, error: null });
    renderInvite('/aceitar-convite?token_hash=one-time-token&type=invite');

    fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }));
    expect(await screen.findByLabelText('Nova senha')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome do convidado')).toHaveValue('Ana Silva');
    expect(screen.getByLabelText('E-mail do convidado')).toHaveValue('membro@example.com');
    expect(screen.getByRole('img', { name: 'Logo de Empresa Um' })).toHaveAttribute('src', 'https://storage.test/company-logo.png');
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar senha e ir para o login' }));

    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: 'senha-segura-123' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/login'));
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(screen.getByLabelText('E-mail')).toHaveValue('membro@example.com');
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('autocomplete', 'off');
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar no Sistema' }));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('membro@example.com', 'senha-segura-123'));
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'one-time-token', type: 'invite' });
  });

  it('uses_the_invited_user_email_from_a_restored_supabase_invite_session', async () => {
    auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'session-token', user: { id: 'staff-1', email: 'convidada@example.com' } } },
      error: null,
    });
    auth.updateUser.mockResolvedValue({ data: { user: { id: 'staff-1' } }, error: null });
    renderInvite('/aceitar-convite#access_token=session-token&type=invite');

    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar senha e ir para o login' }));

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/login'));
    expect(screen.getByLabelText('E-mail')).toHaveValue('convidada@example.com');
  });

  it('renders_the_password_creation_card_with_the_app_dark_surface', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: 'staff-1', email: 'membro@example.com', user_metadata: { display_name: 'Ana Silva' } } }, error: null });
    renderInvite('/aceitar-convite?token_hash=one-time-token&type=invite');
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }));

    const passwordField = await screen.findByLabelText('Nova senha');
    expect(passwordField.closest('section')).toHaveClass('bg-neutral-900');
  });

  it('allows revealing and hiding both invitation password fields', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: 'staff-1', email: 'membro@example.com' } }, error: null });
    renderInvite('/aceitar-convite?token_hash=one-time-token&type=invite');
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }));
    const password = await screen.findByLabelText('Nova senha');
    const confirmation = screen.getByLabelText('Confirme a senha');
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getAllByRole('button', { name: 'Mostrar senha' })[0]);
    expect(password).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getAllByRole('button', { name: 'Mostrar senha' })[0]);
    expect(confirmation).toHaveAttribute('type', 'text');
  });

  it('reports_when_password_was_saved_but_the_local_invite_session_could_not_close', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: 'staff-1', email: 'membro@example.com' } }, error: null });
    auth.updateUser.mockResolvedValue({ data: { user: { id: 'staff-1' } }, error: null });
    auth.signOut.mockResolvedValueOnce({ error: new Error('sign out failed') });
    renderInvite('/aceitar-convite?token_hash=one-time-token&type=invite');
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }));
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar senha e ir para o login' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/senha foi salva.*sessão/i);
    expect(screen.getByTestId('path')).toHaveTextContent('/aceitar-convite');
  });

  it('explains_an_expired_invite_without_attempting_verification', () => {
    renderInvite('/aceitar-convite#error=access_denied&error_code=otp_expired');

    expect(screen.getByText(/expirou ou já foi utilizado/i)).toBeInTheDocument();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it('stops_offering_an_invite_token_after_supabase_reports_it_expired', async () => {
    auth.verifyOtp.mockResolvedValue({ data: null, error: { code: 'otp_expired' } });
    renderInvite('/aceitar-convite?token_hash=expired-token&type=invite');

    fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }));

    expect(await screen.findByText(/expirou ou já foi utilizado/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar convite' })).not.toBeInTheDocument();
  });

  it('accepts_the_default_supabase_email_redirect_session_for_compatibility', async () => {
    auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'session-token', user: { id: 'staff-1' } } },
      error: null,
    });
    renderInvite('/aceitar-convite#access_token=session-token&type=invite');

    expect(await screen.findByLabelText('Nova senha')).toBeInTheDocument();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(auth.getSession).toHaveBeenCalledOnce();
  });
});
