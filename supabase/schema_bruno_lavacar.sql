-- Bruno Lava Car - Estetica Automotiva
-- Bootstrap schema for Supabase SQL Editor. Run against a fresh Supabase project.
-- Prisma model/table and legacy camelCase timestamp names are preserved where useful.
-- Supabase Auth replaces Prisma User: passwords are never copied into public tables.
-- All monetary columns are integer cents. Storage objects are private.

BEGIN;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.bruno_lavacar_schema_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  version text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE private.bruno_lavacar_schema_state
  FROM PUBLIC, anon, authenticated;

DO $preflight$
DECLARE
  v_existing_tables text[];
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM private.bruno_lavacar_schema_state
    WHERE singleton AND version = 'v1'
  ) THEN
    SELECT array_agg(t.table_name ORDER BY t.table_name)
    INTO v_existing_tables
    FROM (
      VALUES
        ('profiles'),
        ('Company'),
        ('Client'),
        ('Vehicle'),
        ('CatalogItem'),
        ('TeamMember'),
        ('Note'),
        ('Quote'),
        ('QuoteItem'),
        ('ServiceOrder'),
        ('ServiceOrderItem'),
        ('ServiceOrderResponsible')
    ) AS t(table_name)
    WHERE to_regclass(format('public.%I', t.table_name)) IS NOT NULL;

    IF v_existing_tables IS NOT NULL THEN
      RAISE EXCEPTION
        'Existing business schema detected (%). Use a reviewed upgrade migration instead of this fresh-project bootstrap.',
        array_to_string(v_existing_tables, ', ');
    END IF;
  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public."Company" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  name text NOT NULL,
  trade_name text,
  legal_name text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'pending')),
  deleted_at timestamptz,
  logo_storage_key text,
  -- Legacy field retained for import compatibility; new code stores a Storage key above.
  logo_url text,
  primary_color text NOT NULL DEFAULT '#22C55E',
  slogan text DEFAULT 'Estética Automotiva',
  phone text,
  email text,
  address text,
  city_state text DEFAULT 'Florianópolis / SC',
  website text DEFAULT 'https://www.brunolavacar.com.br/',
  instagram text DEFAULT '@bruno_lavacar',
  facebook text DEFAULT '/brunolavacarfloripa',
  cnpj text UNIQUE,
  domain text UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_id_nonempty CHECK (length(btrim(id)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS company_cnpj_digits_unique
  ON public."Company" ((regexp_replace(cnpj, '[^0-9]', '', 'g')))
  WHERE cnpj IS NOT NULL AND regexp_replace(cnpj, '[^0-9]', '', 'g') <> '';

CREATE TABLE IF NOT EXISTS private.document_counters (
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('service_order', 'quote')),
  last_number bigint NOT NULL CHECK (last_number >= 0),
  PRIMARY KEY (company_id, document_type)
);
REVOKE ALL ON TABLE private.document_counters FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('platform_admin', 'company_admin', 'staff')),
  company_id text REFERENCES public."Company"(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_role_company_consistency CHECK (
    (role = 'platform_admin' AND company_id IS NULL)
    OR (role IN ('company_admin', 'staff') AND company_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_id_company_id_unique
  ON public.profiles (id, company_id);

CREATE TABLE IF NOT EXISTS public."Client" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  name text NOT NULL,
  cpf_cnpj text,
  phone text,
  email text,
  address text,
  notes text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT client_id_company_unique UNIQUE (id, company_id),
  CONSTRAINT client_company_cpf_unique UNIQUE (company_id, cpf_cnpj)
);

CREATE TABLE IF NOT EXISTS public."Vehicle" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  plate text NOT NULL,
  brand text,
  model text,
  year integer,
  color text,
  porte text,
  km integer,
  chassis text,
  notes text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vehicle_id_company_unique UNIQUE (id, company_id),
  CONSTRAINT vehicle_company_plate_unique UNIQUE (company_id, plate),
  CONSTRAINT vehicle_client_same_company_fk
    FOREIGN KEY (client_id, company_id)
    REFERENCES public."Client"(id, company_id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public."CatalogItem" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'servico' CHECK (type IN ('servico', 'produto')),
  category text NOT NULL DEFAULT 'Lavagem',
  description text,
  unit_price_cents integer NOT NULL DEFAULT 0 CHECK (unit_price_cents >= 0),
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  active boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalog_item_id_company_unique UNIQUE (id, company_id)
);

CREATE TABLE IF NOT EXISTS public."TeamMember" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL,
  email text,
  profile_id uuid,
  phone text,
  commission_percent double precision NOT NULL DEFAULT 0
    CHECK (commission_percent >= 0 AND commission_percent <= 100),
  active boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT team_member_id_company_unique UNIQUE (id, company_id),
  CONSTRAINT team_member_profile_same_company_fk
    FOREIGN KEY (profile_id, company_id)
    REFERENCES public.profiles (id, company_id)
    ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS team_member_profile_id_unique
  ON public."TeamMember" (profile_id) WHERE profile_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public."Upload" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  uploaded_by text,
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL DEFAULT 0
    CHECK (size_bytes >= 0 AND size_bytes <= 10485760),
  checksum_sha256 text,
  deleted_at timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public."Note" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text,
  type text NOT NULL DEFAULT 'general'
    CHECK (type IN ('general', 'service_order', 'client', 'vehicle')),
  related_id text,
  file_urls text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT note_id_company_unique UNIQUE (id, company_id)
);

CREATE TABLE IF NOT EXISTS public."Quote" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  quote_number text NOT NULL,
  client_id text NOT NULL,
  vehicle_id text NOT NULL,
  client_name_snapshot text NOT NULL,
  vehicle_plate_snapshot text NOT NULL,
  vehicle_desc_snapshot text NOT NULL,
  client_phone_snapshot text,
  vehicle_color_snapshot text,
  vehicle_porte_snapshot text,
  vehicle_km_snapshot integer,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'approved', 'rejected', 'converted')),
  valid_until timestamptz,
  checklist_avarias text,
  payment_method text,
  description text,
  notes text,
  labor_total_cents integer NOT NULL DEFAULT 0 CHECK (labor_total_cents >= 0),
  parts_total_cents integer NOT NULL DEFAULT 0 CHECK (parts_total_cents >= 0),
  discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_amount_cents integer NOT NULL DEFAULT 0 CHECK (total_amount_cents >= 0),
  converted_to text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quote_id_company_unique UNIQUE (id, company_id),
  CONSTRAINT quote_company_number_unique UNIQUE (company_id, quote_number),
  CONSTRAINT quote_converted_status_link CHECK (
    (status = 'converted') = (converted_to IS NOT NULL)
  ),
  CONSTRAINT quote_client_same_company_fk
    FOREIGN KEY (client_id, company_id)
    REFERENCES public."Client"(id, company_id)
    ON DELETE RESTRICT,
  CONSTRAINT quote_vehicle_same_company_fk
    FOREIGN KEY (vehicle_id, company_id)
    REFERENCES public."Vehicle"(id, company_id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public."QuoteItem" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  quote_id text NOT NULL,
  type text NOT NULL CHECK (type IN ('service', 'part')),
  catalog_item_id text,
  description text NOT NULL,
  quantity numeric(12, 3) NOT NULL DEFAULT 1
    CHECK (quantity > 0 AND quantity <= 1000000),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  total_cents integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quote_item_quote_same_company_fk
    FOREIGN KEY (quote_id, company_id)
    REFERENCES public."Quote"(id, company_id)
    ON DELETE CASCADE
);

ALTER TABLE public."Quote"
  ADD COLUMN IF NOT EXISTS converted_to text;

