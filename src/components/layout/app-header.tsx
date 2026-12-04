"use client";

import React from "react";
import Link from "next/link";
import { Menu, BookOpen } from "lucide-react";
import { UserMenu } from "./user-menu";
import { NotificationBell } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";
import { GlobalSearch } from "./global-search";
import type { User } from "@/types";
import { siteConfig } from "@/config/site";

interface AppHeaderProps {
  user: User;
  onOpenMobileNav: () => void;
  title?: string;
  subtitle?: string;
}

export function AppHeader({
  user,
  onOpenMobileNav,
  title = "Dashboard",
  subtitle = "Library Operations Overview",
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-zinc-200 bg-white/95 px-4 backdrop-blur-sm transition-colors duration-150 sm:px-6 dark:border-zinc-800 dark:bg-zinc-950/95">
      {/* Left Area: Mobile Trigger & Context Title */}
      <div className="flex items-center gap-3">
        {/* Mobile Navigation Menu Button */}
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open mobile navigation menu"
          className="flex size-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-950 cursor-pointer lg:hidden dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
        >
          <Menu className="size-5" />
        </button>

        {/* Page Context Branding / Title */}
        <div className="flex flex-col">
          <h1 className="text-base font-bold tracking-tight text-zinc-900 sm:text-lg dark:text-zinc-50">
            {title}
          </h1>
          {subtitle && (
            <p className="hidden text-xs text-zinc-500 md:block dark:text-zinc-400">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Right Area: Global Search, System Name, Theme Toggle, Notifications & User Menu */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        <GlobalSearch userRole={user.role} />

        <Link
          href="/dashboard"
          title="Go to your dashboard"
          className="hidden items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-950 cursor-pointer xl:flex dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
        >
          <BookOpen className="size-3.5 text-zinc-500 dark:text-zinc-400" />
          <span>{siteConfig.name}</span>
        </Link>

        {/* Theme Toggle (Light / Dark Mode) */}
        <ThemeToggle />

        {/* In-App Notifications Bell Popover & Real-Time Toast Stack */}
        <NotificationBell key={user.id} userId={user.id} />

        {/* User Account Popover */}
        <UserMenu user={user} />
      </div>
    </header>
  );
}
