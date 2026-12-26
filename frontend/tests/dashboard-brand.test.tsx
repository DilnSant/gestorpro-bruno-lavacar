import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Dashboard from '../src/pages/Dashboard';

const mocks = vi.hoisted(() => ({
  useCompany: vi.fn(),
  useQuery: vi.fn(),
}));

vi.mock('../src/context/CompanyContext', () => ({ useCompany: mocks.useCompany }));
vi.mock('@tanstack/react-query', () => ({ useQuery: mocks.useQuery }));
vi.mock('../src/lib/services/reports', () => ({ getDashboardSummary: vi.fn() }));
vi.mock('../src/lib/services/company', () => ({ getCompany: vi.fn() }));

describe('identidade do dashboard empresarial', () => {
  it('uses the active company name instead of a fixed tenant name', () => {
    mocks.useCompany.mockReturnValue({ user: { role: 'company_admin', company_id: 'techsell-1', company: null }, selectedCompanyId: null });
    mocks.useQuery.mockImplementation(({ queryKey }: { queryKey: string[] }) => (
      queryKey[0] === 'company'
        ? { data: { name: 'Techsell Refrigeração' } }
        : { data: { by_status: {}, recent_orders: [] }, isLoading: false, error: null }
    ));

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: /Techsell Refrigeração — Painel Operacional/i })).toBeInTheDocument();
    expect(screen.queryByText(/Bruno Lava Car/i)).not.toBeInTheDocument();
  });
});
