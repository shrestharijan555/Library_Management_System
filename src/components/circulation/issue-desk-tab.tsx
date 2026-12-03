// src/components/circulation/issue-desk-tab.tsx
/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  Search,
  UserCheck,
  BookOpen,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  ShieldAlert,
  X,
  MapPin,
  Barcode,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  searchMembersForCirculationAction,
  searchBooksForCirculationAction,
  issueLoanAction,
  type CirculationMemberSearchResult,
  type CirculationBookSearchResult,
  type CirculationBookCopyResult,
} from "@/app/actions/circulation";

export function IssueDeskTab() {
  // Step 1: Student Search
  const [memberQuery, setMemberQuery] = useState("");
  const [memberResults, setMemberResults] = useState<CirculationMemberSearchResult[]>([]);
  const [selectedMember, setSelectedMember] = useState<CirculationMemberSearchResult | null>(null);
  const [isSearchingMember, startSearchMember] = useTransition();

  // Step 2: Book & Physical Copy Search
  const [bookQuery, setBookQuery] = useState("");
  const [bookResults, setBookResults] = useState<CirculationBookSearchResult[]>([]);
  const [selectedBook, setSelectedBook] = useState<CirculationBookSearchResult | null>(null);
  const [selectedCopy, setSelectedCopy] = useState<CirculationBookCopyResult | null>(null);
  const [isSearchingBook, startSearchBook] = useTransition();

  // Step 3: Submission & Notices
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isSubmitting, startSubmitting] = useTransition();

  // Debounced predictive student search
  useEffect(() => {
    const trimmed = memberQuery.trim();
    if (!trimmed) return;

    const timer = setTimeout(() => {
      startSearchMember(async () => {
        const res = await searchMembersForCirculationAction(trimmed);
        if (res.results) {
          setMemberResults(res.results);
        }
      });
    }, 220);

    return () => clearTimeout(timer);
  }, [memberQuery]);

  // Debounced predictive book & copy search
  useEffect(() => {
    const trimmed = bookQuery.trim();
    if (!trimmed) return;

    const timer = setTimeout(() => {
      startSearchBook(async () => {
        const res = await searchBooksForCirculationAction(trimmed);
        if (res.results) {
          setBookResults(res.results);
          // Auto-select if exact barcode or Copy ID match is found on a single copy
          const lower = trimmed.toLowerCase();
          for (const book of res.results) {
            const exactCopy = book.copies.find(
              (c) =>
                c.id.toLowerCase() === lower ||
                (c.barcode && c.barcode.toLowerCase() === lower)
            );
            if (exactCopy) {
              setSelectedBook(book);
              setSelectedCopy(exactCopy);
              break;
            }
          }
        }
      });
    }, 220);

    return () => clearTimeout(timer);
  }, [bookQuery]);

  const handleSelectMember = (member: CirculationMemberSearchResult) => {
    setSelectedMember(member);
    setMemberQuery("");
    setMemberResults([]);
    setActionError(null);
    setActionSuccess(null);
  };

  const handleSelectCopy = (
    book: CirculationBookSearchResult,
    copy: CirculationBookCopyResult
  ) => {
    setSelectedBook(book);
    setSelectedCopy(copy);
    setActionError(null);
    setActionSuccess(null);
  };

  const handleIssueLoan = () => {
    if (!selectedCopy?.id || !selectedMember?.memberCode) return;

    setActionError(null);
    setActionSuccess(null);

    startSubmitting(async () => {
      const formData = new FormData();
      formData.set("copyId", selectedCopy.id);
      formData.set("memberCode", selectedMember.memberCode);

      const res = await issueLoanAction(null, formData);
      if (res.error) {
        setActionError(res.error);
      } else {
        setActionSuccess(res.message || "Book checked out successfully!");
        // Clear book/copy for next checkout while keeping student active
        setBookQuery("");
        setBookResults([]);
        setSelectedBook(null);
        setSelectedCopy(null);

        // Refresh selected member's quota/status
        const refreshed = await searchMembersForCirculationAction(selectedMember.memberCode);
        const updated = refreshed.results?.find((m) => m.id === selectedMember.id);
        if (updated) {
          setSelectedMember(updated);
        }
      }
    });
  };

  const calculateDueDate = () => {
    if (!selectedMember) return null;
    const date = new Date();
    date.setDate(date.getDate() + selectedMember.loanDurationDays);
    return date.toLocaleDateString(undefined, {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const isCopyAvailable = selectedCopy?.status === "available";
  const isEligibleToIssue =
    Boolean(selectedMember?.eligible) && Boolean(selectedCopy) && isCopyAvailable;

  return (
    <div className="space-y-5">
      {/* Top Banner Alerts */}
      {actionSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-900 dark:text-emerald-300 flex items-center gap-3 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="text-sm font-medium">{actionSuccess}</div>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-900 dark:text-rose-300 flex items-center gap-3 animate-in fade-in">
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          <div className="text-sm font-medium">{actionError}</div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Step 1: Smart Member Search */}
        <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center text-[11px] font-bold">
                  1
                </span>
                Find Student / Member
              </CardTitle>
              {selectedMember && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedMember(null)}
                  className="h-7 px-2 text-xs text-zinc-500"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Change
                </Button>
              )}
            </div>
            <CardDescription className="text-xs">
              Search by name, member ID, email, or phone number (no card scan required).
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {!selectedMember && (
              <div className="relative">
                <UserCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <Input
                  placeholder="Type name, member code, email, or phone..."
                  value={memberQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMemberQuery(val);
                    if (!val.trim()) setMemberResults([]);
                  }}
                  className="pl-9 pr-8 text-sm"
                  autoFocus
                />
                {isSearchingMember && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-zinc-400" />
                )}
              </div>
            )}

            {/* Predictive Member Results */}
            {!selectedMember && memberQuery.trim() && (
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 max-h-72 overflow-y-auto bg-white dark:bg-zinc-950">
                {memberResults.length === 0 && !isSearchingMember ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    No matching members found for &ldquo;{memberQuery}&rdquo;.
                  </div>
                ) : (
                  memberResults.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectMember(m)}
                      className="w-full text-left p-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-zinc-900 dark:text-zinc-100 truncate">
                            {m.fullName}
                          </span>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                            {m.memberCode}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500 truncate mt-0.5">
                          {m.email}
                          {m.gradeClass ? ` · ${m.gradeClass}` : m.department ? ` · ${m.department}` : ""}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Badge
                          variant={m.eligible ? "success" : "destructive"}
                          className="text-[10px]"
                        >
                          {m.eligible ? "Eligible" : "Restricted"}
                        </Badge>
                        <span className="text-[11px] text-zinc-500">
                          {m.activeLoanCount}/{m.maxActiveLoans} loans
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}

            {/* Selected Member Summary Card */}
            {selectedMember && (
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                        {selectedMember.fullName}
                      </h4>
                      <Badge variant={selectedMember.status === "active" ? "success" : "destructive"} className="text-[10px] capitalize">
                        {selectedMember.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      <span className="font-mono font-medium text-zinc-700 dark:text-zinc-300">
                        {selectedMember.memberCode}
                      </span>{" "}
                      &bull; {selectedMember.email}
                      {selectedMember.gradeClass ? ` · ${selectedMember.gradeClass}` : ""}
                    </p>
                  </div>
                  <Badge variant="outline" className="capitalize text-[10px]">
                    {selectedMember.role}
                  </Badge>
                </div>

                {!selectedMember.eligible && selectedMember.restrictionReason && (
                  <div className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5 p-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{selectedMember.restrictionReason}. Checkout disabled.</span>
                  </div>
                )}

                {selectedMember.overdueLoanCount > 0 && (
                  <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5 p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Member has {selectedMember.overdueLoanCount} overdue{" "}
                      {selectedMember.overdueLoanCount === 1 ? "loan" : "loans"}.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs">
                  <div>
                    <span className="text-zinc-500 block text-[11px]">Active Loans</span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {selectedMember.activeLoanCount} / {selectedMember.maxActiveLoans}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[11px]">Unpaid Fines</span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      रु {(selectedMember.unpaidFinesCents / 100).toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[11px]">Loan Policy</span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {selectedMember.loanDurationDays} days
                    </span>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Step 2: Smart Book & Physical Copy Search */}
        <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center text-[11px] font-bold">
                  2
                </span>
                Select Book & Physical Copy
              </CardTitle>
              {selectedCopy && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedCopy(null);
                    setSelectedBook(null);
                  }}
                  className="h-7 px-2 text-xs text-zinc-500"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Change
                </Button>
              )}
            </div>
            <CardDescription className="text-xs">
              Search by title, author, ISBN, Book/Copy ID, or scan barcode (barcode optional).
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {!selectedCopy && (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <Input
                  placeholder="Title, author, ISBN, Copy ID, or barcode..."
                  value={bookQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBookQuery(val);
                    if (!val.trim()) setBookResults([]);
                  }}
                  className="pl-9 pr-8 text-sm"
                />
                {isSearchingBook && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-zinc-400" />
                )}
              </div>
            )}

            {/* Matching Books + Individual Copies */}
            {!selectedCopy && bookQuery.trim() && (
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 max-h-80 overflow-y-auto bg-white dark:bg-zinc-950">
                {bookResults.length === 0 && !isSearchingBook ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    No matching books or physical copies found for &ldquo;{bookQuery}&rdquo;.
                  </div>
                ) : (
                  bookResults.map((book) => (
                    <div key={book.id} className="p-3 space-y-2">
                      <div className="flex items-start gap-2.5">
                        {book.coverImageUrl ? (
                          <img
                            src={book.coverImageUrl}
                            alt={book.title}
                            className="w-8 h-11 object-cover rounded border border-zinc-200 dark:border-zinc-700 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-11 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center shrink-0">
                            <BookOpen className="w-4 h-4 text-zinc-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h5 className="font-semibold text-xs text-zinc-900 dark:text-zinc-100 line-clamp-1">
                              {book.title}
                            </h5>
                            <Badge variant={book.availableCopies > 0 ? "success" : "secondary"} className="text-[10px] shrink-0">
                              {book.availableCopies}/{book.totalCopies} avail
                            </Badge>
                          </div>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {book.authors.join(", ") || "Unknown Author"}
                            {book.isbn ? ` · ISBN ${book.isbn}` : ""}
                          </p>
                        </div>
                      </div>

                      {/* Physical Copies List */}
                      {book.copies.length === 0 ? (
                        <p className="text-[11px] text-zinc-400 italic pl-10">
                          No physical copies registered.
                        </p>
                      ) : (
                        <div className="space-y-1 pl-10">
                          {book.copies.map((copy) => {
                            const available = copy.status === "available";
                            return (
                              <div
                                key={copy.id}
                                className="flex items-center justify-between gap-2 rounded-md border border-zinc-100 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="min-w-0 flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-zinc-700 dark:text-zinc-300 font-medium">
                                    ID: {copy.id.slice(0, 8)}
                                  </span>
                                  {copy.barcode ? (
                                    <span className="inline-flex items-center gap-1 font-mono text-zinc-500">
                                      <Barcode className="w-3 h-3" />
                                      {copy.barcode}
                                    </span>
                                  ) : (
                                    <span className="text-zinc-400 italic">No barcode</span>
                                  )}
                                  <span className="inline-flex items-center gap-0.5 text-zinc-500">
                                    <MapPin className="w-3 h-3" />
                                    {copy.shelfLocation}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <Badge
                                    variant={available ? "success" : "secondary"}
                                    className="text-[10px] capitalize"
                                  >
                                    {copy.status}
                                  </Badge>
                                  {available && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="default"
                                      onClick={() => handleSelectCopy(book, copy)}
                                      className="h-6 px-2 text-[11px]"
                                    >
                                      Select
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Selected Copy Summary Card */}
            {selectedBook && selectedCopy && (
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <div className="flex gap-3">
                  {selectedBook.coverImageUrl ? (
                    <img
                      src={selectedBook.coverImageUrl}
                      alt={selectedBook.title}
                      className="w-12 h-16 object-cover rounded border border-zinc-200 dark:border-zinc-700 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-16 bg-zinc-200 dark:bg-zinc-800 rounded flex items-center justify-center shrink-0">
                      <BookOpen className="w-5 h-5 text-zinc-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 line-clamp-1">
                        {selectedBook.title}
                      </h4>
                      <Badge variant={isCopyAvailable ? "success" : "destructive"} className="text-[10px] capitalize shrink-0">
                        {selectedCopy.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-zinc-500 truncate">
                      {selectedBook.authors.join(", ") || "Unknown Author"}
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <span>
                        Copy ID: <strong className="font-mono">{selectedCopy.id.slice(0, 8)}</strong>
                      </span>
                      <span>
                        Barcode:{" "}
                        <strong className="font-mono">
                          {selectedCopy.barcode || "None (ID-tracked)"}
                        </strong>
                      </span>
                      <span>
                        Shelf: <strong>{selectedCopy.shelfLocation}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {!isCopyAvailable && (
                  <div className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5 p-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      This copy is currently &ldquo;{selectedCopy.status}&rdquo; and cannot be issued.
                    </span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Step 3: Direct Walk-In Checkout Confirmation */}
      <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs bg-zinc-50/40 dark:bg-zinc-900/30">
        <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
              Direct Walk-In Checkout Summary
            </h3>
            {selectedMember && selectedBook && selectedCopy ? (
              <div className="text-xs text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Borrower: <strong className="text-zinc-900 dark:text-zinc-100">{selectedMember.fullName}</strong>
                </span>
                <span>&bull;</span>
                <span>
                  Book: <strong className="text-zinc-900 dark:text-zinc-100">{selectedBook.title}</strong>
                </span>
                <span>&bull;</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  Due: <strong className="text-zinc-900 dark:text-zinc-100">{calculateDueDate()}</strong>
                </span>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Select a student and an available physical copy above to issue immediately (no reservation needed).
              </p>
            )}
          </div>

          <Button
            size="default"
            onClick={handleIssueLoan}
            disabled={!isEligibleToIssue || isSubmitting}
            className="w-full sm:w-auto font-medium"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Issuing Book...
              </>
            ) : (
              <>
                Confirm Handover & Issue
                <ArrowRight className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
