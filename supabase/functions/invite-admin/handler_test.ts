import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createInviteAdminHandler, type InviteAdminDependencies } from './handler.ts';

describe('invite-admin Edge Function', () => {
  let role: string;
  let invited: Array<{ email: string; name: string; redirectTo: string }>;
  let profiles: Array<{ id: string; display_name: string; role: string; company_id: string }>;
  let dependencies: InviteAdminDependencies;

  beforeEach(() => {
    role = 'platform_admin';
    invited = [];
    profiles = [];
    dependencies = {
      authenticate: async (token) => token === 'valid-token' ? { id: 'platform-1' } : null,
      getProfile: async () => ({ role, company_id: null }),
      companyExists: async (id) => id === 'company-1',
      inviteUser: async (email, name, redirectTo) => {
        invited.push({ email, name, redirectTo });
        return { id: 'new-admin-1' };
      },
      createProfile: async (profile) => { profiles.push(profile); },
      deleteInvitedUser: async () => {},
    };
  });

  const request = (body: unknown) => new Request('https://example.test/functions/v1/invite-admin', {
    method: 'POST',
    headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json', origin: 'https://gestorpro-green.vercel.app' },
    body: JSON.stringify(body),
  });

  it('invites a company administrator with no platform privileges', async () => {
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-1', email: ' ADMIN@example.com ', name: ' Ana ' }));
    assert.equal(response.status, 201);
    assert.deepEqual(invited, [{ email: 'admin@example.com', name: 'Ana', redirectTo: 'https://gestorpro-green.vercel.app/aceitar-convite' }]);
    assert.deepEqual(profiles, [{ id: 'new-admin-1', display_name: 'Ana', role: 'company_admin', company_id: 'company-1' }]);
  });

  it('rejects callers without platform_admin role', async () => {
    role = 'company_admin';
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-1', email: 'a@example.com', name: 'Ana' }));
    assert.equal(response.status, 403);
    assert.equal(invited.length, 0);
  });

  it('rejects forged role and unknown company fields', async () => {
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-1', email: 'a@example.com', name: 'Ana', role: 'platform_admin' }));
    assert.equal(response.status, 400);
    assert.equal(invited.length, 0);
  });

  it('rejects an unknown company before sending an invite', async () => {
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-missing', email: 'a@example.com', name: 'Ana' }));
    assert.equal(response.status, 404);
    assert.equal(invited.length, 0);
  });

  it('does not create a profile if Auth rejects a duplicate email', async () => {
    dependencies.inviteUser = async () => { throw Object.assign(new Error('already registered'), { code: 'email_exists' }); };
    const response = await createInviteAdminHandler(dependencies)(request({ company_id: 'company-1', email: 'existing@example.com', name: 'Ana' }));
    assert.equal(response.status, 409);
    assert.equal(profiles.length, 0);
  });
});
