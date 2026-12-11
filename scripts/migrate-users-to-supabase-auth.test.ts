import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('./migrate-users-to-supabase-auth.ts', import.meta.url));

test('prints dry-run guidance without requiring credentials', () => {
  const result = spawnSync(
    process.execPath,
    ['--experimental-strip-types', script, '--help'],
    { encoding: 'utf8' },
  );

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Default mode is dry-run/);
  assert.doesNotMatch(result.stderr, /SUPABASE_SECRET|DATABASE_URL/);
});

test('refuses profile writes outside a sanitized target with verified backup', () => {
  const result = spawnSync(
    process.execPath,
    ['--experimental-strip-types', script, '--apply'],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        MIGRATION_ENVIRONMENT: 'production',
        MIGRATION_BACKUP_VERIFIED: 'false',
      },
    },
  );

  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /limited to a sanitized target with a verified backup/);
  assert.doesNotMatch(result.stderr, /SUPABASE|DATABASE_URL|example\.test/);
});
