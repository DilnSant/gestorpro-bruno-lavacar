BEGIN;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active boolean;

-- Backfill aprovado pelo dono em 2027-01-02: todos os usuários existentes
-- na data da aplicação permanecem ativos. Sem isto, o gate abaixo aborta
-- em qualquer banco que já tenha profiles (a coluna nasce nula).
UPDATE public.profiles
  SET is_active = true
  WHERE is_active IS NULL;

DO $profile_activation_backfill_gate$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE is_active IS NULL) THEN
    RAISE EXCEPTION
      'Backfill de profiles.is_active requer mapeamento aprovado da fonte histórica de ativação';
  END IF;
END;
$profile_activation_backfill_gate$;

ALTER TABLE public.profiles
  ALTER COLUMN is_active SET DEFAULT true,
  ALTER COLUMN is_active SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_id_company_id_unique
  ON public.profiles (id, company_id);

ALTER TABLE public."TeamMember"
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS profile_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS team_member_profile_id_unique
  ON public."TeamMember" (profile_id)
  WHERE profile_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS team_member_id_company_unique
  ON public."TeamMember" (id, company_id);

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public."TeamMember"'::regclass
      AND conname = 'team_member_profile_same_company_fk'
  ) THEN
    ALTER TABLE public."TeamMember"
      ADD CONSTRAINT team_member_profile_same_company_fk
      FOREIGN KEY (profile_id, company_id)
      REFERENCES public.profiles (id, company_id)
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'public."TeamMember"'::regclass
      AND c.conname = 'team_member_profile_same_company_fk'
      AND c.contype = 'f'
      AND c.confrelid = 'public.profiles'::regclass
      AND c.convalidated
      AND c.confdeltype = 'r'
      AND c.confupdtype = 'a'
      AND NOT c.condeferrable
      AND c.conkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.conrelid AND a.attname = 'profile_id'),
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.conrelid AND a.attname = 'company_id')
      ]::smallint[]
      AND c.confkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.confrelid AND a.attname = 'id'),
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.confrelid AND a.attname = 'company_id')
      ]::smallint[]
  ) THEN
    RAISE EXCEPTION 'incompatible TeamMember profile/company foreign key definition';
  END IF;
END;
$constraints$;

DO $team_access_index_shape_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index AS i
    WHERE i.indexrelid = 'public.profiles_id_company_id_unique'::regclass
      AND i.indrelid = 'public.profiles'::regclass
      AND i.indisunique AND i.indisvalid AND i.indpred IS NULL
      AND i.indimmediate
      AND i.indnkeyatts = 2 AND i.indnatts = 2
      AND ARRAY(
        SELECT a.attname::text
        FROM unnest(i.indkey) WITH ORDINALITY AS key(attnum, ordinality)
        JOIN pg_catalog.pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['id', 'company_id']::text[]
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index AS i
    WHERE i.indexrelid = 'public.team_member_profile_id_unique'::regclass
      AND i.indrelid = 'public."TeamMember"'::regclass
      AND i.indisunique AND i.indisvalid
      AND i.indimmediate
      AND i.indnkeyatts = 1 AND i.indnatts = 1
      AND ARRAY(
        SELECT a.attname::text
        FROM unnest(i.indkey) WITH ORDINALITY AS key(attnum, ordinality)
        JOIN pg_catalog.pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['profile_id']::text[]
      AND pg_catalog.regexp_replace(
        lower(pg_catalog.pg_get_expr(i.indpred, i.indrelid)), '[()[:space:]]', '', 'g'
      ) = 'profile_idisnotnull'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index AS i
    WHERE i.indexrelid = 'public.team_member_id_company_unique'::regclass
      AND i.indrelid = 'public."TeamMember"'::regclass
      AND i.indisunique AND i.indisvalid AND i.indpred IS NULL
      AND i.indimmediate
      AND i.indnkeyatts = 2 AND i.indnatts = 2
      AND ARRAY(
        SELECT a.attname::text
        FROM unnest(i.indkey) WITH ORDINALITY AS key(attnum, ordinality)
        JOIN pg_catalog.pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['id', 'company_id']::text[]
  ) THEN
    RAISE EXCEPTION 'incompatible team/profile unique index definition';
  END IF;
END;
$team_access_index_shape_guard$;

DO $team_access_column_types$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = 'public.profiles'::regclass AND a.attname = 'is_active'
      AND a.atttypid = 'pg_catalog.bool'::regtype AND a.attnotnull AND NOT a.attisdropped
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = 'public."TeamMember"'::regclass AND a.attname = 'email'
      AND a.atttypid = 'pg_catalog.text'::regtype AND NOT a.attisdropped
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = 'public."TeamMember"'::regclass AND a.attname = 'profile_id'
      AND a.atttypid = 'pg_catalog.uuid'::regtype AND NOT a.attisdropped
  ) THEN
    RAISE EXCEPTION 'incompatible profiles.is_active or TeamMember invitation column type';
  END IF;
END;
$team_access_column_types$;

DO $team_member_company_index_guard$
DECLARE
  v_index oid;
  v_columns text[];
BEGIN
  SELECT i.indexrelid, array_agg(a.attname ORDER BY key.ordinality)
  INTO v_index, v_columns
  FROM pg_catalog.pg_index AS i
  CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS key(attnum, ordinality)
  JOIN pg_catalog.pg_attribute AS a
    ON a.attrelid = i.indrelid AND a.attnum = key.attnum
  WHERE i.indrelid = 'public."TeamMember"'::regclass
    AND i.indexrelid = to_regclass('public.team_member_id_company_unique')
  GROUP BY i.indexrelid, i.indisunique;

  IF v_index IS NULL OR v_columns IS DISTINCT FROM ARRAY['id', 'company_id']::text[]
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_index AS i
       WHERE i.indexrelid = v_index AND i.indisunique AND i.indisvalid
     ) THEN
    RAISE EXCEPTION 'incompatible TeamMember company key definition';
  END IF;
