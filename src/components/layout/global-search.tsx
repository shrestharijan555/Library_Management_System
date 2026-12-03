"use client";

import React, { useState, useEffect, useRef, useMemo, useTransition, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Search, BookOpen, Users, Compass, Loader2, X, CornerDownLeft } from "lucide-react";
import { MAIN_NAV_ITEMS } from "@/config/site";
import type { UserRole } from "@/config/roles";
import {
  globalSearchAction,
  type GlobalSearchBookItem,
  type GlobalSearchMemberItem,
} from "@/app/actions/search";
import { Badge } from "@/components/ui/badge";

interface GlobalSearchProps {
  userRole: UserRole;
}

interface SearchPaletteItem {
  key: string;
  category: "Pages" | "Books" | "Members";
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
}

export function GlobalSearch({ userRole }: GlobalSearchProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [books, setBooks] = useState<GlobalSearchBookItem[]>([]);
  const [members, setMembers] = useState<GlobalSearchMemberItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  // Permitted navigation pages for the current role
  const permittedPages = useMemo(() => {
    return MAIN_NAV_ITEMS.filter(
      (item) => !item.roles || item.roles.includes(userRole)
    );
  }, [userRole]);

  const closePalette = useCallback(() => {
    setIsOpen(false);
    setQuery("");
    setBooks([]);
    setMembers([]);
    setActiveIndex(0);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut (skips input/textarea/contenteditable when closed)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        const target = e.target as HTMLElement | null;
        const isEditable =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable);

        if (isEditable && !isOpen) {
          return;
        }

        e.preventDefault();
        if (isOpen) {
          closePalette();
        } else {
          setIsOpen(true);
        }
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        closePalette();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closePalette]);

  // Auto-focus search input when opened
  useEffect(() => {
    if (!isOpen) return;
    const id = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(id);
  }, [isOpen]);

  // Debounced server search for books & permitted members
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) return;

    const timer = setTimeout(() => {
      startTransition(async () => {
        const res = await globalSearchAction(trimmed);
        setBooks(res.books);
        setMembers(res.members);
        setActiveIndex(0);
      });
    }, 180);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  // Build organized flat list for keyboard arrow navigation
  const allItems: SearchPaletteItem[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedPages = permittedPages
      .filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.href.toLowerCase().includes(q)
      )
      .slice(0, q ? 4 : 6)
      .map((p) => ({
        key: `page-${p.href}`,
        category: "Pages" as const,
        title: p.title,
        subtitle: p.href,
        href: p.href,
      }));

    const bookItems: SearchPaletteItem[] = books.map((b) => ({
      key: `book-${b.id}`,
      category: "Books" as const,
      title: b.title,
      subtitle: `${b.authors.join(", ") || "Unknown Author"}${b.isbn ? ` · ISBN ${b.isbn}` : ""}`,
      badge: `${b.availableCopies}/${b.totalCopies} avail`,
      href: b.href,
    }));

    const memberItems: SearchPaletteItem[] = members.map((m) => ({
      key: `member-${m.id}`,
      category: "Members" as const,
      title: m.fullName,
      subtitle: `${m.memberCode} · ${m.role}`,
      badge: m.status,
      href: m.href,
    }));

    return [...matchedPages, ...bookItems, ...memberItems];
  }, [permittedPages, books, members, query]);

  const navigateTo = (href: string) => {
    closePalette();
    router.push(href);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (allItems.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % allItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + allItems.length) % allItems.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = allItems[activeIndex];
      if (target) navigateTo(target.href);
    }
  };

  const categories: Array<"Pages" | "Books" | "Members"> = ["Pages", "Books", "Members"];

  return (
    <>
      {/* Header Search Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open global search"
        className="flex h-8 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <Search className="size-3.5 shrink-0" />
        <span className="hidden sm:inline">Search...</span>
        <kbd className="hidden md:inline-flex items-center rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
          ⌘K
        </kbd>
      </button>

      {/* Command Palette Modal */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Global Search"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-zinc-950/50 backdrop-blur-xs"
            onClick={closePalette}
            aria-hidden="true"
          />

          {/* Search Panel */}
          <div className="relative w-full max-w-xl rounded-xl border border-zinc-200 bg-white shadow-2xl overflow-hidden dark:border-zinc-800 dark:bg-zinc-950">
            {/* Search Input Bar */}
            <div className="flex items-center border-b border-zinc-200 px-3.5 dark:border-zinc-800">
              <Search className="size-4 text-zinc-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuery(val);
                  if (!val.trim()) {
                    setBooks([]);
                    setMembers([]);
                    setActiveIndex(0);
                  }
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Search books, members, or pages..."
                className="h-11 w-full bg-transparent px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100"
              />
              {isPending && <Loader2 className="size-4 animate-spin text-zinc-400 mr-2 shrink-0" />}
              <button
                type="button"
                onClick={closePalette}
                aria-label="Close global search"
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Organized Results */}
            <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3">
              {allItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  No results found for &ldquo;{query}&rdquo;.
                </div>
              ) : (
                categories.map((cat) => {
                  const group = allItems.filter((item) => item.category === cat);
                  if (group.length === 0) return null;

                  return (
                    <div key={cat} className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        {cat}
                      </div>
                      {group.map((item) => {
                        const globalIdx = allItems.findIndex((x) => x.key === item.key);
                        const isActive = globalIdx === activeIndex;
                        const Icon =
                          cat === "Books"
                            ? BookOpen
                            : cat === "Members"
                            ? Users
                            : Compass;

                        return (
                          <button
                            key={item.key}
                            type="button"
                            onMouseEnter={() => setActiveIndex(globalIdx)}
                            onClick={() => navigateTo(item.href)}
                            className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50"
                                : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-900/60"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon className="size-4 text-zinc-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-sm font-medium truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-zinc-500 truncate">
                                  {item.subtitle}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {item.badge && (
                                <Badge variant="secondary" className="text-[10px] capitalize">
                                  {item.badge}
                                </Badge>
                              )}
                              {isActive && (
                                <CornerDownLeft className="size-3.5 text-zinc-400" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Hints */}
            <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-3.5 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center gap-3">
                <span>↑↓ Navigate</span>
                <span>↵ Open</span>
                <span>Esc Close</span>
              </div>
              <span>RBAC Filtered</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
