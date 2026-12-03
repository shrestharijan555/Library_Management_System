import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookCopies, books, categories, loans } from "@/db/schema";
import type { UserRole } from "@/config/roles";

export type ChartDateRange = "7d" | "30d" | "3m" | "6m";

export interface TimeSeriesPoint {
  label: string;
  issued: number;
  returned: number;
}

export interface CategoryPoint {
  name: string;
  count: number;
}

export interface OperationalChartData {
  kind: "operational";
  range: ChartDateRange;
  series: TimeSeriesPoint[];
  copyBreakdown: {
    available: number;
    borrowed: number;
    reserved: number;
    other: number;
  };
  topCategories: CategoryPoint[];
}

export interface PersonalChartData {
  kind: "personal";
  range: ChartDateRange;
  series: TimeSeriesPoint[];
  totals: {
    active: number;
    returned: number;
    overdue: number;
  };
}

export type DashboardChartData = OperationalChartData | PersonalChartData;

function getRangeStart(range: ChartDateRange): Date {
  const now = new Date();
  switch (range) {
    case "7d":
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    case "30d":
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    case "3m":
      return new Date(now.getFullYear(), now.getMonth() - 2, 1);
    case "6m":
    default:
      return new Date(now.getFullYear(), now.getMonth() - 5, 1);
  }
}

function buildBuckets(range: ChartDateRange): Array<{ key: string; label: string }> {
  const now = new Date();
  const buckets: Array<{ key: string; label: string }> = [];

  if (range === "7d") {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { weekday: "short" });
      buckets.push({ key, label });
    }
    return buckets;
  }

  if (range === "30d") {
    for (let i = 4; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 6 * 24 * 60 * 60 * 1000);
      const key = `w-${i}`;
      const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      buckets.push({ key, label });
    }
    return buckets;
  }

  const months = range === "3m" ? 3 : 6;
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { month: "short" });
    buckets.push({ key, label });
  }
  return buckets;
}

function mapDateToBucketKey(date: Date, range: ChartDateRange, now: Date): string {
  if (range === "7d") {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  if (range === "30d") {
    const diffDays = Math.max(0, Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)));
    const bucketIdx = Math.min(4, Math.floor(diffDays / 6));
    return `w-${bucketIdx}`;
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export async function loadDashboardChartData(
  appUser: { id: string; role: string },
  range: ChartDateRange = "30d"
): Promise<DashboardChartData> {
  const role = appUser.role as UserRole;
  const now = new Date();
  const start = getRangeStart(range);
  const buckets = buildBuckets(range);

  if (role === "librarian" || role === "admin") {
    const [recentIssued, recentReturned, copyRows, catRows] = await Promise.all([
      db
        .select({ issueDate: loans.issueDate })
        .from(loans)
        .where(gte(loans.issueDate, start)),
      db
        .select({ returnDate: loans.returnDate })
        .from(loans)
        .where(and(eq(loans.status, "returned"), gte(loans.returnDate, start))),
      db
        .select({
          status: bookCopies.status,
          count: sql<number>`count(*)::int`,
        })
        .from(bookCopies)
        .groupBy(bookCopies.status),
      db
        .select({
          name: categories.name,
          count: sql<number>`count(${loans.id})::int`,
        })
        .from(loans)
        .innerJoin(books, eq(loans.bookId, books.id))
        .leftJoin(categories, eq(books.categoryId, categories.id))
        .where(gte(loans.issueDate, start))
        .groupBy(categories.name)
        .orderBy(desc(sql`count(${loans.id})`))
        .limit(5),
    ]);

    const issuedMap = new Map<string, number>();
    const returnedMap = new Map<string, number>();

    for (const row of recentIssued) {
      const k = mapDateToBucketKey(new Date(row.issueDate), range, now);
      issuedMap.set(k, (issuedMap.get(k) ?? 0) + 1);
    }
    for (const row of recentReturned) {
      if (!row.returnDate) continue;
      const k = mapDateToBucketKey(new Date(row.returnDate), range, now);
      returnedMap.set(k, (returnedMap.get(k) ?? 0) + 1);
    }

    const copyBreakdown = { available: 0, borrowed: 0, reserved: 0, other: 0 };
    for (const c of copyRows) {
      if (c.status === "available") copyBreakdown.available = c.count;
      else if (c.status === "borrowed") copyBreakdown.borrowed = c.count;
      else if (c.status === "reserved") copyBreakdown.reserved = c.count;
      else copyBreakdown.other += c.count;
    }

    return {
      kind: "operational",
      range,
      series: buckets.map((b) => ({
        label: b.label,
        issued: issuedMap.get(b.key) ?? 0,
        returned: returnedMap.get(b.key) ?? 0,
      })),
      copyBreakdown,
      topCategories: catRows.map((c) => ({
        name: c.name || "Uncategorized",
        count: c.count,
      })),
    };
  }

  // Student & Staff: strictly scoped to appUser.id
  const [userLoans, userTotals] = await Promise.all([
    db
      .select({
        issueDate: loans.issueDate,
        returnDate: loans.returnDate,
        status: loans.status,
      })
      .from(loans)
      .where(and(eq(loans.userId, appUser.id), gte(loans.issueDate, start))),
    db
      .select({
        status: loans.status,
        dueDate: loans.dueDate,
      })
      .from(loans)
      .where(eq(loans.userId, appUser.id)),
  ]);

  const issuedMap = new Map<string, number>();
  const returnedMap = new Map<string, number>();

  for (const row of userLoans) {
    const k = mapDateToBucketKey(new Date(row.issueDate), range, now);
    issuedMap.set(k, (issuedMap.get(k) ?? 0) + 1);
    if (row.status === "returned" && row.returnDate) {
      const rk = mapDateToBucketKey(new Date(row.returnDate), range, now);
      returnedMap.set(rk, (returnedMap.get(rk) ?? 0) + 1);
    }
  }

  let active = 0;
  let returned = 0;
  let overdue = 0;
  for (const l of userTotals) {
    if (l.status === "returned") returned += 1;
    else if (l.status === "overdue" || (l.status === "active" && new Date(l.dueDate) < now)) {
      overdue += 1;
    } else if (l.status === "active") {
      active += 1;
    }
  }

  return {
    kind: "personal",
    range,
    series: buckets.map((b) => ({
      label: b.label,
      issued: issuedMap.get(b.key) ?? 0,
      returned: returnedMap.get(b.key) ?? 0,
    })),
    totals: { active, returned, overdue },
  };
}
