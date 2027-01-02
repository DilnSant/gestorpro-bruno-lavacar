export type InvitationReservation = {
  operation_token: string;
  company_id: string;
  expires_at: string;
};

export type InvitationIdentity = {
  id: string;
  source: 'created' | 'preexisting_pending';
};

export function isOwnedPendingInvitationIdentity(
  identity: {
    id?: unknown;
    email?: unknown;
    app_metadata?: unknown;
    email_confirmed_at?: unknown;
    confirmed_at?: unknown;
    last_sign_in_at?: unknown;
  },
  expected: { authUserId: string; email: string; operationToken: string },
) {
  const appMetadata = typeof identity.app_metadata === 'object' && identity.app_metadata !== null
    ? identity.app_metadata as Record<string, unknown>
    : {};
  return identity.id === expected.authUserId
    && typeof identity.email === 'string'
    && identity.email.trim().toLowerCase() === expected.email.trim().toLowerCase()
    && appMetadata.invitation_operation_token === expected.operationToken
    && !identity.email_confirmed_at
    && !identity.confirmed_at
    && !identity.last_sign_in_at;
}

export type ReservedInvitationDependencies = {
  reserve: () => Promise<InvitationReservation | null>;
  prepare?: (reservation: InvitationReservation) => Promise<void>;
  markAuthStarted: (operationToken: string) => Promise<boolean>;
  inviteUser: (operationToken: string) => Promise<InvitationIdentity>;
  recordAuthResult: (
    operationToken: string,
    authUserId: string,
    identitySource: InvitationIdentity['source'],
  ) => Promise<boolean>;
  finalize: (operationToken: string, authUserId: string) => Promise<boolean>;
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

function errorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error
    && typeof error.code === 'string'
    ? error.code
    : '';
}

function definitiveAuthRejection(error: unknown) {
  return ['email_exists', 'user_already_exists', '23505'].includes(errorCode(error));
}

function authErrorUserId(error: unknown, property: 'createdAuthUserId' | 'uncertainAuthUserId') {
  if (typeof error !== 'object' || error === null || !(property in error)) return undefined;
  const value = (error as Record<string, unknown>)[property];
  return typeof value === 'string' ? value : undefined;
}

async function releaseSafely(
  dependencies: ReservedInvitationDependencies,
  operationToken: string,
  stage: string,
) {
  try {
    await dependencies.release(operationToken, true, stage);
  } catch (error) {
    dependencies.reportError?.('release-reservation', error);
    try {
      await dependencies.markReconciliation(operationToken, 'release', 'release_failed');
    } catch (reconciliationError) {
      dependencies.reportError?.('mark-reconciliation', reconciliationError);
    }
  }
}

async function retainAuthIdentityForReconciliation(
  dependencies: ReservedInvitationDependencies,
  operationToken: string,
  authUserId: string,
  failureStage: string,
) {
  try {
    await dependencies.markReconciliation(operationToken, failureStage, 'auth_identity_retained', authUserId);
  } catch (error) {
    dependencies.reportError?.('mark-reconciliation', error);
  }
}

