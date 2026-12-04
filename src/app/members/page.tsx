import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ilike,
  or,
  eq,
  and,
  desc,
  asc,
  count,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import { users, loans, fines } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS, type UserRole } from "@/config/roles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Users,
  UserCheck,
  GraduationCap,
  Briefcase,
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  UserX,
  X,
  Trophy,
} from "lucide-react";
import { MembersSearch } from "@/components/members/members-search";
import { MembersFilters } from "@/components/members/members-filters";
import { MembersTable, type EnrichedMemberItem } from "@/components/members/members-table";
import { getBatchHonourScores } from "@/lib/rewards/honour";
import { CreateMemberDialog } from "@/components/members/create-member-dialog";

interface MembersPageProps {
  searchParams: Promise<{
    query?: string;
    role?: string;
    status?: string;
    standing?: string;
    sort?: string;
    page?: string;
  }>;
}

export default async function MembersPage({ searchParams }: MembersPageProps) {
  const { appUser } = await requireAuthUser();

  // Role guard: Only admin and librarian can access members directory
  if (!hasPermission(appUser.role as UserRole, PERMISSIONS.VIEW_MEMBERS)) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const query = params.query?.trim() || "";
  const role = params.role || "all";
  const status = params.status || "all";
  const standing = params.standing || "all";
  const sort = params.sort || "newest";
  const page = Math.max(1, parseInt(params.page || "1", 10));
  const limit = 15;
  const offset = (page - 1) * limit;

  // 1. Build where conditions
  const conditions = [];

  if (query) {
    conditions.push(
      or(
        ilike(users.fullName, `%${query}%`),
        ilike(users.email, `%${query}%`),
        ilike(users.memberCode, `%${query}%`),
        ilike(users.department, `%${query}%`),
        ilike(users.gradeClass, `%${query}%`)
      )
    );
  }

  if (role !== "all") {
    conditions.push(eq(users.role, role as UserRole));
  }

  if (status === "suspended_inactive") {
    conditions.push(or(eq(users.status, "suspended"), eq(users.status, "inactive")));
  } else if (status !== "all") {
    conditions.push(eq(users.status, status as "active" | "suspended" | "inactive"));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // 2. Determine sorting
  let orderByClause;
  switch (sort) {
    case "oldest":
      orderByClause = asc(users.createdAt);
      break;
    case "name_asc":
      orderByClause = asc(users.fullName);
      break;
    case "name_desc":
      orderByClause = desc(users.fullName);
      break;
    case "code_asc":
      orderByClause = asc(users.memberCode);
      break;
    case "newest":
    default:
      orderByClause = desc(users.createdAt);
      break;
  }

  // 3 & 4 & 6. Parallelize filtered count, paginated users, and single consolidated KPI aggregate
  const [[totalCountResult], rawUsersList, [memberStats]] = await Promise.all([
    db.select({ count: count() }).from(users).where(whereClause),
    db
      .select()
      .from(users)
      .where(whereClause)
      .orderBy(orderByClause)
      .limit(limit)
      .offset(offset),
    db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`COUNT(*) FILTER (WHERE ${users.status} = 'active')::int`,
        suspendedOrInactive: sql<number>`COUNT(*) FILTER (WHERE ${users.status} IN ('suspended', 'inactive'))::int`,
        students: sql<number>`COUNT(*) FILTER (WHERE ${users.role} = 'student')::int`,
        staff: sql<number>`COUNT(*) FILTER (WHERE ${users.role} = 'staff')::int`,
      })
      .from(users),
  ]);

  const totalItems = totalCountResult?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  const userIds = rawUsersList.map((u) => u.id);

  // 5. Aggregate active loan counts and unpaid fines for current batch in parallel
  let activeLoansMap: Record<string, number> = {};
  let unpaidFinesMap: Record<string, number> = {};
  let honourScoresMap = new Map<string, number>();

  if (userIds.length > 0) {
    const [loanCounts, finesSums, honourMap] = await Promise.all([
      db
        .select({
          userId: loans.userId,
          count: count(),
        })
        .from(loans)
        .where(and(sql`${loans.userId} IN ${userIds}`, eq(loans.status, "active")))
        .groupBy(loans.userId),
      db
        .select({
          userId: fines.userId,
          sum: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)`,
        })
        .from(fines)
        .where(and(sql`${fines.userId} IN ${userIds}`, eq(fines.status, "unpaid")))
        .groupBy(fines.userId),
      getBatchHonourScores(userIds),
    ]);

    honourScoresMap = honourMap;

    activeLoansMap = loanCounts.reduce((acc, curr) => {
      acc[curr.userId] = curr.count;
      return acc;
    }, {} as Record<string, number>);

    unpaidFinesMap = finesSums.reduce((acc, curr) => {
      acc[curr.userId] = Number(curr.sum) || 0;
      return acc;
    }, {} as Record<string, number>);
  }

  let enrichedMembers: EnrichedMemberItem[] = rawUsersList.map((u) => ({
    ...u,
    activeLoansCount: activeLoansMap[u.id] || 0,
    unpaidFinesCents: unpaidFinesMap[u.id] || 0,
    honourPoints: honourScoresMap.get(u.id) ?? 0,
  }));

  // Filter by standing if requested
  if (standing === "active_borrowers") {
    enrichedMembers = enrichedMembers.filter((m) => m.activeLoansCount > 0);
  } else if (standing === "with_fines") {
    enrichedMembers = enrichedMembers.filter((m) => m.unpaidFinesCents > 0);
  }

  const canCreateMember = hasPermission(
    appUser.role as UserRole,
    PERMISSIONS.CREATE_MEMBER
  );
  const canEditMember = hasPermission(
    appUser.role as UserRole,
    PERMISSIONS.UPDATE_MEMBER
  );

  const createPageUrl = (pageNumber: number) => {
    const p = new URLSearchParams();
    if (query) p.set("query", query);
    if (role !== "all") p.set("role", role);
    if (status !== "all") p.set("status", status);
    if (standing !== "all") p.set("standing", standing);
    if (sort !== "newest") p.set("sort", sort);
    p.set("page", pageNumber.toString());
    return `/members?${p.toString()}`;
  };

  const createCardFilterUrl = (opts: { role?: string; status?: string }) => {
    const p = new URLSearchParams();
    if (query) p.set("query", query);
    if (opts.role && opts.role !== "all") p.set("role", opts.role);
    if (opts.status && opts.status !== "all") p.set("status", opts.status);
    if (sort !== "newest") p.set("sort", sort);
    const qs = p.toString();
    return qs ? `/members?${qs}` : "/members";
  };

  const isTotalActive = role === "all" && status === "all" && standing === "all";
  const isActiveFilter = status === "active" && role === "all";
  const isSuspendedFilter =
    (status === "suspended_inactive" || status === "suspended" || status === "inactive") &&
    role === "all";
  const isStudentFilter = role === "student" && status === "all";
  const isStaffFilter = role === "staff" && status === "all";
  const hasCardFilter = !isTotalActive;

  const statCards = [
    {
      key: "total",
      label: "Total Members",
      count: memberStats?.total ?? 0,
      href: createCardFilterUrl({}),
      active: isTotalActive,
      icon: Users,
      iconClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    },
    {
      key: "active",
      label: "Active",
      count: memberStats?.active ?? 0,
      href: createCardFilterUrl({ status: "active" }),
      active: isActiveFilter,
      icon: UserCheck,
      iconClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
    },
    {
      key: "suspended_inactive",
      label: "Suspended / Inactive",
      count: memberStats?.suspendedOrInactive ?? 0,
      href: createCardFilterUrl({ status: "suspended_inactive" }),
      active: isSuspendedFilter,
      icon: AlertOctagon,
      iconClass: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
    },
    {
      key: "students",
      label: "Students",
      count: memberStats?.students ?? 0,
      href: createCardFilterUrl({ role: "student" }),
      active: isStudentFilter,
      icon: GraduationCap,
      iconClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    },
    {
      key: "staff",
      label: "Staff",
      count: memberStats?.staff ?? 0,
      href: createCardFilterUrl({ role: "staff" }),
      active: isStaffFilter,
      icon: Briefcase,
      iconClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Top Banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl dark:text-zinc-50">
              Members Directory
            </h1>
            <Badge variant="secondary" className="text-[11px]">
              {totalItems} {totalItems === 1 ? "Member" : "Members"}
            </Badge>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Search, manage borrowing privileges, and click any statistic card to filter members.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/leaderboard">
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
              <Trophy className="size-3.5" />
              <span>Leaderboard</span>
            </Button>
          </Link>
          {canCreateMember && <CreateMemberDialog currentUserRole={appUser.role} />}
        </div>
      </div>

      {/* Interactive Clickable KPI Filter Cards */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.key}
                href={card.href}
                prefetch={false}
                aria-current={card.active ? "true" : undefined}
                className={`group flex items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-all ${
                  card.active
                    ? "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900 dark:border-zinc-100 dark:bg-zinc-800/80 dark:ring-zinc-100"
                    : "border-zinc-200 bg-white hover:border-zinc-400 hover:bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600 dark:hover:bg-zinc-800/40"
                }`}
              >
                <div className={`flex size-8 shrink-0 items-center justify-center rounded-md ${card.iconClass}`}>
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <span className="block truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {card.label}
                  </span>
                  <div className="text-base font-bold leading-tight text-zinc-900 dark:text-zinc-100">
                    {card.count}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {hasCardFilter && (
          <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300">
            <span>
              Showing filtered view:{" "}
              <strong className="text-zinc-900 dark:text-zinc-100">
                {role !== "all" ? `Role = ${role}` : ""}
                {role !== "all" && status !== "all" ? " · " : ""}
                {status === "suspended_inactive"
                  ? "Status = Suspended / Inactive"
                  : status !== "all"
                  ? `Status = ${status}`
                  : ""}
                {standing !== "all" ? ` · Standing = ${standing}` : ""}
              </strong>
            </span>
            <Link
              href={createCardFilterUrl({})}
              prefetch={false}
              className="inline-flex items-center gap-1 font-medium text-zinc-900 hover:underline dark:text-zinc-100"
            >
              <X className="size-3.5" />
              Clear filter
            </Link>
          </div>
        )}
      </div>

      {/* Search & Filter Controls */}
      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <MembersSearch defaultValue={query} />
        </div>
        <MembersFilters />
      </div>

      {/* Members Table or Empty State */}
      {enrichedMembers.length === 0 ? (
        <div className="flex min-h-[350px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex size-14 items-center justify-center rounded-full bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500">
            <UserX className="size-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-zinc-900 dark:text-zinc-100">
            No member accounts found
          </h3>
          <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
            {query || role !== "all" || status !== "all" || standing !== "all"
              ? "No member profiles matched your active filters. Try adjusting your query or resetting filters."
              : "No institutional member records are registered in the database."}
          </p>

          <div className="mt-6 flex items-center gap-3">
            {query || role !== "all" || status !== "all" || standing !== "all" ? (
              <Link href="/members">
                <Button variant="outline" size="sm">
                  Clear All Filters
                </Button>
              </Link>
            ) : canCreateMember ? (
              <CreateMemberDialog />
            ) : null}
          </div>
        </div>
      ) : (
        <MembersTable
          members={enrichedMembers}
          currentUser={appUser}
          canEdit={canEditMember}
        />
      )}

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-xs sm:flex-row dark:border-zinc-800 dark:bg-zinc-900">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Showing <strong className="text-zinc-900 dark:text-zinc-100">{offset + 1}</strong> to{" "}
            <strong className="text-zinc-900 dark:text-zinc-100">
              {Math.min(offset + limit, totalItems)}
            </strong>{" "}
            of <strong className="text-zinc-900 dark:text-zinc-100">{totalItems}</strong> members
          </span>

          <div className="flex items-center gap-1.5">
            {page > 1 ? (
              <Link href={createPageUrl(page - 1)}>
                <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs">
                  <ChevronLeft className="size-3.5" />
                  <span>Previous</span>
                </Button>
              </Link>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled
                className="h-8 gap-1 px-2.5 text-xs opacity-50"
              >
                <ChevronLeft className="size-3.5" />
                <span>Previous</span>
              </Button>
            )}

            <div className="flex items-center gap-1 px-2 text-xs font-semibold text-zinc-700">
              Page {page} of {totalPages}
            </div>

            {page < totalPages ? (
              <Link href={createPageUrl(page + 1)}>
                <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs">
                  <span>Next</span>
                  <ChevronRight className="size-3.5" />
                </Button>
              </Link>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled
                className="h-8 gap-1 px-2.5 text-xs opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
