import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSignedFileUrl,
  removeStoredFile,
  uploadFiles,
} from '../../src/lib/services/storage';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  from: vi.fn(),
  createSignedUrl: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: mocks.invoke },
    storage: { from: mocks.from },
  },
}));

describe('serviço de Storage privado', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockReturnValue({
      createSignedUrl: mocks.createSignedUrl,
      remove: mocks.remove,
    });
  });

  it('stores stable object paths without persisting a signed URL', async () => {
    mocks.invoke.mockResolvedValue({
      data: {
        file: {
          path: 'company-1/logos/logo-1.png',
          name: 'logo.png',
          size: 8,
          mime: 'image/png',
        },
      },
      error: null,
    });

    const [file] = await uploadFiles(
      [new File(['png bytes'], 'logo.png', { type: 'image/png' })],
      { type: 'company_logo', companyId: 'company-1' },
    );

    expect(file).toEqual({
      path: 'company-1/logos/logo-1.png',
      name: 'logo.png',
      size: 8,
      mime: 'image/png',
    });
    expect(file).not.toHaveProperty('signedUrl');
    expect(mocks.invoke).toHaveBeenCalledWith(
      'upload-file',
      expect.objectContaining({ body: expect.any(FormData) }),
    );
    const [, options] = mocks.invoke.mock.calls[0]!;
    expect((options.body as FormData).get('resource')).toBe(
      JSON.stringify({ type: 'company_logo', companyId: 'company-1' }),
    );
  });

  it('requests a fresh short-lived URL for each render', async () => {
    mocks.createSignedUrl
      .mockResolvedValueOnce({ data: { signedUrl: 'https://storage.test/first' }, error: null })
      .mockResolvedValueOnce({ data: { signedUrl: 'https://storage.test/second' }, error: null });

    await expect(createSignedFileUrl('company-1/logos/logo.png'))
      .resolves.toBe('https://storage.test/first');
    await expect(createSignedFileUrl('company-1/logos/logo.png'))
      .resolves.toBe('https://storage.test/second');

    expect(mocks.from).toHaveBeenCalledWith('bruno-private');
    expect(mocks.createSignedUrl).toHaveBeenNthCalledWith(
      1,
      'company-1/logos/logo.png',
      300,
    );
  });

  it('removes a stored object through the private bucket client', async () => {
    mocks.remove.mockResolvedValue({ data: [], error: null });

    await expect(removeStoredFile('company-1/logos/logo.png')).resolves.toBeUndefined();

    expect(mocks.remove).toHaveBeenCalledWith(['company-1/logos/logo.png']);
  });

  it('reports an upload failure instead of returning an empty success', async () => {
    mocks.invoke.mockResolvedValue({
      data: null,
      error: new Error('Storage upload denied'),
    });

    await expect(
      uploadFiles([new File(['data'], 'laudo.txt', { type: 'text/plain' })], {
        type: 'note',
        noteId: 'note-1',
      }),
    ).rejects.toThrow('Storage upload denied');
  });
});
