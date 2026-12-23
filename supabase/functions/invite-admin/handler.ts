export type AdminProfileInput = {
  id: string;
  display_name: string;
  role: 'company_admin';
  company_id: string;
};

export type InviteAdminDependencies = {
  authenticate: (token: string) => Promise<{ id: string } | null>;
  getProfile: (userId: string) => Promise<{ role: string } | null>;
  companyExists: (companyId: string) => Promise<boolean>;
  inviteUser: (email: string, name: string, redirectTo: string) => Promise<{ id: string }>;
  createProfile: (profile: AdminProfileInput) => Promise<void>;
  deleteInvitedUser: (userId: string) => Promise<void>;
  reportError?: (stage: string, error: unknown) => void;
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const INVITE_ORIGINS = new Set([
  'https://gestorpro-green.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function respond(status: number, body?: Record<string, unknown>) {
  return new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: { ...CORS_HEADERS, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createInviteAdminHandler(dependencies: InviteAdminDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return respond(204);
    if (request.method !== 'POST') return respond(405, { error: 'Método não permitido.' });
    const origin = request.headers.get('origin');
    if (!origin || !INVITE_ORIGINS.has(origin)) return respond(403, { error: 'Origem não autorizada para enviar convites.' });
    const token = (request.headers.get('authorization') ?? '').match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return respond(401, { error: 'Autenticação obrigatória.' });

    let user: { id: string } | null;
    try { user = await dependencies.authenticate(token); } catch (error) {
      dependencies.reportError?.('authenticate', error);
      return respond(500, { error: 'Não foi possível validar a sessão.' });
    }
    if (!user) return respond(401, { error: 'Sessão inválida ou expirada.' });

    let input: unknown;
    try { input = await request.json(); } catch { return respond(400, { error: 'O corpo da requisição deve ser JSON válido.' }); }
    if (!isRecord(input) || Object.keys(input).some((key) => !['company_id', 'email', 'name'].includes(key))) {
      return respond(400, { error: 'Dados do convite inválidos.' });
    }
    if (typeof input.company_id !== 'string' || typeof input.email !== 'string' || typeof input.name !== 'string') {
      return respond(400, { error: 'Informe empresa, nome e e-mail válidos.' });
    }
    const companyId = input.company_id.trim();
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    if (!companyId) return respond(400, { error: 'Selecione uma empresa para o administrador.' });
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return respond(400, { error: 'Informe um e-mail válido.' });
    if (!name || name.length > 120) return respond(400, { error: 'O nome deve ter entre 1 e 120 caracteres.' });

    try {
      const profile = await dependencies.getProfile(user.id);
      if (profile?.role !== 'platform_admin') return respond(403, { error: 'Somente o administrador principal pode convidar administradores.' });
      if (!await dependencies.companyExists(companyId)) return respond(404, { error: 'A empresa selecionada não foi encontrada.' });
    } catch (error) {
      dependencies.reportError?.('authorize-or-company', error);
      return respond(500, { error: 'Não foi possível validar a empresa e as permissões.' });
    }

    let invitedUserId: string | null = null;
    try {
      const invited = await dependencies.inviteUser(email, name, `${origin}/aceitar-convite`);
      invitedUserId = invited.id;
      await dependencies.createProfile({ id: invited.id, display_name: name, role: 'company_admin', company_id: companyId });
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      dependencies.reportError?.(invitedUserId ? 'create-profile' : 'invite-user', error);
      if (invitedUserId) {
        try { await dependencies.deleteInvitedUser(invitedUserId); } catch (cleanupError) {
          dependencies.reportError?.('cleanup-invited-user', cleanupError);
        }
      }
      if (['email_exists', 'user_already_exists', '23505'].includes(code)) {
        return respond(409, { error: 'Já existe uma conta com este e-mail. Use outro endereço ou solicite a recuperação de senha.' });
      }
      return respond(500, { error: 'Não foi possível concluir o convite.' });
    }
    return respond(201, { invited: true });
  };
}