END;
$team_member_company_index_guard$;

CREATE TABLE IF NOT EXISTS private.invitation_reservations (
  operation_token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_kind text NOT NULL,
  actor_user_id uuid NOT NULL,
  company_id text NOT NULL,
  team_member_id text,
  email_normalized text NOT NULL,
  state text NOT NULL DEFAULT 'reserved',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  auth_intent_at timestamptz,
  expected_auth_user_id uuid,
  auth_correlation_marker text,
  auth_user_id uuid,
  identity_source text,
  completed_team_member_id text,
  released_at timestamptz,
  consumed_at timestamptz,
  expired_at timestamptz,
  reconciliation_needed_at timestamptz,
  failure_stage text,
  failure_code text,
  CONSTRAINT invitation_reservation_operation_kind_check
    CHECK (operation_kind IN ('staff', 'company_admin')),
  CONSTRAINT invitation_reservation_email_normalized_check CHECK (
    email_normalized = lower(btrim(email_normalized))
    AND email_normalized ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  CONSTRAINT invitation_reservation_state_check
    CHECK (state IN ('reserved', 'consumed', 'released', 'expired', 'needs_reconciliation')),
  CONSTRAINT invitation_reservation_identity_source_check
    CHECK (identity_source IN ('created', 'preexisting_pending')),
  CONSTRAINT invitation_reservation_expiry_after_creation CHECK (expires_at > created_at),
  CONSTRAINT invitation_reservation_actor_fk
    FOREIGN KEY (actor_user_id) REFERENCES public.profiles(id) ON DELETE RESTRICT,
  CONSTRAINT invitation_reservation_company_fk
    FOREIGN KEY (company_id) REFERENCES public."Company"(id) ON DELETE RESTRICT,
  CONSTRAINT invitation_reservation_kind_member_shape CHECK (
    (operation_kind = 'staff'
      AND ((state IN ('reserved', 'needs_reconciliation') AND team_member_id IS NOT NULL)
        OR (state IN ('consumed', 'released', 'expired') AND team_member_id IS NULL)))
    OR (operation_kind = 'company_admin' AND team_member_id IS NULL)
  ),
  CONSTRAINT invitation_reservation_member_company_fk
    FOREIGN KEY (team_member_id, company_id)
    REFERENCES public."TeamMember" (id, company_id)
    ON DELETE RESTRICT
);

DO $invitation_reservation_shape_guard$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('operation_token', 'uuid'),
      ('operation_kind', 'text'),
      ('actor_user_id', 'uuid'),
      ('company_id', 'text'),
      ('team_member_id', 'text'),
      ('email_normalized', 'text'),
      ('state', 'text'),
      ('created_at', 'timestamp with time zone'),
      ('expires_at', 'timestamp with time zone'),
      ('auth_intent_at', 'timestamp with time zone'),
      ('expected_auth_user_id', 'uuid'),
      ('auth_correlation_marker', 'text'),
      ('auth_user_id', 'uuid'),
      ('identity_source', 'text'),
      ('completed_team_member_id', 'text'),
      ('released_at', 'timestamp with time zone'),
      ('consumed_at', 'timestamp with time zone'),
      ('expired_at', 'timestamp with time zone'),
      ('reconciliation_needed_at', 'timestamp with time zone'),
      ('failure_stage', 'text'),
      ('failure_code', 'text')
    ) AS expected(name, type_name)
    LEFT JOIN pg_catalog.pg_attribute AS actual
      ON actual.attrelid = 'private.invitation_reservations'::regclass
      AND actual.attname = expected.name
      AND actual.attnum > 0
      AND NOT actual.attisdropped
    LEFT JOIN pg_catalog.pg_type AS actual_type ON actual_type.oid = actual.atttypid
    WHERE actual.attnum IS NULL
       OR pg_catalog.format_type(actual.atttypid, actual.atttypmod) <> expected.type_name
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation table definition';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = 'private.invitation_reservations'::regclass
      AND a.attname IN (
        'operation_token', 'operation_kind', 'actor_user_id', 'company_id',
        'email_normalized', 'state', 'created_at', 'expires_at'
      )
      AND a.attnum > 0 AND NOT a.attisdropped AND NOT a.attnotnull
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservations_pkey' AND c.contype = 'p'
      AND c.conkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a
         WHERE a.attrelid = c.conrelid AND a.attname = 'operation_token')
      ]::smallint[]
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation primary key or required columns';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attrdef AS d
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = d.adrelid AND a.attnum = d.adnum
    WHERE d.adrelid = 'private.invitation_reservations'::regclass
      AND a.attname = 'operation_token'
      AND pg_catalog.pg_get_expr(d.adbin, d.adrelid) LIKE '%gen_random_uuid%'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attrdef AS d
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = d.adrelid AND a.attnum = d.adnum
    WHERE d.adrelid = 'private.invitation_reservations'::regclass
      AND a.attname = 'created_at'
      AND pg_catalog.pg_get_expr(d.adbin, d.adrelid) LIKE '%clock_timestamp%'
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation token or creation-time default';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservation_actor_fk'
      AND c.contype = 'f' AND c.confrelid = 'public.profiles'::regclass
      AND c.convalidated AND c.confdeltype = 'r'
      AND c.confupdtype = 'a' AND NOT c.condeferrable
      AND c.conkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.conrelid AND a.attname = 'actor_user_id')
      ]::smallint[]
      AND c.confkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.confrelid AND a.attname = 'id')
      ]::smallint[]
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservation_company_fk'
      AND c.contype = 'f' AND c.confrelid = 'public."Company"'::regclass
      AND c.convalidated AND c.confdeltype = 'r'
      AND c.confupdtype = 'a' AND NOT c.condeferrable
      AND c.conkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.conrelid AND a.attname = 'company_id')
      ]::smallint[]
      AND c.confkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.confrelid AND a.attname = 'id')
      ]::smallint[]
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation actor/company foreign key definition';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'private.invitation_reservations'::regclass
      AND conname = 'invitation_reservation_member_company_fk'
      AND contype = 'f'
      AND confrelid = 'public."TeamMember"'::regclass
      AND convalidated
      AND confdeltype = 'r'
      AND confupdtype = 'a'
      AND NOT condeferrable
      AND conkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = conrelid AND a.attname = 'team_member_id'),
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = conrelid AND a.attname = 'company_id')
      ]::smallint[]
      AND confkey = ARRAY[
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = confrelid AND a.attname = 'id'),
        (SELECT a.attnum FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = confrelid AND a.attname = 'company_id')
      ]::smallint[]
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation member/company constraint';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'private.invitation_reservations'::regclass
      AND conname = 'invitation_reservation_kind_member_shape'
      AND contype = 'c'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%needs_reconciliation%'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%consumed%'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%released%'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%expired%'
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation lifecycle constraint';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservation_operation_kind_check'
      AND c.contype = 'c' AND c.convalidated
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%staff%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%company_admin%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservation_email_normalized_check'
      AND c.contype = 'c' AND c.convalidated
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%lower%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%btrim%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%@%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservation_state_check'
      AND c.contype = 'c' AND c.convalidated
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%needs_reconciliation%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%consumed%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%released%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%expired%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservation_identity_source_check'
      AND c.contype = 'c' AND c.convalidated
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%created%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%preexisting_pending%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'private.invitation_reservations'::regclass
      AND c.conname = 'invitation_reservation_expiry_after_creation'
      AND c.contype = 'c' AND c.convalidated
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%expires_at%'
      AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%created_at%'
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation validation constraints';
  END IF;
