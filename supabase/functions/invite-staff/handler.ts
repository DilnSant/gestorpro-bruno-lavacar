import type { AuthIdentity } from '../_shared/authorization.ts';
import {
  runReservedInvitation,
  type InvitationIdentity,
  type InvitationReservation,
} from '../_shared/invitation-workflow.ts';

export type InviteBranding = {
  invite_kind?: 'staff';
  company_name: string;
  company_logo_storage_key: string | null;
  company_logo_url: string | null;
};

export type StaffInvitationDependencies = {
  authenticate: (token: string) => Promise<AuthIdentity | null>;
  getProfile: (userId: string) => Promise<{ role: string; is_active: boolean } | null>;
  getCompany: (companyId: string) => Promise<InviteBranding | null>;
  reserve: (actorUserId: string, email: string, teamMemberId: string) => Promise<InvitationReservation | null>;
  markAuthStarted: (operationToken: string) => Promise<boolean>;
  inviteUser: (
    email: string,
    name: string,
    redirectTo: string,
    branding: InviteBranding,
    operationToken: string,
  ) => Promise<InvitationIdentity>;
  recordAuthResult: (
    operationToken: string,
    authUserId: string,
    identitySource: InvitationIdentity['source'],
  ) => Promise<boolean>;
  finalize: (operationToken: string, authUserId: string, displayName: string) => Promise<boolean>;
  verifyFinalized: (operationToken: string, authUserId: string) => Promise<boolean>;
  release: (operationToken: string, authIdentityAbsent: boolean, stage: string) => Promise<void>;
  markReconciliation: (
    operationToken: string,
    stage: string,
    code: string,
    authUserId?: string,
  ) => Promise<void>;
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

function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function createInviteStaffHandler(dependencies: StaffInvitationDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return respond(204);
    if (request.method !== 'POST') return respond(405, { error: 'Método não permitido.' });
    const origin = request.headers.get('origin');
    if (!origin || !INVITE_ORIGINS.has(origin)) return respond(403, { error: 'Origem não autorizada para enviar convites.' });

    const token = (request.headers.get('authorization') ?? '').match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return respond(401, { error: 'Autenticação obrigatória.' });
    let user: AuthIdentity | null;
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
    if (!isRecord(input)
      || Object.keys(input).some((key) => !['email', 'name', 'team_member_id'].includes(key))) {
      return respond(400, { error: 'O convite exige somente nome, e-mail e responsável salvo.' });
    }
    if (typeof input.email !== 'string' || typeof input.name !== 'string'
      || typeof input.team_member_id !== 'string' || !input.team_member_id.trim()) {
      return respond(400, { error: 'Salve o responsável antes de enviar o convite.' });
    }
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const teamMemberId = input.team_member_id.trim();
    if (!validEmail(email)) return respond(400, { error: 'Informe um e-mail válido.' });
    if (!name || name.length > 120) return respond(400, { error: 'O nome deve ter entre 1 e 120 caracteres.' });

    let profile: { role: string; is_active: boolean } | null;
    try {
      profile = await dependencies.getProfile(user.id);
    } catch (error) {
      dependencies.reportError?.('load-profile', error);
      return respond(500, { error: 'Não foi possível validar o perfil administrador.' });
    }
    if (!profile || profile.is_active !== true || profile.role !== 'company_admin') {
      return respond(403, { error: 'Somente o administrador da empresa pode convidar acessos.' });
    }

    let branding: InviteBranding | null = null;
    const result = await runReservedInvitation({
      reserve: () => dependencies.reserve(user.id, email, teamMemberId),
      prepare: async (reservation) => {
        branding = await dependencies.getCompany(reservation.company_id);
        if (!branding) throw new Error('Company unavailable.');
      },
      markAuthStarted: dependencies.markAuthStarted,
      inviteUser: (operationToken) => {
        if (!branding) throw new Error('Invitation branding was not resolved.');
        return dependencies.inviteUser(
          email,
          name,
          `${origin}/aceitar-convite`,
          { ...branding, invite_kind: 'staff' },
          operationToken,
        );
      },
      recordAuthResult: dependencies.recordAuthResult,
      finalize: (operationToken, authUserId) => dependencies.finalize(operationToken, authUserId, name),
      verifyFinalized: dependencies.verifyFinalized,
      release: dependencies.release,
      markReconciliation: dependencies.markReconciliation,
      reportError: dependencies.reportError,
    });
    return respond(result.status, 'invited' in result ? { invited: true } : { error: result.error });
  };
}
