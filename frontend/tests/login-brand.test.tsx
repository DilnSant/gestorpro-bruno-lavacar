import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Login from '../src/pages/Login';

vi.mock('../src/context/CompanyContext', () => ({
  useCompany: () => ({ login: vi.fn(), authError: null }),
}));

describe('identidade global do login', () => {
  it('uses the platform brand before authentication and keeps recovery and password visibility', () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /GESTORPRO/i })).toBeInTheDocument();
    expect(screen.queryByText(/Bruno Lava Car/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Esqueci minha senha' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mostrar senha' })).toBeInTheDocument();
  });
});