END;
$invitation_reservation_shape_guard$;

ALTER TABLE private.invitation_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.invitation_reservations FROM PUBLIC, anon, authenticated, service_role;

CREATE UNIQUE INDEX IF NOT EXISTS invitation_reservations_team_member_active_uq
  ON private.invitation_reservations (team_member_id)
  WHERE team_member_id IS NOT NULL
    AND state IN ('reserved', 'needs_reconciliation');

CREATE UNIQUE INDEX IF NOT EXISTS invitation_reservations_email_active_uq
  ON private.invitation_reservations (email_normalized)
  WHERE state IN ('reserved', 'needs_reconciliation');

DO $invitation_reservation_index_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS i
    WHERE i.indexrelid = 'private.invitation_reservations_team_member_active_uq'::regclass
      AND i.indisunique AND i.indisvalid
      AND pg_catalog.pg_get_indexdef(i.indexrelid) LIKE '%(team_member_id)%'
      AND pg_catalog.pg_get_expr(i.indpred, i.indrelid) LIKE '%reserved%'
      AND pg_catalog.pg_get_expr(i.indpred, i.indrelid) LIKE '%needs_reconciliation%'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS i
    WHERE i.indexrelid = 'private.invitation_reservations_email_active_uq'::regclass
      AND i.indisunique AND i.indisvalid
      AND pg_catalog.pg_get_indexdef(i.indexrelid) LIKE '%(email_normalized)%'
      AND pg_catalog.pg_get_expr(i.indpred, i.indrelid) LIKE '%reserved%'
      AND pg_catalog.pg_get_expr(i.indpred, i.indrelid) LIKE '%needs_reconciliation%'
  ) THEN
    RAISE EXCEPTION 'incompatible invitation reservation unique index definition';
  END IF;
END;
$invitation_reservation_index_guard$;

CREATE OR REPLACE FUNCTION private.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p.role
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

CREATE OR REPLACE FUNCTION private.current_company_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p.company_id
  FROM public.profiles AS p
  JOIN public."Company" AS c ON c.id = p.company_id
  WHERE p.id = (SELECT auth.uid())
    AND p.is_active IS TRUE
    AND p.role IN ('company_admin', 'staff')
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
    AND c.status = 'active'
    AND c.deleted_at IS NULL
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION private.deactivate_staff_after_team_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF OLD.profile_id IS NOT NULL THEN
    UPDATE public.profiles
    SET is_active = false
    WHERE id = OLD.profile_id AND role = 'staff';
  END IF;
  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_linked_team_member_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_auth_email text;
  v_profile_company_id text;
  v_profile_role text;
  v_profile_active boolean;
  v_operation_token uuid;
