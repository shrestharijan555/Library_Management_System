"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  LayoutDashboard,
  Library,
  ArrowRightLeft,
  Users,
  BookMarked,
  Receipt,
  FileText,
  Settings,
  ShieldAlert,
  LogOut,
  Trophy,
  ChevronRight,
} from "lucide-react";
import { MAIN_NAV_ITEMS, siteConfig } from "@/config/site";
import type { UserRole } from "@/config/roles";
import type { User } from "@/types";
import { UserAvatar } from "@/components/ui/user-avatar";
import { logoutAction } from "@/app/actions/auth";

interface AppSidebarProps {
  user: User;
  onNavigate?: () => void;
}

const NAV_ICON_MAP: Record<string, React.ElementType> = {
  "/dashboard": LayoutDashboard,
  "/catalogue": Library,
  "/circulation": ArrowRightLeft,
  "/members": Users,
  "/my-loans": BookMarked,
  "/leaderboard": Trophy,
  "/fines": Receipt,
  "/reports": FileText,
  "/audit-logs": ShieldAlert,
  "/settings": Settings,
};

export function AppSidebar({ user, onNavigate }: AppSidebarProps) {
  const pathname = usePathname();
  const role = user.role as UserRole;
  const isProfileActive = pathname === "/profile";

  // Filter navigation items by user role
  const allowedNavItems = MAIN_NAV_ITEMS.filter((item) => {
    if (!item.roles || item.roles.length === 0) return true;
    return item.roles.includes(role);
  });

  return (
    <aside className="flex h-full w-64 flex-col border-r border-zinc-200 bg-white text-zinc-900 transition-colors duration-150 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-zinc-200 px-5 dark:border-zinc-800">
        <Link
          href="/dashboard"
          className="flex items-center gap-3 font-semibold text-zinc-900 transition-opacity hover:opacity-85 dark:text-zinc-50"
          onClick={onNavigate}
        >
          <div className="flex size-9 items-center justify-center rounded-lg bg-zinc-900 text-zinc-50 shadow-xs dark:bg-zinc-100 dark:text-zinc-900">
            <BookOpen className="size-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold leading-tight tracking-tight text-zinc-900 dark:text-zinc-50">
              {siteConfig.shortName}
            </span>
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Library Management
            </span>
          </div>
        </Link>
      </div>

      {/* Main Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          Navigation
        </div>
        <nav className="space-y-1">
          {allowedNavItems.map((item) => {
            const Icon = NAV_ICON_MAP[item.href] || LayoutDashboard;
            const isActive =
              pathname === item.href ||
              (item.href !== "/dashboard" && pathname.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={`group flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? "bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={`size-4 shrink-0 transition-colors ${
                      isActive
                        ? "text-white dark:text-zinc-900"
                        : "text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-300"
                    }`}
                  />
                  <span>{item.title}</span>
                </div>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Persistent Bottom-Left Profile Navigation & Dedicated Sign Out Control */}
      <div className="shrink-0 border-t border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center gap-1.5">
          <Link
            href="/profile"
            prefetch={false}
            onClick={onNavigate}
            aria-current={isProfileActive ? "page" : undefined}
            aria-label="Open your profile customization page"
            data-testid="sidebar-profile-link"
            className={`group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border p-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-zinc-300 ${
              isProfileActive
                ? "border-zinc-900 bg-zinc-900 text-white shadow-xs dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-200 bg-zinc-50 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-100 active:bg-zinc-200/70 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/80"
            }`}
          >
            <UserAvatar
              userId={user.id}
              fullName={user.fullName}
              avatarUrl={user.avatarUrl}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p
                className={`truncate text-xs font-semibold ${
                  isProfileActive
                    ? "text-white dark:text-zinc-900"
                    : "text-zinc-900 dark:text-zinc-100"
                }`}
              >
                {user.fullName}
              </p>
              <p
                className={`truncate text-[11px] capitalize ${
                  isProfileActive
                    ? "text-zinc-300 dark:text-zinc-600"
                    : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                {user.role} · {user.memberCode}
              </p>
            </div>
            <ChevronRight
              aria-hidden="true"
              className={`size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                isProfileActive
                  ? "text-zinc-300 dark:text-zinc-600"
                  : "text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-200"
              }`}
            />
          </Link>

          <form action={logoutAction} className="shrink-0">
            <button
              type="submit"
              title="Sign Out"
              aria-label="Sign out of EduLibrary"
              data-testid="sidebar-logout-button"
              className="flex size-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 cursor-pointer dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:ring-zinc-300"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
