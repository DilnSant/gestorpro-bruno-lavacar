import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Clients from '../src/pages/Clients';
import Vehicles from '../src/pages/Vehicles';
import ServicesInventory from '../src/pages/ServicesInventory';
import { useCompany } from '../src/context/CompanyContext';
import { listClients } from '../src/lib/services/clients';
import { listVehicles } from '../src/lib/services/vehicles';
import { listCatalogItems } from '../src/lib/services/catalog';

vi.mock('../src/context/CompanyContext', () => ({ useCompany: vi.fn() }));
vi.mock('../src/lib/services/clients', () => ({
  listClients: vi.fn(),
  saveClient: vi.fn(),
  deleteClient: vi.fn(),
  importClients: vi.fn(),
}));
vi.mock('../src/lib/services/vehicles', () => ({
  listVehicles: vi.fn(),
  saveVehicle: vi.fn(),
  deleteVehicle: vi.fn(),
}));
vi.mock('../src/lib/services/catalog', () => ({
  listCatalogItems: vi.fn(),
  saveCatalogItem: vi.fn(),
  deleteCatalogItem: vi.fn(),
}));

function renderScreen(screenToRender: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{screenToRender}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('páginas de dados no Supabase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCompany).mockReturnValue({
      user: {
        id: 'staff-1',
        email: 'equipe@brunolavacar.com.br',
        name: 'Equipe',
        role: 'staff',
        company_id: 'company-1',
        company: null,
      },
      isLoading: false,
      authError: null,
      selectedCompanyId: null,
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });
    vi.mocked(listClients).mockResolvedValue([]);
    vi.mocked(listVehicles).mockResolvedValue([]);
    vi.mocked(listCatalogItems).mockResolvedValue([]);
  });

  it('keeps client registration and spreadsheet import unavailable to staff', async () => {
    renderScreen(<Clients />);

    expect(await screen.findByText('Nenhum cliente cadastrado ainda')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /novo cliente|importar excel/i })).toBeNull();
  });

  it('keeps vehicle creation unavailable to staff', async () => {
    renderScreen(<Vehicles />);

    expect(await screen.findByText('Nenhum veículo ainda')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /novo veículo/i })).toBeNull();
  });

  it('keeps catalog mutations unavailable to staff', async () => {
    renderScreen(<ServicesInventory />);

    expect(await screen.findByText('Nenhum item encontrado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /novo produto|novo serviço/i })).toBeNull();
  });
});
