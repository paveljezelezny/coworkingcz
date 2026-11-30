-- Den zdarma (2026-11-30). Idempotentní: jde pustit opakovaně.
-- Stejné příkazy jsou v scripts/migrate.mjs, takže se při nasazení pustí samy
-- před `next build`. Ručně: Supabase → SQL Editor → vložit celý soubor → Run.

-- 1) Nastavení coworkingu
CREATE TABLE IF NOT EXISTS "FreeDaySetting" (
  "coworkingSlug" TEXT PRIMARY KEY,
  "enabled"       BOOLEAN NOT NULL DEFAULT false,
  "dailyCapacity" INTEGER NOT NULL DEFAULT 1,
  "updatedById"   TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FreeDaySetting_capacity_check') THEN
    ALTER TABLE "FreeDaySetting" ADD CONSTRAINT "FreeDaySetting_capacity_check" CHECK ("dailyCapacity" BETWEEN 1 AND 50);
  END IF;
END $$;
ALTER TABLE "FreeDaySetting" ENABLE ROW LEVEL SECURITY;

-- 2) Rezervace (tabulka FreeVisit už může existovat z dřívějšího prisma db push)
CREATE TABLE IF NOT EXISTS "FreeVisit" (
  "id"            TEXT PRIMARY KEY,
  "profileId"     TEXT NOT NULL,
  "coworkingSlug" TEXT NOT NULL,
  "visitDate"     TIMESTAMP(3) NOT NULL,
  "month"         INTEGER NOT NULL,
  "year"          INTEGER NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FreeVisit_profileId_fkey') THEN
    ALTER TABLE "FreeVisit" ADD CONSTRAINT "FreeVisit_profileId_fkey"
      FOREIGN KEY ("profileId") REFERENCES "CoworkerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "quarter" INTEGER;
UPDATE "FreeVisit" SET "quarter" = (("month" - 1) / 3) + 1 WHERE "quarter" IS NULL;
ALTER TABLE "FreeVisit" ALTER COLUMN "quarter" SET NOT NULL;
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'booked';
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "code" TEXT;
UPDATE "FreeVisit" SET "code" = upper(substr(md5(random()::text || "id"), 1, 10)) WHERE "code" IS NULL;
ALTER TABLE "FreeVisit" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "checkedInAt" TIMESTAMP(3);
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "checkedInById" TEXT;
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "cancelledById" TEXT;
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "noShowAt" TIMESTAMP(3);
ALTER TABLE "FreeVisit" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FreeVisit_status_check') THEN
    ALTER TABLE "FreeVisit" ADD CONSTRAINT "FreeVisit_status_check"
      CHECK ("status" IN ('booked', 'checked_in', 'cancelled', 'no_show'));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "FreeVisit_code_key" ON "FreeVisit"("code");
CREATE INDEX IF NOT EXISTS "FreeVisit_profileId_idx" ON "FreeVisit"("profileId");
CREATE INDEX IF NOT EXISTS "FreeVisit_coworkingSlug_idx" ON "FreeVisit"("coworkingSlug");
CREATE INDEX IF NOT EXISTS "FreeVisit_coworkingSlug_visitDate_idx" ON "FreeVisit"("coworkingSlug", "visitDate");
CREATE INDEX IF NOT EXISTS "FreeVisit_profileId_year_idx" ON "FreeVisit"("profileId", "year");
-- Pojistky pravidel přímo v DB (platí jen pro nezrušené rezervace):
-- jeden den zdarma na člena a den, jeden coworking na člena a čtvrtletí.
CREATE UNIQUE INDEX IF NOT EXISTS "FreeVisit_active_day_key"
  ON "FreeVisit"("profileId", "visitDate") WHERE "status" <> 'cancelled';
CREATE UNIQUE INDEX IF NOT EXISTS "FreeVisit_active_quarter_key"
  ON "FreeVisit"("profileId", "coworkingSlug", "year", "quarter") WHERE "status" <> 'cancelled';
ALTER TABLE "FreeVisit" ENABLE ROW LEVEL SECURITY;
