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


-- Authorization helpers are intentionally callable only by signed-in clients.
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.current_app_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.current_company_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_platform_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_manage_company(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_service_order(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_company_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_manage_company(text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_service_order(text, text) TO authenticated;
