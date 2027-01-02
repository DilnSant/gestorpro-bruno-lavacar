import { isCanonicalPlatformAdmin, type AuthIdentity } from '../_shared/authorization.ts';

export type AuthUser = {
  id: string;
  email?: string;
  created_at: string;
  invited_at?: string | null;
  confirmed_at?: string | null;
};
type Profile = { id: string; display_name: string; role: string; company_id: string | null; is_active?: boolean };
type Company = { id: string; name: string };

export type PlatformDirectoryDependencies = {
  authenticate: (token: string) => Promise<AuthIdentity | null>;
  getProfile: (userId: string) => Promise<(Profile & { is_active: boolean }) | null>;
  listProfiles: () => Promise<Profile[]>;
  listCompanies: () => Promise<Company[]>;
  listAuthUsers: () => Promise<AuthUser[]>;
  getTargetProfile: (userId: string) => Promise<Profile | null>;
  updateProfile: (userId: string, changes: { display_name: string; company_id: string; is_active: boolean }) => Promise<boolean>;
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
    let user: AuthIdentity | null;
    try { user = await dependencies.authenticate(token); } catch { return respond(500, { error: 'Não foi possível validar a sessão.' }); }
    if (!user) return respond(401, { error: 'Sessão inválida ou expirada.' });

    try {
      const callerProfile = await dependencies.getProfile(user.id);
      if (!isCanonicalPlatformAdmin(user, callerProfile)) {
        return respond(403, { error: 'Acesso restrito ao administrador principal da plataforma.' });
      }
      const rawBody = await request.json().catch(() => ({}));
      if (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) && 'action' in rawBody) {
        const body = rawBody as Record<string, unknown>;
        if (body.action !== 'update') return respond(400, { error: 'Ação de administração inválida.' });
        const allowed = new Set(['action', 'id', 'name', 'companyId', 'isActive']);
        if (Object.keys(body).some((key) => !allowed.has(key))) return respond(400, { error: 'Campo de administração não permitido.' });
        if (typeof body.id !== 'string' || typeof body.name !== 'string' || typeof body.companyId !== 'string' || typeof body.isActive !== 'boolean') {
          return respond(400, { error: 'Informe nome, empresa e situação válidos.' });
        }
        const name = body.name.trim();
        if (!name || name.length > 120) return respond(400, { error: 'O nome deve ter entre 1 e 120 caracteres.' });
        const [target, companies] = await Promise.all([dependencies.getTargetProfile(body.id), dependencies.listCompanies()]);
        if (!target || target.role !== 'company_admin' || !target.company_id) return respond(404, { error: 'Administrador da empresa não encontrado.' });
        if (!companies.some((company) => company.id === body.companyId)) return respond(400, { error: 'Selecione uma empresa cadastrada.' });
        const updated = await dependencies.updateProfile(body.id, { display_name: name, company_id: body.companyId, is_active: body.isActive });
        if (!updated) return respond(404, { error: 'Administrador da empresa não encontrado.' });
        return respond(200, { user: { id: body.id, name, companyId: body.companyId, isActive: body.isActive } });
      }
      if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody) || Object.keys(rawBody).length > 0) {
        return respond(400, { error: 'Consulta inválida.' });
      }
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
            isActive: profile.is_active === true,
          }];
        });
      return respond(200, { users });
    } catch {
      return respond(500, { error: 'Não foi possível carregar administradores e convites.' });
    }
  };
}
