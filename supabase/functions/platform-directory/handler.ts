export type AuthUser = {
  id: string;
  email?: string;
  created_at: string;
  invited_at?: string | null;
  confirmed_at?: string | null;
};
type Profile = { id: string; display_name: string; role: string; company_id: string | null };
type Company = { id: string; name: string };

export type PlatformDirectoryDependencies = {
  authenticate: (token: string) => Promise<{ id: string } | null>;
  getRole: (userId: string) => Promise<string | null>;
  listProfiles: () => Promise<Profile[]>;
  listCompanies: () => Promise<Company[]>;
  listAuthUsers: () => Promise<AuthUser[]>;
};

const ORIGINS = new Set(['https://gestorpro-green.vercel.app', 'http://localhost:5173', 'http://127.0.0.1:5173']);
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function respond(status: number, body?: Record<string, unknown>) {
  return new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: { ...CORS, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  });
}

export function createPlatformDirectoryHandler(dependencies: PlatformDirectoryDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return respond(204);
    if (request.method !== 'POST') return respond(405, { error: 'Método não permitido.' });
    if (!ORIGINS.has(request.headers.get('origin') ?? '')) return respond(403, { error: 'Origem não autorizada.' });
    const token = (request.headers.get('authorization') ?? '').match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return respond(401, { error: 'Autenticação obrigatória.' });
    let user: { id: string } | null;
    try { user = await dependencies.authenticate(token); } catch { return respond(500, { error: 'Não foi possível validar a sessão.' }); }
    if (!user) return respond(401, { error: 'Sessão inválida ou expirada.' });

    try {
      if (await dependencies.getRole(user.id) !== 'platform_admin') return respond(403, { error: 'Acesso restrito à administração da plataforma.' });
      const [profiles, companies, authUsers] = await Promise.all([
        dependencies.listProfiles(), dependencies.listCompanies(), dependencies.listAuthUsers(),
      ]);
      const companyNames = new Map(companies.map((company) => [company.id, company.name]));
      const authById = new Map(authUsers.map((authUser) => [authUser.id, authUser]));
      const users = profiles
        .filter((profile) => profile.role === 'company_admin')
        .flatMap((profile) => {
          const auth = authById.get(profile.id);
          if (!auth) return [];
          return [{
            id: profile.id,
            email: auth.email ?? '',
            name: profile.display_name,
            companyId: profile.company_id,
            companyName: profile.company_id ? companyNames.get(profile.company_id) ?? 'Empresa não encontrada' : 'Sem empresa',
            createdAt: auth.created_at,
            invitedAt: auth.invited_at ?? null,
            confirmedAt: auth.confirmed_at ?? null,
            invitationPending: Boolean(auth.invited_at && !auth.confirmed_at),
          }];
        });
      return respond(200, { users });
    } catch {
      return respond(500, { error: 'Não foi possível carregar administradores e convites.' });
    }
  };
}
