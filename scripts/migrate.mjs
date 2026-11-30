/**
 * Runtime schema migration - runs before `next build` on Vercel.
 * Uses DIRECT_URL (port 5432) to bypass PgBouncer transaction-mode limits
 * that block DDL statements like ALTER TABLE.
 */
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL || process.env.DATABASE_URL,
    },
  },
});

const migrations = [
  // Add userId to Event table (was missing from initial deploy)
  `ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "userId" TEXT`,
  // Add FK constraint if it doesn't already exist (safe - uses IF NOT EXISTS workaround)
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'Event_userId_fkey'
     ) THEN
       ALTER TABLE "Event"
         ADD CONSTRAINT "Event_userId_fkey"
         FOREIGN KEY ("userId") REFERENCES "User"("id")
         ON DELETE SET NULL ON UPDATE CASCADE;
     END IF;
   END $$`,

  // ── Pre-launch invitations (pre-landing email capture) ──────────────────
  `CREATE TABLE IF NOT EXISTS "Invitation" (
     "id"          TEXT PRIMARY KEY,
     "email"       TEXT NOT NULL,
     "status"      TEXT NOT NULL DEFAULT 'pending',
     "note"        TEXT,
     "source"      TEXT,
     "utmSource"   TEXT,
     "utmMedium"   TEXT,
     "utmCampaign" TEXT,
     "utmTerm"     TEXT,
     "utmContent"  TEXT,
     "ipHash"      TEXT,
     "userAgent"   TEXT,
     "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
     "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
     "sentAt"      TIMESTAMP(3)
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Invitation_email_key" ON "Invitation"("email")`,
  `CREATE INDEX IF NOT EXISTS "Invitation_status_idx" ON "Invitation"("status")`,
  `CREATE INDEX IF NOT EXISTS "Invitation_createdAt_idx" ON "Invitation"("createdAt")`,

  // ── RLS: každá tabulka vytvořená tímto skriptem musí mít RLS (docs/replan/lessons.md) ──
  `ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY`,

  // ── Den zdarma (2026-11-30): FreeDaySetting + rozšířený FreeVisit, RLS ──
  ...sqlFileStatements('../prisma/sql/2026-11-30-free-day.sql'),
];

/**
 * Rozdělí .sql soubor na jednotlivé příkazy ($executeRawUnsafe neumí víc
 * příkazů naráz). Blok `DO $$ ... END $$;` zůstane vcelku, komentáře pryč.
 */
function sqlFileStatements(relPath) {
  let text;
  try {
    text = readFileSync(new URL(relPath, import.meta.url), 'utf8');
  } catch (err) {
    console.warn('  ⚠ Chybí soubor migrace', relPath, err.message);
    return [];
  }
  const out = [];
  let buf = [];
  let inDo = false;
  for (const line of text.split('\n')) {
    if (!buf.length && (line.trim() === '' || line.trim().startsWith('--'))) continue;
    if (line.trim().startsWith('--')) continue;
    if (!buf.length && line.startsWith('DO $$')) inDo = true;
    buf.push(line);
    const done = inDo ? line.startsWith('END $$;') : line.trim().endsWith(';');
    if (done) {
      out.push(buf.join('\n').trim().replace(/;$/, ''));
      buf = [];
      inDo = false;
    }
  }
  return out;
}

async function run() {
  console.log('Running pre-build migrations...');
  for (const sql of migrations) {
    try {
      await prisma.$executeRawUnsafe(sql);
      console.log('  ✓', sql.slice(0, 60).replace(/\s+/g, ' ').trim(), '...');
    } catch (err) {
      console.warn('  ⚠ Skipped:', err.message);
    }
  }
  console.log('Migrations done.');
}

run()
  .catch((e) => {
    console.error('Migration error (non-fatal):', e.message);
    process.exit(0); // don't block build
  })
  .finally(() => prisma.$disconnect());
