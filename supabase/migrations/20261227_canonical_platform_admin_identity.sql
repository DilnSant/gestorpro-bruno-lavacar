BEGIN;

CREATE OR REPLACE FUNCTION private.platform_admin_email()
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT 'dilneysantos.developer@gmail.com'::text;
$function$;

CREATE OR REPLACE FUNCTION private.is_canonical_platform_admin(p_user_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT COALESCE(
    (
      SELECT lower(btrim(u.email)) = private.platform_admin_email()
        AND p.role = 'platform_admin'
        AND p.is_active IS TRUE
      FROM auth.users AS u
      JOIN public.profiles AS p ON p.id = u.id
      WHERE u.id = CASE
        WHEN (SELECT auth.uid()) IS NULL THEN p_user_id
        ELSE (SELECT auth.uid())
      END
      LIMIT 1
    ),
    false
  );
$function$;

CREATE OR REPLACE FUNCTION private.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT CASE
    WHEN p.role = 'platform_admin'
      THEN CASE WHEN private.is_canonical_platform_admin(p.id) THEN p.role ELSE NULL END
    ELSE p.role
  END
  FROM public.profiles AS p
  WHERE p.id = (SELECT auth.uid())
    AND p.is_active IS TRUE
    AND (
      p.role <> 'staff'
      OR EXISTS (
        SELECT 1
        FROM public."TeamMember" AS tm
        WHERE tm.profile_id = p.id
          AND tm.company_id = p.company_id
          AND tm.active IS TRUE
      )
    )
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION private.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT COALESCE(private.current_app_role() = 'platform_admin', false);
$function$;

CREATE OR REPLACE FUNCTION private.prevent_unauthorized_platform_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF NEW.role = 'platform_admin'
     AND NOT EXISTS (
       SELECT 1
       FROM auth.users AS u
       WHERE u.id = NEW.id
         AND lower(btrim(u.email)) = private.platform_admin_email()
     ) THEN
    RAISE EXCEPTION 'Somente a identidade institucional autorizada pode ser platform_admin.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_profiles_platform_admin_guard ON public.profiles;
CREATE TRIGGER trg_profiles_platform_admin_guard
  BEFORE INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_unauthorized_platform_admin();

REVOKE ALL ON FUNCTION private.platform_admin_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.is_canonical_platform_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.prevent_unauthorized_platform_admin() FROM PUBLIC, anon, authenticated;

COMMIT;
