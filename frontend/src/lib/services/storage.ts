import { supabase } from '../supabase';

export type StoredFile = {
  path: string;
  name: string;
  size: number;
  mime: string;
};

export type UploadResource =
  | { type: 'company_logo'; companyId?: string }
  | { type: 'note'; noteId: string };

const BUCKET = 'bruno-private';
const SIGNED_URL_TTL_SECONDS = 300;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 5;

function isStoredFile(value: unknown): value is StoredFile {
  if (typeof value !== 'object' || value === null) return false;
  const file = value as Record<string, unknown>;
  return typeof file.path === 'string'
    && typeof file.name === 'string'
    && typeof file.size === 'number'
    && typeof file.mime === 'string';
}

function validateStoragePath(path: string) {
  const parts = path.split('/');
  if (
    (parts.length !== 3 && parts.length !== 4)
    || parts.some((part) => !part || part === '.' || part === '..')
    || (parts.length === 3 && parts[1] !== 'logos')
    || (parts.length === 4 && !['notes', 'service-orders'].includes(parts[1]!))
  ) {
    throw new Error('O caminho do arquivo armazenado é inválido.');
  }
}

export async function uploadFiles(
  files: FileList | File[],
  resource: UploadResource,
): Promise<StoredFile[]> {
  const selectedFiles = Array.from(files);
  if (selectedFiles.length === 0) throw new Error('Selecione ao menos um arquivo.');
  if (selectedFiles.length > MAX_FILES) {
    throw new Error(`Envie no máximo ${MAX_FILES} arquivos por vez.`);
  }
  if (selectedFiles.some((file) => file.size > MAX_FILE_SIZE)) {
    throw new Error('Cada arquivo pode ter no máximo 10 MB.');
  }

  const uploaded: StoredFile[] = [];
  try {
    for (const file of selectedFiles) {
      const body = new FormData();
      body.set('resource', JSON.stringify(resource));
      body.set('file', file);

      const { data, error } = await supabase.functions.invoke<{ file: unknown }>(
        'upload-file',
        { body },
      );
      if (error) throw error;
      if (!data || !isStoredFile(data.file)) {
        throw new Error('O servidor retornou uma referência de arquivo inválida.');
      }
      validateStoragePath(data.file.path);
      uploaded.push(data.file);
    }
    return uploaded;
  } catch (error) {
    const cleanupResults = await Promise.allSettled(
      uploaded.map((file) => removeStoredFile(file.path)),
    );
    const cleanupErrors = cleanupResults
      .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      .map((result) => result.reason);
    if (cleanupErrors.length > 0) {
      throw new AggregateError(
        [error, ...cleanupErrors],
        'O envio falhou e nem todos os arquivos enviados puderam ser removidos.',
      );
    }
    throw error;
  }
}

export async function createSignedFileUrl(path: string): Promise<string> {
  validateStoragePath(path);
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) throw error;
  if (!data?.signedUrl) throw new Error('Não foi possível gerar o link temporário do arquivo.');
  return data.signedUrl;
}

export async function removeStoredFile(path: string): Promise<void> {
  validateStoragePath(path);
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}
