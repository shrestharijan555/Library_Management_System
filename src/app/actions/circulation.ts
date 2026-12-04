// src/app/actions/circulation.ts
"use server";

import { revalidatePath } from "next/cache";
import { eq, and, sql, desc, ilike, or, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { users, bookCopies, books, loans, reservations, fines, auditLogs, authors, bookAuthors } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS } from "@/config/roles";
import { formatCurrency } from "@/lib/utils";
import { awardIssueHonourPoints, awardReturnHonourPoints } from "@/lib/rewards/honour";
import {
  getPolicyForRole,
  calculateOverdueFine,
  RESERVATION_HOLD_EXPIRY_DAYS,
  MAX_UNPAID_FINES_BLOCK_CENTS,
} from "@/lib/circulation/policies";
import {
  issueLoanSchema,
  issueLoanByBarcodeSchema,
  returnLoanSchema,
  returnLoanByBarcodeSchema,
  renewLoanSchema,
  reserveBookSchema,
  cancelReservationSchema,
  memberLookupSchema,
} from "@/lib/circulation/validation";
import type {
  IssueLoanInput,
  IssueLoanByBarcodeInput,
  ReturnLoanInput,
  ReturnLoanByBarcodeInput,
  RenewLoanInput,
  ReserveBookInput,
  CancelReservationInput,
} from "@/lib/circulation/validation";
import { syncBookCopyCounters } from "@/app/actions/inventory";
import { sendNotification } from "@/app/actions/notifications";

import { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";

type DbExecutor = PostgresJsDatabase<typeof schema> | Parameters<Parameters<typeof db.transaction>[0]>[0];

// Helper for audit logging
async function recordAudit(
  executor: DbExecutor,
  action: string,
  entityType: string,
  entityId: string | null,
  details: unknown,
  userId: string
) {
  try {
    await executor.insert(auditLogs).values({
      userId,
      action,
      entityType,
      entityId: entityId ?? undefined,
      details: JSON.stringify(details),
      ipAddress: null,
      userAgent: null,
    });
  } catch (err) {
    console.error("Audit log recording error:", err);
  }
}

export interface CirculationResult {
  success?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  message?: string;
  data?: unknown;
}

/** Issue (checkout) a book copy to a member by copy ID. */
export async function issueLoanAction(_prevState: unknown, formData: FormData): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.ISSUE_BOOK)) {
    return { error: "Unauthorized. You do not have permission to issue loans." };
  }

  const raw: IssueLoanInput = {
    copyId: formData.get("copyId")?.toString().trim() ?? "",
    memberCode: formData.get("memberCode")?.toString().trim() ?? "",
  };

  const validation = issueLoanSchema.safeParse(raw);
  if (!validation.success) {
    return { fieldErrors: validation.error.flatten().fieldErrors };
  }
  const { copyId, memberCode } = validation.data;

  // Resolve member by code
  const appUser = await db.query.users.findFirst({
    where: sql`LOWER(${users.memberCode}) = LOWER(${memberCode})`,
  });
  if (!appUser) {
    return { error: `Member with card code "${memberCode}" was not found.` };
  }
  if (appUser.status !== "active") {
    return { error: `Member account is currently ${appUser.status}. Cannot issue books.` };
  }

  // Resolve copy and book
  const copy = await db.query.bookCopies.findFirst({
    where: eq(bookCopies.id, copyId),
    with: { book: true },
  });
  if (!copy || !copy.book) {
    return { error: "Physical copy record was not found." };
  }

  // Check copy availability or reservation hold
  if (copy.status !== "available" && copy.status !== "reserved") {
    return { error: `Copy status is "${copy.status}". Only available or reserved copies can be checked out.` };
  }

  // If copy is reserved, ensure it is held for THIS member's ready-for-pickup reservation
  const copyHold = await db.query.reservations.findFirst({
    where: and(
      eq(reservations.copyId, copyId),
      eq(reservations.status, "ready_for_pickup")
    ),
  });
  if (copy.status === "reserved" && (!copyHold || copyHold.userId !== appUser.id)) {
    return {
      error: copyHold
        ? "This physical copy is currently allocated to another member's ready-for-pickup reservation."
        : "This physical copy is marked as reserved and cannot be issued without a matching ready-for-pickup reservation for this member.",
    };
  }
  if (copyHold && copyHold.userId !== appUser.id) {
    return {
      error: "This physical copy is currently allocated to another member's ready-for-pickup reservation.",
    };
  }

  // Check if this member has an active reservation (ready_for_pickup or pending) for this title
  const pendingHold =
    copyHold && copyHold.userId === appUser.id
      ? copyHold
      : await db.query.reservations.findFirst({
          where: and(
            eq(reservations.bookId, copy.bookId),
            eq(reservations.userId, appUser.id),
            sql`${reservations.status} IN ('pending', 'ready_for_pickup')`
          ),
          orderBy: desc(reservations.createdAt),
        });

  // Enforce loan limits based on dynamic policy
  const policy = await getPolicyForRole(appUser.role);
  const activeLoansCount = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(loans)
    .where(and(eq(loans.userId, appUser.id), eq(loans.status, "active")));
  const activeCount = Number(activeLoansCount[0]?.cnt ?? 0);
  if (activeCount >= policy.maxActiveLoans) {
    return {
      error: `Member has reached maximum active loan limit (${policy.maxActiveLoans}) for role ${appUser.role}.`,
    };
  }

  // Check unpaid overdue fines threshold against centralized policy constant
  const unpaidFines = await db
    .select({ total: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)` })
    .from(fines)
    .where(and(eq(fines.userId, appUser.id), eq(fines.status, "unpaid")));
  const totalUnpaid = Number(unpaidFines[0]?.total ?? 0);
  if (totalUnpaid > MAX_UNPAID_FINES_BLOCK_CENTS) {
    return {
      error: `Member has excessive unpaid fines (${formatCurrency(totalUnpaid)}). Fines must be cleared before issuing new books.`,
    };
  }

  // Compute due date based on dynamic policy
  const now = new Date();
  const dueDate = new Date(now);
  dueDate.setDate(dueDate.getDate() + policy.loanDurationDays);

  try {
    let newLoanId = "";
    await db.transaction(async (tx) => {
      // Lock copy row inside transaction to prevent concurrent double-checkout
      const lockedCopyRows = await tx.execute(sql`
        SELECT id, status FROM book_copies WHERE id = ${copyId} FOR UPDATE
      `);
      const lockedCopy = (lockedCopyRows[0] as unknown as { id: string; status: string }) ?? null;
      const canIssueReserved =
        lockedCopy?.status === "reserved" && Boolean(copyHold && copyHold.userId === appUser.id);
      if (!lockedCopy || (lockedCopy.status !== "available" && !canIssueReserved)) {
        throw new Error("COPY_UNAVAILABLE");
      }

      const [newLoan] = await tx
        .insert(loans)
        .values({
          copyId,
          bookId: copy.bookId,
          userId: appUser.id,
          issuedById: session.appUser.id,
          issueDate: now,
          dueDate,
          status: "active",
          renewalCount: 0,
        })
        .returning();

      newLoanId = newLoan.id;

      await tx
        .update(bookCopies)
        .set({ status: "borrowed", updatedAt: now })
        .where(eq(bookCopies.id, copyId));

      // If user had a reservation for this title, mark it fulfilled/completed
      if (pendingHold) {
        await tx
          .update(reservations)
          .set({ status: "fulfilled", updatedAt: now })
          .where(eq(reservations.id, pendingHold.id));
      }

      await syncBookCopyCounters(copy.bookId, tx);

      // Award +5 Honour Points atomically inside the checkout transaction (idempotent via dedupe_key)
      const issueReward = await awardIssueHonourPoints(tx, {
        userId: appUser.id,
        loanId: newLoanId,
        bookId: copy.bookId,
        bookTitle: copy.book.title,
      });

      await recordAudit(
        tx,
        "loan_issued",
        "loan",
        newLoanId,
        {
          copyId,
          memberId: appUser.id,
          dueDate,
          memberCode,
          honourPointsAwarded: issueReward.totalPointsAwarded,
        },
        session.appUser.id
      );

      // Notify borrower (combined single notification including issue Honour Points when newly awarded)
      const issueRewardSuffix =
        issueReward.wasNewlyAwarded && issueReward.totalPointsAwarded > 0
          ? ` You earned +${issueReward.totalPointsAwarded} Honour Points!`
          : "";
      await sendNotification(tx, {
        userId: appUser.id,
        title: "Book Checked Out",
        message: `"${copy.book.title}" was checked out to your account. Due date: ${dueDate.toLocaleDateString()}.${issueRewardSuffix}`,
        type: "loan_issued",
        link: "/my-loans",
      });
    });
  } catch (e) {
    console.error("Issue loan error:", e);
    return { error: "Failed to issue loan due to a database error." };
  }

  revalidatePath("/circulation");
  revalidatePath("/my-loans");
  revalidatePath(`/catalogue/${copy.bookId}`);
  revalidatePath("/dashboard");
  revalidatePath("/profile");
  revalidatePath(`/profile/${appUser.id}`);
  revalidatePath("/leaderboard");
  revalidatePath("/members");

  return {
    success: true,
    message: `Book issued successfully to ${appUser.fullName}. Due date: ${dueDate.toLocaleDateString()}.`,
  };
}

/** Issue a loan using copy Barcode directly. */
export async function issueLoanByBarcodeAction(
  _prevState: unknown,
  formData: FormData
): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.ISSUE_BOOK)) {
    return { error: "Unauthorized to issue loans." };
  }

  const raw: IssueLoanByBarcodeInput = {
    barcode: formData.get("barcode")?.toString().trim() ?? "",
    memberCode: formData.get("memberCode")?.toString().trim() ?? "",
  };

  const validation = issueLoanByBarcodeSchema.safeParse(raw);
  if (!validation.success) {
    return { fieldErrors: validation.error.flatten().fieldErrors };
  }
  const { barcode, memberCode } = validation.data;

  // Find copy by barcode
  const copy = await db.query.bookCopies.findFirst({
    where: sql`LOWER(${bookCopies.barcode}) = LOWER(${barcode})`,
  });
  if (!copy) {
    return { error: `Physical copy with barcode "${barcode}" was not found.` };
  }

  const forwardFormData = new FormData();
  forwardFormData.set("copyId", copy.id);
  forwardFormData.set("memberCode", memberCode);

  return issueLoanAction(null, forwardFormData);
}

/** Return (check‑in) a loan by loanId */
export async function returnLoanAction(_prevState: unknown, formData: FormData): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.RETURN_BOOK)) {
    return { error: "Unauthorized. You do not have permission to process returns." };
  }

  const raw: ReturnLoanInput = { loanId: formData.get("loanId")?.toString().trim() ?? "" };
  const validation = returnLoanSchema.safeParse(raw);
  if (!validation.success) {
    return { fieldErrors: validation.error.flatten().fieldErrors };
  }
  const { loanId } = validation.data;

  const loanRec = await db.query.loans.findFirst({
    where: eq(loans.id, loanId),
    with: { book: true },
  });
  if (!loanRec) return { error: "Loan record was not found." };
  if (loanRec.status !== "active" && loanRec.status !== "overdue") {
    return { error: "Only active or overdue loans can be checked in." };
  }

  const copy = await db.query.bookCopies.findFirst({ where: eq(bookCopies.id, loanRec.copyId) });
  if (!copy) return { error: "Associated physical copy record was not found." };

  const borrower = await db.query.users.findFirst({ where: eq(users.id, loanRec.userId) });
  const borrowerRole = borrower?.role ?? "student";
  const policy = await getPolicyForRole(borrowerRole);

  const now = new Date();
  
  // Calculate overdue fine via centralized policy calculator
  const fineCalc = calculateOverdueFine(loanRec.dueDate, now, policy);
  const bookTitle = loanRec.book?.title ?? "Book";

  try {
    await db.transaction(async (tx) => {
      // 0. Lock loan row inside transaction to prevent concurrent duplicate check-in
      const lockedLoanRows = await tx.execute(sql`
        SELECT id, status, copy_id FROM loans WHERE id = ${loanId} FOR UPDATE
      `);
      const lockedLoan =
        (lockedLoanRows[0] as unknown as { id: string; status: string; copy_id: string }) ?? null;
      if (!lockedLoan || (lockedLoan.status !== "active" && lockedLoan.status !== "overdue")) {
        throw new Error("LOAN_ALREADY_RETURNED");
      }

      // 1. Update loan record
      await tx
        .update(loans)
        .set({ returnDate: now, status: "returned", updatedAt: now })
        .where(eq(loans.id, loanId));

      // 2. Assess fine if overdue
      if (fineCalc.fineCents > 0 && borrower) {
        await tx.insert(fines).values({
          loanId: loanRec.id,
          userId: borrower.id,
          amountCents: fineCalc.fineCents,
          status: "unpaid",
          reason: `Overdue return for "${bookTitle}" (${fineCalc.daysOverdue} days late)`,
        });

        // Notify borrower of fine
        await sendNotification(tx, {
          userId: borrower.id,
          title: "Overdue Fine Assessed",
          message: `A fine of ${formatCurrency(fineCalc.fineCents)} was assessed for the late return of "${bookTitle}".`,
          type: "fine_assessed",
          link: "/my-loans",
        });
      }

      // 3. Resolve next eligible hold in queue (lock row to prevent double-promotion under concurrent returns)
      const pendingResRows = await tx.execute(sql`
        SELECT id, user_id, queue_position
        FROM reservations
        WHERE book_id = ${copy.bookId} AND status = 'pending'
        ORDER BY queue_position ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `);
      const nextReservation =
        (pendingResRows[0] as unknown as {
          id: string;
          user_id: string;
          queue_position: number;
        }) ?? null;

      let newCopyStatus: "available" | "reserved" = "available";

      if (nextReservation) {
        newCopyStatus = "reserved";

        // Expiry date for holding copy (7 days from now)
        const expiryDate = new Date(now);
        expiryDate.setDate(expiryDate.getDate() + RESERVATION_HOLD_EXPIRY_DAYS);

        await tx
          .update(reservations)
          .set({
            status: "ready_for_pickup",
            copyId: copy.id,
            expiryDate,
            updatedAt: now,
          })
          .where(eq(reservations.id, nextReservation.id));

        await recordAudit(
          tx,
          "reservation_ready",
          "reservation",
          nextReservation.id,
          { copyId: copy.id, memberId: nextReservation.user_id, expiryDate },
          session.appUser.id
        );

        // Notify the reserving member that their book is ready for pickup
        await sendNotification(tx, {
          userId: nextReservation.user_id,
          title: "Hold Ready for Pickup!",
          message: `Your reserved book "${bookTitle}" is ready for pickup at the circulation desk until ${expiryDate.toLocaleDateString()}.`,
          type: "reservation_ready",
          link: "/my-loans",
        });
      }

      // 4. Update physical copy status
      await tx
        .update(bookCopies)
        .set({ status: newCopyStatus, updatedAt: now })
        .where(eq(bookCopies.id, copy.id));

      await syncBookCopyCounters(copy.bookId, tx);

      // Award Honour Points & achievements atomically inside the return transaction (user-locked & idempotent)
      let returnReward: Awaited<ReturnType<typeof awardReturnHonourPoints>> | null = null;
      if (borrower) {
        returnReward = await awardReturnHonourPoints(tx, {
          userId: borrower.id,
          loanId: loanRec.id,
          bookId: copy.bookId,
          bookTitle,
          dueDate: loanRec.dueDate,
          returnDate: now,
        });
      }

      await recordAudit(
        tx,
        "loan_returned",
        "loan",
        loanId,
        {
          copyId: copy.id,
          fineCents: fineCalc.fineCents,
          allocatedToHold: Boolean(nextReservation),
          honourPointsAwarded: returnReward?.totalPointsAwarded ?? 0,
          unlockedAchievements: returnReward?.unlockedAchievements ?? [],
        },
        session.appUser.id
      );

      // Notify borrower of successful check-in (single combined, idempotent reward summary)
      if (borrower) {
        const breakdownParts: string[] = [];
        if (returnReward && returnReward.returnPointsAwarded > 0) {
          breakdownParts.push(`+${returnReward.returnPointsAwarded} return`);
        }
        if (returnReward && returnReward.onTimeBonusAwarded > 0) {
          breakdownParts.push(`+${returnReward.onTimeBonusAwarded} on-time`);
        }
        if (returnReward && returnReward.milestoneBonusAwarded > 0) {
          const mLabel = returnReward.milestonesReached.join("/");
          breakdownParts.push(`+${returnReward.milestoneBonusAwarded} ${mLabel}-book milestone`);
        }

        const rewardSuffix =
          returnReward && returnReward.totalPointsAwarded > 0
            ? ` Earned +${returnReward.totalPointsAwarded} Honour Points (${breakdownParts.join(", ")}).`
            : "";
        const achievementSuffix =
          returnReward && returnReward.unlockedAchievements.length > 0
            ? ` Achievement unlocked: ${returnReward.unlockedAchievements.join(", ")}!`
            : "";

        await sendNotification(tx, {
          userId: borrower.id,
          title:
            returnReward && returnReward.unlockedAchievements.length > 0
              ? `Book Returned · Achievement Unlocked!`
              : "Book Return Confirmed",
          message: `"${bookTitle}" has been returned successfully.${rewardSuffix}${achievementSuffix}`,
          type: "loan_returned",
          link:
            returnReward && returnReward.totalPointsAwarded > 0
              ? "/profile#honour-points"
              : "/my-loans",
        });
      }
    });
  } catch (e) {
    if (e instanceof Error && e.message === "LOAN_ALREADY_RETURNED") {
      return { error: "This loan has already been returned or is no longer active." };
    }
    console.error("Return error:", e);
    return { error: "Failed to process return." };
  }

  revalidatePath("/circulation");
  revalidatePath("/my-loans");
  revalidatePath("/fines");
  revalidatePath(`/catalogue/${copy.bookId}`);
  revalidatePath("/dashboard");
  revalidatePath("/profile");
  if (borrower) {
    revalidatePath(`/profile/${borrower.id}`);
  }
  revalidatePath("/leaderboard");
  revalidatePath("/members");

  const returnMessage = fineCalc.fineCents > 0
    ? `Book returned. ${fineCalc.formattedNotice}`
    : "Book returned successfully.";

  return {
    success: true,
    message: returnMessage,
  };
}

/** Return (check-in) by scanning copy barcode directly. */
export async function returnLoanByBarcodeAction(
  _prevState: unknown,
  formData: FormData
): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.RETURN_BOOK)) {
    return { error: "Unauthorized to process returns." };
  }

  const raw: ReturnLoanByBarcodeInput = {
    barcode: formData.get("barcode")?.toString().trim() ?? "",
  };

  const validation = returnLoanByBarcodeSchema.safeParse(raw);
  if (!validation.success) {
    return { fieldErrors: validation.error.flatten().fieldErrors };
  }
  const { barcode } = validation.data;

  // Find copy
  const copy = await db.query.bookCopies.findFirst({
    where: sql`LOWER(${bookCopies.barcode}) = LOWER(${barcode})`,
  });
  if (!copy) {
    return { error: `No physical copy found with barcode "${barcode}".` };
  }

  // Find active or overdue loan
  const activeLoan = await db.query.loans.findFirst({
    where: and(
      eq(loans.copyId, copy.id),
      sql`${loans.status} IN ('active', 'overdue')`
    ),
  });
  if (!activeLoan) {
    return { error: `Copy "${barcode}" is currently "${copy.status}" and has no active loan.` };
  }

  const forwardFormData = new FormData();
  forwardFormData.set("loanId", activeLoan.id);

  return returnLoanAction(null, forwardFormData);
}

/** Renew an active loan */
export async function renewLoanAction(_prevState: unknown, formData: FormData): Promise<CirculationResult> {
  const session = await requireAuthUser();
  const raw: RenewLoanInput = { loanId: formData.get("loanId")?.toString().trim() ?? "" };
  const validation = renewLoanSchema.safeParse(raw);
  if (!validation.success) return { fieldErrors: validation.error.flatten().fieldErrors };
  const { loanId } = validation.data;

  const loanRec = await db.query.loans.findFirst({
    where: eq(loans.id, loanId),
    with: { book: true },
  });
  if (!loanRec) return { error: "Loan record was not found." };
  if (loanRec.status !== "active") return { error: "Only active loans can be renewed." };

  // Authorization: borrower themselves or librarian/admin
  const isBorrower = session.appUser.id === loanRec.userId;
  const isStaffLibrarian = hasPermission(session.appUser.role, PERMISSIONS.RENEW_BOOK);
  if (!isBorrower && !isStaffLibrarian) {
    return { error: "Unauthorized to renew this loan." };
  }

  const borrower = await db.query.users.findFirst({ where: eq(users.id, loanRec.userId) });
  if (!borrower) return { error: "Borrower profile was not found." };

  const policy = await getPolicyForRole(borrower.role);
  const currentRenewals = Number(loanRec.renewalCount ?? 0);

  if (currentRenewals >= policy.maxRenewals) {
    return { error: `Renewal limit reached (${policy.maxRenewals} renewals allowed) for this loan.` };
  }

  // Check if title has waiting reservations (prohibit renewal if others are waiting in queue)
  const waitingReservations = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(reservations)
    .where(and(eq(reservations.bookId, loanRec.bookId), eq(reservations.status, "pending")));
  const waitCount = Number(waitingReservations[0]?.cnt ?? 0);
  if (waitCount > 0) {
    return {
      error: `Cannot renew loan: ${waitCount} member(s) are currently on hold for this title.`,
    };
  }

  // Calculate new due date from current due date
  const newDue = new Date(loanRec.dueDate);
  newDue.setDate(newDue.getDate() + policy.loanDurationDays);

  const bookTitle = loanRec.book?.title ?? "Book";

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(loans)
        .set({
          dueDate: newDue,
          renewalCount: currentRenewals + 1,
          updatedAt: new Date(),
        })
        .where(eq(loans.id, loanId));

      await recordAudit(
        tx,
        "loan_renewed",
        "loan",
        loanId,
        { newDueDate: newDue, renewalsCount: currentRenewals + 1 },
        session.appUser.id
      );

      // Notify borrower
      await sendNotification(tx, {
        userId: borrower.id,
        title: "Loan Renewed",
        message: `Your loan for "${bookTitle}" was renewed until ${newDue.toLocaleDateString()}. (${policy.maxRenewals - (currentRenewals + 1)} renewals remaining)`,
        type: "loan_renewed",
        link: "/my-loans",
      });
    });
  } catch (e) {
    console.error("Renewal error:", e);
    return { error: "Failed to renew loan." };
  }

  revalidatePath("/circulation");
  revalidatePath("/my-loans");
  revalidatePath("/dashboard");

  return {
    success: true,
    message: `Loan renewed successfully. New due date: ${newDue.toLocaleDateString()}. (${policy.maxRenewals - (currentRenewals + 1)} renewals remaining)`,
  };
}

/** Mark a loan and copy as Lost */
export async function markLoanLostAction(loanId: string, notes?: string): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.MANAGE_INVENTORY)) {
    return { error: "Unauthorized to mark items as lost." };
  }

  const loanRec = await db.query.loans.findFirst({
    where: eq(loans.id, loanId),
    with: { book: true },
  });
  if (!loanRec) return { error: "Loan record was not found." };

  const copy = await db.query.bookCopies.findFirst({ where: eq(bookCopies.id, loanRec.copyId) });
  if (!copy) return { error: "Associated copy record was not found." };

  const bookTitle = loanRec.book?.title ?? "Book";

  try {
    await db.transaction(async (tx) => {
      // 1. Update loan
      await tx
        .update(loans)
        .set({
          status: "overdue",
          notes: notes ? `${loanRec.notes ?? ""}\n[LOST]: ${notes}`.trim() : `${loanRec.notes ?? ""}\n[LOST] Item declared lost.`.trim(),
          updatedAt: new Date(),
        })
        .where(eq(loans.id, loanId));

      // 2. Update copy
      await tx
        .update(bookCopies)
        .set({ status: "lost", updatedAt: new Date() })
        .where(eq(bookCopies.id, copy.id));

      // 3. Assess replacement fee fine (रु 25.00 default = 2500 paisa/cents)
      const copyLabel = copy.barcode ? `Barcode: ${copy.barcode}` : `Copy #${copy.id.slice(0, 8)}`;
      await tx.insert(fines).values({
        loanId: loanRec.id,
        userId: loanRec.userId,
        amountCents: 2500,
        status: "unpaid",
        reason: `Lost book replacement fee (${copyLabel})`,
      });

      await syncBookCopyCounters(copy.bookId, tx);

      await recordAudit(
        tx,
        "loan_marked_lost",
        "loan",
        loanId,
        { copyId: copy.id, notes },
        session.appUser.id
      );

      // Notify borrower
      await sendNotification(tx, {
        userId: loanRec.userId,
        title: "Lost Item Fee Assessed",
        message: `"${bookTitle}" was marked as lost. A replacement fee of ${formatCurrency(2500)} has been charged to your account.`,
        type: "fine_assessed",
        link: "/my-loans",
      });
    });
  } catch (e) {
    console.error("Mark lost error:", e);
    return { error: "Failed to mark loan as lost." };
  }

  revalidatePath("/circulation");
  revalidatePath("/my-loans");
  revalidatePath("/fines");
  revalidatePath(`/catalogue/${copy.bookId}`);
  revalidatePath("/dashboard");

  return { success: true, message: "Item marked as lost and replacement fee assessed." };
}

