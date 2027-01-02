import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TeamMembers from '../src/pages/TeamMembers';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  invite: vi.fn(),
  remove: vi.fn(),
  getCompany: vi.fn(),
  companyContext: vi.fn(),
}));
vi.mock('../src/lib/services/team', () => ({
  listTeamMembers: mocks.list,
  saveTeamMember: mocks.save,
  inviteStaff: mocks.invite,
  deleteTeamMember: mocks.remove,
}));
vi.mock('../src/lib/services/company', () => ({ getCompany: mocks.getCompany }));
vi.mock('../src/context/CompanyContext', () => ({
  useCompany: mocks.companyContext,
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><TeamMembers /></QueryClientProvider>);
}

describe('convite opcional vinculado ao responsável operacional', () => {
  beforeEach(() => {
    mocks.companyContext.mockReturnValue({
      user: {
        id: 'admin-a',
        role: 'company_admin',
        company: { name: 'Oficina Horizonte' },
      },
      selectedCompanyId: null,
    });
  });

  it.each(['Oficina Horizonte', 'Estética Atlântico'])('shows the authenticated company name: %s', async (companyName) => {
    mocks.companyContext.mockReturnValue({
      user: {
        id: 'admin-a',
        role: 'company_admin',
        company: { name: companyName },
      },
      selectedCompanyId: null,
    });
    mocks.list.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText(new RegExp(companyName))).toBeInTheDocument();
  });

  it('keeps the institutional identity when the global administrator has no selected company', async () => {
    mocks.companyContext.mockReturnValue({
      user: { id: 'platform-a', role: 'platform_admin', company: null },
      selectedCompanyId: null,
    });
    mocks.list.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText(/GestorPro/)).toBeInTheDocument();
  });

  it('shows the selected tenant identity for the global administrator', async () => {
    mocks.companyContext.mockReturnValue({
      user: { id: 'platform-a', role: 'platform_admin', company: null },
      selectedCompanyId: 'company-1',
    });
    mocks.getCompany.mockResolvedValue({ name: 'Tenant Selecionado' });
    mocks.list.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText(/Tenant Selecionado/)).toBeInTheDocument();
  });

  it('does not expose an independent invitation without a saved operational member', async () => {
    mocks.list.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByRole('button', { name: 'Novo Responsável' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Convidar acesso/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Convidar para acessar o sistema' })).not.toBeInTheDocument();
  });

  it('saves an operational-only member without creating Auth access', async () => {
    mocks.list.mockResolvedValue([]);
    mocks.save.mockResolvedValue({ id: 'member-a' });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Novo Responsável' }));
    await userEvent.type(screen.getAllByRole('textbox')[0], 'Ana');
    await userEvent.clear(screen.getByLabelText('Função *'));
    await userEvent.type(screen.getByLabelText('Função *'), 'Detailer');
    expect(screen.getByLabelText(/Enviar convite/)).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(null, expect.objectContaining({ name: 'Ana', role: 'Detailer', email: null }), undefined));
    expect(mocks.invite).not.toHaveBeenCalled();
  });

  it('sends access only after the member has been saved and links the invite to that row', async () => {
    mocks.list.mockResolvedValue([]);
    mocks.save.mockResolvedValue({ id: 'persisted-member', name: 'Ana Persistida', email: 'ana.persistida@example.com' });
    mocks.invite.mockResolvedValue(undefined);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Novo Responsável' }));
    await userEvent.type(screen.getAllByRole('textbox')[0], 'Ana');
    await userEvent.type(screen.getByPlaceholderText('responsavel@empresa.com.br'), 'ana@example.com');
    await userEvent.click(screen.getByLabelText(/Enviar convite/));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mocks.invite).toHaveBeenCalledWith('ana.persistida@example.com', 'Ana Persistida', 'persisted-member'));
    expect(mocks.save.mock.invocationCallOrder[0]).toBeLessThan(mocks.invite.mock.invocationCallOrder[0]);
  });
});
