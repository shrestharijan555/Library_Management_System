// src/lib/rewards/honour.ts
import { eq, and, desc, inArray, sql, gt } from "drizzle-orm";
import { db } from "@/db";
import { honourLedger, loans } from "@/db/schema";

export const HONOUR_POINTS_ISSUE = 5;
export const HONOUR_POINTS_RETURN = 10;
export const HONOUR_POINTS_ON_TIME_BONUS = 5;
export const HONOUR_POINTS_MILESTONE_EVERY_5_BONUS = 20;
export const MILESTONE_BONUS_INTERVAL = 5;

export interface ReadingMilestoneDefinition {
  target: number;
  label: string;
  shortLabel: string;
}

/**
 * Named reading achievement thresholds connected to returned-book counts.
 * Separate from the recurring +20 bonus awarded at every 5-book milestone.
 */
export const READING_MILESTONES: readonly ReadingMilestoneDefinition[] = [
  { target: 1, label: "First Book", shortLabel: "1 Book" },
  { target: 5, label: "Reading Starter", shortLabel: "5 Books" },
  { target: 10, label: "Book Explorer", shortLabel: "10 Books" },
  { target: 25, label: "Reading Champion", shortLabel: "25 Books" },
  { target: 50, label: "Library Legend", shortLabel: "50 Books" },
] as const;

export interface MilestoneStatus extends ReadingMilestoneDefinition {
  achieved: boolean;
  unlockedAt: string | null;
}

export interface MilestoneProgress {
  milestones: MilestoneStatus[];
  achievedCount: number;
  latestAchievement: MilestoneStatus | null;
  nextMilestone: ReadingMilestoneDefinition | null;
  booksRemaining: number;
  progressPercent: number;
}

export interface HonourLedgerRecord {
  id: string;
  eventType: string;
  points: number;
  description: string;
  bookId: string | null;
  loanId: string | null;
  milestoneTarget: number | null;
  createdAt: string;
}

export interface UserHonourSummary {
  totalPoints: number;
  issuePoints: number;
  returnPoints: number;
  booksIssued: number;
  booksReturned: number;
  onTimeReturns: number;
  milestones: MilestoneStatus[];
  achievedCount: number;
  latestAchievement: MilestoneStatus | null;
  nextMilestone: ReadingMilestoneDefinition | null;
  booksRemaining: number;
  progressPercent: number;
  history: HonourLedgerRecord[];
}

export type HonourEventType =
  | "book_issued"
  | "book_returned"
  | "on_time_bonus"
  | "milestone_bonus"
  | "achievement_unlocked";

export interface PlannedRewardEntry {
  userId: string;
  loanId: string;
  bookId: string | null;
  eventType: HonourEventType;
  points: number;
  description: string;
  milestoneTarget: number | null;
  dedupeKey: string;
}

/**
 * Pure, deterministic planner for Honour Points awarded upon a confirmed physical book issue.
 * - +5 for successfully checking out a physical book (`loan:${loanId}:issued`)
 */
export function buildIssueRewardEntries(params: {
  userId: string;
  loanId: string;
  bookId: string | null;
  bookTitle: string;
}): PlannedRewardEntry[] {
  return [
    {
      userId: params.userId,
      loanId: params.loanId,
      bookId: params.bookId,
      eventType: "book_issued",
      points: HONOUR_POINTS_ISSUE,
      description: `Checked out "${params.bookTitle}"`,
      milestoneTarget: null,
      dedupeKey: `loan:${params.loanId}:issued`,
    },
  ];
}

/**
 * Pure, deterministic planner for Honour Points and achievement unlocks upon a confirmed return.
 * - +10 for successfully returning a borrowed book
 * - +5 bonus if returned on or before dueDate
 * - +20 bonus for EVERY completed 5-book milestone (5, 10, 15, 20, ...)
 * - 0-point auditable `achievement_unlocked` entries for named achievements (1, 5, 10, 25, 50)
 *   so unlock dates are persisted and duplicate achievement notifications are prevented.
 */