CREATE TABLE IF NOT EXISTS public."ServiceOrder" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  client_id text NOT NULL,
  vehicle_id text NOT NULL,
  client_name_snapshot text NOT NULL,
  vehicle_plate_snapshot text NOT NULL,
  vehicle_desc_snapshot text NOT NULL,
  client_phone_snapshot text,
  vehicle_color_snapshot text,
  vehicle_porte_snapshot text,
  vehicle_km_snapshot integer,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'waiting_parts', 'completed', 'delivered', 'cancelled')),
  entry_date timestamptz,
  entry_time text,
  estimated_date timestamptz,
  completion_date timestamptz,
  checklist_avarias text,
  payment_method text,
  description text,
  notes text,
  labor_total_cents integer NOT NULL DEFAULT 0 CHECK (labor_total_cents >= 0),
  parts_total_cents integer NOT NULL DEFAULT 0 CHECK (parts_total_cents >= 0),
  discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_amount_cents integer NOT NULL DEFAULT 0 CHECK (total_amount_cents >= 0),
  from_quote_id text,
  created_by_id text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_order_id_company_unique UNIQUE (id, company_id),
  CONSTRAINT service_order_company_number_unique UNIQUE (company_id, order_number),
  CONSTRAINT service_order_from_quote_unique UNIQUE (from_quote_id),
  CONSTRAINT service_order_client_same_company_fk
    FOREIGN KEY (client_id, company_id)
    REFERENCES public."Client"(id, company_id)
    ON DELETE RESTRICT,
  CONSTRAINT service_order_vehicle_same_company_fk
    FOREIGN KEY (vehicle_id, company_id)
    REFERENCES public."Vehicle"(id, company_id)
    ON DELETE RESTRICT,
  CONSTRAINT service_order_quote_same_company_fk
    FOREIGN KEY (from_quote_id, company_id)
    REFERENCES public."Quote"(id, company_id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS quote_converted_to_unique_idx
  ON public."Quote" (converted_to)
  WHERE converted_to IS NOT NULL;

CREATE TABLE IF NOT EXISTS public."ServiceOrderItem" (
  id text PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  service_order_id text NOT NULL,
  type text NOT NULL CHECK (type IN ('service', 'part')),
  catalog_item_id text,
  description text NOT NULL,
  quantity numeric(12, 3) NOT NULL DEFAULT 1
    CHECK (quantity > 0 AND quantity <= 1000000),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  total_cents integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_order_item_order_same_company_fk
    FOREIGN KEY (service_order_id, company_id)
    REFERENCES public."ServiceOrder"(id, company_id)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public."ServiceOrderResponsible" (
  company_id text NOT NULL REFERENCES public."Company"(id) ON DELETE CASCADE,
  service_order_id text NOT NULL,
  team_member_id text NOT NULL,
  CONSTRAINT service_order_responsible_pk PRIMARY KEY (service_order_id, team_member_id),
  CONSTRAINT service_order_responsible_order_same_company_fk
    FOREIGN KEY (service_order_id, company_id)
    REFERENCES public."ServiceOrder"(id, company_id)
    ON DELETE CASCADE,
  CONSTRAINT service_order_responsible_member_same_company_fk
    FOREIGN KEY (team_member_id, company_id)
    REFERENCES public."TeamMember"(id, company_id)
    ON DELETE CASCADE
);

ALTER TABLE public."ServiceOrder"
  ADD COLUMN IF NOT EXISTS created_by_id text;

CREATE INDEX IF NOT EXISTS profiles_company_id_idx
  ON public.profiles (company_id);
CREATE INDEX IF NOT EXISTS client_company_id_idx
  ON public."Client" (company_id);
CREATE INDEX IF NOT EXISTS client_company_name_idx
  ON public."Client" (company_id, name);
CREATE INDEX IF NOT EXISTS vehicle_company_id_idx
  ON public."Vehicle" (company_id);
CREATE INDEX IF NOT EXISTS vehicle_client_id_idx
  ON public."Vehicle" (client_id);
CREATE INDEX IF NOT EXISTS catalog_item_company_id_idx
  ON public."CatalogItem" (company_id);
CREATE INDEX IF NOT EXISTS catalog_item_company_type_idx
  ON public."CatalogItem" (company_id, type);
CREATE INDEX IF NOT EXISTS team_member_company_id_idx
  ON public."TeamMember" (company_id);
CREATE INDEX IF NOT EXISTS upload_company_id_idx
  ON public."Upload" (company_id);
CREATE INDEX IF NOT EXISTS upload_company_deleted_at_idx
  ON public."Upload" (company_id, deleted_at);
CREATE INDEX IF NOT EXISTS note_company_id_idx
  ON public."Note" (company_id);
CREATE INDEX IF NOT EXISTS note_company_type_idx
  ON public."Note" (company_id, type);
CREATE INDEX IF NOT EXISTS note_related_id_idx
  ON public."Note" (related_id);
CREATE INDEX IF NOT EXISTS quote_company_id_idx
  ON public."Quote" (company_id);
CREATE INDEX IF NOT EXISTS quote_company_status_idx
  ON public."Quote" (company_id, status);
CREATE INDEX IF NOT EXISTS quote_client_id_idx
  ON public."Quote" (client_id);
CREATE INDEX IF NOT EXISTS quote_vehicle_id_idx
  ON public."Quote" (vehicle_id);
CREATE INDEX IF NOT EXISTS quote_item_id_idx
  ON public."QuoteItem" (quote_id);
CREATE INDEX IF NOT EXISTS quote_item_company_type_idx
  ON public."QuoteItem" (company_id, type);
CREATE INDEX IF NOT EXISTS service_order_company_id_idx
  ON public."ServiceOrder" (company_id);
CREATE INDEX IF NOT EXISTS service_order_company_status_idx
  ON public."ServiceOrder" (company_id, status);
CREATE INDEX IF NOT EXISTS service_order_company_entry_date_idx
  ON public."ServiceOrder" (company_id, entry_date);
CREATE INDEX IF NOT EXISTS service_order_client_id_idx
  ON public."ServiceOrder" (client_id);
CREATE INDEX IF NOT EXISTS service_order_vehicle_id_idx
  ON public."ServiceOrder" (vehicle_id);
CREATE INDEX IF NOT EXISTS service_order_created_by_idx
  ON public."ServiceOrder" (company_id, created_by_id);
CREATE INDEX IF NOT EXISTS service_order_item_order_id_idx
  ON public."ServiceOrderItem" (service_order_id);
CREATE INDEX IF NOT EXISTS service_order_item_company_type_idx
  ON public."ServiceOrderItem" (company_id, type);
CREATE INDEX IF NOT EXISTS service_order_responsible_member_idx
  ON public."ServiceOrderResponsible" (team_member_id);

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
      OR NOT EXISTS (SELECT 1 FROM public."TeamMember" AS tm WHERE tm.profile_id = p.id)
      OR EXISTS (SELECT 1 FROM public."TeamMember" AS tm WHERE tm.profile_id = p.id AND tm.active)
    )
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION private.current_company_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT p.company_id
  FROM public.profiles AS p
  JOIN public."Company" AS c ON c.id = p.company_id
  WHERE p.id = (SELECT auth.uid())
    AND p.is_active
    AND p.role IN ('company_admin', 'staff')
    AND (
      p.role <> 'staff'
      OR NOT EXISTS (SELECT 1 FROM public."TeamMember" AS tm WHERE tm.profile_id = p.id)
      OR EXISTS (SELECT 1 FROM public."TeamMember" AS tm WHERE tm.profile_id = p.id AND tm.active)
    )
    AND c.status = 'active'
    AND c.deleted_at IS NULL
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION private.deactivate_staff_after_team_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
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

DROP TRIGGER IF EXISTS trg_team_member_deactivate_profile ON public."TeamMember";
CREATE TRIGGER trg_team_member_deactivate_profile
  BEFORE DELETE ON public."TeamMember"
  FOR EACH ROW EXECUTE FUNCTION private.deactivate_staff_after_team_delete();

CREATE OR REPLACE FUNCTION private.protect_company_platform_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF private.current_app_role() = 'company_admin'
    AND (NEW.status IS DISTINCT FROM OLD.status
      OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at) THEN
    RAISE EXCEPTION 'Somente a administração da plataforma pode alterar a situação da empresa.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_company_platform_fields ON public."Company";
CREATE TRIGGER trg_company_platform_fields
  BEFORE UPDATE ON public."Company"
  FOR EACH ROW
  EXECUTE FUNCTION private.protect_company_platform_fields();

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

CREATE OR REPLACE FUNCTION private.can_manage_company(p_company_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND (
      private.is_platform_admin()
      OR (
        private.current_app_role() = 'company_admin'
        AND private.current_company_id() = p_company_id
      )
    );
$function$;

CREATE OR REPLACE FUNCTION private.can_read_service_order(
  p_service_order_id text,
  p_company_id text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public."ServiceOrder" AS so
      WHERE so.id = p_service_order_id
        AND so.company_id = p_company_id
        AND (
          private.is_platform_admin()
          OR (
            private.current_company_id() = so.company_id
            AND (
              private.current_app_role() = 'company_admin'
              OR (
                private.current_app_role() = 'staff'
                AND so.created_by_id = (SELECT auth.uid())::text
              )
            )
          )
        )
    );
$function$;

CREATE OR REPLACE FUNCTION private.enforce_company_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_role text;
  v_company_id text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;

  v_role := private.current_app_role();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Perfil autenticado não provisionado.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'Não é permitido transferir registros entre empresas.'
      USING ERRCODE = '42501';
  END IF;

  IF v_role = 'platform_admin' THEN
    IF NEW.company_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public."Company" AS c WHERE c.id = NEW.company_id
    ) THEN
      RAISE EXCEPTION 'Informe uma empresa existente para este registro.'
        USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
  END IF;

  IF v_role NOT IN ('company_admin', 'staff') THEN
    RAISE EXCEPTION 'Papel sem acesso aos dados da empresa.'
      USING ERRCODE = '42501';
  END IF;

  v_company_id := private.current_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Perfil sem empresa associada.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.company_id IS NOT NULL AND NEW.company_id <> v_company_id THEN
      RAISE EXCEPTION 'A empresa do registro não corresponde ao perfil autenticado.'
        USING ERRCODE = '42501';
    END IF;
    NEW.company_id := v_company_id;
  ELSIF OLD.company_id <> v_company_id THEN
    RAISE EXCEPTION 'Registro fora da empresa do perfil autenticado.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  NEW."updatedAt" := now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.allocate_document_number(
  p_company_id text,
  p_kind text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_last_number bigint;
  v_prefix text;
  v_next_number bigint;
BEGIN
  IF p_company_id IS NULL OR p_kind NOT IN ('service_order', 'quote') THEN
    RAISE EXCEPTION 'Empresa ou tipo de documento inválido.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public."Company" AS c WHERE c.id = p_company_id
  ) THEN
    RAISE EXCEPTION 'A empresa informada não existe.'
      USING ERRCODE = '23503';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_company_id || ':' || p_kind, 0)
  );

  IF p_kind = 'service_order' THEN
    v_prefix := 'OS-';
    SELECT COALESCE(
      MAX(NULLIF(substring(so.order_number FROM '([0-9]+)$'), '')::bigint),
      0
    )
    INTO v_last_number
    FROM public."ServiceOrder" AS so
    WHERE so.company_id = p_company_id;
  ELSE
    v_prefix := 'ORC-';
    SELECT COALESCE(
      MAX(NULLIF(substring(q.quote_number FROM '([0-9]+)$'), '')::bigint),
      0
    )
    INTO v_last_number
    FROM public."Quote" AS q
    WHERE q.company_id = p_company_id;
  END IF;

  INSERT INTO private.document_counters (company_id, document_type, last_number)
  VALUES (p_company_id, p_kind, v_last_number)
  ON CONFLICT (company_id, document_type) DO NOTHING;

  UPDATE private.document_counters AS counter
  SET last_number = counter.last_number + 1
  WHERE counter.company_id = p_company_id
    AND counter.document_type = p_kind
  RETURNING counter.last_number INTO v_next_number;

  RETURN v_prefix || lpad(v_next_number::text, 4, '0');
END;
$function$;

CREATE OR REPLACE FUNCTION private.recalculate_document_totals(
  p_kind text,
  p_document_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_labor numeric;
  v_parts numeric;
  v_discount integer;
BEGIN
  IF p_kind = 'service_order' THEN
    SELECT COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'service'), 0),
           COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'part'), 0),
           so.discount_cents
    INTO v_labor, v_parts, v_discount
    FROM public."ServiceOrder" AS so
    LEFT JOIN public."ServiceOrderItem" AS i
      ON i.service_order_id = so.id AND i.company_id = so.company_id
    WHERE so.id = p_document_id
    GROUP BY so.id, so.discount_cents;
  ELSIF p_kind = 'quote' THEN
    SELECT COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'service'), 0),
           COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'part'), 0),
           q.discount_cents
    INTO v_labor, v_parts, v_discount
    FROM public."Quote" AS q
    LEFT JOIN public."QuoteItem" AS i
      ON i.quote_id = q.id AND i.company_id = q.company_id
    WHERE q.id = p_document_id
    GROUP BY q.id, q.discount_cents;
  ELSE
    RAISE EXCEPTION 'Tipo de documento inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF v_discount IS NULL THEN
    RETURN;
  END IF;
  IF v_labor + v_parts > 2147483647 THEN
    RAISE EXCEPTION 'O total do documento excede o limite de centavos suportado.'
      USING ERRCODE = '22003';
  END IF;
  IF v_discount > v_labor + v_parts THEN
    RAISE EXCEPTION 'O desconto não pode ser maior que o total dos itens.'
      USING ERRCODE = '23514';
  END IF;

  IF p_kind = 'service_order' THEN
    UPDATE public."ServiceOrder"
    SET labor_total_cents = v_labor::integer,
        parts_total_cents = v_parts::integer,
        total_amount_cents = (v_labor + v_parts - v_discount)::integer
    WHERE id = p_document_id;
  ELSE
    UPDATE public."Quote"
    SET labor_total_cents = v_labor::integer,
        parts_total_cents = v_parts::integer,
        total_amount_cents = (v_labor + v_parts - v_discount)::integer
    WHERE id = p_document_id;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION private.calculate_item_total()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_total numeric;
BEGIN
  IF NEW.type NOT IN ('service', 'part')
     OR NULLIF(btrim(NEW.description), '') IS NULL
     OR NEW.quantity <= 0
     OR NEW.quantity > 1000000
     OR NEW.unit_price_cents < 0 THEN
    RAISE EXCEPTION 'Item ou preço inválido.'
      USING ERRCODE = '23514';
  END IF;

  v_total := round(NEW.quantity * NEW.unit_price_cents);
  IF v_total > 2147483647 THEN
    RAISE EXCEPTION 'O total do item excede o limite de centavos suportado.'
      USING ERRCODE = '22003';
  END IF;

  NEW.description := btrim(NEW.description);
  NEW.total_cents := v_total::integer;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.recalculate_after_item_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_old_id text;
  v_new_id text;
