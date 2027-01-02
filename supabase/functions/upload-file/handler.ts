import { isCanonicalPlatformAdmin, type AuthIdentity } from '../_shared/authorization.ts';

export type UploadProfile = {
  role: string;
  company_id: string | null;
  is_active: boolean;
};

export type UploadResource =
  | { type: 'company_logo'; companyId?: string }
  | { type: 'note'; noteId: string };

export type StoredFile = {
  path: string;
  name: string;
  size: number;
  mime: string;
};

export type UploadDependencies = {
  authenticate: (token: string) => Promise<AuthIdentity | null>;
  getProfile: (userId: string) => Promise<UploadProfile | null>;
  getCompany: (companyId: string, token: string) => Promise<{ id: string } | null>;
  getNote: (noteId: string, token: string) => Promise<{ company_id: string } | null>;
  uploadObject: (
    path: string,
    bytes: Uint8Array,
    mime: string,
    token: string,
  ) => Promise<void>;
  reportError?: (stage: string, error: unknown) => void;
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILENAME_LENGTH = 255;
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const EXTENSIONS: Record<string, string[]> = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
};
const COMPANY_LOGO_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function respond(status: number, body?: Record<string, unknown>) {
  return new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: {
      ...CORS_HEADERS,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safePathSegment(value: string) {
  return /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function extensionOf(filename: string) {
  const safeName = filename.split(/[\\/]/).at(-1) ?? '';
  const dot = safeName.lastIndexOf('.');
  return dot >= 0 ? safeName.slice(dot).toLowerCase() : '';
}

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((byte, index) => bytes[index] === byte);
}

function detectMime(bytes: Uint8Array, extension: string): string | null {
  if (bytes.length === 0) return null;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46])
    && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    if (extension === '.docx') {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (extension === '.xlsx') {
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    return null;
  }
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    if (extension === '.doc') return 'application/msword';
    if (extension === '.xls') return 'application/vnd.ms-excel';
    return null;
  }
  if (extension === '.txt' || extension === '.csv') {
    if (bytes.includes(0)) return null;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return extension === '.csv' ? 'text/csv' : 'text/plain';
    } catch {
      return null;
    }
  }
  return null;
}

function parseResource(value: FormDataEntryValue | null): UploadResource | null {
  if (typeof value !== 'string') return null;
  let resource: unknown;
  try {
    resource = JSON.parse(value);
  } catch {
    return null;
  }
  if (!isRecord(resource)) return null;
  if (resource.type === 'company_logo') {
    if (Object.keys(resource).some((key) => key !== 'type' && key !== 'companyId')) return null;
    if (resource.companyId !== undefined && typeof resource.companyId !== 'string') return null;
    return {
      type: 'company_logo',
      ...(typeof resource.companyId === 'string' ? { companyId: resource.companyId } : {}),
    };
  }
  if (
    resource.type === 'note'
    && Object.keys(resource).every((key) => key === 'type' || key === 'noteId')
    && typeof resource.noteId === 'string'
  ) {
    return { type: 'note', noteId: resource.noteId };
  }
  return null;
}

async function resolveCompanyId(
  resource: UploadResource,
  profile: UploadProfile,
  token: string,
  dependencies: UploadDependencies,
  identity: AuthIdentity,
): Promise<string | null> {
  if (resource.type === 'company_logo') {
    if (profile.role === 'company_admin') {
      if (
        !profile.company_id
        || (resource.companyId !== undefined && resource.companyId !== profile.company_id)
      ) {
        return null;
      }
      return profile.company_id;
    }
    if (!isCanonicalPlatformAdmin(identity, profile) || !resource.companyId) return null;
    const company = await dependencies.getCompany(resource.companyId, token);
    return company?.id ?? null;
  }

  if (profile.role === 'company_admin') {
    if (!profile.company_id) return null;
  } else if (!isCanonicalPlatformAdmin(identity, profile)) {
    return null;
  }

  const note = await dependencies.getNote(resource.noteId, token);
  if (!note) return null;
  if (profile.role === 'company_admin' && note.company_id !== profile.company_id) return null;
  return note.company_id;
}