/** Reserve a book for a member */
export async function reserveBookAction(_prevState: unknown, formData: FormData): Promise<CirculationResult> {
  const session = await requireAuthUser();
  const raw: ReserveBookInput = {
    bookId: formData.get("bookId")?.toString().trim() ?? "",
    memberCode: formData.get("memberCode")?.toString().trim() ?? "",
  };
  const validation = reserveBookSchema.safeParse(raw);
  if (!validation.success) return { fieldErrors: validation.error.flatten().fieldErrors };
  const { bookId, memberCode } = validation.data;

  const member = await db.query.users.findFirst({
    where: sql`LOWER(${users.memberCode}) = LOWER(${memberCode})`,
  });
  if (!member) return { error: `Member with code "${memberCode}" was not found.` };

  // Authorization check: member reserving for themselves OR librarian/admin
  const isSelf = session.appUser.id === member.id;
  const isLibrarian = hasPermission(session.appUser.role, PERMISSIONS.RESERVE_BOOK);
  if (!isSelf && !isLibrarian) {
    return { error: "Unauthorized to place reservations for other members." };
  }

  const bookRec = await db.query.books.findFirst({ where: eq(books.id, bookId) });
  if (!bookRec) return { error: "Book title was not found." };

  // Prevent duplicate pending or ready_for_pickup reservation
  const existing = await db.query.reservations.findFirst({
    where: and(
      eq(reservations.bookId, bookId),
      eq(reservations.userId, member.id),
      sql`${reservations.status} IN ('pending', 'ready_for_pickup')`
    ),
  });
  if (existing) {
    return { error: "You already have an active hold or ready reservation for this title." };
  }

  // Determine next queue position
  const maxPosRes = await db
    .select({ maxPos: sql<number>`COALESCE(MAX(${reservations.queuePosition}), 0)` })
    .from(reservations)
    .where(and(eq(reservations.bookId, bookId), eq(reservations.status, "pending")));
  const nextPos = Number(maxPosRes[0]?.maxPos ?? 0) + 1;

  try {
    let newResId = "";
    await db.transaction(async (tx) => {
      const [newRes] = await tx
        .insert(reservations)
        .values({
          bookId,
          userId: member.id,
          reservationDate: new Date(),
          expiryDate: null,
          status: "pending",
          queuePosition: nextPos,
        })
        .returning();

      newResId = newRes.id;

      await recordAudit(
        tx,
        "reservation_created",
        "reservation",
        newResId,
        { bookId, memberId: member.id, queuePosition: nextPos },
        session.appUser.id
      );

      // Notify member
      await sendNotification(tx, {
        userId: member.id,
        title: "Reservation Placed",
        message: `Hold placed for "${bookRec.title}". You are #${nextPos} in the waitlist queue.`,
        type: "reservation_created",
        link: "/my-loans",
      });
    });
  } catch (e) {
    console.error("Reserve error:", e);
    return { error: "Failed to place reservation." };
  }

  revalidatePath(`/catalogue/${bookId}`);
  revalidatePath("/my-loans");
  revalidatePath("/circulation");
  revalidatePath("/dashboard");

  return {
    success: true,
    message: `Reservation placed successfully! You are #${nextPos} in the waitlist queue.`,
  };
}

