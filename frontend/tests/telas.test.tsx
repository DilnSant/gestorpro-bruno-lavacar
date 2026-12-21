import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StatusBadge, { rotuloStatus } from '../src/components/StatusBadge';
import EmptyState from '../src/components/EmptyState';
import PageHeader from '../src/components/PageHeader';
import Login from '../src/pages/Login';

const mocks = vi.hoisted(() => ({ login: vi.fn() }));

vi.mock('../src/context/CompanyContext', () => ({
  useCompany: () => ({ login: mocks.login, authError: null }),
}));

beforeEach(() => vi.clearAllMocks());

describe('StatusBadge', () => {
  it.each([
    ['pending', 'Aguardando (Na Fila)'],
    ['in_progress', 'Em andamento (No Box)'],
    ['waiting_parts', 'Aguardando Produto'],
    ['converted', 'Convertido em OS'],
    ['rejected', 'Reprovado'],
  ])('traduz %s para "%s"', (status, rotulo) => {
    render(<StatusBadge status={status} />);
    expect(screen.getByText(rotulo)).toBeInTheDocument();
  });

  it('marca o status no atributo usado pela cor', () => {
    render(<StatusBadge status="completed" />);
    expect(screen.getByText('Finalizada (Pronto)')).toHaveAttribute('data-status', 'completed');
  });

  it('mostra o valor original para status desconhecidos', () => {
    render(<StatusBadge status="status_novo_do_futuro" />);
    expect(screen.getByText('status_novo_do_futuro')).toBeInTheDocument();
    expect(rotuloStatus('outro')).toBe('outro');
  });
});

describe('EmptyState', () => {
  it('explica a próxima ação', () => {
    render(
      <EmptyState
        icon={<span />}
        title="Nenhuma ordem ainda"
        description="Crie a primeira pelo botão Nova OS."
        action={<button>Nova OS</button>}
      />,
    );

    expect(screen.getByText('Nenhuma ordem ainda')).toBeInTheDocument();
    expect(screen.getByText(/crie a primeira/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nova OS' })).toBeInTheDocument();
  });
});

describe('PageHeader', () => {
  it('usa um título principal e mostra o subtítulo', () => {
    render(<PageHeader title="Clientes" subtitle="3 cadastrados" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Clientes' })).toBeInTheDocument();
    expect(screen.getByText('3 cadastrados')).toBeInTheDocument();
  });
});

describe('Login', () => {
  it('explica falha de conexão e mantém contraste no botão de entrada', async () => {
    mocks.login.mockRejectedValue(new Error('Failed to fetch'));
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );

    const submit = screen.getByRole('button', { name: 'Entrar no Sistema' });
    expect(submit).toHaveClass('login-submit');
    await userEvent.type(screen.getByLabelText('E-mail'), 'admin@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-correta');
    await userEvent.click(submit);

    expect(await screen.findByText(/Não foi possível conectar ao serviço de autenticação/)).toBeInTheDocument();
  });

  it('mostra o erro retornado pelo Supabase Auth', async () => {
    mocks.login.mockRejectedValue(new Error('E-mail ou senha inválidos.'));
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );

    await userEvent.type(screen.getByLabelText('E-mail'), 'cliente@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-incorreta');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar no Sistema' }));

    expect(await screen.findByText('E-mail ou senha inválidos.')).toBeInTheDocument();
  });

  it('redireciona ao dashboard após autenticar', async () => {
    mocks.login.mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<h1>Dashboard</h1>} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.type(screen.getByLabelText('E-mail'), 'admin@example.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-correta');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar no Sistema' }));

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });
});
