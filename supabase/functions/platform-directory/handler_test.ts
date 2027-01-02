import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createPlatformDirectoryHandler, type PlatformDirectoryDependencies } from './handler.ts';

describe('platform-directory Edge Function', () => {
  let role: string;
  let callerEmail: string;
  let callerActive: boolean;
  let dependencies: PlatformDirectoryDependencies;
  beforeEach(() => {
    role = 'platform_admin';
    callerEmail = 'dilneysantos.developer@gmail.com';
    callerActive = true;
    dependencies = {
      authenticate: async (token) => token === 'ok' ? { id: 'platform-1', email: callerEmail } : null,
      getProfile: async () => ({ id: 'platform-1', display_name: 'Platform', role, company_id: null, is_active: callerActive }),
      listProfiles: async () => [
        { id: 'admin-1', display_name: 'Ana', role: 'company_admin', company_id: 'company-1', is_active: true },
        { id: 'staff-1', display_name: 'Equipe', role: 'staff', company_id: 'company-1', is_active: true },
      ],
      listCompanies: async () => [{ id: 'company-1', name: 'Oficina Um' }],
      listAuthUsers: async () => [
        { id: 'admin-1', email: 'ana@example.com', created_at: '2026-01-01', invited_at: '2026-01-01', confirmed_at: null },
        { id: 'staff-1', email: 'staff@example.com', created_at: '2026-01-01', invited_at: null, confirmed_at: '2026-01-01' },
      ],
      getTargetProfile: async (userId) => userId === 'admin-1'
        ? { id: 'admin-1', display_name: 'Ana', role: 'company_admin', company_id: 'company-1', is_active: true }
        : null,
      updateProfile: async (userId) => userId === 'admin-1',
    };
  });
  const request = () => new Request('https://example.test/functions/v1/platform-directory', {
    method: 'POST',
    headers: { authorization: 'Bearer ok', origin: 'https://gestorpro-green.vercel.app', 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });

  it('returns only company administrators and identifies pending invitations', async () => {
    const response = await createPlatformDirectoryHandler(dependencies)(request());
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.users, [{
      id: 'admin-1', email: 'ana@example.com', name: 'Ana', companyId: 'company-1', companyName: 'Oficina Um',
      createdAt: '2026-01-01', invitedAt: '2026-01-01', confirmedAt: null, invitationPending: true, isActive: true,
    }]);
  });

  it('denies access to company administrators', async () => {
    role = 'company_admin';
    const response = await createPlatformDirectoryHandler(dependencies)(request());
    assert.equal(response.status, 403);
  });


  it('denies a non-canonical identity even when its profile role is platform_admin', async () => {
    callerEmail = 'other@example.com';
    const response = await createPlatformDirectoryHandler(dependencies)(request());
    assert.equal(response.status, 403);
  });

  it('denies the canonical identity when its profile is inactive', async () => {
    callerActive = false;
    const response = await createPlatformDirectoryHandler(dependencies)(request());
    assert.equal(response.status, 403);
  });

  it('allows a platform administrator to edit and deactivate a company administrator without changing role', async () => {
    const req = request();
    const update = new Request(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify({ action: 'update', id: 'admin-1', name: 'Ana Silva', companyId: 'company-1', isActive: false }),
    });
    const response = await createPlatformDirectoryHandler(dependencies)(update);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { user: { id: 'admin-1', name: 'Ana Silva', companyId: 'company-1', isActive: false } });
  });

  it('rejects attempts to choose a role through administrator management', async () => {
    const req = request();
    const update = new Request(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify({ action: 'update', id: 'admin-1', role: 'platform_admin' }),
    });
    const response = await createPlatformDirectoryHandler(dependencies)(update);
    assert.equal(response.status, 400);
  });
});