/** Cancel a reservation */
export async function cancelReservationAction(
  _prevState: unknown,
  formData: FormData
): Promise<CirculationResult> {
  const session = await requireAuthUser();
  const raw: CancelReservationInput = {
    reservationId: formData.get("reservationId")?.toString().trim() ?? "",
  };
  const validation = cancelReservationSchema.safeParse(raw);
  if (!validation.success) return { fieldErrors: validation.error.flatten().fieldErrors };
  const { reservationId } = validation.data;

  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: { book: true },
  });
  if (!reservation) return { error: "Reservation record was not found." };
  if (reservation.status === "cancelled") {
    return { error: "Reservation is already cancelled." };
  }

  // Only owner or librarian/admin can cancel
  const isOwner = reservation.userId === session.appUser.id;
  const canManage = session.appUser.role === "librarian" || session.appUser.role === "admin";
  if (!isOwner && !canManage) {
    return { error: "You cannot cancel this reservation." };
  }

  const bookTitle = reservation.book?.title ?? "Book";

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(reservations)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(reservations.id, reservationId));

      // Re-index subsequent queue positions to keep queue contiguous
      if (reservation.status === "pending") {
        await tx
          .update(reservations)
          .set({ queuePosition: sql`${reservations.queuePosition} - 1` })
          .where(
            and(
              eq(reservations.bookId, reservation.bookId),
              eq(reservations.status, "pending"),
              sql`${reservations.queuePosition} > ${reservation.queuePosition}`
            )
          );
      }

      // If cancelling a ready_for_pickup hold, release copy or promote next waitlisted student
      if (reservation.status === "ready_for_pickup" && reservation.copyId) {
        const nextInQueue = await tx.query.reservations.findFirst({
          where: and(
            eq(reservations.bookId, reservation.bookId),
            eq(reservations.status, "pending")
          ),
          orderBy: [reservations.queuePosition],
        });

        if (nextInQueue) {
          const holdExpiry = new Date();
          holdExpiry.setDate(holdExpiry.getDate() + RESERVATION_HOLD_EXPIRY_DAYS);
          await tx
            .update(reservations)
            .set({
              status: "ready_for_pickup",
              copyId: reservation.copyId,
              expiryDate: holdExpiry,
              updatedAt: new Date(),
            })
            .where(eq(reservations.id, nextInQueue.id));

          await tx
            .update(reservations)
            .set({ queuePosition: sql`${reservations.queuePosition} - 1` })
            .where(
              and(
                eq(reservations.bookId, reservation.bookId),
                eq(reservations.status, "pending"),
                sql`${reservations.queuePosition} > ${nextInQueue.queuePosition}`
              )
            );

          await sendNotification(tx, {
            userId: nextInQueue.userId,
            title: "Hold Ready for Pickup!",
            message: `A reserved copy of "${bookTitle}" is now ready for pickup at the circulation desk until ${holdExpiry.toLocaleDateString()}.`,
            type: "reservation_ready",
            link: "/my-loans",
          });
        } else {
          await tx
            .update(bookCopies)
            .set({ status: "available", updatedAt: new Date() })
            .where(eq(bookCopies.id, reservation.copyId));
          await syncBookCopyCounters(reservation.bookId, tx);
        }
      }

      await recordAudit(
        tx,
        "reservation_cancelled",
        "reservation",
        reservationId,
        { bookId: reservation.bookId },
        session.appUser.id
      );

      // Notify reserving member
      await sendNotification(tx, {
        userId: reservation.userId,
        title: "Hold Cancelled",
        message: `Your reservation hold for "${bookTitle}" has been cancelled.`,
        type: "reservation_cancelled",
        link: "/my-loans",
      });
    });
  } catch (e) {
    console.error("Cancel reservation error:", e);
    return { error: "Failed to cancel reservation." };
  }

  revalidatePath(`/catalogue/${reservation.bookId}`);
  revalidatePath("/my-loans");
  revalidatePath("/circulation");

  return { success: true, message: "Reservation cancelled successfully." };
}