export function createUploadFileHandler(dependencies: UploadDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return respond(204);
    if (request.method !== 'POST') return respond(405, { error: 'Método não permitido.' });

    const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return respond(401, { error: 'Autenticação obrigatória.' });

    let user: AuthIdentity | null;
    try {
      user = await dependencies.authenticate(token);
    } catch (error) {
      dependencies.reportError?.('authenticate', error);
      return respond(500, { error: 'Não foi possível validar a sessão.' });
    }
    if (!user) return respond(401, { error: 'Sessão inválida ou expirada.' });

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return respond(400, { error: 'Envie o arquivo como formulário multipart.' });
    }
    if (
      Array.from(form.keys()).some((key) => key !== 'file' && key !== 'resource')
      || Array.from(form.getAll('file')).length !== 1
      || form.getAll('resource').length !== 1
    ) {
      return respond(400, { error: 'Envie exatamente um arquivo e um recurso válido.' });
    }

    const resource = parseResource(form.get('resource'));
    const file = form.get('file');
    if (!resource || !(file instanceof File)) {
      return respond(400, { error: 'Arquivo ou recurso inválido.' });
    }
    if (file.size === 0) return respond(400, { error: 'O arquivo está vazio.' });
    if (file.size > MAX_FILE_SIZE) {
      return respond(413, { error: 'Cada arquivo pode ter no máximo 10 MB.' });
    }

    const extension = extensionOf(file.name);
    if (!Object.values(EXTENSIONS).some((extensions) => extensions.includes(extension))) {
      return respond(400, { error: 'Tipo de arquivo não permitido.' });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectMime(bytes, extension);
    if (!mime || !EXTENSIONS[mime]?.includes(extension) || (file.type && file.type !== mime)) {
      return respond(400, {
        error: 'O conteúdo do arquivo não corresponde ao tipo ou à extensão informada.',
      });
    }
    if (resource.type === 'company_logo' && !COMPANY_LOGO_MIMES.has(mime)) {
      return respond(400, { error: 'A logo deve ser PNG, JPG, JPEG ou WEBP.' });
    }

    let profile: UploadProfile | null;
    try {
      profile = await dependencies.getProfile(user.id);
    } catch (error) {
      dependencies.reportError?.('load-profile', error);
      return respond(500, { error: 'Não foi possível validar o perfil.' });
    }
    if (!profile || profile.is_active !== true) return respond(403, { error: 'Perfil sem permissão para enviar arquivos.' });

    let companyId: string | null;
    try {
      companyId = await resolveCompanyId(resource, profile, token, dependencies, user);
    } catch (error) {
      dependencies.reportError?.('resolve-resource', error);
      return respond(500, { error: 'Não foi possível validar o registro relacionado.' });
    }
    if (!companyId) return respond(403, { error: 'Sem permissão para enviar arquivo a este registro.' });

    const resourceId = resource.type === 'note' ? resource.noteId : null;
    if (
      !safePathSegment(companyId)
      || (resourceId !== null && !safePathSegment(resourceId))
    ) {
      return respond(400, { error: 'O identificador do registro não pode formar um caminho seguro.' });
    }
    const path = resource.type === 'company_logo'
      ? `${companyId}/logos/${crypto.randomUUID()}${extension}`
      : `${companyId}/notes/${resource.noteId}/${crypto.randomUUID()}${extension}`;

    try {
      await dependencies.uploadObject(path, bytes, mime, token);
    } catch (error) {
      dependencies.reportError?.('upload-object', error);
      return respond(500, { error: 'Não foi possível enviar o arquivo ao armazenamento privado.' });
    }

    const storedFile: StoredFile = {
      path,
      name: file.name.split(/[\\/]/).at(-1)!.slice(0, MAX_FILENAME_LENGTH),
      size: file.size,
      mime,
    };
    return respond(201, { file: storedFile });
  };
}
