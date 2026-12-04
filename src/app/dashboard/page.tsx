import React from "react";
import Link from "next/link";
import { count, eq, and, sql, lt, desc } from "drizzle-orm";
import { db } from "@/db";
import { users, books, loans, reservations, fines } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { DEFAULT_LIBRARY_POLICIES } from "@/config/site";
import type { UserRole } from "@/config/roles";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadDashboardChartData, type DashboardChartData } from "@/lib/dashboard/charts";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";
import { getUserHonourSummary, type UserHonourSummary } from "@/lib/rewards/honour";
import { HonourSummaryCard } from "@/components/rewards/honour-summary-card";
import { formatCurrency } from "@/lib/utils";
import {
  Users,
  BookOpen,
  ArrowRightLeft,
  Bookmark,
  CreditCard,
  Shield,
  ArrowRight,
  Clock,
  Receipt,
  Plus,
  Search,
  FileText,
  RotateCcw,
  Settings,
  ShieldAlert,
  CheckCircle2,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { appUser } = await requireAuthUser();

  const role = appUser.role as UserRole;
  const userPolicy =
    DEFAULT_LIBRARY_POLICIES[role] || DEFAULT_LIBRARY_POLICIES.student;

  const now = new Date();
  const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const isStaffDesk = role === "librarian" || role === "admin";

  let realMemberCount = 0;
  let realBookCount = 0;
  let realCopyCount = 0;
  let realAvailableCopyCount = 0;
  let realActiveLoanCount = 0;
  let realOverdueCount = 0;
  let realPendingReservationCount = 0;
  let realReadyPickupCount = 0;
  let realUnpaidFinesCents = 0;
  let recentActivity: Array<{
    id: string;
    bookTitle: string;
    memberName: string;
    status: string;
    issueDate: Date;
  }> = [];

  let personalActiveLoans: Array<{
    id: string;
    bookTitle: string;
    dueDate: Date;
    status: string;
  }> = [];
  let personalDueSoonCount = 0;
  let personalOverdueCount = 0;
  let personalPendingReservations = 0;
  let personalReadyPickupCount = 0;
  let personalUnpaidFinesCents = 0;
  let honourSummary: UserHonourSummary = {
    totalPoints: 0,
    issuePoints: 0,
    returnPoints: 0,
    booksIssued: 0,
    booksReturned: 0,
    onTimeReturns: 0,
    milestones: [],
    achievedCount: 0,
    latestAchievement: null,
    nextMilestone: { target: 1, label: "First Book", shortLabel: "1 Book" },
    booksRemaining: 1,
    progressPercent: 0,
    history: [],
  };

  let chartData: DashboardChartData = isStaffDesk
    ? {
        kind: "operational",
        range: "30d",
        series: [],
        copyBreakdown: { available: 0, borrowed: 0, reserved: 0, other: 0 },
        topCategories: [],
      }
    : {
        kind: "personal",
        range: "6m",
        series: [],
        totals: { active: 0, returned: 0, overdue: 0 },
      };

  try {
    if (isStaffDesk) {
      const [
        memberRes,
        bookRes,
        loanRes,
        overdueRes,
        resStatusRows,
        unpaidFineRes,
        recentLoansRes,
        loadedChart,
        loadedHonour,
      ] = await Promise.all([
        db.select({ count: count() }).from(users).where(eq(users.status, "active")),
        db.select({ count: count() }).from(books),
        db.select({ count: count() }).from(loans).where(eq(loans.status, "active")),
        db.select({ count: count() }).from(loans).where(and(eq(loans.status, "active"), lt(loans.dueDate, now))),
        db
          .select({ status: reservations.status, count: count() })
          .from(reservations)
          .groupBy(reservations.status),
        db.select({ total: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)` }).from(fines).where(eq(fines.status, "unpaid")),
        db
          .select({
            id: loans.id,
            bookTitle: books.title,
            memberName: users.fullName,
            status: loans.status,
            issueDate: loans.issueDate,
          })
          .from(loans)
          .innerJoin(books, eq(loans.bookId, books.id))
          .innerJoin(users, eq(loans.userId, users.id))
          .orderBy(desc(loans.issueDate))
          .limit(5),
        loadDashboardChartData(appUser, "30d"),
        getUserHonourSummary(appUser.id, 0),
      ]);

      realMemberCount = memberRes[0]?.count ?? 0;
      realBookCount = bookRes[0]?.count ?? 0;
      realActiveLoanCount = loanRes[0]?.count ?? 0;
      realOverdueCount = overdueRes[0]?.count ?? 0;
      const resMap = new Map(resStatusRows.map((r) => [r.status, r.count]));
      realPendingReservationCount = resMap.get("pending") ?? 0;
      realReadyPickupCount = resMap.get("ready_for_pickup") ?? 0;
      realUnpaidFinesCents = Number(unpaidFineRes[0]?.total ?? 0);
      recentActivity = recentLoansRes;
      chartData = loadedChart;
      honourSummary = loadedHonour;

      if (loadedChart.kind === "operational") {
        const cb = loadedChart.copyBreakdown;
        realAvailableCopyCount = cb.available;
        realCopyCount = cb.available + cb.borrowed + cb.reserved + cb.other;
      }
    } else {
      const [studentLoans, resStatusRows, fineRes, loadedChart, loadedHonour] = await Promise.all([
        db
          .select({
            id: loans.id,
            bookTitle: books.title,
            dueDate: loans.dueDate,
            status: loans.status,
          })
          .from(loans)
          .innerJoin(books, eq(loans.bookId, books.id))
          .where(and(eq(loans.userId, appUser.id), eq(loans.status, "active")))
          .orderBy(loans.dueDate)
          .limit(6),
        db
          .select({ status: reservations.status, count: count() })
          .from(reservations)
          .where(eq(reservations.userId, appUser.id))
          .groupBy(reservations.status),
        db
          .select({ total: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)` })
          .from(fines)
          .where(and(eq(fines.userId, appUser.id), eq(fines.status, "unpaid"))),
        loadDashboardChartData(appUser, "6m"),
        getUserHonourSummary(appUser.id, 0),
      ]);

      honourSummary = loadedHonour;

      personalActiveLoans = studentLoans;
      personalOverdueCount = studentLoans.filter((l) => new Date(l.dueDate) < now).length;
      personalDueSoonCount = studentLoans.filter(
        (l) => new Date(l.dueDate) >= now && new Date(l.dueDate) <= threeDaysFromNow
      ).length;
      const resMap = new Map(resStatusRows.map((r) => [r.status, r.count]));
      personalPendingReservations = resMap.get("pending") ?? 0;
      personalReadyPickupCount = resMap.get("ready_for_pickup") ?? 0;
      personalUnpaidFinesCents = Number(fineRes[0]?.total ?? 0);
      chartData = loadedChart;
    }
  } catch (err) {
    console.error("Dashboard metric load error:", err);
  }

  const getRoleBadgeVariant = (userRole: string) => {
    switch (userRole) {
      case "admin":
        return "default" as const;
      case "librarian":
        return "secondary" as const;
      case "staff":
        return "outline" as const;
      default:
        return "secondary" as const;
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Welcome Banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant={getRoleBadgeVariant(appUser.role)} className="px-2 py-0 text-[11px] font-semibold capitalize">
              <Shield className="mr-1 size-3 inline" />
              {appUser.role}
            </Badge>
            <Badge variant="outline" className="px-2 py-0 text-[11px] font-medium capitalize">
              {appUser.status}
            </Badge>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl dark:text-zinc-50">
            Welcome back, {appUser.fullName}
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {role === "student" && "Track your borrowed books, due dates, reservations, and reading activity."}
            {role === "staff" && "View your active loans, holds, and borrowing capacity."}
            {role === "librarian" && "Daily circulation operations, copy inventory, and reservation queue."}
            {role === "admin" && "Library-wide performance, member governance, and system operations."}
          </p>
        </div>

        <Link
          href="/profile"
          className="flex items-center gap-1.5 self-start sm:self-center rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 transition-colors dark:border-zinc-800 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <CreditCard className="size-3.5 text-zinc-400" />
          <span className="font-mono">{appUser.memberCode}</span>
        </Link>
      </div>

      {/* ======================================================== */}
      {/* STUDENT & STAFF DASHBOARD                                */}
      {/* ======================================================== */}
      {!isStaffDesk && (
        <>
          {/* Clickable Personal KPI Strip */}
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Link href="/my-loans" className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Active Loans</p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {personalActiveLoans.length}
                      <span className="text-xs font-normal text-zinc-400 ml-1">/ {userPolicy.maxActiveLoans}</span>
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <BookOpen className="size-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            <Link href="/my-loans" className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Overdue / Due Soon</p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {personalOverdueCount}
                      <span className="text-xs font-normal text-zinc-500 ml-1.5">({personalDueSoonCount} soon)</span>
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <Clock className="size-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            <Link href="/my-loans?tab=reservations" className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Reservations</p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {personalPendingReservations + personalReadyPickupCount}
                      {personalReadyPickupCount > 0 && (
                        <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 ml-1.5">
                          ({personalReadyPickupCount} ready)
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <Bookmark className="size-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            <Link href="/my-loans?tab=fines" className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Fines & Dues</p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {formatCurrency(personalUnpaidFinesCents)}
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <Receipt className="size-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          </div>

          {/* Quick Links Row */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Link href="/catalogue" className="group">
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-zinc-200 bg-white hover:border-zinc-400 transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                    <Search className="size-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Browse Books</h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Search titles, check availability & reserve</p>
                  </div>
                </div>
                <ArrowRight className="size-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>

            <Link href="/my-loans" className="group">
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-zinc-200 bg-white hover:border-zinc-400 transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                    <BookOpen className="size-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">My Loans & Fines</h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Renew books, track holds & view dues</p>
                  </div>
                </div>
                <ArrowRight className="size-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          </div>

          {/* Personal Borrowing Activity Charts */}
          <DashboardCharts initialData={chartData} />

          {/* Current Borrowed Books & Policy */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2 border-zinc-200 dark:border-zinc-800">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-semibold">Current Loans & Due Dates</CardTitle>
                <Link href="/my-loans" className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                  View all →
                </Link>
              </CardHeader>
              <CardContent>
                {personalActiveLoans.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    No active loans right now. Visit Browse Books to find your next read.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {personalActiveLoans.map((loan) => {
                      const isLate = new Date(loan.dueDate) < now;
                      return (
                        <div key={loan.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{loan.bookTitle}</span>
                          <Badge variant={isLate ? "destructive" : "secondary"} className="shrink-0 text-[11px]">
                            {isLate ? "Overdue · " : "Due "}
                            {new Date(loan.dueDate).toLocaleDateString()}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="space-y-4">
              <HonourSummaryCard
                summary={honourSummary}
                compact
                detailsHref="/profile#honour-points"
              />
              <Card className="border-zinc-200 dark:border-zinc-800">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">Borrowing Policy</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Max Active Loans</span>
                    <span className="font-semibold">{userPolicy.maxActiveLoans} books</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Loan Duration</span>
                    <span className="font-semibold">{userPolicy.loanDurationDays} days</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Max Renewals</span>
                    <span className="font-semibold">{userPolicy.maxRenewals}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Overdue Fine</span>
                    <span className="font-semibold">{formatCurrency(userPolicy.finePerDayCents)}/day</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}

      {/* ======================================================== */}
      {/* LIBRARIAN & ADMIN DASHBOARD                              */}
      {/* ======================================================== */}
      {isStaffDesk && (
        <>
          {/* Clickable Operational KPI Strip */}
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Link href="/catalogue" className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Books & Copies</p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {realBookCount}
                      <span className="text-xs font-normal text-zinc-500 ml-1.5">
                        ({realAvailableCopyCount}/{realCopyCount} avail)
                      </span>
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <BookOpen className="size-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            <Link href="/circulation" className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Active / Overdue</p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {realActiveLoanCount}
                      <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 ml-1.5">
                        ({realOverdueCount} overdue)
                      </span>
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <ArrowRightLeft className="size-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            <Link href="/circulation?tab=reservations" className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Reservations</p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {realPendingReservationCount}
                      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 ml-1.5">
                        ({realReadyPickupCount} ready)
                      </span>
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <Bookmark className="size-4" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            <Link href={role === "admin" ? "/fines" : "/members"} className="group">
              <Card className="h-full border-zinc-200 transition-colors group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600">
                <CardContent className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      {role === "admin" ? "Unpaid Fines" : "Active Members"}
                    </p>
                    <p className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-0.5">
                      {role === "admin"
                        ? formatCurrency(realUnpaidFinesCents)
                        : realMemberCount}
                    </p>
                  </div>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    {role === "admin" ? <Receipt className="size-4" /> : <Users className="size-4" />}
                  </div>
                </CardContent>
              </Card>
            </Link>
          </div>

          {/* Quick Action Bar */}
          <div className="flex flex-wrap gap-2">
            <Link
              href="/circulation"
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <ArrowRightLeft className="size-3.5" />
              Issue Book
            </Link>
            <Link
              href="/circulation?tab=return"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="size-3.5" />
              Return Book
            </Link>
            <Link
              href="/catalogue/new"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Plus className="size-3.5" />
              Add New Book
            </Link>
            <Link
              href="/members"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Users className="size-3.5" />
              Find Member ({realMemberCount})
            </Link>
            <Link
              href="/circulation?tab=reservations"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <CheckCircle2 className="size-3.5" />
              Manage Reservations
            </Link>
            <Link
              href="/reports"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <FileText className="size-3.5" />
              Reports
            </Link>
            {role === "admin" && (
              <>
                <Link
                  href="/audit-logs"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <ShieldAlert className="size-3.5" />
                  Audit Logs
                </Link>
                <Link
                  href="/settings"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <Settings className="size-3.5" />
                  Settings
                </Link>
              </>
            )}
          </div>

          {/* Graphical Circulation & Inventory Reports */}
          <DashboardCharts initialData={chartData} />

          {/* Compact Reading Rewards for Staff/Admin */}
          <HonourSummaryCard
            summary={honourSummary}
            compact
            detailsHref="/profile#honour-points"
          />

          {/* Recent Circulation Activity */}
          <Card className="border-zinc-200 dark:border-zinc-800">
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold">Recent Library Activity</CardTitle>
              <Link href="/circulation" className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                Open Circulation Desk →
              </Link>
            </CardHeader>
            <CardContent>
              {recentActivity.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">No recent circulation transactions.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {recentActivity.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate block">
                          {item.bookTitle}
                        </span>
                        <span className="text-[11px] text-zinc-500">{item.memberName}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant={item.status === "overdue" ? "destructive" : "secondary"} className="text-[10px] capitalize">
                          {item.status}
                        </Badge>
                        <span className="text-[11px] text-zinc-400">
                          {new Date(item.issueDate).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
