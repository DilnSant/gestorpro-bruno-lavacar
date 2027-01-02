import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createInviteAdminHandler, type InviteAdminDependencies } from './handler.ts';

describe('invite-admin Edge Function', () => {
  let role: string;
  let events: string[];
  let invited: Array<{ email: string; name: string; redirectTo: string; branding: unknown; marker: string }>;
  let released: string[];
  let dependencies: InviteAdminDependencies;

  beforeEach(() => {
    role = 'platform_admin';
    events = [];
    invited = [];
    released = [];
    dependencies = {
      authenticate: async (token) => token === 'valid-token' ? { id: 'platform-1', email: 'dilneysantos.developer@gmail.com' } : null,
      getProfile: async () => ({ role, is_active: true }),
      getCompany: async (id) => id === 'company-1' ? {
        company_name: 'Empresa Um', company_logo_storage_key: 'company-1/logos/logo.png', company_logo_url: null,
      } : null,
      reserve: async (actorId, email, companyId) => {
        events.push(`reserve:${actorId}:${email}:${companyId}`);
        return companyId === 'company-1'
          ? { operation_token: 'admin-operation', company_id: companyId, expires_at: '2027-01-01T00:10:00Z' }
          : null;
      },
      markAuthStarted: async () => true,
      inviteUser: async (email, name, redirectTo, branding, marker) => {
        invited.push({ email, name, redirectTo, branding, marker });
        return { id: 'new-admin-1', source: 'created' };
      },
      recordAuthResult: async () => true,
      finalize: async () => true,
      verifyFinalized: async () => false,
      release: async (token) => { released.push(token); },
      markReconciliation: async () => {},
    };
  });

  const request = (body: unknown) => new Request('https://example.test/functions/v1/invite-admin', {
    method: 'POST',
    headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json', origin: 'https://gestorpro-green.vercel.app' },
    body: JSON.stringify(body),
  });

  it('reserves an active company before Auth and finalizes a company-admin profile', async () => {
    const response = await createInviteAdminHandler(dependencies)(request({
      company_id: 'company-1', email: ' ADMIN@example.com ', name: ' Ana ',
    }));
    assert.equal(response.status, 201);
    assert.deepEqual(events, ['reserve:platform-1:admin@example.com:company-1']);
    assert.deepEqual(invited, [{
      email: 'admin@example.com', name: 'Ana',
      redirectTo: 'https://gestorpro-green.vercel.app/aceitar-convite',
      branding: { company_name: 'Empresa Um', company_logo_storage_key: null, company_logo_url: null, invite_kind: 'company_admin' },
      marker: 'admin-operation',
    }]);
  });

  it('rejects callers without the canonical platform_admin identity', async () => {
    role = 'company_admin';
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-1', email: 'a@example.com', name: 'Ana' }));
    assert.equal(response.status, 403);
    assert.equal(invited.length, 0);
  });

  it('rejects a noncanonical Auth identity even when its profile role is platform_admin', async () => {
    dependencies.authenticate = async () => ({ id: 'platform-1', email: 'other@example.com' });
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-1', email: 'a@example.com', name: 'Ana' }));
    assert.equal(response.status, 403);
    assert.equal(invited.length, 0);
  });

  it('rejects an inactive canonical platform profile', async () => {
    dependencies.getProfile = async () => ({ role: 'platform_admin', is_active: false });
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-1', email: 'a@example.com', name: 'Ana' }));
    assert.equal(response.status, 403);
    assert.equal(invited.length, 0);
  });

  it('rejects forged role and unknown company fields', async () => {
    const response = await createInviteAdminHandler(dependencies)(request({
      company_id: 'company-1', email: 'a@example.com', name: 'Ana', role: 'platform_admin',
    }));
    assert.equal(response.status, 400);
    assert.equal(invited.length, 0);
  });

  it('returns a controlled conflict when the company/e-mail reservation is occupied', async () => {
    dependencies.reserve = async () => null;
    const response = await createInviteAdminHandler(dependencies)(request({
      company_id: 'company-1', email: 'a@example.com', name: 'Ana',
    }));
    assert.equal(response.status, 409);
    assert.equal(invited.length, 0);
  });

  it('does not report success after a duplicate Auth identity', async () => {
    dependencies.inviteUser = async () => { throw Object.assign(new Error('duplicate'), { code: 'email_exists' }); };
    const response = await createInviteAdminHandler(dependencies)(request({
      company_id: 'company-1', email: 'existing@example.com', name: 'Ana',
    }));
    assert.equal(response.status, 409);
    assert.deepEqual(released, ['admin-operation']);
  });
});
