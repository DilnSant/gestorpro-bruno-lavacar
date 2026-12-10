import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Usuario } from '../src/context/CompanyContext';
import { RoleGuard } from '../src/components/RoleGuard';

const mocks = vi.hoisted(() => ({
  useCompany: vi.fn(),
}));

vi.mock('../src/context/CompanyContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/context/CompanyContext')>();
  return { ...actual, useCompany: mocks.useCompany };
});

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderProtectedPath(user: Usuario, allowedRoles: Usuario['role'][]) {
  mocks.useCompany.mockReturnValue({ user, isLoading: false });

  return render(
    <MemoryRouter initialEntries={['/restricted']}>
      <Routes>
        <Route
          path="/restricted"
          element={
            <RoleGuard allowedRoles={allowedRoles}>
              <p>restricted content</p>
            </RoleGuard>
          }
        />
        <Route path="/dashboard" element={<p>dashboard</p>} />
        <Route path="/admin" element={<p>admin</p>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );
}

describe('proteção de rotas por papel confiável', () => {
  it('company_admin_cannot_open_platform_admin', () => {
    renderProtectedPath(
      {
        id: 'admin-company',
        email: 'admin@example.com',
        name: 'Admin',
        role: 'company_admin',
        company_id: 'company-1',
        company: null,
      },
      ['platform_admin'],
    );

    expect(screen.queryByText('restricted content')).not.toBeInTheDocument();
    expect(screen.getByTestId('path')).toHaveTextContent('/dashboard');
  });

  it('staff_is_redirected_from_restricted_routes', () => {
    renderProtectedPath(
      {
        id: 'staff-1',
        email: 'staff@example.com',
        name: 'Equipe',
        role: 'staff',
        company_id: 'company-1',
        company: null,
      },
      ['company_admin', 'platform_admin'],
    );

    expect(screen.queryByText('restricted content')).not.toBeInTheDocument();
    expect(screen.getByTestId('path')).toHaveTextContent('/dashboard');
  });
});
