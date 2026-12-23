BEGIN;

ALTER TABLE public."Company"
  ADD COLUMN IF NOT EXISTS trade_name text,
  ADD COLUMN IF NOT EXISTS legal_name text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Enforce CNPJ uniqueness independent of punctuation, including legacy rows.
DO $cnpj_duplicates$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public."Company"
    WHERE cnpj IS NOT NULL
    GROUP BY regexp_replace(cnpj, '[^0-9]', '', 'g')
    HAVING regexp_replace(cnpj, '[^0-9]', '', 'g') <> '' AND count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Há empresas com CNPJ duplicado após normalização; revise esses registros antes de aplicar a migration.';
  END IF;
END;
$cnpj_duplicates$;

CREATE UNIQUE INDEX IF NOT EXISTS company_cnpj_digits_unique
  ON public."Company" ((regexp_replace(cnpj, '[^0-9]', '', 'g')))
  WHERE cnpj IS NOT NULL AND regexp_replace(cnpj, '[^0-9]', '', 'g') <> '';

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public."Company"'::regclass
      AND conname = 'company_status_valid'
  ) THEN
    ALTER TABLE public."Company"
      ADD CONSTRAINT company_status_valid
      CHECK (status IN ('active', 'inactive', 'pending'));
  END IF;
END;
$constraints$;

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
    AND p.role IN ('company_admin', 'staff')
    AND c.status = 'active'
    AND c.deleted_at IS NULL
  LIMIT 1;
$function$;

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

REVOKE ALL ON FUNCTION private.protect_company_platform_fields() FROM PUBLIC, anon, authenticated;

COMMIT;
