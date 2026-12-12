import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import AcceptInvite from '../src/pages/AcceptInvite';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock('../src/lib/supabase', () => ({ supabase: { auth } }));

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
  });

  it('does_not_consume_the_invite_until_the_user_clicks_accept', () => {
    renderInvite('/aceitar-convite?token_hash=one-time-token&type=invite');

    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Aceitar convite' })).toBeInTheDocument();
  });

  it('verifies_on_click_sets_the_initial_password_and_continues', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: 'staff-1' } }, error: null });
    auth.updateUser.mockResolvedValue({ data: { user: { id: 'staff-1' } }, error: null });
    renderInvite('/aceitar-convite?token_hash=one-time-token&type=invite');

    fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }));
    expect(await screen.findByLabelText('Nova senha')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'senha-segura-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar senha e entrar' }));

    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: 'senha-segura-123' }));
    fireEvent.click(screen.getByRole('button', { name: 'Acessar o sistema' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/dashboard'));
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'one-time-token', type: 'invite' });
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
