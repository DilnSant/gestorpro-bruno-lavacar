import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CompanySettings from '../src/pages/CompanySettings';
import Notes from '../src/pages/Notes';

const mocks = vi.hoisted(() => ({
  useCompany: vi.fn(),
  getCompany: vi.fn(),
  saveCompany: vi.fn(),
  listNotes: vi.fn(),
  saveNote: vi.fn(),
  deleteNote: vi.fn(),
  listClients: vi.fn(),
  listVehicles: vi.fn(),
  listServiceOrders: vi.fn(),
  uploadFiles: vi.fn(),
  createSignedFileUrl: vi.fn(),
  removeStoredFile: vi.fn(),
}));

vi.mock('../src/context/CompanyContext', () => ({ useCompany: mocks.useCompany }));
vi.mock('../src/lib/services/company', () => ({
  getCompany: mocks.getCompany,
  saveCompany: mocks.saveCompany,
}));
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
vi.mock('../src/lib/services/storage', () => ({
  uploadFiles: mocks.uploadFiles,
  createSignedFileUrl: mocks.createSignedFileUrl,
  removeStoredFile: mocks.removeStoredFile,
}));

const EMPRESA = {
  id: 'company-1',
  name: 'Bruno Lava Car — Estética Automotiva',
  logo_storage_key: 'company-1/logos/logo-1.png',
  logo_url: null,
  logo_view_url: 'https://storage.test/signed/logo-1',
  primary_color: '#22C55E',
  slogan: 'Estética Automotiva',
  phone: null,
  email: null,
  address: null,
  city_state: 'Florianópolis / SC',
  website: 'https://www.brunolavacar.com.br/',
  instagram: '@bruno_lavacar',
  facebook: '/brunolavacarfloripa',
  cnpj: null,
  domain: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
};

const STORED_FILE = {
  path: 'company-1/notes/note-1/file-1.pdf',
  name: 'laudo.pdf',
  size: 100,
  mime: 'application/pdf',
};

const NOTA = {
  id: 'note-1',
  company_id: 'company-1',
  title: 'Laudo',
  content: null,
  type: 'general' as const,
  related_id: null,
  file_urls: JSON.stringify([STORED_FILE]),
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
  files: [{ ...STORED_FILE, view_url: 'https://storage.test/signed/file-1' }],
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

describe('arquivos privados no Supabase Storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useCompany.mockReturnValue({ selectedCompanyId: null });
    mocks.getCompany.mockResolvedValue(EMPRESA);
    mocks.saveCompany.mockResolvedValue(EMPRESA);
    mocks.listNotes.mockResolvedValue([NOTA]);
    mocks.saveNote.mockResolvedValue(NOTA);
    mocks.deleteNote.mockResolvedValue(undefined);
    mocks.listClients.mockResolvedValue([]);
    mocks.listVehicles.mockResolvedValue([]);
    mocks.listServiceOrders.mockResolvedValue([]);
    mocks.uploadFiles.mockResolvedValue([{
      path: 'company-1/logos/logo-new.png',
      name: 'logo.png',
      size: 8,
      mime: 'image/png',
    }]);
    mocks.createSignedFileUrl.mockResolvedValue('https://storage.test/signed/new');
    mocks.removeStoredFile.mockResolvedValue(undefined);
  });

  it('renders the logo from its fresh signed URL, not a legacy API path', async () => {
    montar(<CompanySettings />);

    const image = await screen.findByAltText('Logo da empresa');
    expect(image.getAttribute('src')).toBe('https://storage.test/signed/logo-1');
    expect(image.getAttribute('src')).not.toContain('/api/files');
  });

  it('uploads a logo through the scoped Storage function and persists only its path', async () => {
    montar(<CompanySettings />);
    const input = await screen.findByLabelText('Logo');
    await userEvent.upload(input, new File(['image'], 'logo.png', { type: 'image/png' }));

    const preview = await screen.findByAltText('Logo da empresa');
    expect(preview.getAttribute('src')).toBe('https://storage.test/signed/new');
    expect(mocks.uploadFiles).toHaveBeenCalledWith(
      expect.any(Array),
      { type: 'company_logo' },
    );

    await userEvent.click(screen.getByRole('button', { name: /salvar alterações/i }));
    await waitFor(() => expect(mocks.saveCompany).toHaveBeenCalled());
    const saved = mocks.saveCompany.mock.calls.at(-1)?.[0];
    expect(saved).toMatchObject({ logo_storage_key: 'company-1/logos/logo-new.png' });
    expect(saved).not.toHaveProperty('logo_url');
    expect(JSON.stringify(saved)).not.toContain('signed');
  });

  it('renders note attachments with short-lived signed URLs', async () => {
    montar(<Notes />);

    const link = await screen.findByRole('link', { name: /laudo\.pdf/i });
    expect(link.getAttribute('href')).toBe('https://storage.test/signed/file-1');
    expect(link.getAttribute('href')).not.toContain('/api/files');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });

  it('creates a note before uploading attachments and persists stable paths', async () => {
    const created = { ...NOTA, id: 'note-new', file_urls: null, files: [] };
    const savedWithFile = {
      ...created,
      file_urls: JSON.stringify([{
        ...STORED_FILE,
        path: 'company-1/notes/note-new/attachment.pdf',
      }]),
      files: [{
        ...STORED_FILE,
        path: 'company-1/notes/note-new/attachment.pdf',
        view_url: 'https://storage.test/signed/attachment',
      }],
    };
    mocks.listNotes.mockResolvedValue([]);
    mocks.saveNote.mockResolvedValueOnce(created).mockResolvedValueOnce(savedWithFile);
    mocks.uploadFiles.mockResolvedValue([{
      ...STORED_FILE,
      path: 'company-1/notes/note-new/attachment.pdf',
    }]);

    montar(<Notes />);
    await userEvent.click(await screen.findByRole('button', { name: /nova nota/i }));
    await userEvent.type(screen.getByLabelText('Título *'), 'Nota com anexo');
    await userEvent.upload(
      screen.getByLabelText('Anexos'),
      new File(['pdf'], 'laudo.pdf', { type: 'application/pdf' }),
    );
    expect(mocks.uploadFiles).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mocks.uploadFiles).toHaveBeenCalledWith(
      expect.any(Array),
      { type: 'note', noteId: 'note-new' },
    ));
    expect(mocks.saveNote).toHaveBeenLastCalledWith(
      'note-new',
      expect.objectContaining({
        file_urls: [expect.objectContaining({
          path: 'company-1/notes/note-new/attachment.pdf',
        })],
      }),
      undefined,
    );
  });

  it('keeps Storage errors visible instead of closing the note form silently', async () => {
    const created = { ...NOTA, id: 'note-new', file_urls: null, files: [] };
    mocks.listNotes.mockResolvedValue([]);
    mocks.saveNote.mockResolvedValue(created);
    mocks.uploadFiles.mockRejectedValue(new Error('Storage upload denied'));

    montar(<Notes />);
    await userEvent.click(await screen.findByRole('button', { name: /nova nota/i }));
    await userEvent.type(screen.getByLabelText('Título *'), 'Nota com falha');
    await userEvent.upload(
      screen.getByLabelText('Anexos'),
      new File(['pdf'], 'laudo.pdf', { type: 'application/pdf' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Storage upload denied')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar nota' })).toBeInTheDocument();
  });
});
