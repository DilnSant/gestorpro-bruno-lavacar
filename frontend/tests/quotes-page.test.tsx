import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Quotes from '../src/pages/Quotes';
import { useCompany } from '../src/context/CompanyContext';
import { getCompany } from '../src/lib/services/company';
import { convertQuote, listQuotes } from '../src/lib/services/quotes';

vi.mock('../src/context/CompanyContext', () => ({ useCompany: vi.fn() }));
vi.mock('../src/lib/services/company', () => ({ getCompany: vi.fn() }));
vi.mock('../src/lib/services/quotes', () => ({
  listQuotes: vi.fn(),
  getQuote: vi.fn(),
  saveQuote: vi.fn(),
  deleteQuote: vi.fn(),
  convertQuote: vi.fn(),
}));

const quote = {
  id: 'quote-1',
  company_id: 'company-1',
  quote_number: 'ORC-0001',
  client_id: 'client-1',
  vehicle_id: 'vehicle-1',
  client_name_snapshot: 'Ana',
  vehicle_plate_snapshot: 'ABC1D23',
  vehicle_desc_snapshot: 'Honda Civic',
  client_phone_snapshot: null,
  vehicle_color_snapshot: null,
  vehicle_porte_snapshot: null,
  vehicle_km_snapshot: null,
  status: 'approved',
  valid_until: null,
  checklist_avarias: null,
  payment_method: null,
  description: null,
  notes: null,
  labor_total_cents: 15990,
  parts_total_cents: 0,
  discount_cents: 0,
  total_amount_cents: 15990,
  converted_to: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
  client_name: 'Ana',
  client_phone: null,
  vehicle_info: 'Honda Civic',
  vehicle_plate: 'ABC1D23',
  vehicle_desc: 'Honda Civic',
  vehicle_color: null,
  vehicle_porte: null,
  vehicle_km: null,
  discount: 0,
  total_amount: 159.9,
  items: [],
};

function renderQuotes() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Quotes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('página de orçamentos', () => {
  afterEach(() => vi.unstubAllGlobals());

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCompany).mockReturnValue({
      user: {
        id: 'admin-1',
        email: 'admin@brunolavacar.com.br',
        name: 'Admin',
        role: 'company_admin',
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
    vi.mocked(listQuotes).mockResolvedValue([quote]);
    vi.mocked(convertQuote).mockResolvedValue({ id: 'order-1' } as never);
  });

  it('converts_approved_quotes_without_opening_the_express_route', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    renderQuotes();

    expect(await screen.findByText('ORC-0001')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /converter em os/i }));
      await vi.waitFor(() =>
        expect(convertQuote).toHaveBeenCalledWith('quote-1', expect.anything()),
      );
    });
  });

  it.each(['Oficina Horizonte', 'Estética Atlântico'])(
    'uses the authenticated tenant name in quote messages for %s',
    async (companyName) => {
      vi.mocked(useCompany).mockReturnValue({
        user: {
          id: 'admin-1',
          email: 'admin@example.test',
          name: 'Admin',
          role: 'company_admin',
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
      vi.mocked(listQuotes).mockResolvedValue([quote]);

      renderQuotes();

      const link = await screen.findByTitle('Enviar WhatsApp');
      expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain(companyName);
    },
  );

  it('uses the selected tenant name for a platform administrator', async () => {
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
    vi.mocked(getCompany).mockResolvedValue({ name: 'Tenant Selecionado' } as never);
    vi.mocked(listQuotes).mockResolvedValue([quote]);

    renderQuotes();

    const link = await screen.findByTitle('Enviar WhatsApp');
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('Tenant Selecionado');
  });
});
