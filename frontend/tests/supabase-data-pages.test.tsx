import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Clients from '../src/pages/Clients';
import Vehicles from '../src/pages/Vehicles';
import ServicesInventory from '../src/pages/ServicesInventory';
import ServiceOrders from '../src/pages/ServiceOrders';
import { useCompany } from '../src/context/CompanyContext';
import { listClients } from '../src/lib/services/clients';
import { listVehicles } from '../src/lib/services/vehicles';
import { listCatalogItems } from '../src/lib/services/catalog';
import { listServiceOrders, type ServiceOrder } from '../src/lib/services/serviceOrders';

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
vi.mock('../src/lib/services/serviceOrders', () => ({
  listServiceOrders: vi.fn(),
  createServiceOrder: vi.fn(),
  getServiceOrder: vi.fn(),
  updateServiceOrder: vi.fn(),
  transitionServiceOrder: vi.fn(),
  deleteServiceOrder: vi.fn(),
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
    vi.mocked(listServiceOrders).mockResolvedValue([]);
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

  it('lets staff create orders but hides edit, delete and status controls', async () => {
    vi.mocked(listServiceOrders).mockResolvedValue([{
      id: 'order-1',
      company_id: 'company-1',
      order_number: 'OS-0001',
      client_id: 'client-1',
      vehicle_id: 'vehicle-1',
      client_name_snapshot: 'Ana',
      vehicle_plate_snapshot: 'ABC1D23',
      vehicle_desc_snapshot: 'Honda Civic',
      client_phone_snapshot: null,
      vehicle_color_snapshot: null,
      vehicle_porte_snapshot: null,
      vehicle_km_snapshot: null,
      client_name: 'Ana',
      client_phone: null,
      vehicle_info: 'Honda Civic',
      vehicle_plate: 'ABC1D23',
      vehicle_desc: 'Honda Civic',
      vehicle_color: null,
      vehicle_porte: null,
      vehicle_km: null,
      status: 'pending',
      entry_date: '2026-12-10T12:00:00.000Z',
      entry_time: null,
      estimated_date: null,
      completion_date: null,
      checklist_avarias: null,
      payment_method: null,
      description: null,
      notes: null,
      labor_total_cents: 0,
      parts_total_cents: 0,
      discount_cents: 0,
      total_amount_cents: 0,
      discount: 0,
      total_amount: 0,
      from_quote_id: null,
      created_by_id: 'staff-1',
      createdAt: '2026-12-10T12:00:00.000Z',
      updatedAt: '2026-12-10T12:00:00.000Z',
      items: [],
      responsibles: [],
    } satisfies ServiceOrder]);

    renderScreen(<ServiceOrders />);

    expect(await screen.findByText('OS-0001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /nova os/i })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /trocar status/i })).toBeNull();
    expect(screen.queryByTitle('Editar')).toBeNull();
    expect(screen.queryByTitle('Excluir')).toBeNull();
  });
});