export function buildReturnRewardEntries(params: {
  userId: string;
  loanId: string;
  bookId: string | null;
  bookTitle: string;
  dueDate: Date;
  returnDate: Date;
  totalReturnedCount: number;
}): PlannedRewardEntry[] {
  const { userId, loanId, bookId, bookTitle, dueDate, returnDate, totalReturnedCount } = params;
  const entries: PlannedRewardEntry[] = [
    {
      userId,
      loanId,
      bookId,
      eventType: "book_returned",
      points: HONOUR_POINTS_RETURN,
      description: `Returned "${bookTitle}"`,
      milestoneTarget: null,
      dedupeKey: `loan:${loanId}:returned`,
    },
  ];

  // On-time return bonus: returnDate <= dueDate
  if (returnDate.getTime() <= dueDate.getTime()) {
    entries.push({
      userId,
      loanId,
      bookId,
      eventType: "on_time_bonus",
      points: HONOUR_POINTS_ON_TIME_BONUS,
      description: `On-time return bonus for "${bookTitle}"`,
      milestoneTarget: null,
      dedupeKey: `loan:${loanId}:on_time`,
    });
  }

  // Recurring +20 bonus for every completed 5-book milestone (5, 10, 15, 20, ...)
  for (
    let milestone = MILESTONE_BONUS_INTERVAL;
    milestone <= totalReturnedCount;
    milestone += MILESTONE_BONUS_INTERVAL
  ) {
    entries.push({
      userId,
      loanId,
      bookId,
      eventType: "milestone_bonus",
      points: HONOUR_POINTS_MILESTONE_EVERY_5_BONUS,
      description: `Completed ${milestone}-book reading milestone`,
      milestoneTarget: milestone,
      dedupeKey: `user:${userId}:milestone:${milestone}`,
    });
  }

  // Named achievement unlock records (0 points; tracks unlock timestamp & prevents dup notifications)
  for (const achievement of READING_MILESTONES) {
    if (totalReturnedCount >= achievement.target) {
      entries.push({
        userId,
        loanId,
        bookId,
        eventType: "achievement_unlocked",
        points: 0,
        description: `Unlocked "${achievement.label}" achievement (${achievement.target} ${
          achievement.target === 1 ? "book" : "books"
        } returned)`,
        milestoneTarget: achievement.target,
        dedupeKey: `user:${userId}:achievement:${achievement.target}`,
      });
    }
  }

  return entries;
}

/**
 * Pure milestone achievement progress calculator derived from actual returned book count
 * and optional unlock timestamps from `honour_ledger`.
 */
export function computeMilestoneProgress(
  booksReturned: number,
  unlockDatesByTarget?: Map<number, string>
): MilestoneProgress {
  const safeCount = Math.max(0, Math.floor(booksReturned));
  const milestones: MilestoneStatus[] = READING_MILESTONES.map((m) => {
    const achieved = safeCount >= m.target;
    return {
      ...m,
      achieved,
      unlockedAt: achieved ? (unlockDatesByTarget?.get(m.target) ?? null) : null,
    };
  });

  const achievedList = milestones.filter((m) => m.achieved);
  const latestAchievement =
    achievedList.length > 0 ? achievedList[achievedList.length - 1] : null;
  const nextMilestone = milestones.find((m) => !m.achieved) ?? null;

  let progressPercent = 100;
  let booksRemaining = 0;

  if (nextMilestone) {
    const prevTarget = latestAchievement ? latestAchievement.target : 0;
    const span = Math.max(1, nextMilestone.target - prevTarget);
    const doneInSpan = Math.max(0, safeCount - prevTarget);
    progressPercent = Math.min(100, Math.round((doneInSpan / span) * 100));
    booksRemaining = Math.max(0, nextMilestone.target - safeCount);
  }

  return {
    milestones,
    achievedCount: achievedList.length,
    latestAchievement,
    nextMilestone,
    booksRemaining,
    progressPercent,
  };
}

export function isMissingHonourTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; cause?: { code?: string }; message?: string };
  return (
    e.code === "42P01" ||
    e.cause?.code === "42P01" ||
    Boolean(e.message && e.message.includes('relation "honour_ledger" does not exist'))
  );
}

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface AwardIssueRewardResult {
  totalPointsAwarded: number;
  wasNewlyAwarded: boolean;
}

/**
 * Awards +5 Honour Points inside an active physical checkout transaction.
 * Idempotent via `UNIQUE(dedupe_key)` (`loan:${loanId}:issued`) and SAVEPOINT-safe pre-migration.
 */
export async function awardIssueHonourPoints(
  tx: DbExecutor,
  params: {
    userId: string;
    loanId: string;
    bookId: string | null;
    bookTitle: string;
  }
): Promise<AwardIssueRewardResult> {
  const planned = buildIssueRewardEntries(params);

  try {
    await tx.execute(sql`SAVEPOINT honour_issue_sp`);

    const inserted = await tx
      .insert(honourLedger)
      .values(planned)
      .onConflictDoNothing({ target: honourLedger.dedupeKey })
      .returning({ points: honourLedger.points });

    await tx.execute(sql`RELEASE SAVEPOINT honour_issue_sp`);

    const totalPointsAwarded = inserted.reduce((acc, r) => acc + r.points, 0);
    return {
      totalPointsAwarded,
      wasNewlyAwarded: inserted.length > 0,
    };
  } catch (err) {
    await tx.execute(sql`ROLLBACK TO SAVEPOINT honour_issue_sp`).catch(() => {});
    if (isMissingHonourTableError(err)) {
      return { totalPointsAwarded: 0, wasNewlyAwarded: false };
    }
    console.error("awardIssueHonourPoints failed:", err);
    return { totalPointsAwarded: 0, wasNewlyAwarded: false };
  }
}