/** Lookup a member by library code for quick checkout inspection */
export async function lookupMemberAction(memberCode: string): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.VIEW_MEMBERS)) {
    return { error: "Unauthorized to lookup members." };
  }
  const validation = memberLookupSchema.safeParse({ memberCode });
  if (!validation.success) return { fieldErrors: validation.error.flatten().fieldErrors };

  const member = await db.query.users.findFirst({
    where: sql`LOWER(${users.memberCode}) = LOWER(${memberCode.trim()})`,
  });
  if (!member) return { error: `No member found with card code "${memberCode}".` };

  // Gather active loan count & unpaid fines
  const activeLoans = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(loans)
    .where(and(eq(loans.userId, member.id), eq(loans.status, "active")));

  const unpaidFines = await db
    .select({ total: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)` })
    .from(fines)
    .where(and(eq(fines.userId, member.id), eq(fines.status, "unpaid")));

  const policy = await getPolicyForRole(member.role);

  return {
    success: true,
    data: {
      user: member,
      activeLoanCount: Number(activeLoans[0]?.cnt ?? 0),
      maxActiveLoans: policy.maxActiveLoans,
      loanDurationDays: policy.loanDurationDays,
      unpaidFinesCents: Number(unpaidFines[0]?.total ?? 0),
    },
  };
}

interface LockedCopyRow {
  id: string;
  book_id: string;
  barcode: string;
  status: string;
  shelf_location: string | null;
}

interface LockedReservationRow {
  id: string;
  book_id: string;
  user_id: string;
  status: string;
  queue_position: number;
}

interface ExpiredHoldRow {
  id: string;
  book_id: string;
  user_id: string;
  copy_id: string | null;
  book_title: string;
}

interface WaitlistQueueRow {
  id: string;
  user_id: string;
  queue_position: number;
}

/**
 * Concurrency-safe allocation of a physical copy to a pending reservation.
 * Uses SQL row locking (FOR UPDATE) to prevent race conditions and double-assignments.
 */
export async function allocateReservationCopyAction(
  reservationId: string,
  copyId: string
): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.MANAGE_INVENTORY)) {
    return { error: "Unauthorized to allocate reservation copies." };
  }

  let allocatedBookId: string | null = null;

  try {
    const result = await db.transaction(async (tx) => {
      // 1. Lock and validate copy with FOR UPDATE
      const copyRows = await tx.execute(sql`
        SELECT id, book_id, barcode, status, shelf_location
        FROM book_copies
        WHERE id = ${copyId}
        FOR UPDATE
      `);
      const copy = (copyRows[0] as unknown as LockedCopyRow) ?? null;
      if (!copy) return { error: "Physical copy record not found." };
      if (copy.status !== "available") {
        return { error: `Copy is currently "${copy.status}" and cannot be reserved.` };
      }

      // 2. Lock and validate reservation with FOR UPDATE
      const resRows = await tx.execute(sql`
        SELECT id, book_id, user_id, status, queue_position
        FROM reservations
        WHERE id = ${reservationId}
        FOR UPDATE
      `);
      const res = (resRows[0] as unknown as LockedReservationRow) ?? null;
      if (!res) return { error: "Reservation record not found." };
      if (res.status !== "pending") {
        return { error: `Reservation is currently "${res.status}" and cannot receive an allocation.` };
      }
      if (res.book_id !== copy.book_id) {
        return { error: "This copy does not belong to the book reserved by the member." };
      }

      // 2b. Verify reserving member eligibility (active account, loan quota, unpaid fine cap)
      const [member] = await tx
        .select({ id: users.id, role: users.role, status: users.status })
        .from(users)
        .where(eq(users.id, res.user_id))
        .limit(1);
      if (!member) {
        return { error: "Reserving member account was not found." };
      }
      if (member.status !== "active") {
        return {
          error: `Member account is currently "${member.status}". Cannot allocate a physical copy.`,
        };
      }

      const [policy, activeLoansAgg, unpaidFinesAgg] = await Promise.all([
        getPolicyForRole(member.role),
        tx
          .select({ cnt: sql<number>`count(*)::int` })
          .from(loans)
          .where(and(eq(loans.userId, member.id), eq(loans.status, "active"))),
        tx
          .select({ total: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)::int` })
          .from(fines)
          .where(and(eq(fines.userId, member.id), eq(fines.status, "unpaid"))),
      ]);

      const activeCount = activeLoansAgg[0]?.cnt ?? 0;
      if (activeCount >= policy.maxActiveLoans) {
        return {
          error: `Member has reached maximum active loan limit (${policy.maxActiveLoans}) for role ${member.role}.`,
        };
      }
      const totalUnpaid = unpaidFinesAgg[0]?.total ?? 0;
      if (totalUnpaid > MAX_UNPAID_FINES_BLOCK_CENTS) {
        return {
          error: `Member has excessive unpaid fines (${formatCurrency(totalUnpaid)}). Clear fines before allocating a copy.`,
        };
      }

      // 3. Collision guard: Ensure copy is not already allocated to another ready hold
      const activeHold = await tx.execute(sql`
        SELECT id FROM reservations
        WHERE copy_id = ${copyId} AND status = 'ready_for_pickup'
        LIMIT 1
      `);
      if (activeHold.length > 0) {
        return { error: "This copy is already allocated to another member awaiting pickup." };
      }

      // 4. Update copy status to 'reserved' using Drizzle typed query builder
      const now = new Date();
      await tx
        .update(bookCopies)
        .set({ status: "reserved", updatedAt: now })
        .where(eq(bookCopies.id, copyId));

      // 5. Update reservation status to 'ready_for_pickup' with 7-day hold expiry
      const holdExpiry = new Date(now);
      holdExpiry.setDate(holdExpiry.getDate() + RESERVATION_HOLD_EXPIRY_DAYS);

      await tx
        .update(reservations)
        .set({
          status: "ready_for_pickup",
          copyId,
          expiryDate: holdExpiry,
          updatedAt: now,
        })
        .where(eq(reservations.id, reservationId));

      // 5b. Re-index subsequent pending queue positions for this book
      await tx
        .update(reservations)
        .set({ queuePosition: sql`${reservations.queuePosition} - 1` })
        .where(
          and(
            eq(reservations.bookId, res.book_id),
            eq(reservations.status, "pending"),
            sql`${reservations.queuePosition} > ${res.queue_position}`
          )
        );

      // 6. Sync available copy counters on book atomically inside transaction
      await syncBookCopyCounters(copy.book_id, tx);
      allocatedBookId = copy.book_id;

      // 7. Audit log & pickup notification
      await recordAudit(
        tx,
        "reservation_ready",
        "reservation",
        reservationId,
        { copyId, barcode: copy.barcode, expiryDate: holdExpiry },
        session.appUser.id
      );

      await sendNotification(tx, {
        userId: res.user_id,
        title: "Book Ready for Pickup",
        message: `Your reserved book is ready for collection at the circulation desk until ${holdExpiry.toLocaleDateString()}.`,
        type: "reservation_ready",
        link: "/my-loans",
      });

      return {
        success: true,
        message: `${copy.barcode ? `Copy ${copy.barcode}` : `Copy #${copyId.slice(0, 8)}`} allocated. Hold ready for pickup until ${holdExpiry.toLocaleDateString()}.`,
      };
    });

    if (result.success) {
      revalidatePath("/circulation");
      revalidatePath("/my-loans");
      revalidatePath("/dashboard");
      if (allocatedBookId) {
        revalidatePath(`/catalogue/${allocatedBookId}`);
      }
    }

    return result;
  } catch (error) {
    console.error("Allocation error:", error);
    return { error: "Failed to allocate copy due to a database transaction error." };
  }
}

