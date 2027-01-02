import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { isOwnedPendingInvitationIdentity } from '../_shared/invitation-workflow.ts';
import { createInviteStaffHandler, type StaffInvitationDependencies } from './handler.ts';

describe('invite-staff Edge Function', () => {
  let role: string;
  let events: string[];
  let invited: Array<{ email: string; name: string; redirectTo: string; branding: unknown; marker: string }>;
  let released: Array<{ token: string; absent: boolean; stage: string }>;
  let reconciled: Array<{ token: string; stage: string; code: string; authUserId?: string }>;
  let dependencies: StaffInvitationDependencies;

  beforeEach(() => {
    role = 'company_admin';
    events = [];
    invited = [];
    released = [];
    reconciled = [];
    dependencies = {
      authenticate: async (token) => token === 'valid-token' ? { id: 'admin-1', email: 'admin@example.com' } : null,
      getProfile: async () => ({ role, is_active: true }),
      getCompany: async (companyId) => {
        events.push(`company:${companyId}`);
        return companyId === 'company-1' ? {
          company_name: 'Empresa Um', company_logo_storage_key: 'company-1/logos/logo.png', company_logo_url: null,
        } : null;
      },
      reserve: async (actorId, email, memberId) => {
        events.push(`reserve:${actorId}:${email}:${memberId}`);
        return { operation_token: 'operation-1', company_id: 'company-1', expires_at: '2027-01-01T00:10:00Z' };
      },
      markAuthStarted: async (token) => { events.push(`auth-start:${token}`); return true; },
      inviteUser: async (email, name, redirectTo, branding, marker) => {
        events.push(`auth-invite:${marker}`);
        invited.push({ email, name, redirectTo, branding, marker });
        return { id: 'new-user-1', source: 'created' };
      },
      recordAuthResult: async (token, id) => { events.push(`auth-result:${token}:${id}`); return true; },
      finalize: async (token, id, name) => { events.push(`finalize:${token}:${id}:${name}`); return true; },
      verifyFinalized: async () => false,
      release: async (token, absent, stage) => { released.push({ token, absent, stage }); },
      markReconciliation: async (token, stage, code, authUserId) => {
        reconciled.push({ token, stage, code, authUserId });
      },
    };
  });

  const request = (
    body: unknown,
    origin = 'https://gestorpro-green.vercel.app',
    authorization = 'Bearer valid-token',
  ) => new Request('https://example.test/functions/v1/invite-staff', {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json', origin },
    body: JSON.stringify(body),
  });

  it('recognizes only an identity with the exact operation marker', () => {
    const expected = { authUserId: 'new-user-1', email: 'staff@example.com', operationToken: 'operation-1' };
    const owned = {
      id: 'new-user-1', email: 'STAFF@example.com',
      app_metadata: { invitation_operation_token: 'operation-1' },
    };
    assert.equal(isOwnedPendingInvitationIdentity(owned, expected), true);
    assert.equal(isOwnedPendingInvitationIdentity({ ...owned, id: 'other-user' }, expected), false);
    assert.equal(isOwnedPendingInvitationIdentity({ ...owned, app_metadata: {} }, expected), false);
    assert.equal(isOwnedPendingInvitationIdentity({ ...owned, email_confirmed_at: 'now' }, expected), false);
    assert.equal(isOwnedPendingInvitationIdentity({ ...owned, last_sign_in_at: 'now' }, expected), false);
  });

  it('reserves first, gets the company from the reservation, and finalizes one profile-link transaction', async () => {
    const response = await createInviteStaffHandler(dependencies)(request({
      email: ' New@Example.com ', name: ' Ana ', team_member_id: 'member-persisted',
    }));

    assert.equal(response.status, 201);
    assert.deepEqual(events, [
      'reserve:admin-1:new@example.com:member-persisted',
      'company:company-1',
      'auth-start:operation-1',
      'auth-invite:operation-1',
      'auth-result:operation-1:new-user-1',
      'finalize:operation-1:new-user-1:Ana',
    ]);
    assert.deepEqual(invited, [{
      email: 'new@example.com', name: 'Ana',
      redirectTo: 'https://gestorpro-green.vercel.app/aceitar-convite',
      branding: { company_name: 'Empresa Um', company_logo_storage_key: 'company-1/logos/logo.png', company_logo_url: null, invite_kind: 'staff' },
      marker: 'operation-1',
    }]);
  });

  it('rejects invitations without a persisted team member id', async () => {
    const response = await createInviteStaffHandler(dependencies)(request({ email: 'a@example.com', name: 'Ana' }));
    assert.equal(response.status, 400);
    assert.equal(events.length, 0);
  });

  it('rejects unapproved origins before reserving', async () => {
    const response = await createInviteStaffHandler(dependencies)(request(
      { email: 'a@example.com', name: 'Ana', team_member_id: 'member-1' }, 'https://attacker.example',
    ));
    assert.equal(response.status, 403);
    assert.equal(events.length, 0);
  });

  it('rejects platform_admin from the staff invitation flow', async () => {
    role = 'platform_admin';
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 403);
    assert.equal(events.length, 0);
  });

  it('rejects client-selected company and role fields', async () => {
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1', company_id: 'company-2', role: 'platform_admin',
    }));
    assert.equal(response.status, 400);
    assert.equal(events.length, 0);
  });

  it('returns a controlled conflict when a reservation already exists', async () => {
    dependencies.reserve = async () => null;
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 409);
    assert.equal(invited.length, 0);
  });

  it('maps database revalidation errors without exposing database details', async () => {
    dependencies.reserve = async () => { throw Object.assign(new Error('private SQL detail'), { code: '23514' }); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    const body = await response.text();
    assert.equal(response.status, 400);
    assert.doesNotMatch(body, /private SQL detail/);
  });

  it('releases the owned reservation when company preparation fails before Auth', async () => {
    dependencies.getCompany = async () => { throw new Error('private company error'); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 500);
    assert.deepEqual(released, [{ token: 'operation-1', absent: true, stage: 'prepare' }]);
    assert.equal(invited.length, 0);
    assert.deepEqual(reconciled, []);
  });

  it('releases after a definitive Auth duplicate without deleting a preexisting user', async () => {
    dependencies.inviteUser = async () => { throw Object.assign(new Error('duplicate'), { code: 'email_exists' }); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 409);
    assert.deepEqual(released, [{ token: 'operation-1', absent: true, stage: 'auth-rejected' }]);
  });

  it('keeps an ambiguous Auth result reserved for reconciliation', async () => {
    dependencies.inviteUser = async () => { throw new Error('network outcome unknown'); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 500);
    assert.equal(reconciled[0]?.token, 'operation-1');
    assert.equal(reconciled[0]?.stage, 'auth-invite');
    assert.equal(reconciled[0]?.code, 'auth_outcome_unknown');
    assert.deepEqual(released, []);
  });

  it('retains a created Auth identity for reconciliation when recording Auth fails', async () => {
    dependencies.recordAuthResult = async () => { throw new Error('RPC failed'); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 500);
    assert.deepEqual(released, []);
    assert.deepEqual(reconciled, [{
      token: 'operation-1', stage: 'auth-result', code: 'auth_identity_retained', authUserId: 'new-user-1',
    }]);
  });

  it('does not claim success and retains a created identity when finalization fails', async () => {
    dependencies.finalize = async () => { throw new Error('association RPC failed'); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.notEqual(response.status, 201);
    assert.deepEqual(released, []);
    assert.deepEqual(reconciled, [{ token: 'operation-1', stage: 'finalize', code: 'auth_identity_retained', authUserId: 'new-user-1' }]);
  });

  it('retains a preexisting pending Auth identity for reconciliation when finalization fails', async () => {
    dependencies.inviteUser = async () => ({ id: 'preexisting-user-1', source: 'preexisting_pending' });
    dependencies.finalize = async () => false;
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 409);
    assert.deepEqual(reconciled, [{
      token: 'operation-1', stage: 'finalize', code: 'auth_identity_retained', authUserId: 'preexisting-user-1',
    }]);
  });

  it('retains a created identity confirmed before finalization fails', async () => {
    let confirmed = false;
    dependencies.inviteUser = async () => {
      confirmed = true;
      events.push('auth-confirmed');
      return { id: 'new-user-1', source: 'created' };
    };
    dependencies.finalize = async () => {
      assert.equal(confirmed, true);
      return false;
    };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));

    assert.equal(response.status, 409);
    assert.deepEqual(reconciled, [{
      token: 'operation-1', stage: 'finalize', code: 'auth_identity_retained', authUserId: 'new-user-1',
    }]);
    assert.deepEqual(released, []);
    assert.equal(events.includes('auth-confirmed'), true);
  });

  it('does not query or delete Auth during the confirmation-to-finalization race', async () => {
    let confirmedDuringInvite = false;
    dependencies.inviteUser = async () => {
      confirmedDuringInvite = true;
      events.push('auth-confirmed');
      return { id: 'new-user-1', source: 'created' };
    };
    dependencies.finalize = async () => {
      assert.equal(confirmedDuringInvite, true);
      return false;
    };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));

    assert.equal(response.status, 409);
    assert.equal(reconciled[0]?.code, 'auth_identity_retained');
    assert.equal(events.includes('auth-delete'), false);
    assert.equal(events.includes('auth-state-query'), false);
  });

  it('records a reconciliation requirement when releasing a pre-Auth reservation fails', async () => {
    dependencies.markAuthStarted = async () => false;
    dependencies.release = async () => { throw new Error('private release error'); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));

    assert.equal(response.status, 409);
    assert.equal(reconciled[0]?.code, 'release_failed');
    assert.doesNotMatch(await response.text(), /private release error/);
  });

  it('reports success when a lost RPC response is independently confirmed as committed', async () => {
    dependencies.finalize = async () => { throw new Error('response lost after commit'); };
    dependencies.verifyFinalized = async () => true;
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 201);
    assert.deepEqual(released, []);
  });

  it('does not delete Auth when finalization cannot be independently verified', async () => {
    dependencies.finalize = async () => { throw new Error('ambiguous finalize'); };
    dependencies.verifyFinalized = async () => { throw new Error('verify unavailable'); };
    const response = await createInviteStaffHandler(dependencies)(request({
      email: 'a@example.com', name: 'Ana', team_member_id: 'member-1',
    }));
    assert.equal(response.status, 500);
    assert.deepEqual(reconciled, [{ token: 'operation-1', stage: 'finalize', code: 'finalization_unconfirmed', authUserId: 'new-user-1' }]);
  });
});