BEGIN
  IF OLD.profile_id IS NOT NULL AND NEW.profile_id IS DISTINCT FROM OLD.profile_id THEN
    RAISE EXCEPTION 'A linked team member cannot be reassociated through a direct update.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.profile_id IS NOT NULL THEN
    SELECT lower(btrim(u.email))
    INTO v_auth_email
    FROM auth.users AS u
    WHERE u.id = NEW.profile_id;

    SELECT p.company_id, p.role, p.is_active
    INTO v_profile_company_id, v_profile_role, v_profile_active
    FROM public.profiles AS p
    WHERE p.id = NEW.profile_id;

    IF v_profile_company_id IS DISTINCT FROM NEW.company_id
       OR v_profile_role IS DISTINCT FROM 'staff'
       OR v_profile_active IS NOT TRUE THEN
      RAISE EXCEPTION 'A linked profile must be active staff in the same company.'
        USING ERRCODE = '23503';
    END IF;
    IF v_auth_email IS NULL
       OR (NULLIF(lower(btrim(NEW.email)), '') IS NOT NULL
         AND lower(btrim(NEW.email)) IS DISTINCT FROM v_auth_email) THEN
      RAISE EXCEPTION 'A linked team member email must match the linked Auth identity.'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.profile_id IS NULL THEN
      BEGIN
        v_operation_token := NULLIF(current_setting('gestorpro.invitation_operation_token', true), '')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        v_operation_token := NULL;
      END;
      IF v_operation_token IS NULL OR NOT EXISTS (
        SELECT 1 FROM private.invitation_reservations AS r
        WHERE r.operation_token = v_operation_token
          AND r.state = 'reserved'
          AND r.expires_at > clock_timestamp()
          AND r.team_member_id = NEW.id
          AND r.company_id = NEW.company_id
          AND r.auth_user_id = NEW.profile_id
          AND r.identity_source = 'created'
      ) THEN
        RAISE EXCEPTION 'A staff profile can only be linked by its active invitation operation.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_team_member_deactivate_profile ON public."TeamMember";
CREATE TRIGGER trg_team_member_deactivate_profile
  BEFORE DELETE ON public."TeamMember"
  FOR EACH ROW EXECUTE FUNCTION private.deactivate_staff_after_team_delete();

DROP TRIGGER IF EXISTS trg_team_member_link_guard ON public."TeamMember";
CREATE TRIGGER trg_team_member_link_guard
  BEFORE UPDATE OF profile_id, email ON public."TeamMember"
  FOR EACH ROW EXECUTE FUNCTION private.guard_linked_team_member_update();

CREATE OR REPLACE FUNCTION private.require_invitation_service_role()
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Invitation RPC requires the service role.'
      USING ERRCODE = '42501';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION private.has_active_staff_link(p_profile_id uuid, p_company_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_profile_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public."TeamMember" AS tm
      WHERE tm.profile_id = p_profile_id
        AND tm.company_id = p_company_id
        AND tm.active IS TRUE
    );
$function$;

CREATE OR REPLACE FUNCTION public.reserve_invitation(
  p_actor_user_id uuid,
  p_operation_kind text,
  p_email text,
  p_team_member_id text DEFAULT NULL,
  p_target_company_id text DEFAULT NULL
)
RETURNS TABLE(operation_token uuid, company_id text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_actor_role text;
  v_actor_company_id text;
  v_actor_active boolean;
  v_company_id text;
  v_member_email text;
  v_member_profile_id uuid;
  v_member_active boolean;
  v_lock_member_id text;
  v_existing record;
  v_new_token uuid;
  v_new_expires_at timestamptz;
BEGIN
  PERFORM private.require_invitation_service_role();
  IF p_actor_user_id IS NULL
     OR v_email = ''
     OR length(v_email) > 254
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Invalid invitation input.' USING ERRCODE = '22023';
  END IF;
  IF p_operation_kind IS NULL OR p_operation_kind NOT IN ('staff', 'company_admin') THEN
    RAISE EXCEPTION 'Invalid invitation operation.' USING ERRCODE = '22023';
  END IF;

  SELECT p.role, p.company_id, p.is_active
  INTO v_actor_role, v_actor_company_id, v_actor_active
  FROM public.profiles AS p
  WHERE p.id = p_actor_user_id
  FOR SHARE;
  IF NOT FOUND OR v_actor_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Invitation actor is not active.' USING ERRCODE = '42501';
  END IF;

  IF p_operation_kind = 'staff' THEN
    IF v_actor_role <> 'company_admin'
       OR v_actor_company_id IS NULL
       OR p_target_company_id IS NOT NULL
       OR p_team_member_id IS NULL THEN
      RAISE EXCEPTION 'Only a company administrator may reserve a staff invitation.'
        USING ERRCODE = '42501';
    END IF;
    v_company_id := v_actor_company_id;
  ELSE
    IF v_actor_role <> 'platform_admin'
       OR NOT private.is_canonical_platform_admin(p_actor_user_id)
       OR p_target_company_id IS NULL
       OR p_team_member_id IS NOT NULL THEN
      RAISE EXCEPTION 'Only the canonical platform administrator may reserve a company administrator invitation.'
        USING ERRCODE = '42501';
    END IF;
    v_company_id := p_target_company_id;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('gestorpro-invitation-email:' || v_email, 0)
  );

  PERFORM 1
  FROM public."Company" AS c
  WHERE c.id = v_company_id
    AND c.status = 'active'
    AND c.deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation company is unavailable.' USING ERRCODE = '42501';
  END IF;

  FOR v_lock_member_id IN
    SELECT DISTINCT tm.id
    FROM public."TeamMember" AS tm
    WHERE tm.id = p_team_member_id
       OR tm.id IN (
         SELECT r.team_member_id
         FROM private.invitation_reservations AS r
         WHERE r.email_normalized = v_email
           AND r.team_member_id IS NOT NULL
           AND r.state IN ('reserved', 'needs_reconciliation')
       )
    ORDER BY tm.id
  LOOP
    PERFORM 1
    FROM public."TeamMember" AS tm
    WHERE tm.id = v_lock_member_id
    FOR UPDATE;
  END LOOP;

  IF p_operation_kind = 'staff' THEN
    SELECT tm.email, tm.profile_id, tm.active
    INTO v_member_email, v_member_profile_id, v_member_active
    FROM public."TeamMember" AS tm
    WHERE tm.id = p_team_member_id
      AND tm.company_id = v_company_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Team member is not part of the authenticated company.'
        USING ERRCODE = '42501';
    END IF;
    IF v_member_active IS NOT TRUE OR v_member_profile_id IS NOT NULL THEN
      RAISE EXCEPTION 'Team member is inactive or already linked.' USING ERRCODE = '23505';
    END IF;
    IF NULLIF(lower(btrim(v_member_email)), '') IS NOT NULL
       AND lower(btrim(v_member_email)) <> v_email THEN
      RAISE EXCEPTION 'Invitation email does not match the saved team member email.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  FOR v_existing IN
    SELECT r.operation_token, r.state, r.expires_at, r.auth_intent_at,
           r.team_member_id, r.email_normalized
    FROM private.invitation_reservations AS r
    WHERE r.state IN ('reserved', 'needs_reconciliation')
      AND (
        r.email_normalized = v_email
        OR (p_team_member_id IS NOT NULL AND r.team_member_id = p_team_member_id)
      )
    ORDER BY r.operation_token
    FOR UPDATE
  LOOP
    IF v_existing.state IN ('reserved', 'needs_reconciliation')
       AND v_existing.expires_at <= clock_timestamp() THEN
      IF v_existing.auth_intent_at IS NULL THEN
        UPDATE private.invitation_reservations AS r
        SET state = 'expired', expired_at = clock_timestamp(), team_member_id = NULL
        WHERE r.operation_token = v_existing.operation_token;
      ELSE
        UPDATE private.invitation_reservations AS r
        SET state = 'needs_reconciliation',
            reconciliation_needed_at = clock_timestamp(),
            failure_stage = COALESCE(r.failure_stage, 'reservation-expiry'),
            failure_code = COALESCE(r.failure_code, 'auth-intent-expired')
        WHERE r.operation_token = v_existing.operation_token;
        RETURN;
      END IF;
    ELSE
      RETURN;
    END IF;
  END LOOP;

  INSERT INTO private.invitation_reservations AS created (
    operation_kind, actor_user_id, company_id, team_member_id,
    email_normalized, state, expires_at
  )
  VALUES (
    p_operation_kind, p_actor_user_id, v_company_id, p_team_member_id,
    v_email, 'reserved', clock_timestamp() + interval '10 minutes'
  )
  RETURNING created.operation_token, created.expires_at
  INTO v_new_token, v_new_expires_at;

  operation_token := v_new_token;
  company_id := v_company_id;
  expires_at := v_new_expires_at;
  RETURN NEXT;