/**
 * Automatically processes expired 'ready_for_pickup' reservations.
 * Releases the physical copy or automatically promotes the next waitlisted student.
 */
export async function processReservationExpirationsAction(): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.MANAGE_INVENTORY)) {
    return { error: "Unauthorized to process expirations." };
  }

  try {
    const result = await db.transaction(async (tx) => {
      const expiredHolds = await tx.execute(sql`
        SELECT r.id, r.book_id, r.user_id, r.copy_id, b.title as book_title
        FROM reservations r
        JOIN books b ON b.id = r.book_id
        WHERE r.status = 'ready_for_pickup' AND r.expiry_date < NOW()
        FOR UPDATE OF r
      `);

      let processedCount = 0;

      for (const hold of (expiredHolds as unknown as ExpiredHoldRow[])) {
        const now = new Date();

        // 1. Mark current reservation as 'expired'
        await tx
          .update(reservations)
          .set({ status: "expired", updatedAt: now })
          .where(eq(reservations.id, hold.id));

        // Notify member of expiry
        await sendNotification(tx, {
          userId: hold.user_id,
          title: "Reservation Hold Expired",
          message: `Your pickup window for "${hold.book_title}" has expired. The hold has been released.`,
          type: "system",
          link: "/my-loans",
        });

        // 2. Check for next pending reservation in waitlist queue
        const nextInQueue = await tx.execute(sql`
          SELECT id, user_id, queue_position
          FROM reservations
          WHERE book_id = ${hold.book_id} AND status = 'pending'
          ORDER BY queue_position ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        `);

        if (nextInQueue.length > 0 && hold.copy_id) {
          const nextRes = (nextInQueue[0] as unknown as WaitlistQueueRow);
          const nextExpiry = new Date(now);
          nextExpiry.setDate(nextExpiry.getDate() + RESERVATION_HOLD_EXPIRY_DAYS);

          await tx
            .update(reservations)
            .set({
              status: "ready_for_pickup",
              copyId: hold.copy_id,
              expiryDate: nextExpiry,
              updatedAt: now,
            })
            .where(eq(reservations.id, nextRes.id));

          // Re-index remaining queue positions
          await tx
            .update(reservations)
            .set({ queuePosition: sql`${reservations.queuePosition} - 1` })
            .where(
              and(
                eq(reservations.bookId, hold.book_id),
                eq(reservations.status, "pending"),
                sql`${reservations.queuePosition} > ${nextRes.queue_position}`
              )
            );

          // Notify next student
          await sendNotification(tx, {
            userId: nextRes.user_id,
            title: "Hold Ready for Pickup!",
            message: `A reserved copy of "${hold.book_title}" is now ready for pickup at the circulation desk until ${nextExpiry.toLocaleDateString()}.`,
            type: "reservation_ready",
            link: "/my-loans",
          });
        } else if (hold.copy_id) {
          // No waitlisted reservation: release copy back to 'available'
          await tx
            .update(bookCopies)
            .set({ status: "available", updatedAt: now })
            .where(eq(bookCopies.id, hold.copy_id));
        }

        await syncBookCopyCounters(hold.book_id, tx);
        processedCount++;
      }

      return {
        success: true,
        message: `Processed ${processedCount} expired reservation holds.`,
      };
    });

    if (result.success) {
      revalidatePath("/circulation");
      revalidatePath("/my-loans");
      revalidatePath("/dashboard");
    }

    return result;
  } catch (error) {
    console.error("Expiration processing error:", error);
    return { error: "Failed to process reservation expirations." };
  }
}

