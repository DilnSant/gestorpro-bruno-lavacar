import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PlatformUsers from '../src/pages/PlatformUsers';

const mocks = vi.hoisted(() => ({ invite: vi.fn(), users: vi.fn(), companies: vi.fn(), update: vi.fn() }));
vi.mock('../src/lib/services/admin', () => ({
  inviteCompanyAdmin: mocks.invite,
  listPlatformUsers: mocks.users,
  listPlatformCompanyChoices: mocks.companies,
  updatePlatformUser: mocks.update,
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><PlatformUsers /></QueryClientProvider>);
}

describe('gerenciamento de administradores da plataforma', () => {
  it('creates a company-admin invitation without exposing a role selector', async () => {
    mocks.users.mockResolvedValue([]);
    mocks.companies.mockResolvedValue([{ id: 'company-a', name: 'Empresa A' }]);
    mocks.invite.mockResolvedValue(undefined);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Novo administrador/ }));
    await userEvent.type(screen.getByLabelText('Nome completo'), 'Ana Silva');
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar convite' }));
    await waitFor(() => expect(mocks.invite).toHaveBeenCalledWith('company-a', 'ana@example.com', 'Ana Silva'));
    expect(screen.queryByLabelText(/perfil|permissão/i)).not.toBeInTheDocument();
  });

  it('edits company and deactivation state through the protected service', async () => {
    mocks.users.mockResolvedValue([{
      id: 'user-a', email: 'ana@example.com', name: 'Ana', companyId: 'company-a', companyName: 'Empresa A',
      createdAt: '2026-01-01', invitedAt: null, confirmedAt: '2026-01-01', invitationPending: false, isActive: true,
    }]);
    mocks.companies.mockResolvedValue([{ id: 'company-a', name: 'Empresa A' }, { id: 'company-b', name: 'Empresa B' }]);
    mocks.update.mockResolvedValue(undefined);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Ana' }));
    fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: 'Ana Silva' } });
    fireEvent.change(screen.getByLabelText('Empresa'), { target: { value: 'company-b' } });
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ id: 'user-a', name: 'Ana Silva', companyId: 'company-b', isActive: true }));
  });
});
