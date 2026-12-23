import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCompanyForm from '../src/pages/AdminCompanyForm';

const mocks = vi.hoisted(() => ({ create: vi.fn(), invite: vi.fn(), update: vi.fn(), list: vi.fn() }));
vi.mock('../src/lib/services/admin', () => ({
  createAdminCompany: mocks.create,
  inviteCompanyAdmin: mocks.invite,
  updateAdminCompany: mocks.update,
  listAdminCompanies: mocks.list,
}));

function CurrentPath() { return <output data-testid="path">{useLocation().pathname}</output>; }
function renderCreateForm() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/admin/empresas/nova']}><Routes>
    <Route path="/admin/empresas/nova" element={<AdminCompanyForm />} />
    <Route path="/admin/empresas" element={<p>Lista</p>} />
  </Routes><CurrentPath /></MemoryRouter></QueryClientProvider>);
}

describe('cadastro de empresa na plataforma', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.create.mockResolvedValue({ id: 'company-2' });
    mocks.invite.mockResolvedValue(undefined);
  });

  it('creates_the_company_then_invites_its_company_admin', async () => {
    renderCreateForm();
    await userEvent.type(screen.getByLabelText('Nome da empresa *'), 'Oficina Nova');
    await userEvent.type(screen.getByLabelText('CNPJ *'), '12345678000199');
    await userEvent.type(screen.getByLabelText('Nome do administrador *'), 'Ana Silva');
    await userEvent.type(screen.getByLabelText('E-mail do administrador *'), 'ana@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Cadastrar e convidar' }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Oficina Nova', cnpj: '12345678000199', status: 'active' })));
    await waitFor(() => expect(mocks.invite).toHaveBeenCalledWith('company-2', 'ana@example.com', 'Ana Silva'));
    expect(screen.getByTestId('path')).toHaveTextContent('/admin/empresas');
  });

  it('keeps_the_created_company_and_reports_an_invite_failure', async () => {
    mocks.invite.mockRejectedValue(new Error('E-mail já utilizado.'));
    renderCreateForm();
    await userEvent.type(screen.getByLabelText('Nome da empresa *'), 'Oficina Nova');
    await userEvent.type(screen.getByLabelText('CNPJ *'), '12345678000199');
    await userEvent.type(screen.getByLabelText('Nome do administrador *'), 'Ana Silva');
    await userEvent.type(screen.getByLabelText('E-mail do administrador *'), 'ana@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Cadastrar e convidar' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/admin/empresas'));
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.invite).toHaveBeenCalledOnce();
  });
});
