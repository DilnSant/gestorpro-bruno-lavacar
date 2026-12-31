import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Financial from '../src/pages/Financial';
import { useCompany } from '../src/context/CompanyContext';
import { getCompany } from '../src/lib/services/company';
import { getFinancialReport } from '../src/lib/services/reports';

vi.mock('../src/context/CompanyContext', () => ({ useCompany: vi.fn() }));
vi.mock('../src/lib/services/company', () => ({ getCompany: vi.fn() }));
vi.mock('../src/lib/services/reports', () => ({ getFinancialReport: vi.fn() }));

function renderFinancial() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <Financial />
    </QueryClientProvider>,
  );
}

describe('identidade da empresa no financeiro', () => {
  beforeEach(() => {
    vi.mocked(getFinancialReport).mockResolvedValue({
      total_revenue_all_time: 0,
      total_revenue_month: 0,
      completed_orders_month: 0,
      average_ticket: 0,
      recent_orders: [],
    });
  });

  it.each(['Oficina Horizonte', 'Estética Atlântico'])(
    'shows the authenticated tenant name %s',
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

      renderFinancial();

      expect(await screen.findByText(new RegExp(companyName))).toBeInTheDocument();
    },
  );

  it('keeps the institutional identity when the global administrator has no selected company', async () => {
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
      selectedCompanyId: null,
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });

    renderFinancial();

    expect(await screen.findByText(/GestorPro/)).toBeInTheDocument();
  });

  it('shows the selected tenant identity for the global administrator', async () => {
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

    renderFinancial();

    expect(await screen.findByText(/Tenant Selecionado/)).toBeInTheDocument();
  });

  it('changes identity and query scope when the platform administrator switches tenants', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const platformContext = (selectedCompanyId: string) => ({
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
      selectedCompanyId,
      login: vi.fn(),
      logout: vi.fn(),
      selectCompanyForPlatformAdmin: vi.fn(),
    });
    vi.mocked(getCompany).mockImplementation(async ({ targetCompanyId } = {}) => ({
      name: targetCompanyId === 'company-a' ? 'Oficina Horizonte' : 'Estética Atlântico',
    } as never));
    vi.mocked(useCompany).mockReturnValue(platformContext('company-a') as never);

    const view = render(
      <QueryClientProvider client={queryClient}>
        <Financial />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Oficina Horizonte/)).toBeInTheDocument();
    expect(getFinancialReport).toHaveBeenCalledWith({ targetCompanyId: 'company-a' });
    vi.mocked(useCompany).mockReturnValue(platformContext('company-b') as never);
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <Financial />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Estética Atlântico/)).toBeInTheDocument();
    expect(screen.queryByText(/Oficina Horizonte/)).toBeNull();
    expect(getFinancialReport).toHaveBeenCalledWith({ targetCompanyId: 'company-b' });
    expect(vi.mocked(getCompany).mock.calls.map(([scope]) => scope?.targetCompanyId)).toContain('company-a');
    expect(vi.mocked(getCompany).mock.calls.map(([scope]) => scope?.targetCompanyId)).toContain('company-b');
  });
});
