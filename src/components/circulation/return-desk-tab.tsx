// src/components/circulation/return-desk-tab.tsx
/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  Search,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  BookOpen,
  ArrowRight,
  Barcode,
  X,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  searchBooksForCirculationAction,
  returnLoanAction,
  type CirculationBookSearchResult,
  type CirculationBookCopyResult,
} from "@/app/actions/circulation";

interface SelectedReturnItem {
  book: CirculationBookSearchResult;
  copy: CirculationBookCopyResult;
}

export function ReturnDeskTab() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CirculationBookSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [selected, setSelected] = useState<SelectedReturnItem | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [isSearching, startSearch] = useTransition();
  const [isSubmitting, startSubmitting] = useTransition();

  // Debounced search for active/overdue loans by Loan ID, Copy ID, barcode, book title, or author
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;

    const timer = setTimeout(() => {
      startSearch(async () => {
        const res = await searchBooksForCirculationAction(trimmed);
        if (res.results) {
          setResults(res.results);
          setHasSearched(true);
          const lower = trimmed.toLowerCase();
          for (const book of res.results) {
            const exactBorrowed = book.copies.find(
              (c) =>
                c.activeLoan &&
                (c.activeLoan.loanId.toLowerCase() === lower ||
                  c.id.toLowerCase() === lower ||
                  (c.barcode && c.barcode.toLowerCase() === lower))
            );
            if (exactBorrowed) {
              setSelected({ book, copy: exactBorrowed });
              break;
            }
          }
        }
      });
    }, 200);

    return () => clearTimeout(timer);
  }, [query]);

  const handleProcessReturn = () => {
    if (!selected?.copy.activeLoan?.loanId) return;

    setActionError(null);
    setActionSuccess(null);

    startSubmitting(async () => {
      const formData = new FormData();
      formData.set("loanId", selected.copy.activeLoan!.loanId);

      const res = await returnLoanAction(null, formData);
      if (res.error) {
        setActionError(res.error);
      } else {
        setActionSuccess(res.message || "Book returned successfully!");
        setQuery("");
        setResults([]);
        setHasSearched(false);
        setSelected(null);
      }
    });
  };

  const getOverdueStatus = () => {
    if (!selected?.copy.activeLoan) return null;
    const now = new Date();
    const due = new Date(selected.copy.activeLoan.dueDate);
    const diffMs = now.getTime() - due.getTime();
    const daysOverdue = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    return {
      isOverdue: daysOverdue > 0,
      days: Math.max(0, daysOverdue),
    };
  };

  const overdueInfo = getOverdueStatus();
  const booksWithActiveLoans = results
    .map((book) => ({
      book,
      borrowedCopies: book.copies.filter((c) => c.activeLoan !== null),
    }))
    .filter((entry) => entry.borrowedCopies.length > 0);

  return (
    <div className="space-y-5">
      {actionSuccess && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-900 dark:text-emerald-300 flex items-center gap-3 animate-in fade-in"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="text-sm font-medium">{actionSuccess}</div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-900 dark:text-rose-300 flex items-center gap-3 animate-in fade-in"
        >
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          <div className="text-sm font-medium">{actionError}</div>
        </div>
      )}

      <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
            Check-In / Return Desk
          </CardTitle>
          <CardDescription className="text-xs">
            Search by Loan ID, Copy ID, barcode, book title, or author to verify the active loan and process a return.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="relative max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
            <Input
              aria-label="Search active loan by Loan ID, Copy ID, barcode, title, or author"
              placeholder="Loan ID, Copy ID, barcode, book title, or author..."
              value={query}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                if (!val.trim()) {
                  setResults([]);
                  setHasSearched(false);
                }
                setSelected(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  setResults([]);
                  setHasSearched(false);
                  setSelected(null);
                }
              }}
              className="pl-9 pr-9 text-sm"
              autoFocus
            />
            {isSearching ? (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-zinc-400" />
            ) : query ? (
              <button
                type="button"
                aria-label="Clear return search"
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  setHasSearched(false);
                  setSelected(null);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          {/* Search Results showing checked-out copies or clear empty state */}
          {!selected && query.trim() && hasSearched && !isSearching && (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 max-w-2xl max-h-72 overflow-y-auto bg-white dark:bg-zinc-950">
              {results.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-500">
                  No matching loans or books found for &ldquo;{query}&rdquo;.
                </div>
              ) : booksWithActiveLoans.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-500">
                  Found {results.length} matching {results.length === 1 ? "title" : "titles"}, but none currently have an active or overdue loan to return.
                </div>
              ) : (
                booksWithActiveLoans.map(({ book, borrowedCopies }) => (
                  <div key={book.id} className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {book.title}
                      </div>
                      <span className="text-[11px] text-zinc-500">
                        {borrowedCopies.length} active {borrowedCopies.length === 1 ? "loan" : "loans"}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {borrowedCopies.map((copy) => (
                        <div
                          key={copy.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-zinc-100 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                              <span>Loan: {copy.activeLoan?.loanId.slice(0, 8)}</span>
                              <span>· Copy: {copy.id.slice(0, 8)}</span>
                              {copy.barcode && (
                                <span className="inline-flex items-center gap-1 text-zinc-500">
                                  <Barcode className="w-3 h-3" />
                                  {copy.barcode}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-500 mt-0.5">
                              Borrower: <strong>{copy.activeLoan?.borrowerName}</strong> ({copy.activeLoan?.memberCode})
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setSelected({ book, copy })}
                            className="h-7 text-xs shrink-0"
                          >
                            Select Return
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Selected Active Loan Return Preview */}
          {selected && selected.copy.activeLoan && (
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex gap-3.5">
                  {selected.book.coverImageUrl ? (
                    <img
                      src={selected.book.coverImageUrl}
                      alt={selected.book.title}
                      loading="lazy"
                      decoding="async"
                      className="w-14 h-20 object-cover rounded-md shadow-xs border border-zinc-200 dark:border-zinc-700 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-20 bg-zinc-200 dark:bg-zinc-800 rounded-md flex items-center justify-center shrink-0">
                      <BookOpen className="w-5 h-5 text-zinc-400" />
                    </div>
                  )}
                  <div className="space-y-1">
                    <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                      {selected.book.title}
                    </h4>
                    <p className="text-xs text-zinc-500">
                      Loan ID: <span className="font-mono">{selected.copy.activeLoan.loanId.slice(0, 8)}</span>
                      {" · "}Copy ID: <span className="font-mono">{selected.copy.id.slice(0, 8)}</span>
                      {selected.copy.barcode ? ` · Barcode: ${selected.copy.barcode}` : ""}
                    </p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      Borrower: <strong>{selected.copy.activeLoan.borrowerName}</strong> (
                      <span className="font-mono">{selected.copy.activeLoan.memberCode}</span>)
                    </p>
                    <div className="flex items-center gap-2 pt-0.5 text-xs">
                      <span className="text-zinc-500">
                        Due: {new Date(selected.copy.activeLoan.dueDate).toLocaleDateString()}
                      </span>
                      {overdueInfo?.isOverdue ? (
                        <Badge variant="destructive" className="text-[10px]">
                          Overdue by {overdueInfo.days}d
                        </Badge>
                      ) : (
                        <Badge variant="success" className="text-[10px]">
                          On Time
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end md:self-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelected(null)}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleProcessReturn}
                    disabled={isSubmitting}
                    className="gap-1.5"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        Confirm Check-In
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