export interface AwardReturnRewardResult {
  totalPointsAwarded: number;
  returnPointsAwarded: number;
  onTimeBonusAwarded: number;
  milestoneBonusAwarded: number;
  milestonesReached: number[];
  unlockedAchievements: string[];
  awardedDescriptions: string[];
}

/**
 * Awards Honour Points and named achievement unlocks inside the active return transaction.
 * Locks the user's row (`SELECT id FROM users WHERE id = $1 FOR UPDATE`) before counting
 * returned loans so concurrent returns for the same user cannot miss or duplicate milestones.
 * Uses a SAVEPOINT so pre-migration environments never fail a valid return.
 */
export async function awardReturnHonourPoints(
  tx: DbExecutor,
  params: {
    userId: string;
    loanId: string;
    bookId: string | null;
    bookTitle: string;
    dueDate: Date;
    returnDate: Date;
  }
): Promise<AwardReturnRewardResult> {
  const emptyResult: AwardReturnRewardResult = {
    totalPointsAwarded: 0,
    returnPointsAwarded: 0,
    onTimeBonusAwarded: 0,
    milestoneBonusAwarded: 0,
    milestonesReached: [],
    unlockedAchievements: [],
    awardedDescriptions: [],
  };

  // User-level lock serializes milestone counting across concurrent returns for the same user
  await tx.execute(sql`SELECT id FROM users WHERE id = ${params.userId} FOR UPDATE`);

  // Count actual returned loans for this user (including the loan just marked returned)
  const [returnedRow] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(loans)
    .where(and(eq(loans.userId, params.userId), eq(loans.status, "returned")));

  const totalReturnedCount = Number(returnedRow?.count ?? 0);

  const planned = buildReturnRewardEntries({
    ...params,
    totalReturnedCount,
  });

  try {
    await tx.execute(sql`SAVEPOINT honour_points_sp`);

    const inserted = await tx
      .insert(honourLedger)
      .values(planned)
      .onConflictDoNothing({ target: honourLedger.dedupeKey })
      .returning({
        eventType: honourLedger.eventType,
        points: honourLedger.points,
        description: honourLedger.description,
        milestoneTarget: honourLedger.milestoneTarget,
      });

    await tx.execute(sql`RELEASE SAVEPOINT honour_points_sp`);

    let returnPointsAwarded = 0;
    let onTimeBonusAwarded = 0;
    let milestoneBonusAwarded = 0;
    const milestonesReached: number[] = [];
    const unlockedAchievements: string[] = [];

    for (const row of inserted) {
      if (row.eventType === "book_returned") returnPointsAwarded += row.points;
      else if (row.eventType === "on_time_bonus") onTimeBonusAwarded += row.points;
      else if (row.eventType === "milestone_bonus") {
        milestoneBonusAwarded += row.points;
        if (row.milestoneTarget) milestonesReached.push(row.milestoneTarget);
      } else if (row.eventType === "achievement_unlocked" && row.milestoneTarget) {
        const def = READING_MILESTONES.find((m) => m.target === row.milestoneTarget);
        if (def) unlockedAchievements.push(def.label);
      }
    }

    const totalPointsAwarded =
      returnPointsAwarded + onTimeBonusAwarded + milestoneBonusAwarded;

    return {
      totalPointsAwarded,
      returnPointsAwarded,
      onTimeBonusAwarded,
      milestoneBonusAwarded,
      milestonesReached,
      unlockedAchievements,
      awardedDescriptions: inserted.map((r) => r.description),
    };
  } catch (err) {
    await tx.execute(sql`ROLLBACK TO SAVEPOINT honour_points_sp`).catch(() => {});
    if (isMissingHonourTableError(err)) {
      return emptyResult;
    }
    console.error("awardReturnHonourPoints failed:", err);
    return emptyResult;
  }
}

/**
 * Loads a user's complete Honour Score, loan-derived reading statistics, achievements
 * with unlock timestamps, and recent reward ledger entries in parallel.
 */
