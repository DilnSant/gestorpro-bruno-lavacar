export type StaffProfileInput = {
  id: string;
  display_name: string;
  role: 'staff';
  company_id: string;
};

export type InviteDependencies = {
  authenticate: (token: string) => Promise<{ id: string } | null>;
  getProfile: (userId: string) => Promise<{ role: string; company_id: string | null } | null>;
  inviteUser: (email: string, name: string, redirectTo: string) => Promise<{ id: string }>;
  createProfile: (profile: StaffProfileInput) => Promise<void>;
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
    headers: {
      ...CORS_HEADERS,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function createInviteStaffHandler(dependencies: InviteDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return respond(204);
    if (request.method !== 'POST') return respond(405, { error: 'Método não permitido.' });

    const origin = request.headers.get('origin');
    if (!origin || !INVITE_ORIGINS.has(origin)) {
      return respond(403, { error: 'Origem não autorizada para enviar convites.' });
    }

    const authorization = request.headers.get('authorization') ?? '';
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return respond(401, { error: 'Autenticação obrigatória.' });

    let user: { id: string } | null;
    try {
      user = await dependencies.authenticate(token);
    } catch (error) {
      dependencies.reportError?.('authenticate', error);
      return respond(500, { error: 'Não foi possível validar a sessão.' });
    }
    if (!user) return respond(401, { error: 'Sessão inválida ou expirada.' });

    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return respond(400, { error: 'O corpo da requisição deve ser JSON válido.' });
    }
    if (!isRecord(input)) return respond(400, { error: 'Dados do convite inválidos.' });
    if (Object.keys(input).some((key) => key !== 'email' && key !== 'name')) {
      return respond(400, { error: 'O convite aceita somente e-mail e nome.' });
    }
    if (typeof input.email !== 'string' || typeof input.name !== 'string') {
      return respond(400, { error: 'Informe um e-mail e um nome válidos.' });
    }

    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    if (!validEmail(email)) return respond(400, { error: 'Informe um e-mail válido.' });
    if (!name || name.length > 120) {
      return respond(400, { error: 'O nome deve ter entre 1 e 120 caracteres.' });
    }

    let profile: { role: string; company_id: string | null } | null;
    try {
      profile = await dependencies.getProfile(user.id);
    } catch (error) {
      dependencies.reportError?.('load-profile', error);
      return respond(500, { error: 'Não foi possível validar o perfil administrador.' });
    }
    if (profile?.role !== 'company_admin' || !profile.company_id) {
      return respond(403, { error: 'Somente o administrador da empresa pode convidar acessos.' });
    }

    let invitedUserId: string | null = null;
    try {
      const invited = await dependencies.inviteUser(
        email,
        name,
        `${origin}/aceitar-convite`,
      );
      invitedUserId = invited.id;
      await dependencies.createProfile({
        id: invited.id,
        display_name: name,
        role: 'staff',
        company_id: profile.company_id,
      });
    } catch (error) {
      dependencies.reportError?.(invitedUserId ? 'create-profile' : 'invite-user', error);
      if (invitedUserId) {
        try {
          await dependencies.deleteInvitedUser(invitedUserId);
        } catch (cleanupError) {
          dependencies.reportError?.('cleanup-invited-user', cleanupError);
        }
      }
      return respond(500, { error: 'Não foi possível concluir o convite.' });
    }

    return respond(201, { invited: true });
  };
}