/** Runs Auth outside PostgreSQL, then asks one DB transaction to create and link the profile. */
export async function runReservedInvitation(dependencies: ReservedInvitationDependencies) {
  let reservation: InvitationReservation | null;
  try {
    reservation = await dependencies.reserve();
  } catch (error) {
    dependencies.reportError?.('reserve', error);
    const code = errorCode(error);
    if (code === '42501') return { status: 403, error: 'O convite não está autorizado para este perfil ou empresa.' };
    if (code === '23514') return { status: 400, error: 'Os dados do responsável não correspondem ao convite.' };
    if (code === '23505') return { status: 409, error: 'O responsável ou e-mail já está reservado ou vinculado.' };
    if (code === '22023') return { status: 400, error: 'Os dados do convite são inválidos.' };
    return { status: 500, error: 'Não foi possível reservar o convite.' };
  }
  if (!reservation) return { status: 409, error: 'Já existe uma operação de convite em andamento para este responsável ou e-mail.' };

  try {
    await dependencies.prepare?.(reservation);
  } catch (error) {
    dependencies.reportError?.('prepare-invitation', error);
    await releaseSafely(dependencies, reservation.operation_token, 'prepare');
    return { status: 500, error: 'Não foi possível preparar os dados do convite.' };
  }

  try {
    if (!await dependencies.markAuthStarted(reservation.operation_token)) {
      await releaseSafely(dependencies, reservation.operation_token, 'auth-start');
      return { status: 409, error: 'A reserva do convite expirou. Tente novamente.' };
    }
  } catch (error) {
    dependencies.reportError?.('mark-auth-started', error);
    await releaseSafely(dependencies, reservation.operation_token, 'auth-start');
    return { status: 500, error: 'Não foi possível preparar o convite.' };
  }

  let identity: InvitationIdentity;
  try {
    identity = await dependencies.inviteUser(reservation.operation_token);
  } catch (error) {
    dependencies.reportError?.('invite-auth-user', error);
    const createdAuthUserId = authErrorUserId(error, 'createdAuthUserId');
    if (createdAuthUserId) {
      await retainAuthIdentityForReconciliation(dependencies, reservation.operation_token, createdAuthUserId, 'auth-invite');
      return { status: 500, error: 'Não foi possível enviar o convite para a identidade recém-criada.' };
    }
    if (definitiveAuthRejection(error)) {
      await releaseSafely(dependencies, reservation.operation_token, 'auth-rejected');
      return { status: 409, error: 'Já existe uma conta com este e-mail. Use outro endereço ou solicite a recuperação de senha.' };
    }
    try {
      await dependencies.markReconciliation(
        reservation.operation_token,
        'auth-invite',
        createdAuthUserId ? 'auth_identity_retained' : 'auth_outcome_unknown',
        createdAuthUserId ?? authErrorUserId(error, 'uncertainAuthUserId'),
      );
    } catch (reconciliationError) {
      dependencies.reportError?.('mark-reconciliation', reconciliationError);
    }
    return { status: 500, error: 'Não foi possível confirmar o resultado do convite. A operação requer reconciliação.' };
  }

  try {
    if (!await dependencies.recordAuthResult(reservation.operation_token, identity.id, identity.source)) {
      if (identity.source === 'created') {
        await retainAuthIdentityForReconciliation(dependencies, reservation.operation_token, identity.id, 'auth-result');
      } else {
        await retainAuthIdentityForReconciliation(dependencies, reservation.operation_token, identity.id, 'auth-result');
      }
      return { status: 500, error: 'Não foi possível confirmar a identidade do convite.' };
    }
  } catch (error) {
    dependencies.reportError?.('record-auth-result', error);
    if (identity.source === 'created') {
      await retainAuthIdentityForReconciliation(dependencies, reservation.operation_token, identity.id, 'auth-result');
    } else {
      await retainAuthIdentityForReconciliation(dependencies, reservation.operation_token, identity.id, 'auth-result');
    }
    return { status: 500, error: 'Não foi possível confirmar a identidade do convite.' };
  }

  try {
    if (await dependencies.finalize(reservation.operation_token, identity.id)) {
      return { status: 201, invited: true };
    }
  } catch (error) {
    dependencies.reportError?.('finalize-invitation', error);
  }

  try {
    if (await dependencies.verifyFinalized(reservation.operation_token, identity.id)) {
      return { status: 201, invited: true };
    }
  } catch (error) {
    dependencies.reportError?.('verify-finalization', error);
    try {
      await dependencies.markReconciliation(reservation.operation_token, 'finalize', 'finalization_unconfirmed', identity.id);
    } catch (reconciliationError) {
      dependencies.reportError?.('mark-reconciliation', reconciliationError);
    }
    return { status: 500, error: 'Não foi possível confirmar o vínculo do convite. A operação requer reconciliação.' };
  }

  if (identity.source === 'created') {
    await retainAuthIdentityForReconciliation(dependencies, reservation.operation_token, identity.id, 'finalize');
  } else {
    await retainAuthIdentityForReconciliation(dependencies, reservation.operation_token, identity.id, 'finalize');
  }
  return { status: 409, error: 'O responsável foi alterado durante o convite. Nenhum vínculo foi concluído.' };

}
