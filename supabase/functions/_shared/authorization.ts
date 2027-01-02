export const CANONICAL_PLATFORM_ADMIN_EMAIL = 'dilneysantos.developer@gmail.com';

export type AuthIdentity = {
  id: string;
  email: string | null;
};

export type AuthorizationProfile = {
  role: string;
  is_active?: boolean;
};

export function normalizeAuthEmail(email: string | null | undefined): string {
  return email?.trim().toLowerCase() ?? '';
}

export function isCanonicalPlatformAdmin(
  identity: { email?: string | null } | null | undefined,
  profile: AuthorizationProfile | null | undefined,
): boolean {
  return normalizeAuthEmail(identity?.email) === CANONICAL_PLATFORM_ADMIN_EMAIL
    && profile?.role === 'platform_admin'
    && profile.is_active === true;
}