BEGIN
  IF TG_ARGV[0] = 'service_order' THEN
    IF TG_OP <> 'INSERT' THEN
      v_old_id := OLD.service_order_id;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      v_new_id := NEW.service_order_id;
    END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN
      v_old_id := OLD.quote_id;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      v_new_id := NEW.quote_id;
    END IF;
  END IF;

  IF v_old_id IS NOT NULL THEN
    PERFORM private.recalculate_document_totals(TG_ARGV[0], v_old_id);
  END IF;
  IF v_new_id IS NOT NULL AND v_new_id IS DISTINCT FROM v_old_id THEN
    PERFORM private.recalculate_document_totals(TG_ARGV[0], v_new_id);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION private.assign_quote_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL THEN
    IF private.current_app_role() NOT IN ('company_admin', 'platform_admin') THEN
      RAISE EXCEPTION 'Apenas administradores podem criar orçamentos.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status NOT IN ('draft', 'sent', 'approved', 'rejected') THEN
      RAISE EXCEPTION 'Status inicial do orçamento inválido.'
        USING ERRCODE = '22023';
    END IF;
    NEW.quote_number := private.allocate_document_number(NEW.company_id, 'quote');
  ELSIF NEW.quote_number IS NULL OR btrim(NEW.quote_number) = '' THEN
    NEW.quote_number := private.allocate_document_number(NEW.company_id, 'quote');
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_quote_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'converted' THEN
      RAISE EXCEPTION 'Orçamento convertido não pode ser excluído.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'converted'
     AND current_setting('gestorpro.quote_conversion', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Orçamento convertido é imutável.'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.quote_number IS DISTINCT FROM OLD.quote_number THEN
    RAISE EXCEPTION 'A numeração do orçamento é imutável.'
      USING ERRCODE = '55000';
  END IF;
  IF (NEW.status = 'converted') <> (NEW.converted_to IS NOT NULL) THEN
    RAISE EXCEPTION 'O estado convertido exige vínculo com uma ordem de serviço.'
      USING ERRCODE = '23514';
  END IF;
  IF (NEW.status = 'converted' OR NEW.converted_to IS DISTINCT FROM OLD.converted_to)
     AND current_setting('gestorpro.quote_conversion', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Use a operação transacional de conversão do orçamento.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

SELECT pg_catalog.set_config('gestorpro.quote_conversion', 'on', true);
UPDATE public."Quote" AS q
SET converted_to = so.id
FROM public."ServiceOrder" AS so
WHERE so.from_quote_id = q.id
  AND q.company_id = so.company_id
  AND q.status = 'converted'
  AND q.converted_to IS NULL;
SELECT pg_catalog.set_config('gestorpro.quote_conversion', 'off', true);

DO $quote_conversion_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public."Quote"'::regclass
      AND conname = 'quote_converted_status_link'
  ) THEN
    ALTER TABLE public."Quote"
      ADD CONSTRAINT quote_converted_status_link CHECK (
        (status = 'converted') = (converted_to IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public."Quote"'::regclass
      AND conname = 'quote_converted_order_same_company_fk'
  ) THEN
    ALTER TABLE public."Quote"
      ADD CONSTRAINT quote_converted_order_same_company_fk
      FOREIGN KEY (converted_to, company_id)
      REFERENCES public."ServiceOrder"(id, company_id)
      ON DELETE RESTRICT;
  END IF;
END;
$quote_conversion_constraints$;

CREATE OR REPLACE FUNCTION private.guard_quote_item_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_quote_id text;
BEGIN
  v_quote_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.quote_id ELSE NEW.quote_id END;
  IF EXISTS (
    SELECT 1
    FROM public."Quote" AS q
    WHERE q.id = v_quote_id AND q.status = 'converted'
  ) THEN
    RAISE EXCEPTION 'Itens de orçamento convertido são imutáveis.'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.assign_service_order_author()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (SELECT auth.uid()) IS NOT NULL THEN
      NEW.created_by_id := (SELECT auth.uid())::text;
    ELSE
      NEW.created_by_id := NULL;
    END IF;
  ELSIF (SELECT auth.uid()) IS NOT NULL
        AND NEW.created_by_id IS DISTINCT FROM OLD.created_by_id THEN
    RAISE EXCEPTION 'A autoria da ordem de serviço não pode ser alterada.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_service_order_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF NEW.order_number IS DISTINCT FROM OLD.order_number
     OR NEW.from_quote_id IS DISTINCT FROM OLD.from_quote_id THEN
    RAISE EXCEPTION 'A numeração e a origem da ordem de serviço são imutáveis.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_service_order_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF OLD.from_quote_id IS NOT NULL THEN
    RAISE EXCEPTION 'Uma ordem convertida de orçamento não pode ser excluída.'
      USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_document_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_labor numeric;
  v_parts numeric;
  v_total numeric;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.labor_total_cents := 0;
    NEW.parts_total_cents := 0;
    NEW.total_amount_cents := 0;
    RETURN NEW;
  END IF;

  IF TG_ARGV[0] = 'service_order' THEN
    SELECT COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'service'), 0),
           COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'part'), 0)
    INTO v_labor, v_parts
    FROM public."ServiceOrderItem" AS i
    WHERE i.service_order_id = OLD.id AND i.company_id = OLD.company_id;
  ELSE
    SELECT COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'service'), 0),
           COALESCE(sum(i.total_cents) FILTER (WHERE i.type = 'part'), 0)
    INTO v_labor, v_parts
    FROM public."QuoteItem" AS i
    WHERE i.quote_id = OLD.id AND i.company_id = OLD.company_id;
  END IF;

  v_total := v_labor + v_parts;
  IF v_total > 2147483647 THEN
    RAISE EXCEPTION 'O total do documento excede o limite de centavos suportado.'
      USING ERRCODE = '22003';
  END IF;
  IF NEW.discount_cents > v_total THEN
    RAISE EXCEPTION 'O desconto não pode ser maior que o total dos itens.'
      USING ERRCODE = '23514';
  END IF;

  NEW.labor_total_cents := v_labor::integer;
  NEW.parts_total_cents := v_parts::integer;
  NEW.total_amount_cents := (v_total - NEW.discount_cents)::integer;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.validate_document_discount()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_discount integer;
  v_subtotal numeric;
BEGIN
  IF TG_ARGV[0] = 'quote' THEN
    SELECT q.discount_cents INTO v_discount
    FROM public."Quote" AS q
    WHERE q.id = NEW.id;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
    SELECT COALESCE(sum(qi.total_cents), 0)
    INTO v_subtotal
    FROM public."QuoteItem" AS qi
    WHERE qi.quote_id = NEW.id;
  ELSE
    SELECT so.discount_cents INTO v_discount
    FROM public."ServiceOrder" AS so
    WHERE so.id = NEW.id;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
    SELECT COALESCE(sum(soi.total_cents), 0)
    INTO v_subtotal
    FROM public."ServiceOrderItem" AS soi
    WHERE soi.service_order_id = NEW.id;
  END IF;

  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'O desconto não pode ser maior que o total dos itens.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION private.resolve_company(p_requested_company_id text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_role text;
  v_company_id text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.'
      USING ERRCODE = '42501';
  END IF;

  v_role := private.current_app_role();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Perfil autenticado não provisionado.'
      USING ERRCODE = '42501';
  END IF;

  IF v_role = 'platform_admin' THEN
    v_company_id := NULLIF(btrim(p_requested_company_id), '');
    IF v_company_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public."Company" AS c WHERE c.id = v_company_id
    ) THEN
      RAISE EXCEPTION 'Informe uma empresa existente.'
        USING ERRCODE = '23503';
    END IF;
    RETURN v_company_id;
  END IF;

  v_company_id := private.current_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Perfil sem empresa associada.'
      USING ERRCODE = '42501';
  END IF;
  IF p_requested_company_id IS NOT NULL
     AND p_requested_company_id <> v_company_id THEN
    RAISE EXCEPTION 'A empresa informada não corresponde ao perfil autenticado.'
      USING ERRCODE = '42501';
  END IF;
  RETURN v_company_id;
END;
$function$;

CREATE OR REPLACE FUNCTION private.create_client_with_vehicle(p_input jsonb)
RETURNS public."Client"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_role text;
  v_company_id text;
  v_name text;
  v_client_id text := gen_random_uuid()::text;
  v_vehicle jsonb;
  v_plate text;
  v_client public."Client"%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR p_input IS NULL
     OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Autenticação e dados válidos são obrigatórios.'
      USING ERRCODE = '22023';
  END IF;

  v_role := private.current_app_role();
  IF v_role NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem cadastrar clientes.'
      USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_input->'name') <> 'string' THEN
    RAISE EXCEPTION 'O nome do cliente é obrigatório.'
      USING ERRCODE = '22023';
  END IF;
  v_name := btrim(p_input->>'name');
  IF v_name = '' THEN
    RAISE EXCEPTION 'O nome do cliente é obrigatório.'
      USING ERRCODE = '22023';
  END IF;

  v_company_id := private.resolve_company(p_input->>'company_id');
  INSERT INTO public."Client" (
    id, company_id, name, cpf_cnpj, phone, email, address, notes
  )
  VALUES (
    v_client_id,
    v_company_id,
    v_name,
    NULLIF(btrim(p_input->>'cpf_cnpj'), ''),
    NULLIF(btrim(p_input->>'phone'), ''),
    NULLIF(btrim(p_input->>'email'), ''),
    NULLIF(btrim(p_input->>'address'), ''),
    NULLIF(btrim(p_input->>'notes'), '')
  )
  RETURNING * INTO v_client;

  v_vehicle := p_input->'vehicle';
  IF v_vehicle IS NOT NULL AND v_vehicle <> 'null'::jsonb THEN
    IF jsonb_typeof(v_vehicle) <> 'object' THEN
      RAISE EXCEPTION 'Os dados do veículo são inválidos.'
        USING ERRCODE = '22023';
    END IF;
    v_plate := regexp_replace(
      upper(btrim(COALESCE(v_vehicle->>'plate', ''))),
      '[^A-Z0-9]',
      '',
      'g'
    );
    IF v_plate <> '' THEN
      INSERT INTO public."Vehicle" (
        company_id, client_id, plate, brand, model, color, porte
      )
      VALUES (
        v_company_id,
        v_client_id,
        v_plate,
        NULLIF(btrim(v_vehicle->>'brand'), ''),
        NULLIF(btrim(v_vehicle->>'model'), ''),
        NULLIF(btrim(v_vehicle->>'color'), ''),
        NULLIF(btrim(v_vehicle->>'porte'), '')
      );
    END IF;
  END IF;

  RETURN v_client;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_client_with_vehicle(p_input jsonb)
RETURNS public."Client"
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT private.create_client_with_vehicle(p_input);
$function$;

