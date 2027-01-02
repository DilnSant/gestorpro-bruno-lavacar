import {
  isOwnedPendingInvitationIdentity,
  type InvitationIdentity,
} from './invitation-workflow.ts';

type AuthUser = {
  id: string;
  email?: string;
  user_metadata?: unknown;
  email_confirmed_at?: unknown;
  confirmed_at?: unknown;
  last_sign_in_at?: unknown;
};

type AuthError = { code?: string };

export type AuthInvitationAdmin = {
  createUser: (attributes: {
    email: string;
    email_confirm: false;
    user_metadata: Record<string, unknown>;
    app_metadata: Record<string, unknown>;
  }) => Promise<{ data: { user: AuthUser | null }; error: AuthError | null }>;
  inviteUserByEmail: (
    email: string,
    options: { data: Record<string, unknown>; redirectTo: string },
  ) => Promise<{ data: { user: AuthUser | null }; error: AuthError | null }>;
};

function withCode(error: unknown, fallback: string) {
  const code = typeof error === 'object' && error !== null && 'code' in error
    && typeof error.code === 'string' ? error.code : fallback;
  return code;
}

/** Creates the operation-owned identity before Auth's invite endpoint can reuse an existing pending user. */
export async function createAndInviteAuthIdentity(
  admin: AuthInvitationAdmin,
  input: {
    email: string;
    name: string;
    redirectTo: string;
    metadata: Record<string, unknown>;
    operationToken: string;
  },
): Promise<InvitationIdentity> {
  const userMetadata = {
    display_name: input.name,
    ...input.metadata,
  };
  const appMetadata = { invitation_operation_token: input.operationToken };
  const { data: created, error: createError } = await admin.createUser({
    email: input.email,
    email_confirm: false,
    user_metadata: userMetadata,
    app_metadata: appMetadata,
  });
  if (createError) {
    if (['email_exists', 'user_already_exists', '23505'].includes(createError.code ?? '')) throw createError;
    throw Object.assign(new Error('Auth user creation outcome is unknown.'), {
      code: 'auth_outcome_unknown',
    });
  }
  const createdUser = created.user;
  if (!createdUser || !isOwnedPendingInvitationIdentity(createdUser, {
    authUserId: createdUser?.id ?? '',
    email: input.email,
    operationToken: input.operationToken,
  })) {
    throw Object.assign(new Error('Auth user identity did not match its operation marker.'), {
      code: 'auth_identity_mismatch',
      ...(createdUser ? { uncertainAuthUserId: createdUser.id } : {}),
    });
  }

  try {
    const { data: invited, error: inviteError } = await admin.inviteUserByEmail(input.email, {
      data: userMetadata,
      redirectTo: input.redirectTo,
    });
    if (inviteError) throw inviteError;
    if (invited.user?.id !== createdUser.id) throw new Error('Auth invite returned an unexpected identity.');
  } catch (error) {
    throw Object.assign(new Error('Auth invitation failed after identity creation.'), {
      code: withCode(error, 'invite_failed'),
      createdAuthUserId: createdUser.id,
    });
  }

  return { id: createdUser.id, source: 'created' };
}
