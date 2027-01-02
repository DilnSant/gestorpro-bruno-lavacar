import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanyProvider, useCompany } from '../src/context/CompanyContext';

const mocks = vi.hoisted(() => ({
  authCallback: null as
    | ((event: string, session: { user: { id: string; email?: string } } | null) => void)
    | null,
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  from: vi.fn(),
  profile: null as {
    id: string;
    display_name: string;
    role: 'platform_admin' | 'company_admin' | 'staff';
    company_id: string | null;
    is_active: boolean;
  } | null,
  company: null as { id: string; name: string; primary_color: string; status: 'active' | 'inactive' | 'pending'; deleted_at: string | null } | null,
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
      signInWithPassword: mocks.signInWithPassword,
      signOut: mocks.signOut,
    },
    from: mocks.from,
  },
}));

const authUser = { id: 'auth-user-1', email: 'admin@brunolavacar.com.br' };
const session = { access_token: 'session-token', user: authUser };

function configureProfile() {
  mocks.from.mockImplementation((table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: table === 'profiles' ? mocks.profile : mocks.company,
          error: null,
        }),
      }),
    }),
  }));
}

function ContextProbe() {
  const {
    user,
    isLoading,
    authError,
    recoveryUserId,
    selectedCompanyId,
    selectCompanyForPlatformAdmin,
    login,
    logout,
  } = useCompany();

  return (
    <div>
      <output data-testid="loading">{String(isLoading)}</output>
      <output data-testid="identity">
        {user ? `${user.id}:${user.role}:${user.company_id ?? 'none'}` : 'signed-out'}
      </output>
      <output data-testid="selected-company">{selectedCompanyId ?? 'none'}</output>
      <output data-testid="auth-error">{authError ?? ''}</output>
      <output data-testid="recovery-user">{recoveryUserId ?? 'none'}</output>
      <button onClick={() => void login('admin@brunolavacar.com.br', 'secret')}>Login</button>
      <button onClick={() => selectCompanyForPlatformAdmin('company-2')}>Select company</button>
      <button onClick={() => void logout()}>Logout</button>
    </div>
  );
}

function renderContext() {
  return render(
    <CompanyProvider>
      <ContextProbe />
    </CompanyProvider>,
  );
}

