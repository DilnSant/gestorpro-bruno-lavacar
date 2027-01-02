import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const databaseUrl = process.env.GESTORPRO_TEST_DATABASE_URL;
if (databaseUrl) {
  const parsed = new URL(databaseUrl);
  const databaseName = decodeURIComponent(parsed.pathname.slice(1));
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
    || !/test/i.test(databaseName)) {
    throw new Error('GESTORPRO_TEST_DATABASE_URL must target an explicitly named local test database.');
  }
}

function psql(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn('psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '--dbname', databaseUrl], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`local PostgreSQL test command failed (${code}): ${stderr.trim()}`));
    });
    child.stdin.end(sql);
  });
}

async function makeFixture(memberIds) {
  const actorId = randomUUID();
  const companyId = `invite-concurrency-${randomUUID()}`;
  const setup = [
    'BEGIN;',
    `INSERT INTO public."Company" (id, name) VALUES ('${companyId}', 'Invitation concurrency test');`,
    `INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES ('${actorId}', '${actorId}@example.test', '{}');`,
    `INSERT INTO public.profiles (id, display_name, role, company_id, is_active) VALUES ('${actorId}', 'Concurrency actor', 'company_admin', '${companyId}', true);`,
    ...memberIds.map((memberId) => `INSERT INTO public."TeamMember" (id, company_id, name, role, email, active) VALUES ('${memberId}', '${companyId}', 'Concurrency member', 'Lavador', NULL, true);`),
    'COMMIT;',
  ].join('\n');
  await psql(setup);
  return { actorId, companyId, memberIds };
}

async function removeFixture(fixture) {
  await psql([
    'BEGIN;',
    `DELETE FROM private.invitation_reservations WHERE actor_user_id = '${fixture.actorId}';`,
    `DELETE FROM public."TeamMember" WHERE company_id = '${fixture.companyId}';`,
    `DELETE FROM public.profiles WHERE id = '${fixture.actorId}';`,
    `DELETE FROM auth.users WHERE id = '${fixture.actorId}';`,
    `DELETE FROM public."Company" WHERE id = '${fixture.companyId}';`,
    'COMMIT;',
  ].join('\n'));
}

async function raceReservations(fixture, memberId, emails) {
  const operations = emails.map((email) => {
    const actorId = fixture.actorId;
    return psql([
      'BEGIN;',
      'SET LOCAL ROLE service_role;',
      "SELECT set_config('request.jwt.claim.role', 'service_role', true);",
      `SELECT COALESCE((SELECT operation_token::text FROM public.reserve_invitation('${actorId}', 'staff', '${email}', '${memberId}', NULL) LIMIT 1), 'CONFLICT');`,
      'SELECT pg_sleep(0.35);',
      'COMMIT;',
    ].join('\n'));
  });
  const results = await Promise.all(operations);
  const outcomes = results.map((output) => output.split(/\s+/).find((line) => line === 'CONFLICT' || /^[0-9a-f-]{36}$/.test(line)));
  assert.equal(outcomes.filter((value) => value && value !== 'CONFLICT').length, 1);
  assert.equal(outcomes.filter((value) => value === 'CONFLICT').length, 1);
}

async function expireAfterAuthIntent(fixture, memberId, email) {
  await psql([
    'BEGIN;',
    'SET LOCAL ROLE service_role;',
    "SELECT set_config('request.jwt.claim.role', 'service_role', true);",
    `WITH reservation AS MATERIALIZED (
       SELECT operation_token FROM public.reserve_invitation(
         '${fixture.actorId}', 'staff', '${email}', '${memberId}', NULL
       )
     )
     SELECT public.mark_invitation_auth_started(operation_token) FROM reservation;`,
    'RESET ROLE;',
    `UPDATE private.invitation_reservations
       SET created_at = clock_timestamp() - interval '2 seconds',
           expires_at = clock_timestamp() - interval '1 second'
       WHERE team_member_id = '${memberId}' AND state = 'reserved';`,
    'COMMIT;',
  ].join('\n'));
}

async function raceExpectedConflicts(fixture, memberId, emails) {
  const results = await Promise.all(emails.map((email) => psql([
    'BEGIN;',
    'SET LOCAL ROLE service_role;',
    "SELECT set_config('request.jwt.claim.role', 'service_role', true);",
    `SELECT COALESCE((SELECT operation_token::text FROM public.reserve_invitation('${fixture.actorId}', 'staff', '${email}', '${memberId}', NULL) LIMIT 1), 'CONFLICT');`,
    'COMMIT;',
  ].join('\n'))));
  const outcomes = results.map((output) => output.split(/\s+/).find((line) => line === 'CONFLICT' || /^[0-9a-f-]{36}$/.test(line)));
  assert.deepEqual(outcomes, ['CONFLICT', 'CONFLICT']);
}

test('two concurrent reservations for one staff member cannot both win', { skip: !databaseUrl }, async () => {
  const members = [randomUUID(), randomUUID()];
  const fixture = await makeFixture(members);
  try {
    await raceReservations(fixture, members[0], ['same@example.test', 'same@example.test']);
    await raceReservations(fixture, members[1], ['first@example.test', 'different@example.test']);
    const winners = await psql(`SELECT count(*)::text FROM private.invitation_reservations WHERE team_member_id = '${members[0]}' AND state = 'reserved';`);
    assert.equal(winners, '1');
  } finally {
    await removeFixture(fixture);
  }
});

test('an expired reservation after Auth intent remains blocking for simultaneous requests', { skip: !databaseUrl }, async () => {
  const members = [randomUUID()];
  const fixture = await makeFixture(members);
  try {
    await expireAfterAuthIntent(fixture, members[0], 'in-flight@example.test');
    await raceExpectedConflicts(fixture, members[0], ['retry-a@example.test', 'retry-b@example.test']);
    const state = await psql(`SELECT state FROM private.invitation_reservations WHERE team_member_id = '${members[0]}';`);
    assert.equal(state, 'needs_reconciliation');
  } finally {
    await removeFixture(fixture);
  }
});
