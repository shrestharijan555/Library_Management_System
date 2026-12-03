// src/app/reports/page.tsx
import { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq, sql, desc, and, gte, lte, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { loans, books, bookCopies, users, categories, fines, reservations } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS } from "@/config/roles";
import { ReportsDashboard, type ReportStats } from "@/components/reports/reports-dashboard";
import { BarChart3 } from "lucide-react";

export const metadata: Metadata = {
  title: "Reports & Analytics | EduLibrary",
  description: "Institutional reporting, circulation metrics, collection analytics, and CSV exports.",
};

export const dynamic = "force-dynamic";

interface ReportsPageProps {
  searchParams: Promise<{
    range?: string;
  }>;
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const { appUser } = await requireAuthUser();

  if (!hasPermission(appUser.role, PERMISSIONS.VIEW_REPORTS)) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const currentRange = params.range || "30days";

  // Calculate Date Boundaries
  const now = new Date();
  let startDate: Date | null = null;
  let endDate: Date | null = new Date();

  if (currentRange === "today") {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  } else if (currentRange === "7days") {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (currentRange === "30days") {
    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (currentRange === "this_month") {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  } else if (currentRange === "last_month") {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    endDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  } else {
    // "all"
    startDate = null;
    endDate = null;
  }

  // Period-specific loan conditions
  const loanPeriodCondition =
    startDate && endDate
      ? and(gte(loans.issueDate, startDate), lte(loans.issueDate, endDate))
      : startDate
      ? gte(loans.issueDate, startDate)
      : undefined;

  const returnPeriodCondition =
    startDate && endDate
      ? and(gte(loans.returnDate, startDate), lte(loans.returnDate, endDate))
      : startDate
      ? gte(loans.returnDate, startDate)
      : undefined;

  // Execute consolidated aggregate queries & export queries in two parallel batches
  const [
    loanStatusRows,
    overdueLoansRows,
    periodIssuesRows,
    periodReturnsRows,
    totalBooksRows,
    copyStatusRows,
    fineStatusRows,
    reservationStatusRows,
    userStatusRows,
    rawRoleCounts,
  ] = await Promise.all([
    db
      .select({ status: loans.status, count: sql<number>`count(*)::int` })
      .from(loans)
      .groupBy(loans.status),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(loans)
      .where(or(eq(loans.status, "overdue"), and(eq(loans.status, "active"), lt(loans.dueDate, now)))),
    db
      .select({
        count: sql<number>`count(*)::int`,
        totalRenewals: sql<number>`COALESCE(SUM(${loans.renewalCount}), 0)::int`,
      })
      .from(loans)
      .where(loanPeriodCondition),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(loans)
      .where(and(eq(loans.status, "returned"), returnPeriodCondition)),
    db.select({ count: sql<number>`count(*)::int` }).from(books),
    db
      .select({ status: bookCopies.status, count: sql<number>`count(*)::int` })
      .from(bookCopies)
      .groupBy(bookCopies.status),
    db
      .select({
        status: fines.status,
        total: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(fines)
      .groupBy(fines.status),
    db
      .select({ status: reservations.status, count: sql<number>`count(*)::int` })
      .from(reservations)
      .groupBy(reservations.status),
    db
      .select({ status: users.status, count: sql<number>`count(*)::int` })
      .from(users)
      .groupBy(users.status),
    db
      .select({ role: users.role, count: sql<number>`count(*)::int` })
      .from(users)
      .groupBy(users.role),
  ]);

  const [
    topBorrowersRaw,
    rawTopBooks,
    rawCategoryStats,
    exportableLoansRaw,
    exportableInventoryRaw,
    exportableFinesRaw,
    exportableReservationsRaw,
    exportableMembersRaw,
  ] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.fullName,
        email: users.email,
        memberCode: users.memberCode,
        role: users.role,
        loanCount: sql<number>`count(${loans.id})::int`,
      })
      .from(users)
      .innerJoin(loans, eq(users.id, loans.userId))
      .groupBy(users.id)
      .orderBy(desc(sql`count(${loans.id})`))
      .limit(5),
    db
      .select({
        id: books.id,
        title: books.title,
        coverImageUrl: books.coverImageUrl,
        circulationCount: sql<number>`count(${loans.id})::int`,
        categoryName: categories.name,
      })
      .from(books)
      .leftJoin(loans, eq(books.id, loans.bookId))
      .leftJoin(categories, eq(books.categoryId, categories.id))
      .groupBy(books.id, categories.name)
      .orderBy(desc(sql`count(${loans.id})`))
      .limit(6),
    db
      .select({
        name: categories.name,
        bookCount: sql<number>`count(${books.id})::int`,
      })
      .from(categories)
      .leftJoin(books, eq(categories.id, books.categoryId))
      .groupBy(categories.id, categories.name)
      .orderBy(desc(sql`count(${books.id})`)),
    db
      .select({
        LoanID: loans.id,
        BookTitle: books.title,
        CopyBarcode: bookCopies.barcode,
        BorrowerName: users.fullName,
        MemberCode: users.memberCode,
        IssueDate: loans.issueDate,
        DueDate: loans.dueDate,
        ReturnDate: loans.returnDate,
        Status: loans.status,
        Renewals: loans.renewalCount,
      })
      .from(loans)
      .innerJoin(books, eq(loans.bookId, books.id))
      .innerJoin(bookCopies, eq(loans.copyId, bookCopies.id))
      .innerJoin(users, eq(loans.userId, users.id))
      .orderBy(desc(loans.issueDate))
      .limit(1000),
    db
      .select({
        CopyID: bookCopies.id,
        Barcode: bookCopies.barcode,
        BookTitle: books.title,
        ISBN: books.isbn,
        ShelfLocation: bookCopies.shelfLocation,
        Status: bookCopies.status,
        ConditionNotes: bookCopies.conditionNotes,
      })
      .from(bookCopies)
      .innerJoin(books, eq(bookCopies.bookId, books.id))
      .limit(1000),
    db
      .select({
        FineID: fines.id,
        BorrowerName: users.fullName,
        MemberCode: users.memberCode,
        AmountNPR: sql`(${fines.amountCents}::numeric / 100)`,
        Status: fines.status,
        Reason: fines.reason,
        DateAssessed: fines.createdAt,
        DatePaid: fines.paidAt,
      })
      .from(fines)
      .innerJoin(users, eq(fines.userId, users.id))
      .orderBy(desc(fines.createdAt))
      .limit(1000),
    db
      .select({
        ReservationID: reservations.id,
        BookTitle: books.title,
        MemberName: users.fullName,
        MemberCode: users.memberCode,
        ReservationDate: reservations.reservationDate,
        ExpiryDate: reservations.expiryDate,
        Status: reservations.status,
        QueuePosition: reservations.queuePosition,
      })
      .from(reservations)
      .innerJoin(books, eq(reservations.bookId, books.id))
      .innerJoin(users, eq(reservations.userId, users.id))
      .orderBy(desc(reservations.reservationDate))
      .limit(1000),
    db
      .select({
        UserID: users.id,
        FullName: users.fullName,
        Email: users.email,
        MemberCode: users.memberCode,
        Role: users.role,
        Status: users.status,
        CreatedAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(1000),
  ]);

  const loanCountByStatus = new Map(loanStatusRows.map((r) => [r.status, Number(r.count || 0)]));
  const totalLoans = loanStatusRows.reduce((sum, r) => sum + Number(r.count || 0), 0);

  const copyCountByStatus = new Map(copyStatusRows.map((r) => [r.status, Number(r.count || 0)]));
  const totalCopies = copyStatusRows.reduce((sum, r) => sum + Number(r.count || 0), 0);

  const fineByStatus = new Map(
    fineStatusRows.map((r) => [r.status, { total: Number(r.total || 0), count: Number(r.count || 0) }])
  );
  const totalFinesAssessedCents = fineStatusRows.reduce((sum, r) => sum + Number(r.total || 0), 0);

  const resCountByStatus = new Map(reservationStatusRows.map((r) => [r.status, Number(r.count || 0)]));
  const totalReservations = reservationStatusRows.reduce((sum, r) => sum + Number(r.count || 0), 0);

  const userCountByStatus = new Map(userStatusRows.map((r) => [r.status, Number(r.count || 0)]));
  const totalMembers = userStatusRows.reduce((sum, r) => sum + Number(r.count || 0), 0);

  const totalBooksCount = Number(totalBooksRows[0]?.count ?? 0);
  const overdueLoansRes = overdueLoansRows[0];
  const periodIssuesRes = periodIssuesRows[0];
  const periodReturnsRes = periodReturnsRows[0];

  const roleDistribution = rawRoleCounts.map((r) => ({
    role: r.role,
    count: Number(r.count || 0),
  }));

  const categoryStats = rawCategoryStats.map((c) => {
    const count = Number(c.bookCount ?? 0);
    return {
      name: c.name,
      bookCount: count,
      percentage: totalBooksCount > 0 ? Math.round((count / totalBooksCount) * 100) : 0,
    };
  });

  const stats: ReportStats = {
    currentRange,
    // Loans
    totalLoans,
    activeLoans: loanCountByStatus.get("active") ?? 0,
    returnedLoans: loanCountByStatus.get("returned") ?? 0,
    overdueLoans: Number(overdueLoansRes?.count ?? 0),
    periodIssuedLoans: Number(periodIssuesRes?.count ?? 0),
    periodReturnedLoans: Number(periodReturnsRes?.count ?? 0),
    periodRenewals: Number(periodIssuesRes?.totalRenewals ?? 0),
    // Books & Copies
    totalBooks: totalBooksCount,
    totalCopies,
    availableCopies: copyCountByStatus.get("available") ?? 0,
    borrowedCopies: copyCountByStatus.get("borrowed") ?? 0,
    reservedCopies: copyCountByStatus.get("reserved") ?? 0,
    maintenanceCopies: copyCountByStatus.get("maintenance") ?? 0,
    lostCopies: copyCountByStatus.get("lost") ?? 0,
    // Financials
    totalFinesAssessedCents,
    totalFinesCollectedCents: fineByStatus.get("paid")?.total ?? 0,
    totalFinesWaivedCents: fineByStatus.get("waived")?.total ?? 0,
    totalFinesUnpaidCents: fineByStatus.get("unpaid")?.total ?? 0,
    unpaidFinesCount: fineByStatus.get("unpaid")?.count ?? 0,
    paidFinesCount: fineByStatus.get("paid")?.count ?? 0,
    waivedFinesCount: fineByStatus.get("waived")?.count ?? 0,
    // Reservations
    totalReservations,
    pendingReservations: resCountByStatus.get("pending") ?? 0,
    fulfilledReservations: resCountByStatus.get("fulfilled") ?? 0,
    cancelledReservations: resCountByStatus.get("cancelled") ?? 0,
    expiredReservations: resCountByStatus.get("expired") ?? 0,
    // Users
    totalMembers,
    activeMembers: userCountByStatus.get("active") ?? 0,
    suspendedMembers: userCountByStatus.get("suspended") ?? 0,
    inactiveMembers: userCountByStatus.get("inactive") ?? 0,
    roleDistribution,
    topBorrowers: topBorrowersRaw.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      memberCode: u.memberCode,
      role: u.role,
      loanCount: Number(u.loanCount ?? 0),
    })),
    // Book Ranking & Category Stats
    topBooks: rawTopBooks.map((b) => ({
      id: b.id,
      title: b.title,
      coverImageUrl: b.coverImageUrl,
      circulationCount: Number(b.circulationCount ?? 0),
      categoryName: b.categoryName || "General",
    })),
    categoryStats,
    // Datasets
    exportableLoans: exportableLoansRaw,
    exportableInventory: exportableInventoryRaw,
    exportableFines: exportableFinesRaw,
    exportableReservations: exportableReservationsRaw,
    exportableMembers: exportableMembersRaw,
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-900 text-white flex items-center justify-center shadow-xs dark:bg-zinc-100 dark:text-zinc-900">
              <BarChart3 className="w-5 h-5" />
            </div>
            Reports & Institutional Analytics
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Institutional metrics on circulation, collections, finances, reservations, and 5 CSV reporting streams.
          </p>
        </div>
      </div>

      <ReportsDashboard stats={stats} />
    </div>
  );
}
