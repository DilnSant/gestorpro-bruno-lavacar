import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAndInviteAuthIdentity, type AuthInvitationAdmin } from './auth-invitation.ts';

function user(id = 'auth-created-1', email = 'staff@example.test', token = 'operation-1') {
  return {
    id,
    email,
    app_metadata: { invitation_operation_token: token },
  };
}

function admin(overrides: Partial<AuthInvitationAdmin> = {}) {
  const calls: string[] = [];
  const api: AuthInvitationAdmin = {
    createUser: async (attributes) => {
      calls.push(`create:${attributes.email}:${attributes.app_metadata.invitation_operation_token}`);
      return { data: { user: user() }, error: null };
    },
    inviteUserByEmail: async (email, options) => {
      calls.push(`invite:${email}:${options.data.invitation_operation_token ?? 'no-token'}`);
      return { data: { user: user() }, error: null };
    },
    ...overrides,
  };
  return { api, calls };
}

describe('createAndInviteAuthIdentity', () => {
  it('creates an operation-marked identity before sending the invite and returns its exact ID', async () => {
    const fixture = admin();
    const result = await createAndInviteAuthIdentity(fixture.api, {
      email: 'staff@example.test',
      name: 'Ana',
      redirectTo: 'https://app.example.test/aceitar-convite',
      metadata: { invite_kind: 'staff' },
      operationToken: 'operation-1',
    });

    assert.deepEqual(fixture.calls, ['create:staff@example.test:operation-1', 'invite:staff@example.test:no-token']);
    assert.deepEqual(result, { id: 'auth-created-1', source: 'created' });
  });

  it('never sends or adopts an existing Auth identity after a duplicate create response', async () => {
    const fixture = admin({
      createUser: async () => ({ data: { user: null }, error: { code: 'email_exists' } }),
    });
    await assert.rejects(
      createAndInviteAuthIdentity(fixture.api, {
        email: 'staff@example.test', name: 'Ana', redirectTo: 'https://app.test', metadata: {}, operationToken: 'operation-1',
      }),
      (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && error.code === 'email_exists',
    );
    assert.deepEqual(fixture.calls, []);
  });

  it('retains the reservation outcome when user creation returns an ambiguous error', async () => {
    const fixture = admin({ createUser: async () => ({ data: { user: null }, error: { code: 'server_error' } }) });
    await assert.rejects(
      createAndInviteAuthIdentity(fixture.api, {
        email: 'staff@example.test', name: 'Ana', redirectTo: 'https://app.test', metadata: {}, operationToken: 'operation-1',
      }),
      (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && error.code === 'auth_outcome_unknown',
    );
    assert.deepEqual(fixture.calls, []);
  });

  it('identifies the created Auth ID for reconciliation when email sending fails', async () => {
    const fixture = admin({
      inviteUserByEmail: async () => ({ data: { user: null }, error: { code: 'smtp_error' } }),
    });
    await assert.rejects(
      createAndInviteAuthIdentity(fixture.api, {
        email: 'staff@example.test', name: 'Ana', redirectTo: 'https://app.test', metadata: {}, operationToken: 'operation-1',
      }),
      (error: unknown) => typeof error === 'object' && error !== null
        && 'code' in error && error.code === 'smtp_error'
        && 'createdAuthUserId' in error && error.createdAuthUserId === 'auth-created-1',
    );
  });

  it('does not accept an invitation response for a different Auth identity', async () => {
    const fixture = admin({
      inviteUserByEmail: async () => ({ data: { user: user('other-auth-user') }, error: null }),
    });
    await assert.rejects(
      createAndInviteAuthIdentity(fixture.api, {
        email: 'staff@example.test', name: 'Ana', redirectTo: 'https://app.test', metadata: {}, operationToken: 'operation-1',
      }),
      (error: unknown) => typeof error === 'object' && error !== null
        && 'createdAuthUserId' in error && error.createdAuthUserId === 'auth-created-1',
    );
  });
});
