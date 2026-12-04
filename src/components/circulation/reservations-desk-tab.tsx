// src/components/circulation/reservations-desk-tab.tsx
/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState, useTransition } from "react";
import {
  BookOpen,
  XCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  BookmarkCheck,
  Clock,
  ArrowRight,
  PackageCheck,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  cancelReservationAction,
  allocateReservationCopyAction,
  issueReadyReservationAction,
  processReservationExpirationsAction,
  getAvailableCopiesForBookAction,
} from "@/app/actions/circulation";

export interface ReservationQueueItem {
  id: string;
  bookId: string;
  bookTitle: string;
  bookCoverUrl: string | null;
  availableCopies: number;
  totalCopies: number;
  copyId?: string | null;
  copyBarcode?: string | null;
  userId: string;
  userName: string;
  userEmail: string;
  memberCode: string;
  userRole: string;
  reservationDate: string;
  expiryDate?: string | null;
  queuePosition: number;
  status: "pending" | "ready_for_pickup" | "fulfilled" | "cancelled" | "expired";
}

interface ReservationsDeskTabProps {
  initialReservations: ReservationQueueItem[];
}

export function ReservationsDeskTab({ initialReservations }: ReservationsDeskTabProps) {
  const [list, setList] = useState<ReservationQueueItem[]>(initialReservations);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [allocatingForId, setAllocatingForId] = useState<string | null>(null);
  const [availableCopies, setAvailableCopies] = useState<
    Array<{ id: string; barcode: string | null; shelfLocation: string }>
  >([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleCancel = (reservationId: string) => {
    setBusyId(reservationId);
    setMessage(null);

    startTransition(async () => {
      const formData = new FormData();
      formData.set("reservationId", reservationId);

      const res = await cancelReservationAction(null, formData);
      setBusyId(null);

      if (res.error) {
        setMessage({ text: res.error, type: "error" });
      } else {
        setMessage({ text: res.message || "Reservation cancelled.", type: "success" });
        setList((prev) => prev.filter((r) => r.id !== reservationId));
      }
    });
  };

  const handleOpenAllocate = (res: ReservationQueueItem) => {
    setAllocatingForId(res.id);
    setAvailableCopies([]);
    setMessage(null);

    startTransition(async () => {
      const result = await getAvailableCopiesForBookAction(res.bookId);
      if (result.error) {
        setMessage({ text: result.error, type: "error" });
        setAllocatingForId(null);
      } else {
        setAvailableCopies(result.copies ?? []);
      }
    });
  };

  const handleConfirmAllocate = (reservationId: string, copyId: string, copyBarcode: string | null) => {
    setBusyId(reservationId);
    setMessage(null);

    startTransition(async () => {
      const res = await allocateReservationCopyAction(reservationId, copyId);
      setBusyId(null);
      setAllocatingForId(null);

      if (res.error) {
        setMessage({ text: res.error, type: "error" });
      } else {
        setMessage({
          text: res.message || "Copy allocated and marked ready for pickup.",
          type: "success",
        });
        const expiry = new Date();
        expiry.setDate(expiry.getDate() + 7);
        setList((prev) =>
          prev.map((item) =>
            item.id === reservationId
              ? {
                  ...item,
                  status: "ready_for_pickup",
                  copyId,
                  copyBarcode,
                  expiryDate: expiry.toISOString(),
                }
              : item
          )
        );
      }
    });
  };

  const handleIssueReady = (reservationId: string) => {
    setBusyId(reservationId);
    setMessage(null);

    startTransition(async () => {
      const res = await issueReadyReservationAction(reservationId);
      setBusyId(null);

      if (res.error) {
        setMessage({ text: res.error, type: "error" });
      } else {
        setMessage({
          text: res.message || "Held copy issued and reservation marked fulfilled.",
          type: "success",
        });
        setList((prev) => prev.filter((r) => r.id !== reservationId));
      }
    });
  };

  const handleProcessExpirations = () => {
    setMessage(null);
    startTransition(async () => {
      const res = await processReservationExpirationsAction();
      if (res.error) {
        setMessage({ text: res.error, type: "error" });
      } else {
        setMessage({ text: res.message || "Processed expired holds.", type: "success" });
      }
    });
  };

  const filtered = list.filter((r) => {
    if (statusFilter === "all") return true;
    return r.status === statusFilter;
  });

  const readyCount = list.filter((r) => r.status === "ready_for_pickup").length;
  const pendingCount = list.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-4">
      {/* Notice Banner */}
      {message && (
        <div
          className={`p-3.5 rounded-xl text-sm flex items-center gap-2.5 animate-in fade-in ${
            message.type === "success"
              ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-900 dark:text-emerald-300"
              : "bg-rose-500/10 border border-rose-500/30 text-rose-900 dark:text-rose-300"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Filter Tabs & Maintenance Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={statusFilter === "all" ? "default" : "outline"}
            onClick={() => setStatusFilter("all")}
            className="text-xs h-8"
          >
            All Active ({list.length})
          </Button>
          <Button
            size="sm"
            variant={statusFilter === "ready_for_pickup" ? "default" : "outline"}
            onClick={() => setStatusFilter("ready_for_pickup")}
            className="text-xs h-8"
          >
            <BookmarkCheck className="w-3.5 h-3.5 mr-1 text-emerald-600" />
            Ready for Pickup ({readyCount})
          </Button>
          <Button
            size="sm"
            variant={statusFilter === "pending" ? "default" : "outline"}
            onClick={() => setStatusFilter("pending")}
            className="text-xs h-8"
          >
            In Queue ({pendingCount})
          </Button>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={handleProcessExpirations}
          disabled={isPending}
          className="text-xs h-8"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isPending ? "animate-spin" : ""}`} />
          Check Expired Holds
        </Button>
      </div>

      <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 text-zinc-500 font-medium text-xs uppercase tracking-wider">
                <th className="p-3 pl-4 text-center w-14">Pos</th>
                <th className="p-3">Book & Allocated Copy</th>
                <th className="p-3">Member</th>
                <th className="p-3">Hold / Expiry</th>
                <th className="p-3">Status</th>
                <th className="p-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-zinc-500 dark:text-zinc-400">
                    No hold reservations match the selected filter.
                  </td>
                </tr>
              ) : (
                filtered.map((res) => (
                  <React.Fragment key={res.id}>
                    <tr className="hover:bg-zinc-50/60 dark:hover:bg-zinc-900/40 transition-colors">
                      {/* Position */}
                      <td className="p-3 pl-4 text-center">
                        {res.status === "ready_for_pickup" ? (
                          <span className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 font-bold text-xs flex items-center justify-center mx-auto border border-emerald-300 dark:border-emerald-800">
                            ✓
                          </span>
                        ) : (
                          <span className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-bold font-mono text-xs flex items-center justify-center mx-auto border border-zinc-200 dark:border-zinc-700">
                            #{res.queuePosition}
                          </span>
                        )}
                      </td>

                      {/* Book & Copy */}
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          {res.bookCoverUrl ? (
                            <img
                              src={res.bookCoverUrl}
                              alt={res.bookTitle}
                              loading="lazy"
                              decoding="async"
                              className="w-8 h-11 object-cover rounded shadow-xs shrink-0 border border-zinc-200 dark:border-zinc-700"
                            />
                          ) : (
                            <div className="w-8 h-11 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center shrink-0">
                              <BookOpen className="w-4 h-4 text-zinc-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <Link
                              href={`/catalogue/${res.bookId}`}
                              className="font-medium text-zinc-900 dark:text-zinc-100 hover:underline truncate block max-w-[220px]"
                            >
                              {res.bookTitle}
                            </Link>
                            <div className="text-[11px] text-zinc-500 mt-0.5">
                              {res.copyId ? (
                                <span className="font-mono text-emerald-700 dark:text-emerald-400">
                                  Copy: {res.copyId.slice(0, 8)}
                                  {res.copyBarcode ? ` (${res.copyBarcode})` : ""}
                                </span>
                              ) : (
                                <span>
                                  Available: <strong>{res.availableCopies}/{res.totalCopies}</strong>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Member */}
                      <td className="p-3">
                        <div className="min-w-0">
                          <Link
                            href={`/members/${res.userId}`}
                            className="font-medium text-zinc-900 dark:text-zinc-100 hover:underline truncate block"
                          >
                            {res.userName}
                          </Link>
                          <div className="text-[11px] text-zinc-500 flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono">{res.memberCode}</span>
                            <span>&bull;</span>
                            <span className="capitalize">{res.userRole}</span>
                          </div>
                        </div>
                      </td>

                      {/* Hold Date & Expiry */}
                      <td className="p-3 text-zinc-600 dark:text-zinc-400 text-xs">
                        <div>Placed: {new Date(res.reservationDate).toLocaleDateString()}</div>
                        {res.expiryDate && (
                          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5 font-medium">
                            <Clock className="w-3 h-3" />
                            Expires: {new Date(res.expiryDate).toLocaleDateString()}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="p-3">
                        <Badge
                          variant={
                            res.status === "pending"
                              ? "warning"
                              : res.status === "ready_for_pickup"
                              ? "success"
                              : "secondary"
                          }
                          className="capitalize text-[11px]"
                        >
                          {res.status === "ready_for_pickup"
                            ? "Ready for Pickup"
                            : res.status === "pending"
                            ? "In Queue"
                            : res.status}
                        </Badge>
                      </td>

                      {/* Actions */}
                      <td className="p-3 pr-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {res.status === "ready_for_pickup" && res.copyId && (
                            <Button
                              size="sm"
                              onClick={() => handleIssueReady(res.id)}
                              disabled={busyId === res.id}
                              className="h-7 text-xs px-2.5"
                            >
                              {busyId === res.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <>
                                  Issue Copy
                                  <ArrowRight className="w-3.5 h-3.5 ml-1" />
                                </>
                              )}
                            </Button>
                          )}

                          {res.status === "pending" && res.availableCopies > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenAllocate(res)}
                              disabled={busyId === res.id}
                              className="h-7 text-xs px-2.5"
                            >
                              <PackageCheck className="w-3.5 h-3.5 mr-1" />
                              Allocate
                            </Button>
                          )}

                          {(res.status === "pending" || res.status === "ready_for_pickup") && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleCancel(res.id)}
                              disabled={busyId === res.id}
                              className="h-7 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700 px-2"
                            >
                              {busyId === res.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <>
                                  <XCircle className="w-3.5 h-3.5 mr-1" />
                                  Cancel
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Inline Copy Allocation Picker */}
                    {allocatingForId === res.id && (
                      <tr className="bg-zinc-50 dark:bg-zinc-900/70">
                        <td colSpan={6} className="p-3 pl-16 pr-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                              Select an available physical copy for {res.userName}:
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              {availableCopies.length === 0 ? (
                                <span className="text-xs text-zinc-500">
                                  {isPending ? "Loading copies..." : "No available copies found."}
                                </span>
                              ) : (
                                availableCopies.map((c) => (
                                  <Button
                                    key={c.id}
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleConfirmAllocate(res.id, c.id, c.barcode)}
                                    disabled={busyId === res.id}
                                    className="h-7 text-xs font-mono"
                                  >
                                    {c.barcode || `ID:${c.id.slice(0, 8)}`} · {c.shelfLocation}
                                  </Button>
                                ))
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setAllocatingForId(null)}
                                className="h-7 text-xs text-zinc-500"
                              >
                                Dismiss
                              </Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
