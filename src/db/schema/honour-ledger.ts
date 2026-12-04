import { pgTable, uuid, varchar, text, integer, timestamp, index } from "drizzle-orm/pg-core";
import { users } from "./users";
import { loans } from "./loans";
import { books } from "./books";

/**
 * Auditable Honour Points reward ledger.
 * Source of truth for accumulated reading rewards; uniqueness on `dedupe_key`
 * guarantees idempotency under retries and concurrent return requests.
 */
export const honourLedger = pgTable(
  "honour_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    loanId: uuid("loan_id").references(() => loans.id, { onDelete: "set null" }),
    bookId: uuid("book_id").references(() => books.id, { onDelete: "set null" }),
    eventType: varchar("event_type", { length: 40 }).notNull(),
    points: integer("points").notNull(),
    description: text("description").notNull(),
    milestoneTarget: integer("milestone_target"),
    dedupeKey: varchar("dedupe_key", { length: 120 }).notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_honour_ledger_user_created").on(table.userId, table.createdAt),
    index("idx_honour_ledger_loan").on(table.loanId),
    index("idx_honour_ledger_created_user").on(table.createdAt, table.userId),
  ]
);

export type HonourLedgerEntry = typeof honourLedger.$inferSelect;
export type NewHonourLedgerEntry = typeof honourLedger.$inferInsert;