DROP FUNCTION IF EXISTS private.create_service_order(jsonb);
CREATE OR REPLACE FUNCTION private.create_service_order(
  p_company_id text,
  p_input jsonb
)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_role text;
  v_company_id text;
  v_client_id text;
  v_vehicle_id text;
  v_order_id text := gen_random_uuid()::text;
  v_order_number text;
  v_items jsonb;
  v_item record;
  v_item_count integer := 0;
  v_type text;
  v_catalog_item_id text;
  v_description text;
  v_quantity numeric;
  v_unit_price_cents integer;
  v_position integer;
  v_discount_cents integer;
  v_client public."Client"%ROWTYPE;
  v_vehicle public."Vehicle"%ROWTYPE;
  v_order public."ServiceOrder"%ROWTYPE;
  v_vehicle_description text;
  v_responsible_ids jsonb;
  v_responsible_id text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR p_input IS NULL OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Autenticação e dados válidos são obrigatórios.'
      USING ERRCODE = '22023';
  END IF;

  v_role := private.current_app_role();
  IF v_role NOT IN ('platform_admin', 'company_admin', 'staff') THEN
    RAISE EXCEPTION 'Papel sem permissão para criar ordens de serviço.'
      USING ERRCODE = '42501';
  END IF;
  v_company_id := private.resolve_company(p_company_id);
  v_client_id := NULLIF(btrim(p_input->>'client_id'), '');
  v_vehicle_id := NULLIF(btrim(p_input->>'vehicle_id'), '');
  IF v_client_id IS NULL OR v_vehicle_id IS NULL THEN
    RAISE EXCEPTION 'Cliente e veículo são obrigatórios.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_client
  FROM public."Client" AS c
  WHERE c.id = v_client_id AND c.company_id = v_company_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado nesta empresa.'
      USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_vehicle
  FROM public."Vehicle" AS v
  WHERE v.id = v_vehicle_id
    AND v.company_id = v_company_id
    AND v.client_id = v_client_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O veículo não pertence ao cliente informado.'
      USING ERRCODE = '23503';
  END IF;

  v_items := p_input->'items';
  IF v_items IS NULL OR v_items = 'null'::jsonb THEN
    v_items := '[]'::jsonb;
  END IF;
  IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) > 500 THEN
    RAISE EXCEPTION 'A lista de itens deve ser um array com até 500 itens.'
      USING ERRCODE = '22023';
  END IF;
  v_discount_cents := COALESCE(NULLIF(p_input->>'discount_cents', '')::integer, 0);
  IF v_discount_cents < 0 THEN
    RAISE EXCEPTION 'O desconto não pode ser negativo.'
      USING ERRCODE = '23514';
  END IF;

  v_order_number := private.allocate_document_number(v_company_id, 'service_order');
  v_vehicle_description := concat_ws(
    ' ',
    NULLIF(v_vehicle.brand, ''),
    NULLIF(v_vehicle.model, ''),
    v_vehicle.year::text
  );

  INSERT INTO public."ServiceOrder" (
    id, company_id, order_number, client_id, vehicle_id,
    client_name_snapshot, vehicle_plate_snapshot, vehicle_desc_snapshot,
    client_phone_snapshot, vehicle_color_snapshot, vehicle_porte_snapshot,
    vehicle_km_snapshot, status, entry_date, entry_time, estimated_date,
    completion_date, checklist_avarias, payment_method, description, notes,
    discount_cents
  )
  VALUES (
    v_order_id, v_company_id, v_order_number, v_client.id, v_vehicle.id,
    v_client.name, v_vehicle.plate,
    COALESCE(NULLIF(v_vehicle_description, ''), 'Veículo sem descrição'),
    v_client.phone, v_vehicle.color, v_vehicle.porte, v_vehicle.km,
    'pending',
    COALESCE(NULLIF(p_input->>'entry_date', '')::timestamptz, now()),
    NULLIF(p_input->>'entry_time', ''),
    NULLIF(p_input->>'estimated_date', '')::timestamptz,
    NULLIF(p_input->>'completion_date', '')::timestamptz,
    NULLIF(p_input->>'checklist_avarias', ''),
    NULLIF(p_input->>'payment_method', ''),
    NULLIF(p_input->>'description', ''),
    NULLIF(p_input->>'notes', ''),
    v_discount_cents
  );

  FOR v_item IN
    SELECT item.value, item.ordinality
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    v_item_count := v_item_count + 1;
    IF jsonb_typeof(v_item.value) <> 'object' THEN
      RAISE EXCEPTION 'O item % deve ser um objeto.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    v_type := v_item.value->>'type';
    v_description := btrim(COALESCE(v_item.value->>'description', ''));
    v_catalog_item_id := NULLIF(btrim(v_item.value->>'catalog_item_id'), '');
    v_quantity := COALESCE(NULLIF(v_item.value->>'quantity', '')::numeric, 1);
    v_unit_price_cents := NULLIF(v_item.value->>'unit_price_cents', '')::integer;
    v_position := COALESCE(
      NULLIF(v_item.value->>'position', '')::integer,
      (v_item.ordinality - 1)::integer
    );

    IF v_type IS NULL
       OR v_type NOT IN ('service', 'part')
       OR v_description = ''
       OR v_quantity <= 0
       OR v_quantity > 1000000
       OR v_unit_price_cents IS NULL
       OR v_unit_price_cents < 0
       OR v_position < 0 THEN
      RAISE EXCEPTION 'O item % contém tipo, descrição, quantidade ou preço inválido.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    IF v_catalog_item_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."CatalogItem" AS ci
      WHERE ci.id = v_catalog_item_id AND ci.company_id = v_company_id
    ) THEN
      RAISE EXCEPTION 'O item de catálogo informado não pertence a esta empresa.'
        USING ERRCODE = '23503';
    END IF;

    INSERT INTO public."ServiceOrderItem" (
      company_id, service_order_id, type, catalog_item_id, description,
      quantity, unit_price_cents, position
    )
    VALUES (
      v_company_id, v_order_id, v_type, v_catalog_item_id, v_description,
      v_quantity, v_unit_price_cents, v_position
    );
  END LOOP;

  v_responsible_ids := COALESCE(p_input->'responsible_ids', '[]'::jsonb);
  IF jsonb_typeof(v_responsible_ids) <> 'array'
     OR jsonb_array_length(v_responsible_ids) > 100 THEN
    RAISE EXCEPTION 'A lista de responsáveis deve ser um array com até 100 pessoas.'
      USING ERRCODE = '22023';
  END IF;
  FOR v_responsible_id IN
    SELECT value #>> '{}'
    FROM jsonb_array_elements(v_responsible_ids)
  LOOP
    IF v_responsible_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public."TeamMember" AS tm
      WHERE tm.id = v_responsible_id
        AND tm.company_id = v_company_id
        AND tm.active
    ) THEN
      RAISE EXCEPTION 'Um dos responsáveis não pertence à equipe ativa desta empresa.'
        USING ERRCODE = '23503';
    END IF;
    INSERT INTO public."ServiceOrderResponsible" (
      company_id, service_order_id, team_member_id
    )
    VALUES (v_company_id, v_order_id, v_responsible_id);
  END LOOP;

  PERFORM private.recalculate_document_totals('service_order', v_order_id);
  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = v_order_id;
  RETURN v_order;
END;
$function$;

CREATE OR REPLACE FUNCTION private.service_order_transition_allowed(
  p_current_status text,
  p_next_status text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT CASE p_current_status
    WHEN 'pending' THEN p_next_status IN ('pending', 'in_progress', 'cancelled')
    WHEN 'in_progress' THEN p_next_status IN ('in_progress', 'waiting_parts', 'completed', 'cancelled')
    WHEN 'waiting_parts' THEN p_next_status IN ('waiting_parts', 'in_progress', 'completed', 'cancelled')
    WHEN 'completed' THEN p_next_status IN ('completed', 'delivered')
    WHEN 'delivered' THEN p_next_status = 'delivered'
    WHEN 'cancelled' THEN p_next_status = 'cancelled'
    ELSE false
  END;
$function$;

CREATE OR REPLACE FUNCTION private.update_service_order(
  p_id text,
  p_input jsonb
)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_order public."ServiceOrder"%ROWTYPE;
  v_client public."Client"%ROWTYPE;
  v_vehicle public."Vehicle"%ROWTYPE;
  v_company_id text;
  v_client_id text;
  v_vehicle_id text;
  v_status text;
  v_discount_cents integer;
  v_items jsonb;
  v_item record;
  v_item_count integer := 0;
  v_type text;
  v_catalog_item_id text;
  v_description text;
  v_quantity numeric;
  v_unit_price_cents integer;
  v_position integer;
  v_responsible_ids jsonb;
  v_responsible_id text;
  v_vehicle_description text;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.current_app_role() NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem atualizar ordens de serviço.'
      USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL OR p_input IS NULL OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Ordem e dados válidos são obrigatórios.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = p_id
    AND (
      private.is_platform_admin()
      OR so.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de serviço não encontrada.'
      USING ERRCODE = 'P0002';
  END IF;

  v_company_id := v_order.company_id;
  v_client_id := COALESCE(NULLIF(btrim(p_input->>'client_id'), ''), v_order.client_id);
  v_vehicle_id := COALESCE(NULLIF(btrim(p_input->>'vehicle_id'), ''), v_order.vehicle_id);
  SELECT * INTO v_client
  FROM public."Client" AS c
  WHERE c.id = v_client_id AND c.company_id = v_company_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado nesta empresa.'
      USING ERRCODE = '23503';
  END IF;
  SELECT * INTO v_vehicle
  FROM public."Vehicle" AS v
  WHERE v.id = v_vehicle_id
    AND v.company_id = v_company_id
    AND v.client_id = v_client_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O veículo não pertence ao cliente informado.'
      USING ERRCODE = '23503';
  END IF;

  v_status := COALESCE(NULLIF(p_input->>'status', ''), v_order.status);
  IF NOT private.service_order_transition_allowed(v_order.status, v_status) THEN
    RAISE EXCEPTION 'Transição de status da ordem de serviço inválida.'
      USING ERRCODE = '23514';
  END IF;
  v_discount_cents := COALESCE(
    NULLIF(p_input->>'discount_cents', '')::integer,
    v_order.discount_cents
  );
  IF v_discount_cents < 0 THEN
    RAISE EXCEPTION 'O desconto não pode ser negativo.'
      USING ERRCODE = '23514';
  END IF;
  v_items := p_input->'items';
  IF v_items IS NULL OR jsonb_typeof(v_items) <> 'array'
     OR jsonb_array_length(v_items) > 500 THEN
    RAISE EXCEPTION 'A lista de itens deve ser um array com até 500 itens.'
      USING ERRCODE = '22023';
  END IF;
  v_responsible_ids := COALESCE(p_input->'responsible_ids', '[]'::jsonb);
  IF jsonb_typeof(v_responsible_ids) <> 'array'
     OR jsonb_array_length(v_responsible_ids) > 100 THEN
    RAISE EXCEPTION 'A lista de responsáveis deve ser um array com até 100 pessoas.'
      USING ERRCODE = '22023';
  END IF;

  DELETE FROM public."ServiceOrderItem" AS soi
  WHERE soi.service_order_id = v_order.id AND soi.company_id = v_company_id;
  DELETE FROM public."ServiceOrderResponsible" AS sor
  WHERE sor.service_order_id = v_order.id AND sor.company_id = v_company_id;

  v_vehicle_description := concat_ws(
    ' ',
    NULLIF(v_vehicle.brand, ''),
    NULLIF(v_vehicle.model, ''),
    v_vehicle.year::text
  );
  FOR v_item IN
    SELECT item.value, item.ordinality
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    v_item_count := v_item_count + 1;
    IF jsonb_typeof(v_item.value) <> 'object' THEN
      RAISE EXCEPTION 'O item % deve ser um objeto.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    v_type := v_item.value->>'type';
    v_description := btrim(COALESCE(v_item.value->>'description', ''));
    v_catalog_item_id := NULLIF(btrim(v_item.value->>'catalog_item_id'), '');
    v_quantity := COALESCE(NULLIF(v_item.value->>'quantity', '')::numeric, 1);
    v_unit_price_cents := NULLIF(v_item.value->>'unit_price_cents', '')::integer;
    v_position := COALESCE(
      NULLIF(v_item.value->>'position', '')::integer,
      (v_item.ordinality - 1)::integer
    );
    IF v_type IS NULL
       OR v_type NOT IN ('service', 'part')
       OR v_description = ''
       OR v_quantity <= 0
       OR v_quantity > 1000000
       OR v_unit_price_cents IS NULL
       OR v_unit_price_cents < 0
       OR v_position < 0 THEN
      RAISE EXCEPTION 'O item % contém tipo, descrição, quantidade ou preço inválido.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    IF v_catalog_item_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."CatalogItem" AS ci
      WHERE ci.id = v_catalog_item_id AND ci.company_id = v_company_id
    ) THEN
      RAISE EXCEPTION 'O item de catálogo informado não pertence a esta empresa.'
        USING ERRCODE = '23503';
    END IF;
    INSERT INTO public."ServiceOrderItem" (
      company_id, service_order_id, type, catalog_item_id, description,
      quantity, unit_price_cents, position
    )
    VALUES (
      v_company_id, v_order.id, v_type, v_catalog_item_id, v_description,
      v_quantity, v_unit_price_cents, v_position
    );
  END LOOP;

  FOR v_responsible_id IN
    SELECT value #>> '{}'
    FROM jsonb_array_elements(v_responsible_ids)
  LOOP
    IF v_responsible_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public."TeamMember" AS tm
      WHERE tm.id = v_responsible_id
        AND tm.company_id = v_company_id
        AND tm.active
    ) THEN
      RAISE EXCEPTION 'Um dos responsáveis não pertence à equipe ativa desta empresa.'
        USING ERRCODE = '23503';
    END IF;
    INSERT INTO public."ServiceOrderResponsible" (
      company_id, service_order_id, team_member_id
    )
    VALUES (v_company_id, v_order.id, v_responsible_id);
  END LOOP;

  UPDATE public."ServiceOrder" AS so
  SET client_id = v_client.id,
      vehicle_id = v_vehicle.id,
      client_name_snapshot = v_client.name,
      vehicle_plate_snapshot = v_vehicle.plate,
      vehicle_desc_snapshot = COALESCE(NULLIF(v_vehicle_description, ''), 'Veículo sem descrição'),
      client_phone_snapshot = v_client.phone,
      vehicle_color_snapshot = v_vehicle.color,
      vehicle_porte_snapshot = v_vehicle.porte,
      vehicle_km_snapshot = v_vehicle.km,
      status = v_status,
      entry_date = NULLIF(p_input->>'entry_date', '')::timestamptz,
      entry_time = NULLIF(p_input->>'entry_time', ''),
      estimated_date = NULLIF(p_input->>'estimated_date', '')::timestamptz,
      completion_date = CASE
        WHEN v_status = 'completed' AND v_order.completion_date IS NULL
          THEN COALESCE(NULLIF(p_input->>'completion_date', '')::timestamptz, now())
        ELSE NULLIF(p_input->>'completion_date', '')::timestamptz
      END,
      checklist_avarias = NULLIF(p_input->>'checklist_avarias', ''),
      payment_method = NULLIF(p_input->>'payment_method', ''),
      description = NULLIF(p_input->>'description', ''),
      notes = NULLIF(p_input->>'notes', ''),
      discount_cents = v_discount_cents
  WHERE so.id = v_order.id;

  PERFORM private.recalculate_document_totals('service_order', v_order.id);
  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = p_id;
  RETURN v_order;