describe('CompanyContext com Supabase Auth', () => {
  beforeEach(() => {
    mocks.authCallback = null;
    mocks.profile = {
      id: authUser.id,
      display_name: 'Bruno',
      role: 'platform_admin',
      company_id: null,
      is_active: true,
    };
    mocks.company = null;
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mocks.signInWithPassword.mockResolvedValue({ data: { user: authUser, session }, error: null });
    mocks.signOut.mockImplementation(async () => {
      mocks.authCallback?.('SIGNED_OUT', null);
      return { error: null };
    });
    mocks.onAuthStateChange.mockImplementation((callback) => {
      mocks.authCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    configureProfile();
  });

  it('restores_session_from_supabase_auth', async () => {
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });

    renderContext();

    await waitFor(() => {
      expect(screen.getByTestId('identity')).toHaveTextContent(
        'auth-user-1:platform_admin:none',
      );
    });
  });

  it('clears_profile_on_sign_out', async () => {
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    renderContext();
    await screen.findByText('auth-user-1:platform_admin:none');

    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));

    await waitFor(() => expect(screen.getByTestId('identity')).toHaveTextContent('signed-out'));
  });

  it('login_uses_supabase_auth', async () => {
    renderContext();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Login' }));
    });

    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: 'admin@brunolavacar.com.br',
      password: 'secret',
    });
    await waitFor(() =>
      expect(screen.getByTestId('identity')).toHaveTextContent(
        'auth-user-1:platform_admin:none',
      ),
    );
  });

  it('unprovisioned_user_is_denied', async () => {
    mocks.profile = null;
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });

    renderContext();

    await waitFor(() => expect(screen.getByTestId('identity')).toHaveTextContent('signed-out'));
  });

  it('blocks_an_inactive_profile_even_when_a_valid_auth_session_exists', async () => {
    mocks.profile = { id: authUser.id, display_name: 'Ana', role: 'company_admin', company_id: 'company-1', is_active: false };
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    renderContext();
    await waitFor(() => expect(screen.getByTestId('identity')).toHaveTextContent('signed-out'));
  });

  it('platform_admin_selection_does_not_change_role_or_tenant_claims', async () => {
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    renderContext();
    await screen.findByText('auth-user-1:platform_admin:none');

    fireEvent.click(screen.getByRole('button', { name: 'Select company' }));

    expect(screen.getByTestId('selected-company')).toHaveTextContent('company-2');
    expect(screen.getByTestId('identity')).toHaveTextContent('auth-user-1:platform_admin:none');
  });

  it('blocks_company_admin_session_when_the_company_is_inactive', async () => {
    mocks.profile = { id: authUser.id, display_name: 'Ana', role: 'company_admin', company_id: 'company-1', is_active: true };
    mocks.company = { id: 'company-1', name: 'Oficina Um', primary_color: '#22C55E', status: 'inactive', deleted_at: null };
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    renderContext();

    await waitFor(() => expect(screen.getByTestId('identity')).toHaveTextContent('signed-out'));
    expect(screen.getByTestId('auth-error')).toHaveTextContent(/empresa está pendente, inativa ou arquivada/i);
  });

  it('blocks_company_admin_session_without_a_company_link', async () => {
    mocks.profile = { id: authUser.id, display_name: 'Ana', role: 'company_admin', company_id: null, is_active: true };
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    renderContext();

    await waitFor(() => expect(screen.getByTestId('identity')).toHaveTextContent('signed-out'));
    expect(screen.getByTestId('auth-error')).toHaveTextContent(/empresa está pendente, inativa ou arquivada/i);
  });

  it('tracks the recovery session identity without loading a tenant profile', async () => {
    renderContext();
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    mocks.from.mockClear();

    act(() => mocks.authCallback?.('PASSWORD_RECOVERY', { user: { id: 'recovery-user-2', email: 'recovery@example.com' } }));

    expect(screen.getByTestId('identity')).toHaveTextContent('signed-out');
    expect(screen.getByTestId('recovery-user')).toHaveTextContent('recovery-user-2');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('clears the previous application user when recovery has no session', async () => {
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    renderContext();
    await screen.findByText('auth-user-1:platform_admin:none');

    act(() => mocks.authCallback?.('PASSWORD_RECOVERY', null));

    expect(screen.getByTestId('identity')).toHaveTextContent('signed-out');
    expect(screen.getByTestId('recovery-user')).toHaveTextContent('none');
  });

  it('replaces the previous context identity during recovery without provisioning the new user', async () => {
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    renderContext();
    await screen.findByText('auth-user-1:platform_admin:none');
    mocks.from.mockClear();

    act(() => mocks.authCallback?.('PASSWORD_RECOVERY', { user: { id: 'different-user', email: 'other@example.com' } }));

    expect(screen.getByTestId('identity')).toHaveTextContent('signed-out');
    expect(screen.getByTestId('recovery-user')).toHaveTextContent('different-user');
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('clears recovery state on normal SIGNED_IN and SIGNED_OUT events', async () => {
    renderContext();
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    act(() => mocks.authCallback?.('PASSWORD_RECOVERY', { user: { id: 'recovery-user-2' } }));
    mocks.from.mockClear();
    mocks.profile = { ...mocks.profile!, id: authUser.id };

    act(() => mocks.authCallback?.('SIGNED_IN', session));
    await screen.findByText('auth-user-1:platform_admin:none');
    expect(screen.getByTestId('recovery-user')).toHaveTextContent('none');

    act(() => mocks.authCallback?.('SIGNED_OUT', null));
    await waitFor(() => expect(screen.getByTestId('identity')).toHaveTextContent('signed-out'));
    expect(screen.getByTestId('recovery-user')).toHaveTextContent('none');
  });
});