export async function getUserHonourSummary(
  userId: string,
  historyLimit = 15
): Promise<UserHonourSummary> {
  const loanStatsPromise = db
    .select({
      booksIssued: sql<number>`count(*)::int`,
      booksReturned: sql<number>`count(*) FILTER (WHERE ${loans.status} = 'returned')::int`,
      onTimeReturns: sql<number>`count(*) FILTER (WHERE ${loans.status} = 'returned' AND ${loans.returnDate} IS NOT NULL AND ${loans.returnDate} <= ${loans.dueDate})::int`,
    })
    .from(loans)
    .where(eq(loans.userId, userId));

  const ledgerDataPromise = (async () => {
    try {
      const [sumRows, achievementRows, ledgerRows] = await Promise.all([
        db
          .select({
            total: sql<number>`COALESCE(SUM(${honourLedger.points}), 0)::int`,
            issuePoints: sql<number>`COALESCE(SUM(${honourLedger.points}) FILTER (WHERE ${honourLedger.eventType} = 'book_issued'), 0)::int`,
            returnPoints: sql<number>`COALESCE(SUM(${honourLedger.points}) FILTER (WHERE ${honourLedger.eventType} IN ('book_returned', 'on_time_bonus', 'milestone_bonus')), 0)::int`,
          })
          .from(honourLedger)
          .where(eq(honourLedger.userId, userId)),
        db
          .select({
            milestoneTarget: honourLedger.milestoneTarget,
            createdAt: honourLedger.createdAt,
          })
          .from(honourLedger)
          .where(
            and(
              eq(honourLedger.userId, userId),
              eq(honourLedger.eventType, "achievement_unlocked")
            )
          ),
        historyLimit > 0
          ? db
              .select({
                id: honourLedger.id,
                eventType: honourLedger.eventType,
                points: honourLedger.points,
                description: honourLedger.description,
                bookId: honourLedger.bookId,
                loanId: honourLedger.loanId,
                milestoneTarget: honourLedger.milestoneTarget,
                createdAt: honourLedger.createdAt,
              })
              .from(honourLedger)
              .where(and(eq(honourLedger.userId, userId), gt(honourLedger.points, 0)))
              .orderBy(desc(honourLedger.createdAt))
              .limit(historyLimit)
          : Promise.resolve([]),
      ]);

      const unlockDates = new Map<number, string>();
      for (const a of achievementRows) {
        if (a.milestoneTarget != null) {
          unlockDates.set(a.milestoneTarget, a.createdAt.toISOString());
        }
      }

      return {
        totalPoints: Number(sumRows[0]?.total ?? 0),
        issuePoints: Number(sumRows[0]?.issuePoints ?? 0),
        returnPoints: Number(sumRows[0]?.returnPoints ?? 0),
        unlockDates,
        history: ledgerRows.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    } catch (err) {
      if (!isMissingHonourTableError(err)) {
        console.error("getUserHonourSummary ledger query failed:", err);
      }
      return {
        totalPoints: 0,
        issuePoints: 0,
        returnPoints: 0,
        unlockDates: new Map<number, string>(),
        history: [] as HonourLedgerRecord[],
      };
    }
  })();

  const [[loanStats], ledgerData] = await Promise.all([loanStatsPromise, ledgerDataPromise]);

  const booksIssued = Number(loanStats?.booksIssued ?? 0);
  const booksReturned = Number(loanStats?.booksReturned ?? 0);
  const onTimeReturns = Number(loanStats?.onTimeReturns ?? 0);
  const progress = computeMilestoneProgress(booksReturned, ledgerData.unlockDates);

  return {
    totalPoints: ledgerData.totalPoints,
    issuePoints: ledgerData.issuePoints,
    returnPoints: ledgerData.returnPoints,
    booksIssued,
    booksReturned,
    onTimeReturns,
    ...progress,
    history: ledgerData.history,
  };
}

/**
 * Batch-fetches Honour Scores for a list of user IDs in a single query (for Member Directory).
 */
export async function getBatchHonourScores(
  userIds: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;

  try {
    const rows = await db
      .select({
        userId: honourLedger.userId,
        total: sql<number>`COALESCE(SUM(${honourLedger.points}), 0)::int`,
      })
      .from(honourLedger)
      .where(inArray(honourLedger.userId, userIds))
      .groupBy(honourLedger.userId);

    for (const r of rows) {
      map.set(r.userId, Number(r.total ?? 0));
    }
  } catch (err) {
    if (!isMissingHonourTableError(err)) {
      console.error("getBatchHonourScores failed:", err);
    }
  }

  return map;
}
