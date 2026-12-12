import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createInviteStaffHandler, type InviteDependencies } from './handler.ts';

describe('invite-staff Edge Function', () => {
  let state: {
    role: string;
    companyId: string | null;
    invited: Array<{ email: string; name: string; redirectTo: string }>;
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
      inviteUser: async (email, name, redirectTo) => {
        state.invited.push({ email, name, redirectTo });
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

  const request = (
    body: unknown,
    origin = 'https://gestorpro-green.vercel.app',
    authorization = 'Bearer valid-token',
  ) =>
    new Request('https://example.test/functions/v1/invite-staff', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json', origin },
      body: JSON.stringify(body),
    });

  it('creates_a_staff_profile_for_the_authenticated_company', async () => {
    const response = await createInviteStaffHandler(dependencies)(
      request({ email: ' New@Example.com ', name: ' Ana ' }),
    );

    assert.equal(response.status, 201);
    assert.deepEqual(state.invited, [{
      email: 'new@example.com',
      name: 'Ana',
      redirectTo: 'https://gestorpro-green.vercel.app/aceitar-convite',
    }]);
    assert.deepEqual(state.profiles, [{
      id: 'new-user-1',
      display_name: 'Ana',
      role: 'staff',
      company_id: 'company-1',
    }]);
  });

  it('rejects_unapproved_origins_before_sending_an_invitation', async () => {
    const response = await createInviteStaffHandler(dependencies)(
      request({ email: 'new@example.com', name: 'Ana' }, 'https://attacker.example'),
    );

    assert.equal(response.status, 403);
    assert.equal(state.invited.length, 0);
  });

  it('uses_the_local_vite_origin_for_local_invitations', async () => {
    const response = await createInviteStaffHandler(dependencies)(
      request({ email: 'new@example.com', name: 'Ana' }, 'http://127.0.0.1:5173'),
    );

    assert.equal(response.status, 201);
    assert.equal(state.invited[0]?.redirectTo, 'http://127.0.0.1:5173/aceitar-convite');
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