END;
$function$;

CREATE OR REPLACE FUNCTION private.transition_service_order(
  p_id text,
  p_status text
)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_order public."ServiceOrder"%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.current_app_role() NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem alterar o status da ordem.'
      USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('pending', 'in_progress', 'waiting_parts', 'completed', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'Status de ordem de serviço inválido.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = p_id
    AND (
      private.is_platform_admin()
      OR so.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de serviço não encontrada.'
      USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.service_order_transition_allowed(v_order.status, p_status) THEN
    RAISE EXCEPTION 'Transição de status da ordem de serviço inválida.'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public."ServiceOrder" AS so
  SET status = p_status,
      completion_date = CASE
        WHEN p_status = 'completed' THEN COALESCE(so.completion_date, now())
        ELSE so.completion_date
      END
  WHERE so.id = v_order.id
  RETURNING * INTO v_order;
  RETURN v_order;
END;
$function$;

CREATE OR REPLACE FUNCTION private.delete_service_order(p_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_order public."ServiceOrder"%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.current_app_role() NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem excluir ordens de serviço.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = p_id
    AND (
      private.is_platform_admin()
      OR so.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de serviço não encontrada.'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_order.from_quote_id IS NOT NULL THEN
    RAISE EXCEPTION 'Uma ordem convertida de orçamento não pode ser excluída.'
      USING ERRCODE = '55000';
  END IF;
  DELETE FROM public."ServiceOrder" AS so
  WHERE so.id = v_order.id;
END;
$function$;

DROP FUNCTION IF EXISTS public.create_service_order(jsonb);
CREATE OR REPLACE FUNCTION public.create_service_order(
  p_company_id text,
  p_input jsonb
)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticação é obrigatória.'
      USING ERRCODE = '42501';
  END IF;
  RETURN private.create_service_order(p_company_id, p_input);
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_service_order(p_id text, p_input jsonb)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticação é obrigatória.'
      USING ERRCODE = '42501';
  END IF;
  RETURN private.update_service_order(p_id, p_input);
END;
$function$;

CREATE OR REPLACE FUNCTION public.transition_service_order(p_id text, p_status text)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticação é obrigatória.'
      USING ERRCODE = '42501';
  END IF;
  RETURN private.transition_service_order(p_id, p_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_service_order(p_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticação é obrigatória.'
      USING ERRCODE = '42501';
  END IF;
  PERFORM private.delete_service_order(p_id);
END;
$function$;

DROP FUNCTION IF EXISTS public.create_quote(jsonb);

CREATE OR REPLACE FUNCTION private.create_quote(p_company_id text, p_input jsonb)
RETURNS public."Quote"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_role text;
  v_company_id text;
  v_client_id text;
  v_vehicle_id text;
  v_status text;
  v_quote_id text := gen_random_uuid()::text;
  v_items jsonb;
  v_item record;
  v_item_count integer := 0;
  v_type text;
  v_catalog_item_id text;
  v_description text;
  v_quantity numeric;
  v_unit_price_cents integer;
  v_position integer;
  v_discount_cents integer;
  v_client public."Client"%ROWTYPE;
  v_vehicle public."Vehicle"%ROWTYPE;
  v_quote public."Quote"%ROWTYPE;
  v_vehicle_description text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR p_input IS NULL OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Autenticação e dados válidos são obrigatórios.'
      USING ERRCODE = '22023';
  END IF;

  v_role := private.current_app_role();
  IF v_role NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem criar orçamentos.'
      USING ERRCODE = '42501';
  END IF;
  v_company_id := private.resolve_company(p_company_id);
  v_client_id := NULLIF(btrim(p_input->>'client_id'), '');
  v_vehicle_id := NULLIF(btrim(p_input->>'vehicle_id'), '');
  v_status := COALESCE(NULLIF(p_input->>'status', ''), 'draft');
  IF v_client_id IS NULL OR v_vehicle_id IS NULL THEN
    RAISE EXCEPTION 'Cliente e veículo são obrigatórios.'
      USING ERRCODE = '22023';
  END IF;
  IF v_status NOT IN ('draft', 'sent', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Status do orçamento inválido.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_client
  FROM public."Client" AS c
  WHERE c.id = v_client_id AND c.company_id = v_company_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado nesta empresa.'
      USING ERRCODE = '23503';
  END IF;
  SELECT * INTO v_vehicle
  FROM public."Vehicle" AS v
  WHERE v.id = v_vehicle_id
    AND v.company_id = v_company_id
    AND v.client_id = v_client_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O veículo não pertence ao cliente informado.'
      USING ERRCODE = '23503';
  END IF;

  v_items := p_input->'items';
  IF v_items IS NULL OR v_items = 'null'::jsonb THEN
    v_items := '[]'::jsonb;
  END IF;
  IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) > 500 THEN
    RAISE EXCEPTION 'A lista de itens deve ser um array com até 500 itens.'
      USING ERRCODE = '22023';
  END IF;
  v_discount_cents := COALESCE(NULLIF(p_input->>'discount_cents', '')::integer, 0);
  IF v_discount_cents < 0 THEN
    RAISE EXCEPTION 'O desconto não pode ser negativo.'
      USING ERRCODE = '23514';
  END IF;

  v_vehicle_description := concat_ws(
    ' ',
    NULLIF(v_vehicle.brand, ''),
    NULLIF(v_vehicle.model, ''),
    v_vehicle.year::text
  );
  INSERT INTO public."Quote" (
    id, company_id, quote_number, client_id, vehicle_id,
    client_name_snapshot, vehicle_plate_snapshot, vehicle_desc_snapshot,
    client_phone_snapshot, vehicle_color_snapshot, vehicle_porte_snapshot,
    vehicle_km_snapshot, status, valid_until, checklist_avarias, payment_method,
    description, notes, discount_cents
  )
  VALUES (
    v_quote_id, v_company_id, 'pending', v_client.id, v_vehicle.id,
    v_client.name, v_vehicle.plate,
    COALESCE(NULLIF(v_vehicle_description, ''), 'Veículo sem descrição'),
    v_client.phone, v_vehicle.color, v_vehicle.porte, v_vehicle.km, v_status,
    NULLIF(p_input->>'valid_until', '')::timestamptz,
    NULLIF(p_input->>'checklist_avarias', ''),
    NULLIF(p_input->>'payment_method', ''),
    NULLIF(p_input->>'description', ''),
    NULLIF(p_input->>'notes', ''),
    v_discount_cents
  );

  FOR v_item IN
    SELECT item.value, item.ordinality
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    v_item_count := v_item_count + 1;
    IF jsonb_typeof(v_item.value) <> 'object' THEN
      RAISE EXCEPTION 'O item % deve ser um objeto.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    v_type := v_item.value->>'type';
    v_description := btrim(COALESCE(v_item.value->>'description', ''));
    v_catalog_item_id := NULLIF(btrim(v_item.value->>'catalog_item_id'), '');
    v_quantity := COALESCE(NULLIF(v_item.value->>'quantity', '')::numeric, 1);
    v_unit_price_cents := NULLIF(v_item.value->>'unit_price_cents', '')::integer;
    v_position := COALESCE(
      NULLIF(v_item.value->>'position', '')::integer,
      (v_item.ordinality - 1)::integer
    );

    IF v_type IS NULL
       OR v_type NOT IN ('service', 'part')
       OR v_description = ''
       OR v_quantity <= 0
       OR v_quantity > 1000000
       OR v_unit_price_cents IS NULL
       OR v_unit_price_cents < 0
       OR v_position < 0 THEN
      RAISE EXCEPTION 'O item % contém tipo, descrição, quantidade ou preço inválido.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    IF v_catalog_item_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."CatalogItem" AS ci
      WHERE ci.id = v_catalog_item_id AND ci.company_id = v_company_id
    ) THEN
      RAISE EXCEPTION 'O item de catálogo informado não pertence a esta empresa.'
        USING ERRCODE = '23503';
    END IF;

    INSERT INTO public."QuoteItem" (
      company_id, quote_id, type, catalog_item_id, description,
      quantity, unit_price_cents, position
    )
    VALUES (
      v_company_id, v_quote_id, v_type, v_catalog_item_id, v_description,
      v_quantity, v_unit_price_cents, v_position
    );
  END LOOP;

  PERFORM private.recalculate_document_totals('quote', v_quote_id);
  SELECT * INTO v_quote
  FROM public."Quote" AS q
  WHERE q.id = v_quote_id;
  RETURN v_quote;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_quote(p_company_id text, p_input jsonb)
RETURNS public."Quote"
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT private.create_quote(p_company_id, p_input);
$function$;

CREATE OR REPLACE FUNCTION private.update_quote(p_id text, p_input jsonb)
RETURNS public."Quote"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_quote public."Quote"%ROWTYPE;
  v_client public."Client"%ROWTYPE;
  v_vehicle public."Vehicle"%ROWTYPE;
  v_company_id text;
  v_client_id text;
  v_vehicle_id text;
  v_status text;
  v_discount_cents integer;
  v_items jsonb;
  v_item record;
  v_item_count integer := 0;
  v_type text;
  v_catalog_item_id text;
  v_description text;
  v_quantity numeric;
  v_unit_price_cents integer;
  v_position integer;
  v_vehicle_description text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR p_input IS NULL OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Autenticação e dados válidos são obrigatórios.'
      USING ERRCODE = '22023';
  END IF;
  IF private.current_app_role() NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem atualizar orçamentos.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_quote
  FROM public."Quote" AS q
  WHERE q.id = p_id
    AND (
      private.is_platform_admin()
      OR q.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_quote.status = 'converted' THEN
    RAISE EXCEPTION 'Orçamento convertido é imutável.'
      USING ERRCODE = '55000';
  END IF;

  v_company_id := v_quote.company_id;
  v_client_id := COALESCE(NULLIF(btrim(p_input->>'client_id'), ''), v_quote.client_id);
  v_vehicle_id := COALESCE(NULLIF(btrim(p_input->>'vehicle_id'), ''), v_quote.vehicle_id);
  v_status := COALESCE(NULLIF(p_input->>'status', ''), v_quote.status);
  IF v_status NOT IN ('draft', 'sent', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Status do orçamento inválido.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_client
  FROM public."Client" AS c
  WHERE c.id = v_client_id AND c.company_id = v_company_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado nesta empresa.'
      USING ERRCODE = '23503';
  END IF;
  SELECT * INTO v_vehicle
  FROM public."Vehicle" AS v
  WHERE v.id = v_vehicle_id
    AND v.company_id = v_company_id
    AND v.client_id = v_client_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O veículo não pertence ao cliente informado.'
      USING ERRCODE = '23503';
  END IF;

  v_items := p_input->'items';
  IF v_items IS NULL OR v_items = 'null'::jsonb THEN
    v_items := '[]'::jsonb;
  END IF;
  IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) > 500 THEN
    RAISE EXCEPTION 'A lista de itens deve ser um array com até 500 itens.'
      USING ERRCODE = '22023';
  END IF;
  v_discount_cents := COALESCE(NULLIF(p_input->>'discount_cents', '')::integer, 0);
  IF v_discount_cents < 0 THEN
    RAISE EXCEPTION 'O desconto não pode ser negativo.'
      USING ERRCODE = '23514';
  END IF;

  v_vehicle_description := concat_ws(
    ' ',
    NULLIF(v_vehicle.brand, ''),
    NULLIF(v_vehicle.model, ''),
    v_vehicle.year::text
  );
  UPDATE public."Quote"
  SET client_id = v_client.id,
      vehicle_id = v_vehicle.id,
      client_name_snapshot = v_client.name,
      vehicle_plate_snapshot = v_vehicle.plate,
      vehicle_desc_snapshot = COALESCE(NULLIF(v_vehicle_description, ''), 'Veículo sem descrição'),
      client_phone_snapshot = v_client.phone,
      vehicle_color_snapshot = v_vehicle.color,
      vehicle_porte_snapshot = v_vehicle.porte,
      vehicle_km_snapshot = v_vehicle.km,
      status = v_status,
      valid_until = NULLIF(p_input->>'valid_until', '')::timestamptz,
      checklist_avarias = NULLIF(p_input->>'checklist_avarias', ''),
      payment_method = NULLIF(p_input->>'payment_method', ''),
      description = NULLIF(p_input->>'description', ''),
      notes = NULLIF(p_input->>'notes', ''),
      discount_cents = v_discount_cents
  WHERE id = p_id;

  DELETE FROM public."QuoteItem" WHERE quote_id = p_id AND company_id = v_company_id;
  FOR v_item IN
    SELECT item.value, item.ordinality
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    v_item_count := v_item_count + 1;
    IF jsonb_typeof(v_item.value) <> 'object' THEN
      RAISE EXCEPTION 'O item % deve ser um objeto.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    v_type := v_item.value->>'type';
    v_description := btrim(COALESCE(v_item.value->>'description', ''));
    v_catalog_item_id := NULLIF(btrim(v_item.value->>'catalog_item_id'), '');
    v_quantity := COALESCE(NULLIF(v_item.value->>'quantity', '')::numeric, 1);
    v_unit_price_cents := NULLIF(v_item.value->>'unit_price_cents', '')::integer;
    v_position := COALESCE(
      NULLIF(v_item.value->>'position', '')::integer,
      (v_item.ordinality - 1)::integer
    );
    IF v_type IS NULL
       OR v_type NOT IN ('service', 'part')
       OR v_description = ''
       OR v_quantity <= 0
       OR v_quantity > 1000000
       OR v_unit_price_cents IS NULL
       OR v_unit_price_cents < 0
       OR v_position < 0 THEN
      RAISE EXCEPTION 'O item % contém tipo, descrição, quantidade ou preço inválido.', v_item_count
        USING ERRCODE = '22023';
    END IF;
    IF v_catalog_item_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."CatalogItem" AS ci
      WHERE ci.id = v_catalog_item_id AND ci.company_id = v_company_id
    ) THEN
      RAISE EXCEPTION 'O item de catálogo informado não pertence a esta empresa.'
        USING ERRCODE = '23503';
    END IF;
    INSERT INTO public."QuoteItem" (
      company_id, quote_id, type, catalog_item_id, description,
      quantity, unit_price_cents, position
    )
    VALUES (
      v_company_id, p_id, v_type, v_catalog_item_id, v_description,
      v_quantity, v_unit_price_cents, v_position
    );
  END LOOP;

  PERFORM private.recalculate_document_totals('quote', p_id);
  SELECT * INTO v_quote FROM public."Quote" WHERE id = p_id;
  RETURN v_quote;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_quote(p_id text, p_input jsonb)
RETURNS public."Quote"
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT private.update_quote(p_id, p_input);
$function$;

CREATE OR REPLACE FUNCTION private.delete_quote(p_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_quote public."Quote"%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.'
      USING ERRCODE = '42501';
  END IF;
  IF private.current_app_role() NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem excluir orçamentos.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_quote
  FROM public."Quote" AS q
  WHERE q.id = p_id
    AND (
      private.is_platform_admin()
      OR q.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public."Quote" WHERE id = p_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_quote(p_id text)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT private.delete_quote(p_id);
$function$;

CREATE OR REPLACE FUNCTION public.recalculate_service_order_totals(p_service_order_id text)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_order public."ServiceOrder"%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.current_app_role() NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem recalcular uma ordem de serviço.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = p_service_order_id
    AND (
      private.is_platform_admin()
      OR so.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de serviço não encontrada.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM private.recalculate_document_totals('service_order', v_order.id);
  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = p_service_order_id;
  RETURN v_order;
END;
$function$;

CREATE OR REPLACE FUNCTION public.recalculate_quote_totals(p_quote_id text)
RETURNS public."Quote"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_quote public."Quote"%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR private.current_app_role() NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem recalcular um orçamento.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_quote
  FROM public."Quote" AS q
  WHERE q.id = p_quote_id
    AND (
      private.is_platform_admin()
      OR q.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM private.recalculate_document_totals('quote', v_quote.id);
  SELECT * INTO v_quote
  FROM public."Quote" AS q
  WHERE q.id = p_quote_id;
  RETURN v_quote;
END;
$function$;

CREATE OR REPLACE FUNCTION private.convert_quote_to_service_order(p_quote_id text)
RETURNS public."ServiceOrder"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_role text;
  v_quote public."Quote"%ROWTYPE;
  v_order public."ServiceOrder"%ROWTYPE;
  v_order_id text := gen_random_uuid()::text;
  v_item_count integer;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.'
      USING ERRCODE = '42501';
  END IF;
  v_role := private.current_app_role();
  IF v_role NOT IN ('platform_admin', 'company_admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem converter orçamentos.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_quote
  FROM public."Quote" AS q
  WHERE q.id = p_quote_id
    AND (
      private.is_platform_admin()
      OR q.company_id = private.current_company_id()
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_quote.status = 'converted' THEN
    RAISE EXCEPTION 'Este orçamento já foi convertido.'
      USING ERRCODE = '55000';
  END IF;
  IF v_quote.status <> 'approved' THEN
    RAISE EXCEPTION 'Somente orçamentos aprovados podem virar ordem de serviço.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*) INTO v_item_count
  FROM public."QuoteItem" AS qi
  WHERE qi.quote_id = v_quote.id AND qi.company_id = v_quote.company_id;
  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Um orçamento sem itens não pode ser convertido.'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public."ServiceOrder" (
    id, company_id, order_number, client_id, vehicle_id,
    client_name_snapshot, vehicle_plate_snapshot, vehicle_desc_snapshot,
    client_phone_snapshot, vehicle_color_snapshot, vehicle_porte_snapshot,
    vehicle_km_snapshot, status, entry_date, checklist_avarias, payment_method,
    description, notes, discount_cents, from_quote_id
  )
  VALUES (
    v_order_id,
    v_quote.company_id,
    private.allocate_document_number(v_quote.company_id, 'service_order'),
    v_quote.client_id,
    v_quote.vehicle_id,
    v_quote.client_name_snapshot,
    v_quote.vehicle_plate_snapshot,
    v_quote.vehicle_desc_snapshot,
    v_quote.client_phone_snapshot,
    v_quote.vehicle_color_snapshot,
    v_quote.vehicle_porte_snapshot,
    v_quote.vehicle_km_snapshot,
    'pending',
    now(),
    v_quote.checklist_avarias,
    v_quote.payment_method,
    v_quote.description,
    v_quote.notes,
    v_quote.discount_cents,
    v_quote.id
  );

  INSERT INTO public."ServiceOrderItem" (
    company_id, service_order_id, type, catalog_item_id, description,
    quantity, unit_price_cents, position
  )
  SELECT
    qi.company_id, v_order_id, qi.type, qi.catalog_item_id, qi.description,
    qi.quantity, qi.unit_price_cents, qi.position
  FROM public."QuoteItem" AS qi
  WHERE qi.quote_id = v_quote.id AND qi.company_id = v_quote.company_id
  ORDER BY qi.position, qi.id;

  PERFORM private.recalculate_document_totals('service_order', v_order_id);
  PERFORM pg_catalog.set_config('gestorpro.quote_conversion', 'on', true);
  UPDATE public."Quote"
  SET status = 'converted',
      converted_to = v_order_id
  WHERE id = v_quote.id;

  SELECT * INTO v_order
  FROM public."ServiceOrder" AS so
  WHERE so.id = v_order_id;
  RETURN v_order;
END;
$function$;

CREATE OR REPLACE FUNCTION public.convert_quote_to_service_order(p_quote_id text)
RETURNS public."ServiceOrder"
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $function$
  SELECT private.convert_quote_to_service_order(p_quote_id);
$function$;

CREATE OR REPLACE FUNCTION private.can_access_storage_object(
  p_name text,
  p_write boolean
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_parts text[];
  v_company_id text;
  v_resource text;
  v_resource_id text;
  v_role text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_name);
  IF COALESCE(array_length(v_parts, 1), 0) < 2 THEN
    RETURN false;
  END IF;
  v_company_id := v_parts[1];
  v_resource := v_parts[2];
  v_resource_id := v_parts[3];
  v_role := private.current_app_role();

  IF NOT EXISTS (
    SELECT 1 FROM public."Company" AS c WHERE c.id = v_company_id
  ) THEN
    RETURN false;
  END IF;

  IF v_resource = 'logos' THEN
    RETURN COALESCE(array_length(v_parts, 1), 0) = 2
      AND (
        private.is_platform_admin()
        OR (
          v_role IN ('company_admin', 'staff')
          AND private.current_company_id() = v_company_id
          AND (NOT p_write OR v_role = 'company_admin')
        )
      );
  END IF;

  IF v_resource = 'notes' THEN
    RETURN COALESCE(array_length(v_parts, 1), 0) = 3
      AND v_resource_id IS NOT NULL
      AND (
        private.is_platform_admin()
        OR (
          v_role = 'company_admin'
          AND private.current_company_id() = v_company_id
        )
      )
      AND EXISTS (
        SELECT 1
        FROM public."Note" AS n
        WHERE n.id = v_resource_id
          AND n.company_id = v_company_id
      );
  END IF;

  IF v_resource <> 'service-orders'
     OR COALESCE(array_length(v_parts, 1), 0) < 3
     OR v_resource_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN private.can_read_service_order(v_resource_id, v_company_id);
END;
$function$;

GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_storage_object(text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION private.current_app_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.current_company_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.deactivate_staff_after_team_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.protect_company_platform_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.platform_admin_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.is_canonical_platform_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.prevent_unauthorized_platform_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.is_platform_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_manage_company(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_service_order(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_access_storage_object(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.enforce_company_scope() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.allocate_document_number(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.recalculate_document_totals(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.calculate_item_total() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.recalculate_after_item_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.assign_quote_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_quote_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_quote_item_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.assign_service_order_author() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_service_order_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_service_order_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_document_totals() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.validate_document_discount() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.resolve_company(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.create_client_with_vehicle(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.create_service_order(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.create_quote(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.update_quote(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.delete_quote(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.convert_quote_to_service_order(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.service_order_transition_allowed(text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.update_service_order(text, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.transition_service_order(text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.delete_service_order(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.can_access_storage_object(text, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_company_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_manage_company(text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_service_order(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_storage_object(text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION private.create_quote(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION private.update_quote(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION private.delete_quote(text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.convert_quote_to_service_order(text) TO authenticated;
GRANT USAGE ON SCHEMA storage TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS company_set_updated_at ON public."Company";
CREATE TRIGGER company_set_updated_at
  BEFORE UPDATE ON public."Company"
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

DO $triggers$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'Client', 'Vehicle', 'CatalogItem', 'TeamMember', 'Note'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_' || v_table || '_updated_at', v_table);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.set_updated_at()',
      'trg_' || v_table || '_updated_at',
      v_table
    );
  END LOOP;
END;
$triggers$;

DROP TRIGGER IF EXISTS trg_client_company_scope ON public."Client";
CREATE TRIGGER trg_client_company_scope
  BEFORE INSERT OR UPDATE ON public."Client"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_vehicle_company_scope ON public."Vehicle";
CREATE TRIGGER trg_vehicle_company_scope
  BEFORE INSERT OR UPDATE ON public."Vehicle"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_catalog_item_company_scope ON public."CatalogItem";
CREATE TRIGGER trg_catalog_item_company_scope
  BEFORE INSERT OR UPDATE ON public."CatalogItem"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_team_member_company_scope ON public."TeamMember";
CREATE TRIGGER trg_team_member_company_scope
  BEFORE INSERT OR UPDATE ON public."TeamMember"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_upload_company_scope ON public."Upload";
CREATE TRIGGER trg_upload_company_scope
  BEFORE INSERT OR UPDATE ON public."Upload"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_note_company_scope ON public."Note";
CREATE TRIGGER trg_note_company_scope
  BEFORE INSERT OR UPDATE ON public."Note"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();

CREATE OR REPLACE FUNCTION private.validate_note_related_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_exists boolean;
BEGIN
  IF NEW.type = 'general' THEN
    IF NEW.related_id IS NOT NULL THEN
      RAISE EXCEPTION 'Notas gerais não podem apontar para um registro.'
        USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.related_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.type = 'client' THEN
    SELECT EXISTS (
      SELECT 1 FROM public."Client" AS c
      WHERE c.id = NEW.related_id AND c.company_id = NEW.company_id
    ) INTO v_exists;
  ELSIF NEW.type = 'vehicle' THEN
    SELECT EXISTS (
      SELECT 1 FROM public."Vehicle" AS v
      WHERE v.id = NEW.related_id AND v.company_id = NEW.company_id
    ) INTO v_exists;
  ELSIF NEW.type = 'service_order' THEN
    SELECT EXISTS (
      SELECT 1 FROM public."ServiceOrder" AS so
      WHERE so.id = NEW.related_id AND so.company_id = NEW.company_id
    ) INTO v_exists;
  ELSE
    v_exists := false;
  END IF;

  IF NOT COALESCE(v_exists, false) THEN
    RAISE EXCEPTION 'O registro vinculado não pertence à empresa da nota.'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_note_related_scope ON public."Note";
CREATE TRIGGER trg_note_related_scope
  BEFORE INSERT OR UPDATE ON public."Note"
  FOR EACH ROW EXECUTE FUNCTION private.validate_note_related_scope();
DROP TRIGGER IF EXISTS trg_quote_a_company_scope ON public."Quote";
CREATE TRIGGER trg_quote_a_company_scope
  BEFORE INSERT OR UPDATE ON public."Quote"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_quote_item_company_scope ON public."QuoteItem";
CREATE TRIGGER trg_quote_item_company_scope
  BEFORE INSERT OR UPDATE ON public."QuoteItem"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_service_order_a_company_scope ON public."ServiceOrder";
CREATE TRIGGER trg_service_order_a_company_scope
  BEFORE INSERT OR UPDATE ON public."ServiceOrder"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_service_order_item_company_scope ON public."ServiceOrderItem";
CREATE TRIGGER trg_service_order_item_company_scope
  BEFORE INSERT OR UPDATE ON public."ServiceOrderItem"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();
DROP TRIGGER IF EXISTS trg_service_order_responsible_company_scope
  ON public."ServiceOrderResponsible";
CREATE TRIGGER trg_service_order_responsible_company_scope
  BEFORE INSERT OR UPDATE ON public."ServiceOrderResponsible"
  FOR EACH ROW EXECUTE FUNCTION private.enforce_company_scope();

DROP TRIGGER IF EXISTS trg_quote_b_number ON public."Quote";
CREATE TRIGGER trg_quote_b_number
  BEFORE INSERT ON public."Quote"
  FOR EACH ROW EXECUTE FUNCTION private.assign_quote_number();
DROP TRIGGER IF EXISTS trg_quote_c_immutable ON public."Quote";
CREATE TRIGGER trg_quote_c_immutable
  BEFORE UPDATE OR DELETE ON public."Quote"
  FOR EACH ROW EXECUTE FUNCTION private.guard_quote_update();
DROP TRIGGER IF EXISTS trg_quote_d_totals ON public."Quote";
CREATE TRIGGER trg_quote_d_totals
  BEFORE INSERT OR UPDATE ON public."Quote"
  FOR EACH ROW EXECUTE FUNCTION private.guard_document_totals('quote');
DROP TRIGGER IF EXISTS trg_quote_z_updated_at ON public."Quote";
CREATE TRIGGER trg_quote_z_updated_at
  BEFORE UPDATE ON public."Quote"
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
DROP TRIGGER IF EXISTS trg_quote_validate_discount ON public."Quote";
CREATE CONSTRAINT TRIGGER trg_quote_validate_discount
  AFTER INSERT OR UPDATE ON public."Quote"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.validate_document_discount('quote');
DROP TRIGGER IF EXISTS trg_quote_item_a_immutable ON public."QuoteItem";
CREATE TRIGGER trg_quote_item_a_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON public."QuoteItem"
  FOR EACH ROW EXECUTE FUNCTION private.guard_quote_item_mutation();
DROP TRIGGER IF EXISTS trg_quote_item_b_total ON public."QuoteItem";
CREATE TRIGGER trg_quote_item_b_total
  BEFORE INSERT OR UPDATE ON public."QuoteItem"
  FOR EACH ROW EXECUTE FUNCTION private.calculate_item_total();
DROP TRIGGER IF EXISTS trg_quote_item_z_recalculate ON public."QuoteItem";
CREATE CONSTRAINT TRIGGER trg_quote_item_z_recalculate
  AFTER INSERT OR UPDATE OR DELETE ON public."QuoteItem"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.recalculate_after_item_change('quote');

DROP TRIGGER IF EXISTS trg_service_order_b_author ON public."ServiceOrder";
CREATE TRIGGER trg_service_order_b_author
  BEFORE INSERT OR UPDATE ON public."ServiceOrder"
  FOR EACH ROW EXECUTE FUNCTION private.assign_service_order_author();
DROP TRIGGER IF EXISTS trg_service_order_c_totals ON public."ServiceOrder";
CREATE TRIGGER trg_service_order_c_totals
  BEFORE INSERT OR UPDATE ON public."ServiceOrder"
  FOR EACH ROW EXECUTE FUNCTION private.guard_document_totals('service_order');
DROP TRIGGER IF EXISTS trg_service_order_d_immutable ON public."ServiceOrder";
CREATE TRIGGER trg_service_order_d_immutable
  BEFORE UPDATE ON public."ServiceOrder"
  FOR EACH ROW EXECUTE FUNCTION private.guard_service_order_update();
DROP TRIGGER IF EXISTS trg_service_order_e_delete_guard ON public."ServiceOrder";
CREATE TRIGGER trg_service_order_e_delete_guard
  BEFORE DELETE ON public."ServiceOrder"
  FOR EACH ROW EXECUTE FUNCTION private.guard_service_order_delete();
DROP TRIGGER IF EXISTS trg_service_order_z_updated_at ON public."ServiceOrder";
CREATE TRIGGER trg_service_order_z_updated_at
  BEFORE UPDATE ON public."ServiceOrder"
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
DROP TRIGGER IF EXISTS trg_service_order_validate_discount ON public."ServiceOrder";
CREATE CONSTRAINT TRIGGER trg_service_order_validate_discount
  AFTER INSERT OR UPDATE ON public."ServiceOrder"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.validate_document_discount('service_order');
DROP TRIGGER IF EXISTS trg_service_order_item_a_total ON public."ServiceOrderItem";
CREATE TRIGGER trg_service_order_item_a_total
  BEFORE INSERT OR UPDATE ON public."ServiceOrderItem"
  FOR EACH ROW EXECUTE FUNCTION private.calculate_item_total();
DROP TRIGGER IF EXISTS trg_service_order_item_z_recalculate ON public."ServiceOrderItem";
CREATE CONSTRAINT TRIGGER trg_service_order_item_z_recalculate
  AFTER INSERT OR UPDATE OR DELETE ON public."ServiceOrderItem"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.recalculate_after_item_change('service_order');

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Company" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Client" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Vehicle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CatalogItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."TeamMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Upload" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Note" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Quote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."QuoteItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ServiceOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ServiceOrderItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ServiceOrderResponsible" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.profiles,
  public."Company",
  public."Client",
  public."Vehicle",
  public."CatalogItem",
  public."TeamMember",
  public."Upload",
  public."Note",
  public."Quote",
  public."QuoteItem",
  public."ServiceOrder",
  public."ServiceOrderItem",
  public."ServiceOrderResponsible"
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public."Company",
  public."Client",
  public."Vehicle",
  public."CatalogItem",
  public."TeamMember",
  public."Upload",
  public."Note"
TO authenticated;
GRANT SELECT ON TABLE
  public."Quote",
  public."QuoteItem",
  public."ServiceOrder",
  public."ServiceOrderItem",
  public."ServiceOrderResponsible"
TO authenticated;

-- If the old Express schema is already present, lock down password hashes and
-- binary upload payloads instead of accidentally exposing them through PostgREST.
DO $legacy_access$
DECLARE
  v_has_legacy_upload_bytes boolean;
BEGIN
  IF to_regclass('public."User"') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public."User" FROM PUBLIC, anon, authenticated';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = to_regclass('public."Upload"')
      AND a.attname = 'data'
      AND NOT a.attisdropped
  )
  INTO v_has_legacy_upload_bytes;

  IF v_has_legacy_upload_bytes THEN
    EXECUTE 'REVOKE SELECT, INSERT, UPDATE ON TABLE public."Upload" FROM anon, authenticated';
    EXECUTE 'GRANT SELECT (id, company_id, uploaded_by, storage_key, original_name, mime_type, size_bytes, checksum_sha256, deleted_at, "createdAt") ON public."Upload" TO authenticated';
    EXECUTE 'GRANT INSERT (id, company_id, uploaded_by, storage_key, original_name, mime_type, size_bytes, checksum_sha256, deleted_at, "createdAt") ON public."Upload" TO authenticated';
    EXECUTE 'GRANT UPDATE (uploaded_by, storage_key, original_name, mime_type, size_bytes, checksum_sha256, deleted_at) ON public."Upload" TO authenticated';
  END IF;
END;
$legacy_access$;

DROP POLICY IF EXISTS profiles_read_self_or_platform ON public.profiles;
CREATE POLICY profiles_read_self_or_platform
  ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT private.is_platform_admin()));

DROP POLICY IF EXISTS company_read_tenant ON public."Company";
CREATE POLICY company_read_tenant
  ON public."Company" FOR SELECT TO authenticated
  USING (
    (SELECT private.is_platform_admin())
    OR id = (SELECT private.current_company_id())
  );
DROP POLICY IF EXISTS company_insert_platform ON public."Company";
CREATE POLICY company_insert_platform
  ON public."Company" FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_platform_admin()));
DROP POLICY IF EXISTS company_update_admin ON public."Company";
CREATE POLICY company_update_admin
  ON public."Company" FOR UPDATE TO authenticated
  USING (
    (SELECT private.is_platform_admin())
    OR (
      (SELECT private.current_app_role()) = 'company_admin'
      AND id = (SELECT private.current_company_id())
    )
  )
  WITH CHECK (
    (SELECT private.is_platform_admin())
    OR (
      (SELECT private.current_app_role()) = 'company_admin'
      AND id = (SELECT private.current_company_id())
    )
  );
DROP POLICY IF EXISTS company_delete_platform ON public."Company";
CREATE POLICY company_delete_platform
  ON public."Company" FOR DELETE TO authenticated
  USING ((SELECT private.is_platform_admin()));

DROP POLICY IF EXISTS clients_read_tenant ON public."Client";
CREATE POLICY clients_read_tenant
  ON public."Client" FOR SELECT TO authenticated
  USING (
    (SELECT private.is_platform_admin())
    OR company_id = (SELECT private.current_company_id())
  );
DROP POLICY IF EXISTS clients_insert_admin ON public."Client";
CREATE POLICY clients_insert_admin
  ON public."Client" FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_company(company_id));
DROP POLICY IF EXISTS clients_update_admin ON public."Client";
CREATE POLICY clients_update_admin
  ON public."Client" FOR UPDATE TO authenticated
  USING (private.can_manage_company(company_id))
  WITH CHECK (private.can_manage_company(company_id));
DROP POLICY IF EXISTS clients_delete_admin ON public."Client";
CREATE POLICY clients_delete_admin
  ON public."Client" FOR DELETE TO authenticated
  USING (private.can_manage_company(company_id));

DROP POLICY IF EXISTS vehicles_read_tenant ON public."Vehicle";
CREATE POLICY vehicles_read_tenant
  ON public."Vehicle" FOR SELECT TO authenticated
  USING (
    (SELECT private.is_platform_admin())
    OR company_id = (SELECT private.current_company_id())
  );
DROP POLICY IF EXISTS vehicles_insert_admin ON public."Vehicle";
CREATE POLICY vehicles_insert_admin
  ON public."Vehicle" FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_company(company_id));
DROP POLICY IF EXISTS vehicles_update_admin ON public."Vehicle";
CREATE POLICY vehicles_update_admin
  ON public."Vehicle" FOR UPDATE TO authenticated
  USING (private.can_manage_company(company_id))
  WITH CHECK (private.can_manage_company(company_id));
DROP POLICY IF EXISTS vehicles_delete_admin ON public."Vehicle";
CREATE POLICY vehicles_delete_admin
  ON public."Vehicle" FOR DELETE TO authenticated
  USING (private.can_manage_company(company_id));

DROP POLICY IF EXISTS catalog_read_tenant ON public."CatalogItem";
CREATE POLICY catalog_read_tenant
  ON public."CatalogItem" FOR SELECT TO authenticated
  USING (
    (SELECT private.is_platform_admin())
    OR company_id = (SELECT private.current_company_id())
  );
DROP POLICY IF EXISTS catalog_insert_admin ON public."CatalogItem";
CREATE POLICY catalog_insert_admin
  ON public."CatalogItem" FOR INSERT TO authenticated
  WITH CHECK (private.can_manage_company(company_id));
DROP POLICY IF EXISTS catalog_update_admin ON public."CatalogItem";
CREATE POLICY catalog_update_admin
  ON public."CatalogItem" FOR UPDATE TO authenticated
  USING (private.can_manage_company(company_id))
  WITH CHECK (private.can_manage_company(company_id));
DROP POLICY IF EXISTS catalog_delete_admin ON public."CatalogItem";
CREATE POLICY catalog_delete_admin
  ON public."CatalogItem" FOR DELETE TO authenticated
  USING (private.can_manage_company(company_id));

DROP POLICY IF EXISTS team_members_manage_admin ON public."TeamMember";
CREATE POLICY team_members_manage_admin
  ON public."TeamMember" FOR ALL TO authenticated
  USING (private.can_manage_company(company_id))
  WITH CHECK (private.can_manage_company(company_id));

DROP POLICY IF EXISTS notes_manage_admin ON public."Note";
CREATE POLICY notes_manage_admin
  ON public."Note" FOR ALL TO authenticated
  USING (private.can_manage_company(company_id))
  WITH CHECK (private.can_manage_company(company_id));

DROP POLICY IF EXISTS quotes_manage_admin ON public."Quote";
DROP POLICY IF EXISTS quotes_read_admin ON public."Quote";
CREATE POLICY quotes_read_admin
  ON public."Quote" FOR SELECT TO authenticated
  USING (private.can_manage_company(company_id));

DROP POLICY IF EXISTS quote_items_manage_admin ON public."QuoteItem";
DROP POLICY IF EXISTS quote_items_read_admin ON public."QuoteItem";
CREATE POLICY quote_items_read_admin
  ON public."QuoteItem" FOR SELECT TO authenticated
  USING (
    private.can_manage_company(company_id)
    AND EXISTS (
      SELECT 1
      FROM public."Quote" AS q
      WHERE q.id = public."QuoteItem".quote_id
        AND q.company_id = public."QuoteItem".company_id
    )
  );

DROP POLICY IF EXISTS service_orders_read_scope ON public."ServiceOrder";
CREATE POLICY service_orders_read_scope
  ON public."ServiceOrder" FOR SELECT TO authenticated
  USING (
    (SELECT private.is_platform_admin())
    OR (
      company_id = (SELECT private.current_company_id())
      AND (
        (SELECT private.current_app_role()) = 'company_admin'
        OR (
          (SELECT private.current_app_role()) = 'staff'
          AND created_by_id = (SELECT auth.uid())::text
        )
      )
    )
  );
DROP POLICY IF EXISTS service_orders_update_admin ON public."ServiceOrder";
CREATE POLICY service_orders_update_admin
  ON public."ServiceOrder" FOR UPDATE TO authenticated
  USING (private.can_manage_company(company_id))
  WITH CHECK (private.can_manage_company(company_id));
DROP POLICY IF EXISTS service_orders_delete_admin ON public."ServiceOrder";
CREATE POLICY service_orders_delete_admin
  ON public."ServiceOrder" FOR DELETE TO authenticated
  USING (private.can_manage_company(company_id));

DROP POLICY IF EXISTS service_order_items_read_parent ON public."ServiceOrderItem";
CREATE POLICY service_order_items_read_parent
  ON public."ServiceOrderItem" FOR SELECT TO authenticated
  USING (private.can_read_service_order(service_order_id, company_id));
DROP POLICY IF EXISTS service_order_items_insert_admin ON public."ServiceOrderItem";
CREATE POLICY service_order_items_insert_admin
  ON public."ServiceOrderItem" FOR INSERT TO authenticated
  WITH CHECK (
    private.can_manage_company(company_id)
    AND private.can_read_service_order(service_order_id, company_id)
    AND (SELECT private.current_app_role()) IN ('platform_admin', 'company_admin')
  );
DROP POLICY IF EXISTS service_order_items_update_admin ON public."ServiceOrderItem";
CREATE POLICY service_order_items_update_admin
  ON public."ServiceOrderItem" FOR UPDATE TO authenticated
  USING (
    private.can_manage_company(company_id)
    AND private.can_read_service_order(service_order_id, company_id)
  )
  WITH CHECK (
    private.can_manage_company(company_id)
    AND private.can_read_service_order(service_order_id, company_id)
  );
DROP POLICY IF EXISTS service_order_items_delete_admin ON public."ServiceOrderItem";
CREATE POLICY service_order_items_delete_admin
  ON public."ServiceOrderItem" FOR DELETE TO authenticated
  USING (
    private.can_manage_company(company_id)
    AND private.can_read_service_order(service_order_id, company_id)
  );

DROP POLICY IF EXISTS service_order_responsibles_read_parent
  ON public."ServiceOrderResponsible";
CREATE POLICY service_order_responsibles_read_parent
  ON public."ServiceOrderResponsible" FOR SELECT TO authenticated
  USING (private.can_read_service_order(service_order_id, company_id));
DROP POLICY IF EXISTS service_order_responsibles_manage_admin
  ON public."ServiceOrderResponsible";
CREATE POLICY service_order_responsibles_manage_admin
  ON public."ServiceOrderResponsible" FOR ALL TO authenticated
  USING (
    private.can_manage_company(company_id)
    AND private.can_read_service_order(service_order_id, company_id)
  )
  WITH CHECK (
    private.can_manage_company(company_id)
    AND private.can_read_service_order(service_order_id, company_id)
  );

DROP POLICY IF EXISTS uploads_read_scope ON public."Upload";
CREATE POLICY uploads_read_scope
  ON public."Upload" FOR SELECT TO authenticated
  USING (
    private.can_manage_company(company_id)
    OR (
      (SELECT private.current_app_role()) = 'staff'
      AND uploaded_by = (SELECT auth.uid())::text
      AND private.can_read_service_order(
        split_part(storage_key, '/', 3),
        company_id
      )
    )
  );
DROP POLICY IF EXISTS uploads_insert_scope ON public."Upload";
CREATE POLICY uploads_insert_scope
  ON public."Upload" FOR INSERT TO authenticated
  WITH CHECK (
    (
      private.can_manage_company(company_id)
      OR (
        (SELECT private.current_app_role()) = 'staff'
        AND uploaded_by = (SELECT auth.uid())::text
        AND private.can_read_service_order(
          split_part(storage_key, '/', 3),
          company_id
        )
      )
    )
    AND split_part(storage_key, '/', 1) = company_id
    AND split_part(storage_key, '/', 2) = 'service-orders'
  );
DROP POLICY IF EXISTS uploads_update_scope ON public."Upload";
CREATE POLICY uploads_update_scope
  ON public."Upload" FOR UPDATE TO authenticated
  USING (
    private.can_manage_company(company_id)
    OR (
      (SELECT private.current_app_role()) = 'staff'
      AND uploaded_by = (SELECT auth.uid())::text
      AND private.can_read_service_order(split_part(storage_key, '/', 3), company_id)
    )
  )
  WITH CHECK (
    private.can_manage_company(company_id)
    AND split_part(storage_key, '/', 1) = company_id
  );
DROP POLICY IF EXISTS uploads_delete_admin ON public."Upload";
CREATE POLICY uploads_delete_admin
  ON public."Upload" FOR DELETE TO authenticated
  USING (private.can_manage_company(company_id));

-- Staff can only read rows belonging to their own OS; order creation is RPC-only.
-- Direct INSERT on ServiceOrder is intentionally not granted to authenticated.

REVOKE ALL ON FUNCTION public.create_service_order(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_service_order(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transition_service_order(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_service_order(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_quote(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_quote(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_quote(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.recalculate_service_order_totals(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.recalculate_quote_totals(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.convert_quote_to_service_order(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_service_order(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_service_order(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_service_order(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_service_order(text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_client_with_vehicle(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_client_with_vehicle(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_quote(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_quote(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_quote(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_service_order_totals(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_quote_totals(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.convert_quote_to_service_order(text) TO authenticated;

INSERT INTO storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
VALUES (
  'bruno-private',
  'bruno-private',
  false,
  10485760,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS bruno_private_read ON storage.objects;
CREATE POLICY bruno_private_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'bruno-private'
    AND private.can_access_storage_object(name, false)
  );
DROP POLICY IF EXISTS bruno_private_upload ON storage.objects;
CREATE POLICY bruno_private_upload
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'bruno-private'
    AND private.can_access_storage_object(name, true)
  );
DROP POLICY IF EXISTS bruno_private_update ON storage.objects;
CREATE POLICY bruno_private_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'bruno-private'
    AND private.can_access_storage_object(name, true)
  )
  WITH CHECK (
    bucket_id = 'bruno-private'
    AND private.can_access_storage_object(name, true)
  );
DROP POLICY IF EXISTS bruno_private_delete ON storage.objects;
CREATE POLICY bruno_private_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'bruno-private'
    AND private.can_access_storage_object(name, true)
  );

DO $verify$
DECLARE
  v_table text;
  v_missing text[] := ARRAY[]::text[];
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'profiles', 'Company', 'Client', 'Vehicle', 'CatalogItem', 'TeamMember',
    'Upload', 'Note', 'Quote', 'QuoteItem', 'ServiceOrder',
    'ServiceOrderItem', 'ServiceOrderResponsible'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_class AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_table
        AND c.relrowsecurity
    ) THEN
      v_missing := array_append(v_missing, v_table);
    END IF;
  END LOOP;

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'RLS ausente nas tabelas: %', array_to_string(v_missing, ', ');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'bruno-private' AND public = false
  ) THEN
    RAISE EXCEPTION 'O bucket privado bruno-private não foi criado corretamente.';
  END IF;
  IF has_table_privilege('anon', 'public."ServiceOrder"', 'SELECT')
     OR has_table_privilege('anon', 'public."Client"', 'SELECT') THEN
    RAISE EXCEPTION 'O papel anon não deve ler dados de negócio.';
  END IF;
  IF to_regclass('public."User"') IS NOT NULL
     AND has_table_privilege('authenticated', 'public."User"', 'SELECT') THEN
    RAISE EXCEPTION 'A tabela legada User não deve ser acessível pelo Data API.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = to_regclass('public."Upload"')
      AND a.attname = 'data'
      AND NOT a.attisdropped
  ) AND has_column_privilege('authenticated', 'public."Upload"', 'data', 'SELECT') THEN
    RAISE EXCEPTION 'O payload binário legado de Upload não deve ser exposto.';
  END IF;
END;
$verify$;

INSERT INTO private.bruno_lavacar_schema_state (singleton, version)
VALUES (true, 'v1')
ON CONFLICT (singleton) DO UPDATE
SET version = EXCLUDED.version,
    applied_at = now();


-- Invitation reservations and staff-link isolation mirror the blocked migration.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active boolean;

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


-- Canonical platform identity migration is applied after the team-access migration.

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

-- Provision profiles only after creating users in Supabase Auth. Do this as a
-- trusted database administrator; clients cannot insert or change their role:
-- INSERT INTO public.profiles (id, display_name, role, company_id)
-- SELECT id, 'Administrador da plataforma', 'platform_admin', NULL
-- FROM auth.users WHERE email = 'admin@example.com';
--
-- Storage object paths:
--   <company_id>/logos/<file>
--   <company_id>/service-orders/<service_order_id>/<file>
