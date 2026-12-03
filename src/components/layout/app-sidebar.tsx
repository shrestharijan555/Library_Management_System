"use client";

import React, { useState, useRef, useEffect } from "react";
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
  UserCheck,
  ChevronUp,
  LogOut,
  Mail,
  CreditCard,
  Shield,
  User as UserIcon,
} from "lucide-react";
import { MAIN_NAV_ITEMS, siteConfig } from "@/config/site";
import type { UserRole } from "@/config/roles";
import type { User } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  "/fines": Receipt,
  "/reports": FileText,
  "/audit-logs": ShieldAlert,
  "/settings": Settings,
};

export function AppSidebar({ user, onNavigate }: AppSidebarProps) {
  const pathname = usePathname();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  const role = user.role as UserRole;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const getInitials = (name: string) =>
    name
      .split(" ")
      .map((p) => p[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase();

  // Filter navigation items by user role
  const allowedNavItems = MAIN_NAV_ITEMS.filter((item) => {
    if (!item.roles || item.roles.length === 0) return true;
    return item.roles.includes(role);
  });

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

      {/* Interactive Bottom-Left Account Area */}
      <div className="relative border-t border-zinc-200 p-3 dark:border-zinc-800" ref={accountRef}>
        {accountOpen && (
          <div
            role="menu"
            aria-label="Account Menu"
            className="absolute bottom-full left-3 right-3 mb-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-xl z-50 animate-in fade-in-50 slide-in-from-bottom-2 duration-100 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center gap-2.5 pb-2.5 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
                {getInitials(user.fullName)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {user.fullName}
                </p>
                <div className="mt-1 flex items-center gap-1.5">
                  <Badge
                    variant={getRoleBadgeVariant(user.role)}
                    className="px-1.5 py-0 text-[10px] font-semibold capitalize"
                  >
                    <Shield className="mr-1 size-2.5 inline" />
                    {user.role}
                  </Badge>
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-semibold capitalize">
                    {user.status}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="space-y-1.5 py-2.5 text-[11px] text-zinc-600 border-b border-zinc-100 dark:border-zinc-800 dark:text-zinc-400">
              <div className="flex items-center gap-2 truncate">
                <Mail className="size-3 shrink-0 text-zinc-400" />
                <span className="truncate">{user.email}</span>
              </div>
              <div className="flex items-center gap-2">
                <CreditCard className="size-3 shrink-0 text-zinc-400" />
                <span className="font-mono">ID: {user.memberCode}</span>
              </div>
              {(user.department || user.gradeClass) && (
                <div className="flex items-center gap-2 truncate">
                  <UserIcon className="size-3 shrink-0 text-zinc-400" />
                  <span className="truncate">{user.department || user.gradeClass}</span>
                </div>
              )}
            </div>

            <div className="pt-2 space-y-1">
              <Link
                href="/profile"
                onClick={() => {
                  setAccountOpen(false);
                  onNavigate?.();
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <UserCheck className="size-3.5 text-zinc-500" />
                <span>View & Edit Profile</span>
              </Link>
              <Link
                href="/settings"
                onClick={() => {
                  setAccountOpen(false);
                  onNavigate?.();
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Settings className="size-3.5 text-zinc-500" />
                <span>Account Settings</span>
              </Link>
              <form action={logoutAction}>
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="mt-1 w-full h-8 justify-center text-xs text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:border-zinc-700 cursor-pointer"
                >
                  <LogOut className="size-3.5 mr-1.5" />
                  Sign Out
                </Button>
              </form>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setAccountOpen((prev) => !prev)}
          aria-expanded={accountOpen}
          aria-haspopup="true"
          aria-label="Open account profile and settings menu"
          className="w-full flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/80 p-2.5 text-left transition-colors hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-950 cursor-pointer dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:bg-zinc-900"
        >
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
            {getInitials(user.fullName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {user.fullName}
            </p>
            <p className="truncate text-[11px] text-zinc-500 capitalize dark:text-zinc-400">
              {user.role} · {user.memberCode}
            </p>
          </div>
          <ChevronUp
            className={`size-4 shrink-0 text-zinc-400 transition-transform duration-150 ${
              accountOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>
    </aside>
  );
}
