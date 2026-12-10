import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Notes from '../src/pages/Notes';

const mocks = vi.hoisted(() => ({
  useCompany: vi.fn(),
  listNotes: vi.fn(),
  saveNote: vi.fn(),
  deleteNote: vi.fn(),
  listClients: vi.fn(),
  listVehicles: vi.fn(),
  listServiceOrders: vi.fn(),
}));

vi.mock('../src/context/CompanyContext', () => ({ useCompany: mocks.useCompany }));
vi.mock('../src/lib/services/notes', () => ({
  listNotes: mocks.listNotes,
  saveNote: mocks.saveNote,
  deleteNote: mocks.deleteNote,
}));
vi.mock('../src/lib/services/clients', () => ({ listClients: mocks.listClients }));
vi.mock('../src/lib/services/vehicles', () => ({ listVehicles: mocks.listVehicles }));
vi.mock('../src/lib/services/serviceOrders', () => ({
  listServiceOrders: mocks.listServiceOrders,
}));

const CLIENTES = [
  { id: 'cli-1', name: 'Maria Silva' },
  { id: 'cli-2', name: 'João Souza' },
];

const VEICULOS = [{ id: 'vei-1', plate: 'ABC1D34', brand: 'Ford', model: 'Ka' }];

const ORDENS = [{ id: 'os-1', order_number: 'OS-0001', client_name: 'Maria Silva' }];

const NOTA = {
  id: 'nota-1',
  company_id: 'company-1',
  title: 'Nota',
  content: null,
  type: 'general' as const,
  related_id: null,
  file_urls: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
  files: [],
};

function montar(tela: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{tela}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const abrirFormulario = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /nova nota/i }));
};

describe('vínculo da nota', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useCompany.mockReturnValue({ selectedCompanyId: null });
    mocks.listNotes.mockResolvedValue([]);
    mocks.listClients.mockResolvedValue(CLIENTES);
    mocks.listVehicles.mockResolvedValue(VEICULOS);
    mocks.listServiceOrders.mockResolvedValue(ORDENS);
    mocks.saveNote.mockResolvedValue(NOTA);
  });

  it('começa desabilitado, porque nota geral não se vincula a nada', async () => {
    montar(<Notes />);
    await abrirFormulario();

    const seletor = screen.getByLabelText('Vínculo');
    expect(seletor).toBeDisabled();
    expect(screen.getByText('Nota geral, sem vínculo')).toBeInTheDocument();
  });

  it('oferece os clientes pelo nome, não pelo ID', async () => {
    montar(<Notes />);
    await abrirFormulario();
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'client');

    const seletor = await screen.findByLabelText('Cliente vinculado');
    expect(seletor).toBeEnabled();
    await waitFor(() => expect(screen.getByRole('option', { name: 'Maria Silva' })).toBeInTheDocument());
    expect(screen.getByRole('option', { name: 'João Souza' })).toBeInTheDocument();
  });

  it('mostra a placa e o modelo do veículo', async () => {
    montar(<Notes />);
    await abrirFormulario();
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'vehicle');

    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'ABC1D34 — Ford Ka' })).toBeInTheDocument(),
    );
  });

  it('mostra o número da OS com o cliente', async () => {
    montar(<Notes />);
    await abrirFormulario();
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'service_order');

    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'OS-0001 — Maria Silva' })).toBeInTheDocument(),
    );
  });

  it('limpa o vínculo ao trocar de tipo — uma OS não é um cliente', async () => {
    montar(<Notes />);
    await abrirFormulario();

    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'client');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Maria Silva' })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText('Cliente vinculado'), 'cli-1');
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'vehicle');
    await userEvent.type(screen.getByLabelText('Título *'), 'Laudo');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mocks.saveNote).toHaveBeenCalled());
    expect(mocks.saveNote).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ type: 'vehicle', related_id: null }),
      undefined,
    );
  });

  it('envia related_id nulo quando o tipo é geral', async () => {
    montar(<Notes />);
    await abrirFormulario();
    await userEvent.type(screen.getByLabelText('Título *'), 'Recado');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mocks.saveNote).toHaveBeenCalled());
    expect(mocks.saveNote).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ type: 'general', related_id: null }),
      undefined,
    );
  });

  it('salva o vínculo escolhido através do serviço Supabase', async () => {
    montar(<Notes />);
    await abrirFormulario();
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'client');
    await waitFor(() => expect(screen.getByRole('option', { name: 'João Souza' })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText('Cliente vinculado'), 'cli-2');
    await userEvent.type(screen.getByLabelText('Título *'), 'Combinado');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mocks.saveNote).toHaveBeenCalled());
    expect(mocks.saveNote).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ type: 'client', related_id: 'cli-2' }),
      undefined,
    );
  });
});
