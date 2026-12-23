import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PlatformLayout from '../src/components/PlatformLayout';

const mocks = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock('../src/context/CompanyContext', () => ({
  useCompany: () => ({
    user: { name: 'Dilney Santos', email: 'dilneysantos.developer@gmail.com', role: 'platform_admin' },
    logout: mocks.logout,
  }),
}));

describe('ambiente global do administrador da plataforma', () => {
  it('routes_platform_admin_pages_to_the_global_layout_and_keeps_operational_routes_separate', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(source).toContain('<PlatformLayout />');
    expect(source).toContain('<Route path="empresas/nova" element={<AdminCompanyForm />} />');
    expect(source).toContain('<Route path="administradores" element={<PlatformUsers />} />');
    expect(source).toContain('<Route path="convites" element={<PlatformUsers invitationsOnly />} />');
  });

  it('does_not_render_company_identity_or_operational_navigation', () => {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes><Route path="/admin" element={<PlatformLayout />}><Route index element={<p>Visão geral</p>} /></Route></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Painel do Administrador da Plataforma' })).toBeInTheDocument();
    expect(screen.getByText('dilneysantos.developer@gmail.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Empresas cadastradas/ })).toBeInTheDocument();
    expect(screen.queryByText(/Bruno Lava Car/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ordens de Serviço/ })).not.toBeInTheDocument();
  });

  it('logs_out_from_the_platform_sidebar', () => {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes><Route path="/admin" element={<PlatformLayout />}><Route index element={<p>Visão geral</p>} /></Route></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(mocks.logout).toHaveBeenCalledOnce();
  });
});
