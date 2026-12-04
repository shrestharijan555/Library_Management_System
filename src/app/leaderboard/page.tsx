import React from "react";
import Link from "next/link";
import {
  Trophy,
  Award,
  Medal,
  BookOpen,
  BookCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Calendar,
  AlertCircle,
} from "lucide-react";
import { requireAuthUser } from "@/lib/auth/session";
import {
  getLeaderboardData,
  type LeaderboardFilter,
} from "@/lib/rewards/leaderboard";
import { UserAvatar } from "@/components/ui/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

interface LeaderboardPageProps {
  searchParams: Promise<{
    filter?: string;
    month?: string;
    page?: string;
  }>;
}

const FILTER_TABS: Array<{ id: LeaderboardFilter; label: string }> = [
  { id: "overall", label: "Overall" },
  { id: "monthly", label: "Monthly" },
  { id: "most_returned", label: "Most Returned" },
  { id: "highest_honour", label: "Highest Honour" },
];

function buildLeaderboardHref(opts: {
  filter: LeaderboardFilter;
  month?: string;
  page?: number;
}) {
  const params = new URLSearchParams();
  if (opts.filter !== "overall") params.set("filter", opts.filter);
  if (opts.filter === "monthly" && opts.month) params.set("month", opts.month);
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  const qs = params.toString();
  return qs ? `/leaderboard?${qs}` : "/leaderboard";
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function LeaderboardPage({ searchParams }: LeaderboardPageProps) {
  const { appUser } = await requireAuthUser();
  const sp = await searchParams;
  const parsedPage = Number.parseInt(sp.page || "1", 10);

  let data: Awaited<ReturnType<typeof getLeaderboardData>> | null = null;
  let loadError: string | null = null;

  try {
    data = await getLeaderboardData({
      filter: sp.filter,
      month: sp.month,
      page: Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1,
      pageSize: 20,
      currentUserId: appUser.id,
    });
  } catch (err) {
    console.error("LeaderboardPage load error:", err);
    loadError = "Unable to load the leaderboard right now. Please try again shortly.";
  }

  if (loadError || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
        <AlertCircle className="mx-auto mb-2 size-6" />
        <p className="font-semibold">{loadError || "Leaderboard unavailable."}</p>
      </div>
    );
  }

  const prevMonth = shiftMonth(data.month, -1);
  const nextMonth = shiftMonth(data.month, 1);

  return (
    <div className="space-y-6">
      {/* Header Controls: Filter Tabs, Month Picker & Current User Rank */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Leaderboard filters">
          {FILTER_TABS.map((tab) => {
            const active = data.filter === tab.id;
            return (
              <Link
                key={tab.id}
                href={buildLeaderboardHref({
                  filter: tab.id,
                  month: tab.id === "monthly" ? data.month : undefined,
                  page: 1,
                })}
                role="tab"
                aria-selected={active}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-900"
                    : "border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {data.filter === "monthly" && (
            <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-800/60">
              <Link
                href={buildLeaderboardHref({ filter: "monthly", month: prevMonth, page: 1 })}
                aria-label="Previous month"
                className="rounded p-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
              >
                <ChevronLeft className="size-3.5" />
              </Link>
              <span className="flex items-center gap-1 px-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                <Calendar className="size-3 text-zinc-400" />
                {formatMonthLabel(data.month)}
              </span>
              <Link
                href={buildLeaderboardHref({ filter: "monthly", month: nextMonth, page: 1 })}
                aria-label="Next month"
                className="rounded p-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
              >
                <ChevronRight className="size-3.5" />
              </Link>
            </div>
          )}

          {data.currentUserRank !== null && (
            <Link
              href={`/profile/${appUser.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <Trophy className="size-3.5 text-zinc-600 dark:text-zinc-300" />
              <span>Your Rank: #{data.currentUserRank}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Top 3 Podium */}
      {data.topThree.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3" data-testid="leaderboard-podium">
          {data.topThree.map((entry) => {
            const isFirst = entry.rank === 1;
            const isSelf = entry.userId === appUser.id;
            return (
              <Card
                key={entry.userId}
                className={`relative overflow-hidden transition-colors ${
                  isFirst
                    ? "border-zinc-900 bg-zinc-900 text-white shadow-sm dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-200 bg-white text-zinc-900 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                }`}
              >
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        userId={entry.userId}
                        fullName={entry.fullName}
                        avatarUrl={entry.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <Link
                          href={`/profile/${entry.userId}`}
                          className={`truncate block text-sm font-bold hover:underline ${
                            isFirst ? "text-white dark:text-zinc-900" : "text-zinc-900 dark:text-zinc-50"
                          }`}
                        >
                          {entry.fullName}
                          {isSelf && <span className="ml-1.5 text-[10px] opacity-75">(You)</span>}
                        </Link>
                        <span
                          className={`text-[11px] capitalize ${
                            isFirst ? "text-zinc-300 dark:text-zinc-600" : "text-zinc-500 dark:text-zinc-400"
                          }`}
                        >
                          {entry.role}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                        isFirst
                          ? "bg-white/15 text-white dark:bg-zinc-900/15 dark:text-zinc-900"
                          : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                      }`}
                    >
                      {isFirst ? <Trophy className="size-3" /> : <Medal className="size-3" />}
                      #{entry.rank}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <div
                      className={`rounded-lg p-2 ${
                        isFirst ? "bg-white/10 dark:bg-zinc-900/10" : "bg-zinc-50 dark:bg-zinc-950/60"
                      }`}
                    >
                      <div className="text-base font-bold tabular-nums">{entry.honourScore}</div>
                      <div className={`text-[10px] ${isFirst ? "opacity-75" : "text-zinc-500 dark:text-zinc-400"}`}>
                        Honour
                      </div>
                    </div>
                    <div
                      className={`rounded-lg p-2 ${
                        isFirst ? "bg-white/10 dark:bg-zinc-900/10" : "bg-zinc-50 dark:bg-zinc-950/60"
                      }`}
                    >
                      <div className="text-base font-bold tabular-nums">{entry.booksIssued}</div>
                      <div className={`text-[10px] ${isFirst ? "opacity-75" : "text-zinc-500 dark:text-zinc-400"}`}>
                        Issued
                      </div>
                    </div>
                    <div
                      className={`rounded-lg p-2 ${
                        isFirst ? "bg-white/10 dark:bg-zinc-900/10" : "bg-zinc-50 dark:bg-zinc-950/60"
                      }`}
                    >
                      <div className="text-base font-bold tabular-nums">{entry.booksReturned}</div>
                      <div className={`text-[10px] ${isFirst ? "opacity-75" : "text-zinc-500 dark:text-zinc-400"}`}>
                        Returned
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Full Paginated Rankings Table */}
      {data.entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <Trophy className="mx-auto mb-3 size-8 text-zinc-400" />
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            No active readers ranked yet
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Borrow and return books to earn Honour Points and climb the EduLibrary Leaderboard.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" data-testid="leaderboard-table">
              <thead className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-400">
                <tr>
                  <th className="py-3 pl-4 pr-3 sm:pl-5">Rank</th>
                  <th className="px-3 py-3">Reader</th>
                  <th className="px-3 py-3">Role</th>
                  <th className="px-3 py-3 text-right">
                    {data.filter === "monthly" ? "Monthly Honour" : "Honour Score"}
                  </th>
                  <th className="px-3 py-3 text-right">Issued</th>
                  <th className="px-3 py-3 text-right">Returned</th>
                  <th className="px-3 py-3">Achievements</th>
                  <th className="py-3 pl-3 pr-4 text-right sm:pr-5">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.entries.map((entry) => {
                  const isSelf = entry.userId === appUser.id;
                  const latestBadge =
                    entry.achievements.length > 0
                      ? entry.achievements[entry.achievements.length - 1]
                      : null;

                  return (
                    <tr
                      key={entry.userId}
                      className={`transition-colors ${
                        isSelf
                          ? "bg-zinc-100/80 dark:bg-zinc-800/60"
                          : "hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <td className="py-3 pl-4 pr-3 font-bold tabular-nums text-zinc-900 sm:pl-5 dark:text-zinc-100">
                        #{entry.rank}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            userId={entry.userId}
                            fullName={entry.fullName}
                            avatarUrl={entry.avatarUrl}
                            size="sm"
                          />
                          <Link
                            href={`/profile/${entry.userId}`}
                            className="font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                          >
                            {entry.fullName}
                            {isSelf && (
                              <span className="ml-1.5 rounded bg-zinc-200 px-1 py-0.5 text-[9px] font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                                You
                              </span>
                            )}
                          </Link>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant="outline" className="capitalize text-[10px]">
                          {entry.role}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                        <span className="inline-flex items-center gap-1">
                          <Award className="size-3 text-zinc-500 dark:text-zinc-400" />
                          {entry.honourScore}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="size-3 text-zinc-400" />
                          {entry.booksIssued}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300">
                        <span className="inline-flex items-center gap-1">
                          <BookCheck className="size-3 text-zinc-400" />
                          {entry.booksReturned}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {latestBadge ? (
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <Trophy className="size-2.5" />
                            {latestBadge.label}
                            {entry.achievements.length > 1 && (
                              <span className="opacity-70">+{entry.achievements.length - 1}</span>
                            )}
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">—</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right sm:pr-5">
                        <Link
                          href={`/profile/${entry.userId}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 hover:underline dark:text-zinc-300 dark:hover:text-zinc-50"
                        >
                          <span>View</span>
                          <ExternalLink className="size-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination Bar */}
      {data.totalPages > 1 && (
        <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs shadow-xs sm:flex-row dark:border-zinc-800 dark:bg-zinc-900">
          <span className="text-zinc-500 dark:text-zinc-400">
            Page <strong className="text-zinc-900 dark:text-zinc-100">{data.page}</strong> of{" "}
            <strong className="text-zinc-900 dark:text-zinc-100">{data.totalPages}</strong> ({data.totalUsers} active readers)
          </span>
          <div className="flex items-center gap-1.5">
            {data.page > 1 ? (
              <Link
                href={buildLeaderboardHref({
                  filter: data.filter,
                  month: data.month,
                  page: data.page - 1,
                })}
              >
                <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs">
                  <ChevronLeft className="size-3.5" />
                  Previous
                </Button>
              </Link>
            ) : (
              <Button variant="outline" size="sm" disabled className="h-8 gap-1 px-2.5 text-xs">
                <ChevronLeft className="size-3.5" />
                Previous
              </Button>
            )}
            {data.page < data.totalPages ? (
              <Link
                href={buildLeaderboardHref({
                  filter: data.filter,
                  month: data.month,
                  page: data.page + 1,
                })}
              >
                <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs">
                  Next
                  <ChevronRight className="size-3.5" />
                </Button>
              </Link>
            ) : (
              <Button variant="outline" size="sm" disabled className="h-8 gap-1 px-2.5 text-xs">
                Next
                <ChevronRight className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
