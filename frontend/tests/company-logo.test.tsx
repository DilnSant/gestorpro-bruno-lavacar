import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CompanyLogo from '../src/components/CompanyLogo';

describe('logomarca do ambiente empresarial', () => {
  it('usa a marca padrão quando a empresa não cadastrou uma logo', () => {
    render(<CompanyLogo companyName="Empresa Exemplo" />);
    const logo = screen.getByRole('img', { name: 'Lavacar' });
    expect(logo).toHaveAttribute('src', '/images/logo-menor.png');
    expect(logo).toHaveClass('object-contain');
  });

  it('usa a logo da empresa e recorre à marca padrão se a imagem falhar', () => {
    render(<CompanyLogo companyName="Empresa Exemplo" src="https://storage.test/logo.png" />);
    const logo = screen.getByRole('img', { name: 'Logo de Empresa Exemplo' });
    expect(logo).toHaveAttribute('src', 'https://storage.test/logo.png');
    fireEvent.error(logo);
    expect(screen.getByRole('img', { name: 'Lavacar' })).toHaveAttribute('src', '/images/logo-menor.png');
  });
});
