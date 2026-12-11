import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import DocumentForm from '../src/components/DocumentForm';

const mocks = vi.hoisted(() => ({
  listClients: vi.fn(),
  listVehicles: vi.fn(),
  listCatalogItems: vi.fn(),
  listTeamMembers: vi.fn(),
  useCompany: vi.fn(),
}));

vi.mock('../src/lib/services/clients', () => ({ listClients: mocks.listClients }));
vi.mock('../src/lib/services/vehicles', () => ({ listVehicles: mocks.listVehicles }));
vi.mock('../src/lib/services/catalog', () => ({ listCatalogItems: mocks.listCatalogItems }));
vi.mock('../src/lib/services/team', () => ({ listTeamMembers: mocks.listTeamMembers }));
vi.mock('../src/context/CompanyContext', () => ({ useCompany: mocks.useCompany }));

function renderDocumentForm(
  role: 'company_admin' | 'platform_admin' | 'staff',
  selectedCompanyId: string | null = null,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  mocks.useCompany.mockReturnValue({
    user: { id: 'user-1', role },
    selectedCompanyId,
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DocumentForm
          titulo="Dados da ordem"
          statusOpcoes={[{ value: 'pending', label: 'Aguardando' }]}
          camposData={[]}
          mostrarResponsaveis
          onSalvar={async () => undefined}
          voltarPara="/ordens-servico"
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DocumentForm: equipe responsável', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listClients.mockResolvedValue([]);
    mocks.listVehicles.mockResolvedValue([]);
    mocks.listCatalogItems.mockResolvedValue([]);
    mocks.listTeamMembers.mockResolvedValue([]);
  });

  it('uses the Supabase team service for an administrator', async () => {
    renderDocumentForm('company_admin');

    await waitFor(() => {
      expect(mocks.listTeamMembers).toHaveBeenCalledWith({ targetCompanyId: null }, true);
    });
    expect(screen.getByText('Equipe Responsável (Lavadores / Detalhadores)')).toBeInTheDocument();
  });

  it('does not load or expose team assignment to staff', async () => {
    renderDocumentForm('staff');

    await waitFor(() => expect(mocks.listClients).toHaveBeenCalled());
    expect(mocks.listTeamMembers).not.toHaveBeenCalled();
    expect(screen.queryByText('Equipe Responsável (Lavadores / Detalhadores)')).not.toBeInTheDocument();
  });

  it('waits for a selected company before loading a platform admin team', async () => {
    renderDocumentForm('platform_admin');

    await waitFor(() => expect(mocks.listClients).toHaveBeenCalled());
    expect(mocks.listTeamMembers).not.toHaveBeenCalled();
    expect(screen.queryByText('Equipe Responsável (Lavadores / Detalhadores)')).not.toBeInTheDocument();
  });
});
