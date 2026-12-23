import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createPlatformDirectoryHandler, type PlatformDirectoryDependencies } from './handler.ts';

describe('platform-directory Edge Function', () => {
  let role: string;
  let dependencies: PlatformDirectoryDependencies;
  beforeEach(() => {
    role = 'platform_admin';
    dependencies = {
      authenticate: async (token) => token === 'ok' ? { id: 'platform-1' } : null,
      getRole: async () => role,
      listProfiles: async () => [
        { id: 'admin-1', display_name: 'Ana', role: 'company_admin', company_id: 'company-1' },
        { id: 'staff-1', display_name: 'Equipe', role: 'staff', company_id: 'company-1' },
      ],
      listCompanies: async () => [{ id: 'company-1', name: 'Oficina Um' }],
      listAuthUsers: async () => [
        { id: 'admin-1', email: 'ana@example.com', created_at: '2026-01-01', invited_at: '2026-01-01', confirmed_at: null },
        { id: 'staff-1', email: 'staff@example.com', created_at: '2026-01-01', invited_at: null, confirmed_at: '2026-01-01' },
      ],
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
      createdAt: '2026-01-01', invitedAt: '2026-01-01', confirmedAt: null, invitationPending: true,
    }]);
  });

  it('denies access to company administrators', async () => {
    role = 'company_admin';
    const response = await createPlatformDirectoryHandler(dependencies)(request());
    assert.equal(response.status, 403);
  });
});
