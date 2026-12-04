-- Migration 0002: Public Reader Profiles (bio) & Auditable Honour Points Ledger
-- Non-destructive, safe for existing users and records.
-- Server-side Drizzle (`postgres` role with BYPASSRLS) retains full access;
-- direct client access via PostgREST (`PUBLIC`, `anon`, `authenticated`) is fail-closed.

CREATE TABLE IF NOT EXISTS "user_profiles" (
  "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "bio" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "honour_ledger" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "loan_id" uuid REFERENCES "loans"("id") ON DELETE SET NULL,
  "book_id" uuid REFERENCES "books"("id") ON DELETE SET NULL,
  "event_type" varchar(40) NOT NULL,
  "points" integer NOT NULL,
  "description" text NOT NULL,
  "milestone_target" integer,
  "dedupe_key" varchar(120) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "honour_ledger_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_honour_ledger_user_created"
  ON "honour_ledger" USING btree ("user_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_honour_ledger_loan"
  ON "honour_ledger" USING btree ("loan_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_honour_ledger_created_user"
  ON "honour_ledger" USING btree ("created_at", "user_id");
--> statement-breakpoint
ALTER TABLE "user_profiles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "honour_ledger" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "user_profiles" FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON TABLE "honour_ledger" FROM PUBLIC, anon, authenticated;
