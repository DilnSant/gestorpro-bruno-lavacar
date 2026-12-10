import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createInviteStaffHandler, type InviteDependencies } from './handler.ts';

describe('invite-staff Edge Function', () => {
  let state: {
    role: string;
    companyId: string | null;
    invited: Array<{ email: string; name: string }>;
    profiles: Array<{ id: string; display_name: string; role: string; company_id: string }>;
    deleted: string[];
  };
  let dependencies: InviteDependencies;

  beforeEach(() => {
    state = {
      role: 'company_admin',
      companyId: 'company-1',
      invited: [],
      profiles: [],
      deleted: [],
    };
    dependencies = {
      authenticate: async (token) => (token === 'valid-token' ? { id: 'admin-1' } : null),
      getProfile: async () => ({
        role: state.role,
        company_id: state.companyId,
      }),
      inviteUser: async (email, name) => {
        state.invited.push({ email, name });
        return { id: 'new-user-1' };
      },
      createProfile: async (profile) => {
        state.profiles.push(profile);
      },
      deleteInvitedUser: async (id) => {
        state.deleted.push(id);
      },
    };
  });

  const request = (body: unknown, authorization = 'Bearer valid-token') =>
    new Request('https://example.test/functions/v1/invite-staff', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('creates_a_staff_profile_for_the_authenticated_company', async () => {
    const response = await createInviteStaffHandler(dependencies)(
      request({ email: ' New@Example.com ', name: ' Ana ' }),
    );

    assert.equal(response.status, 201);
    assert.deepEqual(state.invited, [{ email: 'new@example.com', name: 'Ana' }]);
    assert.deepEqual(state.profiles, [{
      id: 'new-user-1',
      display_name: 'Ana',
      role: 'staff',
      company_id: 'company-1',
    }]);
  });

  it('rejects_non_company_admins_without_inviting', async () => {
    state.role = 'staff';

    const response = await createInviteStaffHandler(dependencies)(
      request({ email: 'staff@example.com', name: 'Staff' }),
    );

    assert.equal(response.status, 403);
    assert.equal(state.invited.length, 0);
  });

  it('rejects_forged_role_and_company_fields', async () => {
    const response = await createInviteStaffHandler(dependencies)(
      request({
        email: 'new@example.com',
        name: 'New Staff',
        role: 'platform_admin',
        company_id: 'company-2',
      }),
    );

    assert.equal(response.status, 400);
    assert.equal(state.invited.length, 0);
  });

  it('refuses_to_invite_without_a_company_bound_to_the_trusted_profile', async () => {
    state.companyId = null;

    const response = await createInviteStaffHandler(dependencies)(
      request({ email: 'new@example.com', name: 'New Staff' }),
    );

    assert.equal(response.status, 403);
    assert.equal(state.invited.length, 0);
  });

  it('removes_the_auth_user_if_profile_creation_fails', async () => {
    dependencies.createProfile = async () => {
      throw new Error('profile insert failed');
    };

    const response = await createInviteStaffHandler(dependencies)(
      request({ email: 'new@example.com', name: 'New Staff' }),
    );

    assert.equal(response.status, 500);
    assert.deepEqual(state.deleted, ['new-user-1']);
  });
});