EXCEPTION
  WHEN unique_violation THEN
    RETURN;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_invitation_auth_started(p_operation_token uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_reservation record;
  v_actor_role text;
  v_actor_company_id text;
  v_actor_active boolean;
  v_company_status text;
  v_company_deleted_at timestamptz;
  v_member_active boolean;
  v_member_profile_id uuid;
  v_member_email text;
  v_rows integer;
BEGIN
  PERFORM private.require_invitation_service_role();
  SELECT r.* INTO v_reservation
  FROM private.invitation_reservations AS r
  WHERE r.operation_token = p_operation_token;
  IF NOT FOUND OR v_reservation.state <> 'reserved' THEN RETURN false; END IF;

  SELECT p.role, p.company_id, p.is_active
  INTO v_actor_role, v_actor_company_id, v_actor_active
  FROM public.profiles AS p
  WHERE p.id = v_reservation.actor_user_id
  FOR SHARE;
  SELECT c.status, c.deleted_at
  INTO v_company_status, v_company_deleted_at
  FROM public."Company" AS c
  WHERE c.id = v_reservation.company_id
  FOR SHARE;
  IF v_reservation.operation_kind = 'staff' THEN
    SELECT tm.active, tm.profile_id, tm.email
    INTO v_member_active, v_member_profile_id, v_member_email
    FROM public."TeamMember" AS tm
    WHERE tm.id = v_reservation.team_member_id
      AND tm.company_id = v_reservation.company_id
    FOR UPDATE;
  END IF;
  SELECT r.* INTO v_reservation
  FROM private.invitation_reservations AS r
  WHERE r.operation_token = p_operation_token
  FOR UPDATE;
  IF NOT FOUND OR v_reservation.state <> 'reserved'
     OR v_reservation.expires_at <= clock_timestamp()
     OR v_reservation.auth_intent_at IS NOT NULL
     OR v_actor_active IS NOT TRUE
     OR v_company_status <> 'active'
     OR v_company_deleted_at IS NOT NULL THEN
    RETURN false;
  END IF;
  IF v_reservation.operation_kind = 'staff' THEN
    IF v_actor_role <> 'company_admin'
       OR v_actor_company_id IS DISTINCT FROM v_reservation.company_id
       OR v_member_active IS NOT TRUE
       OR v_member_profile_id IS NOT NULL
       OR (NULLIF(lower(btrim(v_member_email)), '') IS NOT NULL
         AND lower(btrim(v_member_email)) IS DISTINCT FROM v_reservation.email_normalized) THEN
      RETURN false;
    END IF;
  ELSIF v_actor_role <> 'platform_admin'
     OR NOT private.is_canonical_platform_admin(v_reservation.actor_user_id) THEN
    RETURN false;
  END IF;

  UPDATE private.invitation_reservations AS r
  SET auth_intent_at = clock_timestamp(),
      auth_correlation_marker = r.operation_token::text
  WHERE r.operation_token = p_operation_token
    AND r.state = 'reserved'
    AND r.auth_intent_at IS NULL
    AND r.expires_at > clock_timestamp();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_invitation_auth_result(
  p_operation_token uuid,
  p_auth_user_id uuid,
  p_identity_source text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_rows integer;
BEGIN
  PERFORM private.require_invitation_service_role();
  IF p_identity_source IS NULL OR p_identity_source NOT IN ('created', 'preexisting_pending') THEN
    RAISE EXCEPTION 'Invalid Auth identity source.' USING ERRCODE = '22023';
  END IF;
  UPDATE private.invitation_reservations AS r
  SET expected_auth_user_id = p_auth_user_id,
      auth_user_id = p_auth_user_id,
      identity_source = p_identity_source
  WHERE r.operation_token = p_operation_token
    AND r.state = 'reserved'
    AND r.auth_intent_at IS NOT NULL
    AND r.auth_correlation_marker = p_operation_token::text
    AND r.expires_at > clock_timestamp()
    AND (r.auth_user_id IS NULL OR r.auth_user_id = p_auth_user_id)
    AND EXISTS (
      SELECT 1 FROM auth.users AS u
      WHERE u.id = p_auth_user_id
        AND lower(btrim(u.email)) = r.email_normalized
        AND u.raw_app_meta_data ->> 'invitation_operation_token' = r.operation_token::text
    );
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.finalize_staff_invitation(
  p_operation_token uuid,
  p_auth_user_id uuid,
  p_display_name text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_reservation record;
  v_actor_role text;
  v_actor_company_id text;
  v_actor_active boolean;
  v_company_status text;
  v_company_deleted_at timestamptz;
  v_member_active boolean;
  v_member_profile_id uuid;
  v_member_email text;
  v_auth_email text;
  v_profile_company_id text;
  v_rows integer;
BEGIN
  PERFORM private.require_invitation_service_role();
  IF p_auth_user_id IS NULL OR NULLIF(btrim(p_display_name), '') IS NULL
     OR length(btrim(p_display_name)) > 120 THEN
    RAISE EXCEPTION 'Invalid final invitation data.' USING ERRCODE = '22023';
  END IF;
  SELECT r.* INTO v_reservation
  FROM private.invitation_reservations AS r
  WHERE r.operation_token = p_operation_token;
  IF NOT FOUND OR v_reservation.operation_kind <> 'staff' THEN
    RAISE EXCEPTION 'Staff invitation reservation is unavailable.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.company_id, p.is_active
  INTO v_actor_role, v_actor_company_id, v_actor_active
  FROM public.profiles AS p
  WHERE p.id = v_reservation.actor_user_id
  FOR SHARE;
  SELECT c.status, c.deleted_at
  INTO v_company_status, v_company_deleted_at
  FROM public."Company" AS c
  WHERE c.id = v_reservation.company_id
  FOR SHARE;
  SELECT tm.active, tm.profile_id, tm.email
  INTO v_member_active, v_member_profile_id, v_member_email
  FROM public."TeamMember" AS tm
  WHERE tm.id = v_reservation.team_member_id
    AND tm.company_id = v_reservation.company_id
  FOR UPDATE;
  SELECT r.* INTO v_reservation
  FROM private.invitation_reservations AS r
  WHERE r.operation_token = p_operation_token
  FOR UPDATE;

  SELECT lower(btrim(u.email))
  INTO v_auth_email
  FROM auth.users AS u
  WHERE u.id = p_auth_user_id
    AND u.raw_app_meta_data ->> 'invitation_operation_token' = p_operation_token::text
  FOR SHARE;
  IF v_reservation.state <> 'reserved'
     OR v_reservation.expires_at <= clock_timestamp()
     OR v_reservation.auth_intent_at IS NULL
     OR v_reservation.auth_user_id IS DISTINCT FROM p_auth_user_id
     OR v_reservation.identity_source IS DISTINCT FROM 'created'
     OR v_reservation.company_id IS DISTINCT FROM v_actor_company_id
     OR v_actor_role <> 'company_admin'
     OR v_actor_active IS NOT TRUE
     OR v_company_status <> 'active'
     OR v_company_deleted_at IS NOT NULL
     OR v_member_active IS NOT TRUE
     OR v_member_profile_id IS NOT NULL
     OR v_auth_email IS DISTINCT FROM v_reservation.email_normalized
     OR (NULLIF(lower(btrim(v_member_email)), '') IS NOT NULL
       AND lower(btrim(v_member_email)) IS DISTINCT FROM v_reservation.email_normalized) THEN
    RAISE EXCEPTION 'Staff invitation preconditions changed before finalization.' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.profiles AS existing (id, display_name, role, company_id, is_active)
  VALUES (p_auth_user_id, btrim(p_display_name), 'staff', v_reservation.company_id, true)
  ON CONFLICT (id) DO UPDATE
  SET display_name = EXCLUDED.display_name
  WHERE existing.role = 'staff'
    AND existing.company_id = EXCLUDED.company_id
    AND existing.is_active IS TRUE;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Existing profile is not an active staff profile in the reserved company.' USING ERRCODE = '23505';
  END IF;
  SELECT p.company_id INTO v_profile_company_id
  FROM public.profiles AS p
  WHERE p.id = p_auth_user_id AND p.role = 'staff' AND p.is_active IS TRUE;
  IF v_profile_company_id IS DISTINCT FROM v_reservation.company_id THEN
    RAISE EXCEPTION 'Created staff profile does not match the reserved company.' USING ERRCODE = '23503';
  END IF;

  PERFORM pg_catalog.set_config('gestorpro.invitation_operation_token', p_operation_token::text, true);
  UPDATE public."TeamMember" AS tm
  SET profile_id = p_auth_user_id
  WHERE tm.id = v_reservation.team_member_id
    AND tm.company_id = v_reservation.company_id
    AND tm.active IS TRUE
    AND tm.profile_id IS NULL
    AND (NULLIF(lower(btrim(tm.email)), '') IS NULL
      OR lower(btrim(tm.email)) = v_reservation.email_normalized);
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Team member association did not complete.' USING ERRCODE = '23505';
  END IF;

  UPDATE private.invitation_reservations AS r
  SET state = 'consumed', consumed_at = clock_timestamp(),
      completed_team_member_id = r.team_member_id, team_member_id = NULL
  WHERE r.operation_token = p_operation_token
    AND r.state = 'reserved'
    AND r.auth_user_id = p_auth_user_id
    AND r.expires_at > clock_timestamp();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Invitation reservation could not be consumed.' USING ERRCODE = '40001';
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.finalize_company_admin_invitation(
  p_operation_token uuid,
  p_auth_user_id uuid,
  p_display_name text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_reservation record;
  v_actor_role text;
  v_actor_active boolean;
  v_company_status text;
  v_company_deleted_at timestamptz;
  v_auth_email text;
  v_rows integer;
BEGIN
  PERFORM private.require_invitation_service_role();
  IF p_auth_user_id IS NULL OR NULLIF(btrim(p_display_name), '') IS NULL
     OR length(btrim(p_display_name)) > 120 THEN
    RAISE EXCEPTION 'Invalid final invitation data.' USING ERRCODE = '22023';
  END IF;
  SELECT r.* INTO v_reservation
  FROM private.invitation_reservations AS r
  WHERE r.operation_token = p_operation_token;
  IF NOT FOUND OR v_reservation.operation_kind <> 'company_admin' THEN
    RAISE EXCEPTION 'Company administrator invitation reservation is unavailable.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.is_active
  INTO v_actor_role, v_actor_active
  FROM public.profiles AS p
  WHERE p.id = v_reservation.actor_user_id
  FOR SHARE;
  SELECT c.status, c.deleted_at
  INTO v_company_status, v_company_deleted_at
  FROM public."Company" AS c
  WHERE c.id = v_reservation.company_id
  FOR SHARE;
  SELECT r.* INTO v_reservation
  FROM private.invitation_reservations AS r
  WHERE r.operation_token = p_operation_token
  FOR UPDATE;

  SELECT lower(btrim(u.email))
  INTO v_auth_email
  FROM auth.users AS u
  WHERE u.id = p_auth_user_id
    AND u.raw_app_meta_data ->> 'invitation_operation_token' = p_operation_token::text
  FOR SHARE;
  IF v_reservation.state <> 'reserved'
     OR v_reservation.expires_at <= clock_timestamp()
     OR v_reservation.auth_intent_at IS NULL
     OR v_reservation.auth_user_id IS DISTINCT FROM p_auth_user_id
     OR v_reservation.identity_source IS DISTINCT FROM 'created'
     OR v_actor_role <> 'platform_admin'
     OR v_actor_active IS NOT TRUE
     OR NOT private.is_canonical_platform_admin(v_reservation.actor_user_id)
     OR v_company_status <> 'active'
     OR v_company_deleted_at IS NOT NULL
     OR v_auth_email IS DISTINCT FROM v_reservation.email_normalized THEN
    RAISE EXCEPTION 'Company administrator invitation preconditions changed before finalization.' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles AS p WHERE p.id = p_auth_user_id) THEN
    RAISE EXCEPTION 'Auth identity already has a profile.' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.profiles (id, display_name, role, company_id, is_active)
  VALUES (p_auth_user_id, btrim(p_display_name), 'company_admin', v_reservation.company_id, true);
  UPDATE private.invitation_reservations AS r
  SET state = 'consumed', consumed_at = clock_timestamp()
  WHERE r.operation_token = p_operation_token
    AND r.state = 'reserved'
    AND r.auth_user_id = p_auth_user_id
    AND r.expires_at > clock_timestamp();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Invitation reservation could not be consumed.' USING ERRCODE = '40001';
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.verify_invitation_finalized(
  p_operation_token uuid,
  p_auth_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_reservation record;
BEGIN
  PERFORM private.require_invitation_service_role();
  SELECT r.* INTO v_reservation
  FROM private.invitation_reservations AS r
  WHERE r.operation_token = p_operation_token;
  IF NOT FOUND OR v_reservation.state <> 'consumed'
     OR v_reservation.auth_user_id IS DISTINCT FROM p_auth_user_id
     OR v_reservation.identity_source IS DISTINCT FROM 'created' THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.users AS u
    WHERE u.id = p_auth_user_id
      AND lower(btrim(u.email)) = v_reservation.email_normalized
      AND u.raw_app_meta_data ->> 'invitation_operation_token' = p_operation_token::text
  ) THEN
    RETURN false;
  END IF;
  IF v_reservation.operation_kind = 'staff' THEN
    RETURN v_reservation.completed_team_member_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        JOIN public."Company" AS c
          ON c.id = v_reservation.company_id
         AND c.status = 'active'
         AND c.deleted_at IS NULL
        JOIN public."TeamMember" AS tm
          ON tm.profile_id = p.id
         AND tm.id = v_reservation.completed_team_member_id
         AND tm.company_id = v_reservation.company_id
        WHERE p.id = p_auth_user_id
          AND p.role = 'staff'
          AND p.company_id = v_reservation.company_id
          AND p.is_active IS TRUE
          AND tm.active IS TRUE
      );
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles AS p
    JOIN public."Company" AS c
      ON c.id = v_reservation.company_id
     AND c.status = 'active'
     AND c.deleted_at IS NULL
    WHERE p.id = p_auth_user_id
      AND p.role = 'company_admin'
      AND p.company_id = v_reservation.company_id
      AND p.is_active IS TRUE
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.release_invitation_reservation(
  p_operation_token uuid,
  p_auth_identity_absent boolean,
  p_failure_stage text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_rows integer;
BEGIN
  PERFORM private.require_invitation_service_role();
  IF p_failure_stage IS NULL
     OR p_failure_stage NOT IN ('prepare', 'auth-start', 'auth-rejected', 'auth-invite', 'auth-result', 'finalize', 'release') THEN
    RAISE EXCEPTION 'Invalid reservation failure stage.' USING ERRCODE = '22023';
  END IF;
  UPDATE private.invitation_reservations AS r
  SET state = 'released', released_at = clock_timestamp(),
      failure_stage = p_failure_stage, team_member_id = NULL
  WHERE r.operation_token = p_operation_token
    AND r.state IN ('reserved', 'needs_reconciliation')
    AND (r.auth_intent_at IS NULL OR p_auth_identity_absent IS TRUE);
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_invitation_reconciliation(
  p_operation_token uuid,
  p_failure_stage text,
  p_failure_code text,
  p_auth_user_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_rows integer;
BEGIN
  PERFORM private.require_invitation_service_role();
  IF p_failure_stage IS NULL OR p_failure_code IS NULL
     OR p_failure_stage NOT IN ('release', 'auth-invite', 'auth-result', 'finalize')
     OR p_failure_code NOT IN (
       'release_failed', 'auth_outcome_unknown', 'cleanup_unconfirmed', 'auth_identity_retained',
       'finalization_unconfirmed', 'preexisting_identity_retained'
     ) THEN
    RAISE EXCEPTION 'Invalid invitation reconciliation metadata.' USING ERRCODE = '22023';
  END IF;
  UPDATE private.invitation_reservations AS r
  SET state = CASE WHEN r.auth_intent_at IS NULL THEN 'reserved' ELSE 'needs_reconciliation' END,
      reconciliation_needed_at = CASE
        WHEN r.auth_intent_at IS NULL THEN NULL
        ELSE COALESCE(r.reconciliation_needed_at, clock_timestamp())
      END,
      failure_stage = p_failure_stage,
      failure_code = p_failure_code,
      auth_user_id = COALESCE(p_auth_user_id, r.auth_user_id),
      expected_auth_user_id = COALESCE(p_auth_user_id, r.expected_auth_user_id)
  WHERE r.operation_token = p_operation_token
    AND r.state IN ('reserved', 'needs_reconciliation');
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;

DO $invitation_rpc_overload_guard$
BEGIN
  IF EXISTS (
    SELECT p.proname
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'reserve_invitation', 'mark_invitation_auth_started', 'record_invitation_auth_result',
        'finalize_staff_invitation', 'finalize_company_admin_invitation',
        'verify_invitation_finalized', 'release_invitation_reservation',
        'mark_invitation_reconciliation'
      )
    GROUP BY p.proname
    HAVING count(*) <> 1
  ) THEN
    RAISE EXCEPTION 'unexpected overloaded invitation RPC definition';
  END IF;
END;
$invitation_rpc_overload_guard$;

REVOKE ALL ON FUNCTION private.current_app_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.current_company_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.deactivate_staff_after_team_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_linked_team_member_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.require_invitation_service_role() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.has_active_staff_link(uuid, text) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_company_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_active_staff_link(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reserve_invitation(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_invitation_auth_started(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_invitation_auth_result(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_staff_invitation(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_company_admin_invitation(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_invitation_finalized(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_invitation_reservation(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_invitation_reconciliation(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_invitation(uuid, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_invitation_auth_started(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_invitation_auth_result(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_staff_invitation(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_company_admin_invitation(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_invitation_finalized(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_invitation_reservation(uuid, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_invitation_reconciliation(uuid, text, text, uuid) TO service_role;

DROP POLICY IF EXISTS profiles_read_self_or_platform ON public.profiles;
CREATE POLICY profiles_read_self_or_platform
  ON public.profiles FOR SELECT TO authenticated
  USING (
    (id = (SELECT auth.uid())
      AND (role <> 'staff' OR (is_active IS TRUE AND private.has_active_staff_link(id, company_id))))
    OR (SELECT private.is_platform_admin())
  );

REVOKE ALL ON TABLE public."TeamMember" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public."TeamMember" TO authenticated;
GRANT INSERT (company_id, name, role, email, phone, commission_percent, active)
  ON public."TeamMember" TO authenticated;
GRANT UPDATE (name, role, email, phone, commission_percent, active)
  ON public."TeamMember" TO authenticated;

DO $invitation_access_guard$
BEGIN
  IF has_table_privilege('authenticated', 'public."TeamMember"', 'UPDATE')
     OR has_table_privilege('authenticated', 'public."TeamMember"', 'INSERT')
     OR has_column_privilege('authenticated', 'public."TeamMember"', 'profile_id', 'UPDATE')
     OR has_column_privilege('authenticated', 'public."TeamMember"', 'profile_id', 'INSERT')
     OR has_table_privilege('service_role', 'public."TeamMember"', 'SELECT')
     OR has_table_privilege('service_role', 'public."TeamMember"', 'UPDATE')
     OR has_table_privilege('service_role', 'public."TeamMember"', 'INSERT')
     OR has_table_privilege('service_role', 'public."TeamMember"', 'DELETE') THEN
    RAISE EXCEPTION 'TeamMember direct link-write privileges must remain revoked';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'private.invitation_reservations'::regclass) THEN
    RAISE EXCEPTION 'invitation reservation RLS must remain enabled';
  END IF;
END;
$invitation_access_guard$;

COMMIT;
