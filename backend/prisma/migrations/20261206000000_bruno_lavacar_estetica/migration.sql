-- Migration: Adaptação Bruno Lava Car — Estética Automotiva

ALTER TABLE "Company"
  ADD COLUMN IF NOT EXISTS "slogan" TEXT DEFAULT 'Estética Automotiva',
  ADD COLUMN IF NOT EXISTS "city_state" TEXT DEFAULT 'Florianópolis / SC',
  ADD COLUMN IF NOT EXISTS "website" TEXT DEFAULT 'https://www.brunolavacar.com.br/',
  ADD COLUMN IF NOT EXISTS "instagram" TEXT DEFAULT '@bruno_lavacar',
  ADD COLUMN IF NOT EXISTS "facebook" TEXT DEFAULT '/brunolavacarfloripa';

ALTER TABLE "Company" ALTER COLUMN "primary_color" SET DEFAULT '#22C55E';

ALTER TABLE "Vehicle"
  ADD COLUMN IF NOT EXISTS "porte" TEXT,
  ADD COLUMN IF NOT EXISTS "notes" TEXT;

ALTER TABLE "ServiceOrder"
  ADD COLUMN IF NOT EXISTS "client_phone_snapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "vehicle_color_snapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "vehicle_porte_snapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "vehicle_km_snapshot" INTEGER,
  ADD COLUMN IF NOT EXISTS "entry_time" TEXT,
  ADD COLUMN IF NOT EXISTS "checklist_avarias" TEXT,
  ADD COLUMN IF NOT EXISTS "payment_method" TEXT;

ALTER TABLE "Quote"
  ADD COLUMN IF NOT EXISTS "client_phone_snapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "vehicle_color_snapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "vehicle_porte_snapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "vehicle_km_snapshot" INTEGER,
  ADD COLUMN IF NOT EXISTS "checklist_avarias" TEXT,
  ADD COLUMN IF NOT EXISTS "payment_method" TEXT;

ALTER TABLE "ServiceOrderItem" ADD COLUMN IF NOT EXISTS "catalog_item_id" TEXT;
ALTER TABLE "QuoteItem" ADD COLUMN IF NOT EXISTS "catalog_item_id" TEXT;

CREATE TABLE IF NOT EXISTS "TeamMember" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "phone" TEXT,
  "commission_percent" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TeamMember_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "TeamMember_company_id_idx" ON "TeamMember"("company_id");

CREATE TABLE IF NOT EXISTS "ServiceOrderResponsible" (
  "service_order_id" TEXT NOT NULL,
  "team_member_id" TEXT NOT NULL,
  CONSTRAINT "ServiceOrderResponsible_pkey" PRIMARY KEY ("service_order_id", "team_member_id"),
  CONSTRAINT "ServiceOrderResponsible_service_order_id_fkey" FOREIGN KEY ("service_order_id") REFERENCES "ServiceOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ServiceOrderResponsible_team_member_id_fkey" FOREIGN KEY ("team_member_id") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ServiceOrderResponsible_team_member_id_idx" ON "ServiceOrderResponsible"("team_member_id");

CREATE TABLE IF NOT EXISTS "CatalogItem" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'servico',
  "category" TEXT NOT NULL DEFAULT 'Lavagem',
  "description" TEXT,
  "unit_price_cents" INTEGER NOT NULL DEFAULT 0,
  "stock_quantity" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CatalogItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CatalogItem_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "CatalogItem_company_id_idx" ON "CatalogItem"("company_id");
CREATE INDEX IF NOT EXISTS "CatalogItem_company_id_type_idx" ON "CatalogItem"("company_id", "type");
