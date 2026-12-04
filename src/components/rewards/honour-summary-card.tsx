import React from "react";
import Link from "next/link";
import {
  Award,
  BookOpen,
  BookCheck,
  Clock,
  CheckCircle2,
  Circle,
  Trophy,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { UserHonourSummary } from "@/lib/rewards/honour";
import { formatDate } from "@/lib/utils";

interface HonourSummaryCardProps {
  summary: UserHonourSummary;
  compact?: boolean;
  showHistory?: boolean;
  detailsHref?: string;
  showLeaderboardLink?: boolean;
  heading?: string;
}

export function HonourSummaryCard({
  summary,
  compact = false,
  showHistory = false,
  detailsHref,
  showLeaderboardLink = true,
  heading = "Reading Rewards & Honour Points",
}: HonourSummaryCardProps) {
  if (compact) {
    return (
      <Card className="border-zinc-200 dark:border-zinc-800 shadow-xs">
        <CardHeader className="pb-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              <Award className="size-4 text-zinc-700 dark:text-zinc-300" />
              Reading Rewards
            </CardTitle>
            <div className="flex items-center gap-3 text-xs">
              {showLeaderboardLink && (
                <Link
                  href="/leaderboard"
                  className="inline-flex items-center gap-1 font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  <Trophy className="size-3" />
                  <span>Leaderboard</span>
                </Link>
              )}
              {detailsHref && (
                <Link
                  href={detailsHref}
                  className="inline-flex items-center gap-1 font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  <span>History</span>
                  <ArrowRight className="size-3" />
                </Link>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Honour Score
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {summary.totalPoints}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                +{summary.issuePoints} iss · +{summary.returnPoints} ret
              </p>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Issued
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {summary.booksIssued}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">+5 pts each</p>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Returned
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {summary.booksReturned}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">+10 pts each</p>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                On-Time
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {summary.onTimeReturns}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">+5 pts bonus</p>
            </div>
          </div>

          {/* Latest Achievement + Progress to Next Milestone */}
          <div className="space-y-1.5 rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                <Trophy className="size-3.5 text-zinc-500 dark:text-zinc-400" />
                {summary.latestAchievement
                  ? summary.latestAchievement.label
                  : "No achievement unlocked yet"}
              </span>
              {summary.nextMilestone ? (
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {summary.booksRemaining} more to {summary.nextMilestone.label}
                </span>
              ) : (
                <Badge variant="default" className="text-[10px] px-1.5 py-0">
                  All achievements unlocked
                </Badge>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-zinc-900 transition-all duration-300 dark:bg-zinc-100"
                style={{ width: `${summary.progressPercent}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card id="honour-points" className="border-zinc-200 dark:border-zinc-800 shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              <Award className="size-4 text-zinc-700 dark:text-zinc-300" />
              {heading}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              +5 per physical issue · +10 per return · +5 on-time bonus · +20 every 5 returned books.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {summary.latestAchievement && (
              <Badge variant="default" className="gap-1 text-[11px]">
                <Trophy className="size-3" />
                {summary.latestAchievement.label}
              </Badge>
            )}
            {showLeaderboardLink && (
              <Link
                href="/leaderboard"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <Trophy className="size-3" />
                <span>Leaderboard</span>
              </Link>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Core Score Metrics */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <Sparkles className="size-3.5" />
              Honour Score
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
              {summary.totalPoints}
            </p>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
              +{summary.issuePoints} issues · +{summary.returnPoints} returns
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <BookOpen className="size-3.5" />
              Books Issued
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
              {summary.booksIssued}
            </p>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">+5 pts per issue</p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <BookCheck className="size-3.5" />
              Books Returned
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
              {summary.booksReturned}
            </p>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">+10 pts · +20 every 5</p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <Clock className="size-3.5" />
              On-Time Returns
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
              {summary.onTimeReturns}
            </p>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">+5 pts on-time bonus</p>
          </div>
        </div>

        {/* Reading Achievements & Progress */}
        <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              Reading Achievements ({summary.achievedCount}/{summary.milestones.length})
            </span>
            {summary.nextMilestone ? (
              <span className="text-zinc-500 dark:text-zinc-400">
                Next: <strong className="text-zinc-900 dark:text-zinc-100">{summary.nextMilestone.label}</strong>{" "}
                ({summary.booksRemaining} {summary.booksRemaining === 1 ? "book" : "books"} remaining)
              </span>
            ) : (
              <span className="font-medium text-zinc-800 dark:text-zinc-200">
                All reading achievements unlocked
              </span>
            )}
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-zinc-900 transition-all duration-300 dark:bg-zinc-100"
              style={{ width: `${summary.progressPercent}%` }}
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {summary.milestones.map((m) => (
              <span
                key={m.target}
                title={
                  m.unlockedAt
                    ? `Unlocked on ${formatDate(m.unlockedAt)}`
                    : `${m.target} returned ${m.target === 1 ? "book" : "books"} required`
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                  m.achieved
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                }`}
              >
                {m.achieved ? (
                  <CheckCircle2 className="size-3" />
                ) : (
                  <Circle className="size-3 opacity-60" />
                )}
                <span>{m.label}</span>
                <span className="opacity-65 text-[10px]">({m.target})</span>
                {m.achieved && m.unlockedAt && (
                  <span className="ml-0.5 text-[10px] opacity-75">
                    · {formatDate(m.unlockedAt)}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>

        {/* Auditable Reward History (shown on own profile) */}
        {showHistory && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Reward History
              </h3>
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                {summary.history.length} recent {summary.history.length === 1 ? "entry" : "entries"}
              </span>
            </div>

            {summary.history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 p-5 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                No Honour Points earned yet. Borrow and return books to earn points and unlock achievements.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
                    <tr>
                      <th className="px-3.5 py-2">Activity</th>
                      <th className="px-3.5 py-2">Date</th>
                      <th className="px-3.5 py-2 text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white dark:divide-zinc-800 dark:bg-zinc-950/40">
                    {summary.history.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-3.5 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">
                          {entry.bookId ? (
                            <Link
                              href={`/catalogue/${entry.bookId}`}
                              className="hover:underline"
                            >
                              {entry.description}
                            </Link>
                          ) : (
                            entry.description
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                          {formatDate(entry.createdAt)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                          +{entry.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