export interface CirculationMemberSearchResult {
  id: string;
  fullName: string;
  email: string;
  memberCode: string;
  phone: string | null;
  role: string;
  status: string;
  department: string | null;
  gradeClass: string | null;
  activeLoanCount: number;
  overdueLoanCount: number;
  maxActiveLoans: number;
  loanDurationDays: number;
  unpaidFinesCents: number;
  eligible: boolean;
  restrictionReason: string | null;
}

/**
 * Predictive multi-field member search for Circulation Desk.
 * Matches full name, member code, email, phone, or internal user ID.
 */
export async function searchMembersForCirculationAction(
  query: string
): Promise<{ error?: string; results?: CirculationMemberSearchResult[] }> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.VIEW_MEMBERS)) {
    return { error: "Unauthorized to search members." };
  }

  const trimmed = query.trim();
  if (!trimmed) {
    return { results: [] };
  }

  const pattern = `%${trimmed}%`;
  const matchedUsers = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      memberCode: users.memberCode,
      phone: users.phone,
      role: users.role,
      status: users.status,
      department: users.department,
      gradeClass: users.gradeClass,
    })
    .from(users)
    .where(
      or(
        ilike(users.fullName, pattern),
        ilike(users.memberCode, pattern),
        ilike(users.email, pattern),
        ilike(users.phone, pattern),
        sql`${users.id}::text ILIKE ${pattern}`
      )
    )
    .orderBy(users.fullName)
    .limit(8);

  if (matchedUsers.length === 0) {
    return { results: [] };
  }

  const userIds = matchedUsers.map((u) => u.id);
  const now = new Date();

  const [activeLoanRows, overdueLoanRows, unpaidFineRows] = await Promise.all([
    db
      .select({
        userId: loans.userId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(loans)
      .where(and(inArray(loans.userId, userIds), eq(loans.status, "active")))
      .groupBy(loans.userId),
    db
      .select({
        userId: loans.userId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(loans)
      .where(
        and(
          inArray(loans.userId, userIds),
          or(
            eq(loans.status, "overdue"),
            and(eq(loans.status, "active"), lt(loans.dueDate, now))
          )
        )
      )
      .groupBy(loans.userId),
    db
      .select({
        userId: fines.userId,
        total: sql<number>`COALESCE(SUM(${fines.amountCents}), 0)::int`,
      })
      .from(fines)
      .where(and(inArray(fines.userId, userIds), eq(fines.status, "unpaid")))
      .groupBy(fines.userId),
  ]);

  const activeMap = new Map(activeLoanRows.map((r) => [r.userId, r.cnt]));
  const overdueMap = new Map(overdueLoanRows.map((r) => [r.userId, r.cnt]));
  const finesMap = new Map(unpaidFineRows.map((r) => [r.userId, r.total]));

  // Batch policy resolution per unique role in parallel (eliminates sequential await in loop)
  const uniqueRoles = Array.from(new Set(matchedUsers.map((u) => u.role)));
  const policyEntries = await Promise.all(
    uniqueRoles.map(async (role) => [role, await getPolicyForRole(role)] as const)
  );
  const policyByRole = new Map(policyEntries);

  const results: CirculationMemberSearchResult[] = matchedUsers.map((u) => {
    const policy = policyByRole.get(u.role)!;
    const activeLoanCount = activeMap.get(u.id) ?? 0;
    const overdueLoanCount = overdueMap.get(u.id) ?? 0;
    const unpaidFinesCents = finesMap.get(u.id) ?? 0;

    let eligible = true;
    let restrictionReason: string | null = null;

    if (u.status !== "active") {
      eligible = false;
      restrictionReason = `Account is ${u.status}`;
    } else if (activeLoanCount >= policy.maxActiveLoans) {
      eligible = false;
      restrictionReason = `Loan limit reached (${activeLoanCount}/${policy.maxActiveLoans})`;
    } else if (unpaidFinesCents > MAX_UNPAID_FINES_BLOCK_CENTS) {
      eligible = false;
      restrictionReason = `Unpaid fines exceed ${formatCurrency(MAX_UNPAID_FINES_BLOCK_CENTS)} (${formatCurrency(unpaidFinesCents)})`;
    }

    return {
      ...u,
      activeLoanCount,
      overdueLoanCount,
      maxActiveLoans: policy.maxActiveLoans,
      loanDurationDays: policy.loanDurationDays,
      unpaidFinesCents,
      eligible,
      restrictionReason,
    };
  });

  return { results };
}

export interface CirculationBookCopyResult {
  id: string;
  barcode: string | null;
  shelfLocation: string;
  status: string;
  conditionNotes: string | null;
  activeLoan: {
    loanId: string;
    borrowerName: string;
    memberCode: string;
    dueDate: string;
  } | null;
}

export interface CirculationBookSearchResult {
  id: string;
  title: string;
  isbn: string | null;
  coverImageUrl: string | null;
  authors: string[];
  availableCopies: number;
  borrowedCopies: number;
  reservedCopies: number;
  totalCopies: number;
  copies: CirculationBookCopyResult[];
}

/**
 * Predictive multi-field book & physical copy search for Circulation Desk.
 * Matches book title, author name, ISBN, Book ID, Copy ID, copy barcode, or active Loan ID.
 * Physical barcodes are completely optional.
 */
export async function searchBooksForCirculationAction(
  query: string
): Promise<{ error?: string; results?: CirculationBookSearchResult[] }> {
  const session = await requireAuthUser();
  if (
    !hasPermission(session.appUser.role, PERMISSIONS.ISSUE_BOOK) &&
    !hasPermission(session.appUser.role, PERMISSIONS.RETURN_BOOK)
  ) {
    return { error: "Unauthorized to search circulation inventory." };
  }

  const trimmed = query.trim();
  if (!trimmed) {
    return { results: [] };
  }

  const pattern = `%${trimmed}%`;

  const [directBooks, authorBookMatches, copyBookMatches, loanBookMatches] = await Promise.all([
    db
      .select({ id: books.id })
      .from(books)
      .where(
        or(
          ilike(books.title, pattern),
          ilike(books.isbn, pattern),
          sql`${books.id}::text ILIKE ${pattern}`
        )
      )
      .limit(8),
    db
      .select({ bookId: bookAuthors.bookId })
      .from(bookAuthors)
      .innerJoin(authors, eq(bookAuthors.authorId, authors.id))
      .where(ilike(authors.name, pattern))
      .limit(8),
    db
      .select({ bookId: bookCopies.bookId })
      .from(bookCopies)
      .where(
        or(
          ilike(bookCopies.barcode, pattern),
          sql`${bookCopies.id}::text ILIKE ${pattern}`
        )
      )
      .limit(8),
    db
      .select({ bookId: loans.bookId })
      .from(loans)
      .where(
        and(
          or(eq(loans.status, "active"), eq(loans.status, "overdue")),
          sql`${loans.id}::text ILIKE ${pattern}`
        )
      )
      .limit(8),
  ]);

  const uniqueBookIds = Array.from(
    new Set([
      ...directBooks.map((b) => b.id),
      ...authorBookMatches.map((b) => b.bookId),
      ...copyBookMatches.map((b) => b.bookId),
      ...loanBookMatches.map((b) => b.bookId),
    ])
  ).slice(0, 8);

  if (uniqueBookIds.length === 0) {
    return { results: [] };
  }

  const [bookRows, authorRows, copyRows, activeLoanRows] = await Promise.all([
    db
      .select({
        id: books.id,
        title: books.title,
        isbn: books.isbn,
        coverImageUrl: books.coverImageUrl,
        availableCopies: books.availableCopies,
        totalCopies: books.totalCopies,
      })
      .from(books)
      .where(inArray(books.id, uniqueBookIds))
      .orderBy(books.title),
    db
      .select({
        bookId: bookAuthors.bookId,
        name: authors.name,
      })
      .from(bookAuthors)
      .innerJoin(authors, eq(bookAuthors.authorId, authors.id))
      .where(inArray(bookAuthors.bookId, uniqueBookIds)),
    db
      .select({
        id: bookCopies.id,
        bookId: bookCopies.bookId,
        barcode: bookCopies.barcode,
        shelfLocation: bookCopies.shelfLocation,
        status: bookCopies.status,
        conditionNotes: bookCopies.conditionNotes,
      })
      .from(bookCopies)
      .where(inArray(bookCopies.bookId, uniqueBookIds))
      .orderBy(bookCopies.createdAt),
    db
      .select({
        loanId: loans.id,
        copyId: loans.copyId,
        borrowerName: users.fullName,
        memberCode: users.memberCode,
        dueDate: loans.dueDate,
      })
      .from(loans)
      .innerJoin(users, eq(loans.userId, users.id))
      .where(
        and(
          inArray(loans.bookId, uniqueBookIds),
          or(eq(loans.status, "active"), eq(loans.status, "overdue"))
        )
      ),
  ]);

  const authorsByBook = new Map<string, string[]>();
  for (const a of authorRows) {
    const list = authorsByBook.get(a.bookId) ?? [];
    list.push(a.name);
    authorsByBook.set(a.bookId, list);
  }

  const loanByCopy = new Map(
    activeLoanRows.map((l) => [
      l.copyId,
      {
        loanId: l.loanId,
        borrowerName: l.borrowerName,
        memberCode: l.memberCode,
        dueDate: l.dueDate.toISOString(),
      },
    ])
  );

  const copiesByBook = new Map<string, CirculationBookCopyResult[]>();
  for (const c of copyRows) {
    const list = copiesByBook.get(c.bookId) ?? [];
    list.push({
      id: c.id,
      barcode: c.barcode,
      shelfLocation: c.shelfLocation,
      status: c.status,
      conditionNotes: c.conditionNotes,
      activeLoan: loanByCopy.get(c.id) ?? null,
    });
    copiesByBook.set(c.bookId, list);
  }

  const results: CirculationBookSearchResult[] = bookRows.map((b) => {
    const bookCopyList = copiesByBook.get(b.id) ?? [];
    const borrowedCopies = bookCopyList.filter((c) => c.status === "borrowed").length;
    const reservedCopies = bookCopyList.filter((c) => c.status === "reserved").length;
    return {
      id: b.id,
      title: b.title,
      isbn: b.isbn,
      coverImageUrl: b.coverImageUrl,
      authors: authorsByBook.get(b.id) ?? [],
      availableCopies: b.availableCopies,
      borrowedCopies,
      reservedCopies,
      totalCopies: b.totalCopies,
      copies: bookCopyList,
    };
  });

  return { results };
}

/**
 * Fetch available physical copies for a book so a librarian can allocate one to a pending reservation.
 */
export async function getAvailableCopiesForBookAction(bookId: string): Promise<{
  error?: string;
  copies?: Array<{ id: string; barcode: string | null; shelfLocation: string }>;
}> {
  const session = await requireAuthUser();
  if (
    !hasPermission(session.appUser.role, PERMISSIONS.MANAGE_INVENTORY) &&
    !hasPermission(session.appUser.role, PERMISSIONS.ISSUE_BOOK)
  ) {
    return { error: "Unauthorized." };
  }

  const rows = await db
    .select({
      id: bookCopies.id,
      barcode: bookCopies.barcode,
      shelfLocation: bookCopies.shelfLocation,
    })
    .from(bookCopies)
    .where(and(eq(bookCopies.bookId, bookId), eq(bookCopies.status, "available")))
    .orderBy(bookCopies.createdAt);

  return { copies: rows };
}

/**
 * Issue a ready-for-pickup reservation directly from the Reservations Desk queue.
 * Delegates to the centralized issueLoanAction so all policy, audit, and notification rules apply.
 */
export async function issueReadyReservationAction(
  reservationId: string
): Promise<CirculationResult> {
  const session = await requireAuthUser();
  if (!hasPermission(session.appUser.role, PERMISSIONS.ISSUE_BOOK)) {
    return { error: "Unauthorized. You do not have permission to issue loans." };
  }

  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: { user: true },
  });

  if (!reservation || !reservation.user) {
    return { error: "Reservation record was not found." };
  }
  if (reservation.status !== "ready_for_pickup") {
    return {
      error: `Reservation is currently "${reservation.status}". Only ready-for-pickup holds can be issued directly.`,
    };
  }
  if (!reservation.copyId) {
    return { error: "No physical copy is allocated to this reservation yet." };
  }

  const formData = new FormData();
  formData.set("copyId", reservation.copyId);
  formData.set("memberCode", reservation.user.memberCode);

  return issueLoanAction(null, formData);
}
