// src/lib/rewards/leaderboard.ts
import { eq, and, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, loans, honourLedger } from "@/db/schema";
import {
  READING_MILESTONES,
  isMissingHonourTableError,
  type ReadingMilestoneDefinition,
} from "@/lib/rewards/honour";

export type LeaderboardFilter =
  | "overall"
  | "monthly"
  | "most_returned"
  | "highest_honour";

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  fullName: string;
  role: string;
  avatarUrl: string | null;
  honourScore: number;
  booksIssued: number;
  booksReturned: number;
  achievements: ReadingMilestoneDefinition[];
}

export interface LeaderboardResult {
  filter: LeaderboardFilter;
  month: string; // YYYY-MM (UTC)
  page: number;
  pageSize: number;
  totalUsers: number;
  totalPages: number;
  topThree: LeaderboardEntry[];
  entries: LeaderboardEntry[];
  currentUserRank: number | null;
  ledgerAvailable: boolean;
}

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Returns a valid `YYYY-MM` UTC month string and its exact `[start, end)` UTC bounds.
 */
export function resolveMonthWindow(rawMonth?: string | null): {
  month: string;
  start: Date;
  end: Date;
} {
  const now = new Date();
  const fallbackMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const month = rawMonth && MONTH_REGEX.test(rawMonth) ? rawMonth : fallbackMonth;
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;

  const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
  return { month, start, end };
}

export function normalizeLeaderboardFilter(raw?: string | null): LeaderboardFilter {
  if (
    raw === "overall" ||
    raw === "monthly" ||
    raw === "most_returned" ||
    raw === "highest_honour"
  ) {
    return raw;
  }
  return "overall";
}

/**
 * Pure deterministic comparator & rank assigner for leaderboard entries.
 * Tie-breaking:
 *   - `most_returned`: booksReturned DESC -> honourScore DESC -> booksIssued DESC -> fullName ASC -> userId ASC
 *   - `overall` / `monthly` / `highest_honour`: honourScore DESC -> booksReturned DESC -> booksIssued DESC -> fullName ASC -> userId ASC
 */
export function rankLeaderboardEntries(
  rawEntries: Omit<LeaderboardEntry, "rank">[],
  filter: LeaderboardFilter
): LeaderboardEntry[] {
  const sorted = [...rawEntries].sort((a, b) => {
    if (filter === "most_returned") {
      if (b.booksReturned !== a.booksReturned) return b.booksReturned - a.booksReturned;
      if (b.honourScore !== a.honourScore) return b.honourScore - a.honourScore;
    } else {
      if (b.honourScore !== a.honourScore) return b.honourScore - a.honourScore;
      if (b.booksReturned !== a.booksReturned) return b.booksReturned - a.booksReturned;
    }
    if (b.booksIssued !== a.booksIssued) return b.booksIssued - a.booksIssued;
    const nameCmp = a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base" });
    if (nameCmp !== 0) return nameCmp;
    return a.userId.localeCompare(b.userId);
  });

  return sorted.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

/**
 * Server-side aggregate leaderboard query across ALL active users (all 4 roles).
 * Excludes suspended and inactive accounts; never selects private fields (email, phone, memberCode).
 */
export async function getLeaderboardData(params: {
  filter?: string | null;
  month?: string | null;
  page?: number;
  pageSize?: number;
  currentUserId?: string;
}): Promise<LeaderboardResult> {
  const filter = normalizeLeaderboardFilter(params.filter);
  const { month, start, end } = resolveMonthWindow(params.month);
  const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 20));

  // 1. Fetch active users (public-safe columns ONLY) and loan aggregates in parallel
  const activeUsersPromise = db
    .select({
      id: users.id,
      fullName: users.fullName,
      role: users.role,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(eq(users.status, "active"));

  const loanStatsPromise = db
    .select({
      userId: loans.userId,
      booksIssued: sql<number>`count(*)::int`,
      booksReturned: sql<number>`count(*) FILTER (WHERE ${loans.status} = 'returned')::int`,
    })
    .from(loans)
    .groupBy(loans.userId);

  const ledgerScoresPromise = (async () => {
    try {
      const rows =
        filter === "monthly"
          ? await db
              .select({
                userId: honourLedger.userId,
                total: sql<number>`COALESCE(SUM(${honourLedger.points}), 0)::int`,
              })
              .from(honourLedger)
              .where(and(gte(honourLedger.createdAt, start), lt(honourLedger.createdAt, end)))
              .groupBy(honourLedger.userId)
          : await db
              .select({
                userId: honourLedger.userId,
                total: sql<number>`COALESCE(SUM(${honourLedger.points}), 0)::int`,
              })
              .from(honourLedger)
              .groupBy(honourLedger.userId);

      const map = new Map<string, number>();
      for (const r of rows) {
        map.set(r.userId, Number(r.total ?? 0));
      }
      return { map, available: true };
    } catch (err) {
      if (!isMissingHonourTableError(err)) {
        console.error("getLeaderboardData ledger query failed:", err);
      }
      return { map: new Map<string, number>(), available: false };
    }
  })();

  const [activeUsers, loanStatsRows, ledgerRes] = await Promise.all([
    activeUsersPromise,
    loanStatsPromise,
    ledgerScoresPromise,
  ]);

  const loanMap = new Map<string, { issued: number; returned: number }>();
  for (const r of loanStatsRows) {
    loanMap.set(r.userId, {
      issued: Number(r.booksIssued ?? 0),
      returned: Number(r.booksReturned ?? 0),
    });
  }

  const combined: Omit<LeaderboardEntry, "rank">[] = activeUsers.map((u) => {
    const loanCounts = loanMap.get(u.id) ?? { issued: 0, returned: 0 };
    const achievements = READING_MILESTONES.filter(
      (m) => loanCounts.returned >= m.target
    );
    return {
      userId: u.id,
      fullName: u.fullName,
      role: u.role,
      avatarUrl: u.avatarUrl,
      honourScore: ledgerRes.map.get(u.id) ?? 0,
      booksIssued: loanCounts.issued,
      booksReturned: loanCounts.returned,
      achievements,
    };
  });

  const ranked = rankLeaderboardEntries(combined, filter);
  const totalUsers = ranked.length;
  const totalPages = Math.max(1, Math.ceil(totalUsers / pageSize));
  const safePage = Math.min(totalPages, Math.max(1, Math.floor(params.page ?? 1)));
  const offset = (safePage - 1) * pageSize;

  const currentUserEntry = params.currentUserId
    ? ranked.find((e) => e.userId === params.currentUserId)
    : undefined;

  return {
    filter,
    month,
    page: safePage,
    pageSize,
    totalUsers,
    totalPages,
    topThree: ranked.slice(0, 3),
    entries: ranked.slice(offset, offset + pageSize),
    currentUserRank: currentUserEntry?.rank ?? null,
    ledgerAvailable: ledgerRes.available,
  };
}

/**
 * Computes a single active user's overall leaderboard rank (for Public Reader Profile).
 */
export async function getUserLeaderboardRank(userId: string): Promise<number | null> {
  const res = await getLeaderboardData({
    filter: "overall",
    page: 1,
    pageSize: 5,
    currentUserId: userId,
  });
  return res.currentUserRank;
}
