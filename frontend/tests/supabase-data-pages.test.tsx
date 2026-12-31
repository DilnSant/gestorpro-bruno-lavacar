import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Clients from '../src/pages/Clients';
import Vehicles from '../src/pages/Vehicles';
import ServicesInventory from '../src/pages/ServicesInventory';
import ServiceOrders from '../src/pages/ServiceOrders';
import DocumentPrintA4 from '../src/components/DocumentPrintA4';
import { useCompany } from '../src/context/CompanyContext';
import { getCompany } from '../src/lib/services/company';
import { listClients } from '../src/lib/services/clients';
import { listVehicles } from '../src/lib/services/vehicles';
import { listCatalogItems } from '../src/lib/services/catalog';
import { listServiceOrders, type ServiceOrder } from '../src/lib/services/serviceOrders';

vi.mock('../src/context/CompanyContext', () => ({ useCompany: vi.fn() }));
vi.mock('../src/lib/services/company', () => ({ getCompany: vi.fn() }));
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

  it.each(['Oficina Horizonte', 'Estética Atlântico'])(
    'uses the authenticated tenant name in order messages for %s',
    async (companyName) => {
      vi.mocked(useCompany).mockReturnValue({
        user: {
          id: 'staff-1',
          email: 'equipe@example.test',
          name: 'Equipe',
          role: 'staff',
          company_id: 'company-1',
          company: { name: companyName },
        } as never,
        isLoading: false,
        authError: null,
        selectedCompanyId: null,
        login: vi.fn(),
        logout: vi.fn(),
        selectCompanyForPlatformAdmin: vi.fn(),
      });
      vi.mocked(listServiceOrders).mockResolvedValue([{
        id: 'order-identity',
        company_id: 'company-1',
        order_number: 'OS-IDENTITY',
        client_name: 'Ana',
        client_phone: '5511999999999',
        vehicle_plate: 'ABC1D23',
        vehicle_info: 'Honda Civic',
        vehicle_desc: 'Honda Civic',
        vehicle_porte: null,
        status: 'pending',
        entry_date: '2026-12-10T12:00:00.000Z',
        total_amount: 100,
      } as ServiceOrder]);

      renderScreen(<ServiceOrders />);

      const link = await screen.findByTitle('Enviar WhatsApp');
      expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain(companyName);
    },
  );

  it('uses the selected tenant name in order messages for a platform administrator', async () => {
    vi.mocked(useCompany).mockReturnValue({
      user: {
        id: 'platform-1',
        email: 'platform@example.test',
        name: 'Platform admin',
        role: 'platform_admin',
        company_id: null,
        company: null,
      },
      isLoading: false,
      authError: null,
      selectedCompanyId: 'company-1',
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });
    vi.mocked(getCompany).mockResolvedValue({
      name: 'Tenant Selecionado',
      logo_view_url: 'https://signed.example.test/tenant-logo',
      phone: '(11) 99999-0000',
      website: 'tenant.example.test',
      instagram: '@tenant',
      facebook: '/tenant',
    } as never);
    vi.mocked(listServiceOrders).mockResolvedValue([{
      id: 'order-platform',
      company_id: 'company-1',
      order_number: 'OS-PLATFORM',
      client_name: 'Ana',
      client_phone: '5511999999999',
      vehicle_plate: 'ABC1D23',
      vehicle_info: 'Honda Civic',
      vehicle_desc: 'Honda Civic',
      vehicle_porte: null,
      status: 'pending',
      entry_date: '2026-12-10T12:00:00.000Z',
      total_amount: 100,
    } as ServiceOrder]);

    renderScreen(<ServiceOrders />);

    const link = await screen.findByTitle('Enviar WhatsApp');
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('Tenant Selecionado');
  });

  it('prints the selected tenant identity without another company brand', async () => {
    vi.mocked(useCompany).mockReturnValue({
      user: {
        id: 'platform-1',
        email: 'platform@example.test',
        name: 'Platform admin',
        role: 'platform_admin',
        company_id: null,
        company: null,
      },
      isLoading: false,
      authError: null,
      selectedCompanyId: 'company-1',
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });
    vi.mocked(getCompany).mockResolvedValue({
      name: 'Tenant Selecionado',
      logo_view_url: 'https://signed.example.test/tenant-logo',
      phone: '(11) 99999-0000',
      website: 'tenant.example.test',
      instagram: '@tenant',
      facebook: '/tenant',
    } as never);

    renderScreen(<DocumentPrintA4 doc={{
      tipo: 'OS', numero: 'OS-PRINT', status: 'pending', client_name: 'Ana',
      vehicle_plate: 'ABC1D23', items: [], discount: 0, total_amount: 100,
    }} />);

    expect(await screen.findAllByText('Tenant Selecionado')).toHaveLength(2);
    expect(screen.getByAltText('Logo Tenant Selecionado')).toHaveAttribute(
      'src',
      'https://signed.example.test/tenant-logo',
    );
    expect(screen.getByText(/tenant\.example\.test/)).toBeInTheDocument();
    expect(screen.getByText(/@tenant/)).toBeInTheDocument();
    expect(screen.queryByText(/Bruno Lava Car|brunolavacar/i)).toBeNull();
  });

  it('prints an estimate with the authenticated company identity', async () => {
    vi.mocked(useCompany).mockReturnValue({
      user: {
        id: 'admin-1',
        email: 'admin@example.test',
        name: 'Company admin',
        role: 'company_admin',
        company_id: 'company-own',
        company: { name: 'Oficina Horizonte' },
      } as never,
      isLoading: false,
      authError: null,
      selectedCompanyId: null,
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });
    vi.mocked(getCompany).mockResolvedValue({
      name: 'Oficina Horizonte',
      logo_view_url: 'https://signed.example.test/horizonte-logo',
      address: 'Rua das Oficinas, 10',
      phone: '(11) 98888-0000',
    } as never);

    renderScreen(<DocumentPrintA4 doc={{
      tipo: 'ORÇAMENTO', numero: 'ORC-PRINT', status: 'pending', client_name: 'Ana',
      vehicle_plate: 'ABC1D23', items: [], discount: 0, total_amount: 250,
    }} />);

    expect(await screen.findByText('Orçamento')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Oficina Horizonte')).toHaveLength(2));
    expect(screen.getByText('Rua das Oficinas, 10')).toBeInTheDocument();
    expect(getCompany).toHaveBeenCalledWith({ targetCompanyId: 'company-own' });
    expect(screen.queryByText(/Bruno Lava Car|brunolavacar/i)).toBeNull();
  });

  it('replaces the previous tenant identity when the selected company changes', async () => {
    const platformUser = {
      id: 'platform-1', email: 'platform@example.test', name: 'Platform admin',
      role: 'platform_admin', company_id: null, company: null,
    };
    const tenantContext = (selectedCompanyId: string) => ({
      user: platformUser,
      isLoading: false,
      authError: null,
      selectedCompanyId,
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });
    vi.mocked(useCompany).mockReturnValue(tenantContext('company-a') as never);
    vi.mocked(getCompany).mockImplementation(async ({ targetCompanyId } = {}) => ({
      name: targetCompanyId === 'company-a' ? 'Oficina Horizonte' : 'Estética Atlântico',
    } as never));

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const renderDocument = () => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <DocumentPrintA4 doc={{
            tipo: 'OS', numero: 'OS-SWITCH', status: 'pending', client_name: 'Ana',
            vehicle_plate: 'ABC1D23', items: [], discount: 0, total_amount: 100,
          }} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const view = render(renderDocument());

    expect(await screen.findAllByText('Oficina Horizonte')).toHaveLength(2);
    vi.mocked(useCompany).mockReturnValue(tenantContext('company-b') as never);
    view.rerender(renderDocument());

    expect(await screen.findAllByText('Estética Atlântico')).toHaveLength(2);
    expect(screen.queryByText('Oficina Horizonte')).toBeNull();
    expect(vi.mocked(getCompany).mock.calls.map(([scope]) => scope?.targetCompanyId)).toContain('company-a');
    expect(vi.mocked(getCompany).mock.calls.map(([scope]) => scope?.targetCompanyId)).toContain('company-b');
  });

  it('uses the institutional identity when no tenant is selected for a printed document', async () => {
    vi.mocked(useCompany).mockReturnValue({
      user: {
        id: 'platform-1', email: 'platform@example.test', name: 'Platform admin',
        role: 'platform_admin', company_id: null, company: null,
      },
      isLoading: false,
      authError: null,
      selectedCompanyId: null,
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });

    renderScreen(<DocumentPrintA4 doc={{
      tipo: 'OS', numero: 'OS-GLOBAL', status: 'pending', client_name: 'Ana',
      vehicle_plate: 'ABC1D23', items: [], discount: 0, total_amount: 100,
    }} />);

    expect(await screen.findAllByText('GestorPro')).toHaveLength(2);
    expect(screen.queryByText(/Bruno Lava Car|brunolavacar/i)).toBeNull();
    expect(getCompany).not.toHaveBeenCalled();
  });
});
