import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isCanonicalPlatformAdmin } from './authorization.ts';

describe('canonical platform-admin authorization', () => {
  it('accepts only the canonical identity with a positively active profile', () => {
    assert.equal(isCanonicalPlatformAdmin(
      { email: ' DILNEYSANTOS.DEVELOPER@GMAIL.COM ' },
      { role: 'platform_admin', is_active: true },
    ), true);
  });

  it('denies an inactive canonical profile', () => {
    assert.equal(isCanonicalPlatformAdmin(
      { email: 'dilneysantos.developer@gmail.com' },
      { role: 'platform_admin', is_active: false },
    ), false);
  });

  it('denies a non-canonical profile even when its stored role is platform_admin', () => {
    assert.equal(isCanonicalPlatformAdmin(
      { email: 'other@example.com' },
      { role: 'platform_admin', is_active: true },
    ), false);
  });
});
