// src/components/layout/notification-bell.tsx
"use client";

import React, { useState, useEffect, useRef, useTransition, useCallback } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  BookOpen,
  DollarSign,
  AlertCircle,
  BookmarkCheck,
  ExternalLink,
  Loader2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  getUserNotificationsAction,
  markNotificationReadAction,
  markAllNotificationsReadAction,
} from "@/app/actions/notifications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
  readAt: string | null;
}

interface NotificationBellProps {
  userId?: string;
}

const MAX_VISIBLE_TOASTS = 3;
const TOAST_AUTO_DISMISS_MS = 6000;
const POLL_INTERVAL_MS = 8000;

function formatNotificationTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoString;
  }
}

function getStorageKey(userId?: string): string {
  return `edulibrary_seen_notifs_${userId || "anon"}`;
}

function loadSeenIdsFromSession(userId?: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(getStorageKey(userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v) => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function persistSeenIdsToSession(userId: string | undefined, ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    // Keep most recent 200 IDs to prevent unbounded sessionStorage growth
    const trimmed = Array.from(ids).slice(-200);
    window.sessionStorage.setItem(getStorageKey(userId), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function getNotificationIcon(type: string) {
  switch (type) {
    case "reservation_ready":
    case "reservation_created":
      return <BookmarkCheck className="size-4 text-emerald-600 dark:text-emerald-400" />;
    case "fine_assessed":
    case "fine_paid":
    case "fine_waived":
      return <DollarSign className="size-4 text-amber-600 dark:text-amber-400" />;
    case "loan_overdue":
      return <AlertCircle className="size-4 text-rose-600 dark:text-rose-400" />;
    case "loan_issued":
    case "loan_returned":
    case "loan_renewed":
    default:
      return <BookOpen className="size-4 text-zinc-700 dark:text-zinc-300" />;
  }
}

export function NotificationBell({ userId }: NotificationBellProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [, startTransition] = useTransition();

  const dropdownRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const baselineReadyRef = useRef(false);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleAutoDismiss = useCallback(
    (id: string) => {
      const existing = timersRef.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, TOAST_AUTO_DISMISS_MS);
      timersRef.current.set(id, timer);
    },
    []
  );

  const pauseAutoDismiss = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const enqueueToast = useCallback(
    (notif: NotificationItem) => {
      if (seenIdsRef.current.has(notif.id)) return;
      seenIdsRef.current.add(notif.id);
      persistSeenIdsToSession(userId, seenIdsRef.current);

      if (notif.isRead) return;

      setToasts((prev) => {
        if (prev.some((t) => t.id === notif.id)) return prev;
        return [notif, ...prev].slice(0, MAX_VISIBLE_TOASTS);
      });
      scheduleAutoDismiss(notif.id);
    },
    [scheduleAutoDismiss, userId]
  );

  useEffect(() => {
    let mounted = true;
    const activeTimers = timersRef.current;

    // Hydrate previously seen IDs for this specific user in this browser session
    seenIdsRef.current = loadSeenIdsFromSession(userId);
    baselineReadyRef.current = false;

    async function loadNotifications(isInitial: boolean) {
      if (!isInitial && typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      try {
        const res = await getUserNotificationsAction();
        if (!mounted) return;

        setItems(res.notifications);
        setUnreadCount(res.unreadCount);

        if (!baselineReadyRef.current) {
          // Record existing notifications without popping them on initial load / refresh
          for (const n of res.notifications) {
            seenIdsRef.current.add(n.id);
          }
          persistSeenIdsToSession(userId, seenIdsRef.current);
          baselineReadyRef.current = true;
        } else {
          // Enqueue any brand-new unread notifications arrived since baseline
          const fresh = [...res.notifications]
            .reverse()
            .filter((n) => !n.isRead && !seenIdsRef.current.has(n.id));
          for (const n of fresh) {
            enqueueToast(n);
          }
        }
      } catch (err) {
        console.error("Failed to load notifications:", err);
      }
    }

    // Defer initial fetch slightly so it does not compete with initial SSR streaming
    const initialTimer = setTimeout(() => {
      void loadNotifications(true);
    }, 350);

    // Authenticated server-action polling (strictly scoped server-side to session.appUser.id).
    // NOTE: Direct Supabase Realtime subscription on `public.notifications` is intentionally
    // disabled until PostgreSQL RLS + a user-scoped SELECT policy are approved and applied.
    const pollInterval = setInterval(() => {
      void loadNotifications(false);
    }, POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible" && baselineReadyRef.current) {
        void loadNotifications(false);
      }
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      mounted = false;
      clearTimeout(initialTimer);
      clearInterval(pollInterval);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      for (const timer of activeTimers.values()) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    };
  }, [enqueueToast, userId]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close dropdown on Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleToggle = () => {
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState) {
      getUserNotificationsAction()
        .then((res) => {
          setItems(res.notifications);
          setUnreadCount(res.unreadCount);
          for (const n of res.notifications) {
            seenIdsRef.current.add(n.id);
          }
          persistSeenIdsToSession(userId, seenIdsRef.current);
        })
        .catch((err) => console.error(err));
    }
  };

  const handleMarkRead = (id: string) => {
    startTransition(async () => {
      await markNotificationReadAction(id);
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    });
  };

  const handleMarkAllRead = () => {
    setLoading(true);
    startTransition(async () => {
      await markAllNotificationsReadAction();
      setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
      setLoading(false);
    });
  };

  const handleToastClick = (toast: NotificationItem) => {
    dismissToast(toast.id);
    if (!toast.isRead) {
      handleMarkRead(toast.id);
    }
    if (toast.link) {
      router.push(toast.link);
    }
  };

  return (
    <>
      <div className="relative" ref={dropdownRef}>
        {/* Bell Trigger Button */}
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={isOpen}
          aria-haspopup="true"
          aria-label={`Notifications (${unreadCount} unread)`}
          className="relative flex size-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-950 cursor-pointer transition-colors dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex size-4.5 items-center justify-center rounded-full bg-zinc-900 text-[10px] font-bold text-white shadow-xs animate-in zoom-in-50 dark:bg-zinc-100 dark:text-zinc-900">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>

        {/* Popover Dropdown */}
        {isOpen && (
          <div
            className="absolute right-0 mt-2 w-80 sm:w-96 origin-top-right rounded-xl border border-zinc-200 bg-white shadow-xl ring-1 ring-black/5 z-50 animate-in fade-in-50 zoom-in-95 duration-100 overflow-hidden dark:border-zinc-800 dark:bg-zinc-900 dark:ring-white/10"
            role="region"
            aria-label="Notifications panel"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3 bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-900/80">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Notifications</h3>
                {unreadCount > 0 && (
                  <Badge variant="default" className="text-[10px] px-1.5 py-0">
                    {unreadCount} new
                  </Badge>
                )}
              </div>

              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleMarkAllRead}
                  disabled={loading}
                  className="h-7 text-xs text-zinc-500 hover:text-zinc-900 px-2 flex items-center gap-1 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  {loading ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <CheckCheck className="size-3.5" />
                  )}
                  Mark all read
                </Button>
              )}
            </div>

            {/* List Content */}
            <div className="max-h-[380px] overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
              {items.length === 0 ? (
                <div className="p-8 text-center text-zinc-400 dark:text-zinc-500">
                  <Bell className="size-8 mx-auto mb-2 opacity-40" />
                  <p className="text-xs font-medium">No notifications yet</p>
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                    You will receive alerts here for loan due dates, hold availability, and fine notices.
                  </p>
                </div>
              ) : (
                items.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3.5 transition-colors flex gap-3 ${
                      item.isRead
                        ? "bg-white hover:bg-zinc-50/70 text-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800/40 dark:text-zinc-400"
                        : "bg-zinc-100/70 hover:bg-zinc-100 text-zinc-900 font-medium dark:bg-zinc-800/60 dark:hover:bg-zinc-800 dark:text-zinc-100"
                    }`}
                  >
                    <div className="mt-0.5 shrink-0 rounded-lg p-1.5 bg-zinc-100 dark:bg-zinc-800">
                      {getNotificationIcon(item.type)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1">
                        <h4 className="text-xs font-semibold text-zinc-900 truncate dark:text-zinc-100">
                          {item.title}
                        </h4>
                        {!item.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(item.id)}
                            title="Mark as read"
                            className="text-zinc-400 hover:text-zinc-900 p-0.5 shrink-0 dark:hover:text-zinc-100"
                          >
                            <Check className="size-3" />
                          </button>
                        )}
                      </div>

                      <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 mt-0.5">
                        {item.message}
                      </p>

                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-zinc-100/80 text-[11px] text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
                        <span className="flex items-center gap-1">
                          <Clock className="size-3" />
                          {formatNotificationTime(item.createdAt)}
                        </span>

                        {item.link && (
                          <Link
                            href={item.link}
                            onClick={() => {
                              if (!item.isRead) handleMarkRead(item.id);
                              setIsOpen(false);
                            }}
                            className="text-zinc-900 dark:text-zinc-100 font-medium hover:underline flex items-center gap-0.5"
                          >
                            View details
                            <ExternalLink className="size-2.5" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Real-Time In-App Notification Toast Queue (bottom-right, non-obstructive) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-label="Incoming notifications"
          data-testid="notification-toast-stack"
          className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              data-testid="notification-toast"
              data-notification-id={toast.id}
              onMouseEnter={() => pauseAutoDismiss(toast.id)}
              onMouseLeave={() => scheduleAutoDismiss(toast.id)}
              className="pointer-events-auto flex items-start gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xl ring-1 ring-black/5 animate-in fade-in-0 slide-in-from-bottom-3 duration-200 dark:border-zinc-700 dark:bg-zinc-900 dark:ring-white/10"
            >
              <div className="mt-0.5 shrink-0 rounded-lg bg-zinc-100 p-1.5 dark:bg-zinc-800">
                {getNotificationIcon(toast.type)}
              </div>

              <div
                onClick={() => handleToastClick(toast)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleToastClick(toast);
                  }
                }}
                role={toast.link ? "button" : undefined}
                tabIndex={toast.link ? 0 : undefined}
                className={`min-w-0 flex-1 ${toast.link ? "cursor-pointer group" : ""}`}
              >
                <p className="truncate text-xs font-semibold text-zinc-900 group-hover:underline dark:text-zinc-100">
                  {toast.title}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">
                  {toast.message}
                </p>
                {toast.link && (
                  <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-800 dark:text-zinc-200">
                    Open
                    <ExternalLink className="size-2.5" />
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-950 cursor-pointer dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
