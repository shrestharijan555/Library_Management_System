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
  Layers,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import {
  searchMembersForCirculationAction,
  searchBooksForCirculationAction,
  issueLoanAction,
  type CirculationMemberSearchResult,
  type CirculationBookSearchResult,
  type CirculationBookCopyResult,
} from "@/app/actions/circulation";

export function IssueDeskTab() {
  // Step 1: Smart Member Search
  const [memberQuery, setMemberQuery] = useState("");
  const [memberResults, setMemberResults] = useState<CirculationMemberSearchResult[]>([]);
  const [memberSearched, setMemberSearched] = useState(false);
  const [memberActiveIdx, setMemberActiveIdx] = useState(-1);
  const [selectedMember, setSelectedMember] = useState<CirculationMemberSearchResult | null>(null);
  const [isSearchingMember, startSearchMember] = useTransition();

  // Step 2: Smart Book Search
  const [bookQuery, setBookQuery] = useState("");
  const [bookResults, setBookResults] = useState<CirculationBookSearchResult[]>([]);
  const [bookSearched, setBookSearched] = useState(false);
  const [bookActiveIdx, setBookActiveIdx] = useState(-1);
  const [selectedBook, setSelectedBook] = useState<CirculationBookSearchResult | null>(null);
  const [isSearchingBook, startSearchBook] = useTransition();

  // Step 3: Physical Copy Selection
  const [selectedCopy, setSelectedCopy] = useState<CirculationBookCopyResult | null>(null);

  // Step 4: Submission & Notices
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isSubmitting, startSubmitting] = useTransition();

  // Debounced predictive member search
  useEffect(() => {
    const trimmed = memberQuery.trim();
    if (!trimmed) return;

    const timer = setTimeout(() => {
      startSearchMember(async () => {
        const res = await searchMembersForCirculationAction(trimmed);
        if (res.results) {
          setMemberResults(res.results);
          setMemberActiveIdx(res.results.length > 0 ? 0 : -1);
          setMemberSearched(true);
        }
      });
    }, 200);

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
          setBookActiveIdx(res.results.length > 0 ? 0 : -1);
          setBookSearched(true);

          // Optional barcode / Copy ID shortcut: auto-select book & exact copy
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
              setBookQuery("");
              setBookResults([]);
              setBookSearched(false);
              break;
            }
          }
        }
      });
    }, 200);

    return () => clearTimeout(timer);
  }, [bookQuery]);

  const handleSelectMember = (member: CirculationMemberSearchResult) => {
    setSelectedMember(member);
    setMemberQuery("");
    setMemberResults([]);
    setMemberSearched(false);
    setMemberActiveIdx(-1);
    setActionError(null);
    setActionSuccess(null);
  };

  const handleClearMember = () => {
    setSelectedMember(null);
    setMemberQuery("");
    setMemberResults([]);
    setMemberSearched(false);
    setMemberActiveIdx(-1);
    setActionError(null);
  };

  const handleSelectBook = (book: CirculationBookSearchResult) => {
    setSelectedBook(book);
    setSelectedCopy(null);
    setBookQuery("");
    setBookResults([]);
    setBookSearched(false);
    setBookActiveIdx(-1);
    setActionError(null);
    setActionSuccess(null);
  };

  const handleClearBook = () => {
    setSelectedBook(null);
    setSelectedCopy(null);
    setBookQuery("");
    setBookResults([]);
    setBookSearched(false);
    setBookActiveIdx(-1);
    setActionError(null);
  };

  const handleMemberKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setMemberQuery("");
      setMemberResults([]);
      setMemberSearched(false);
      setMemberActiveIdx(-1);
      return;
    }
    if (memberResults.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setMemberActiveIdx((prev) => (prev + 1) % memberResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setMemberActiveIdx((prev) => (prev <= 0 ? memberResults.length - 1 : prev - 1));
    } else if (e.key === "Enter" && memberActiveIdx >= 0) {
      e.preventDefault();
      const chosen = memberResults[memberActiveIdx];
      if (chosen) handleSelectMember(chosen);
    }
  };

  const handleBookKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setBookQuery("");
      setBookResults([]);
      setBookSearched(false);
      setBookActiveIdx(-1);
      return;
    }
    if (bookResults.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setBookActiveIdx((prev) => (prev + 1) % bookResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setBookActiveIdx((prev) => (prev <= 0 ? bookResults.length - 1 : prev - 1));
    } else if (e.key === "Enter" && bookActiveIdx >= 0) {
      e.preventDefault();
      const chosen = bookResults[bookActiveIdx];
      if (chosen) handleSelectBook(chosen);
    }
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
        // Clear book/copy for next checkout while keeping member active
        setBookQuery("");
        setBookResults([]);
        setBookSearched(false);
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
    <div className="space-y-4">
      {/* Top Banner Alerts */}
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* STEP 1: Find Member */}
        <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center text-[11px] font-bold">
                  1
                </span>
                Find Member
              </CardTitle>
              {selectedMember && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearMember}
                  className="h-7 px-2 text-xs text-zinc-500"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Clear
                </Button>
              )}
            </div>
            <CardDescription className="text-xs">
              Search by name, member code, email, or phone. Use arrow keys and Enter to select.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {!selectedMember && (
              <div className="relative">
                <UserCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <Input
                  aria-label="Search member by name, code, email, or phone"
                  placeholder="Type name, member code, email, or phone..."
                  value={memberQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMemberQuery(val);
                    if (!val.trim()) {
                      setMemberResults([]);
                      setMemberSearched(false);
                      setMemberActiveIdx(-1);
                    }
                  }}
                  onKeyDown={handleMemberKeyDown}
                  className="pl-9 pr-9 text-sm"
                  autoFocus
                />
                {isSearchingMember ? (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-zinc-400" />
                ) : memberQuery ? (
                  <button
                    type="button"
                    aria-label="Clear member search"
                    onClick={() => {
                      setMemberQuery("");
                      setMemberResults([]);
                      setMemberSearched(false);
                      setMemberActiveIdx(-1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            )}

            {/* Predictive Member Autocomplete Results */}
            {!selectedMember && memberQuery.trim() && (memberSearched || memberResults.length > 0) && (
              <div
                role="listbox"
                aria-label="Member search results"
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 max-h-72 overflow-y-auto bg-white dark:bg-zinc-950"
              >
                {memberResults.length === 0 && !isSearchingMember ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    No members found matching &ldquo;{memberQuery}&rdquo;. Try full name, member code, email, or phone.
                  </div>
                ) : (
                  memberResults.map((m, idx) => (
                    <button
                      key={m.id}
                      type="button"
                      role="option"
                      aria-selected={idx === memberActiveIdx}
                      onMouseEnter={() => setMemberActiveIdx(idx)}
                      onClick={() => handleSelectMember(m)}
                      className={`w-full text-left p-3 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                        idx === memberActiveIdx
                          ? "bg-zinc-100 dark:bg-zinc-900"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-sm text-zinc-900 dark:text-zinc-100 truncate">
                            {m.fullName}
                          </span>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                            {m.memberCode}
                          </span>
                          <Badge variant="outline" className="text-[10px] capitalize py-0">
                            {m.role}
                          </Badge>
                          <Badge
                            variant={m.status === "active" ? "secondary" : "destructive"}
                            className="text-[10px] capitalize py-0"
                          >
                            {m.status}
                          </Badge>
                        </div>
                        <div className="text-xs text-zinc-500 truncate">
                          {m.email}
                          {m.phone ? ` · ${m.phone}` : ""}
                          {m.gradeClass ? ` · ${m.gradeClass}` : m.department ? ` · ${m.department}` : ""}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Badge
                          variant={m.eligible ? "success" : "destructive"}
                          className="text-[10px]"
                        >
                          {m.eligible ? "Eligible" : "Ineligible"}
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
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                        {selectedMember.fullName}
                      </h4>
                      <Badge
                        variant={selectedMember.status === "active" ? "success" : "destructive"}
                        className="text-[10px] capitalize"
                      >
                        {selectedMember.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      <span className="font-mono font-medium text-zinc-700 dark:text-zinc-300">
                        {selectedMember.memberCode}
                      </span>{" "}
                      &bull; {selectedMember.email}
                      {selectedMember.phone ? ` · ${selectedMember.phone}` : ""}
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
                      {formatCurrency(selectedMember.unpaidFinesCents)}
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

        {/* STEP 2: Find Book */}
        <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center text-[11px] font-bold">
                  2
                </span>
                Find Book
              </CardTitle>
              {selectedBook && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearBook}
                  className="h-7 px-2 text-xs text-zinc-500"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Change Book
                </Button>
              )}
            </div>
            <CardDescription className="text-xs">
              Search by title, author, ISBN, Book ID, Copy ID, or scan barcode (optional).
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {!selectedBook && (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <Input
                  aria-label="Search book by title, author, ISBN, ID, or barcode"
                  placeholder="Title, author, ISBN, Book/Copy ID, or barcode..."
                  value={bookQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBookQuery(val);
                    if (!val.trim()) {
                      setBookResults([]);
                      setBookSearched(false);
                      setBookActiveIdx(-1);
                    }
                  }}
                  onKeyDown={handleBookKeyDown}
                  className="pl-9 pr-9 text-sm"
                />
                {isSearchingBook ? (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-zinc-400" />
                ) : bookQuery ? (
                  <button
                    type="button"
                    aria-label="Clear book search"
                    onClick={() => {
                      setBookQuery("");
                      setBookResults([]);
                      setBookSearched(false);
                      setBookActiveIdx(-1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            )}

            {/* Matching Book Titles (select title first, then choose physical copy in Step 3) */}
            {!selectedBook && bookQuery.trim() && (bookSearched || bookResults.length > 0) && (
              <div
                role="listbox"
                aria-label="Book search results"
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 max-h-72 overflow-y-auto bg-white dark:bg-zinc-950"
              >
                {bookResults.length === 0 && !isSearchingBook ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    No books or physical copies found matching &ldquo;{bookQuery}&rdquo;.
                  </div>
                ) : (
                  bookResults.map((book, idx) => (
                    <button
                      key={book.id}
                      type="button"
                      role="option"
                      aria-selected={idx === bookActiveIdx}
                      onMouseEnter={() => setBookActiveIdx(idx)}
                      onClick={() => handleSelectBook(book)}
                      className={`w-full text-left p-3 transition-colors flex items-start gap-3 cursor-pointer ${
                        idx === bookActiveIdx
                          ? "bg-zinc-100 dark:bg-zinc-900"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                      }`}
                    >
                      {book.coverImageUrl ? (
                        <img
                          src={book.coverImageUrl}
                          alt={book.title}
                          className="w-9 h-12 object-cover rounded border border-zinc-200 dark:border-zinc-700 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-12 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4 text-zinc-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-xs text-zinc-900 dark:text-zinc-100 line-clamp-1">
                            {book.title}
                          </span>
                          <Badge
                            variant={book.availableCopies > 0 ? "success" : "secondary"}
                            className="text-[10px] shrink-0"
                          >
                            {book.availableCopies > 0 ? `${book.availableCopies} avail` : "None avail"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {book.authors.join(", ") || "Unknown Author"}
                          {book.isbn ? ` · ISBN ${book.isbn}` : ""}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                          <span>Total: <strong className="text-zinc-800 dark:text-zinc-200">{book.totalCopies}</strong></span>
                          <span>Available: <strong className="text-emerald-700 dark:text-emerald-400">{book.availableCopies}</strong></span>
                          <span>Borrowed: <strong className="text-zinc-800 dark:text-zinc-200">{book.borrowedCopies}</strong></span>
                          <span>Reserved: <strong className="text-zinc-800 dark:text-zinc-200">{book.reservedCopies}</strong></span>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}

            {/* Selected Book Summary */}
            {selectedBook && (
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex gap-3">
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
                <div className="min-w-0 flex-1 space-y-1">
                  <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 line-clamp-1">
                    {selectedBook.title}
                  </h4>
                  <p className="text-xs text-zinc-500 truncate">
                    {selectedBook.authors.join(", ") || "Unknown Author"}
                    {selectedBook.isbn ? ` · ISBN ${selectedBook.isbn}` : ""}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <span>Total: <strong>{selectedBook.totalCopies}</strong></span>
                    <span>Available: <strong className="text-emerald-700 dark:text-emerald-400">{selectedBook.availableCopies}</strong></span>
                    <span>Borrowed: <strong>{selectedBook.borrowedCopies}</strong></span>
                    <span>Reserved: <strong>{selectedBook.reservedCopies}</strong></span>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* STEP 3: Select Available Physical Copy */}
      <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center text-[11px] font-bold">
                3
              </span>
              Select Available Physical Copy
            </CardTitle>
            {selectedCopy && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedCopy(null)}
                className="h-7 px-2 text-xs text-zinc-500"
              >
                <X className="w-3.5 h-3.5 mr-1" />
                Change Copy
              </Button>
            )}
          </div>
          <CardDescription className="text-xs">
            Every loan allocates a real physical copy. Unavailable, borrowed, reserved, damaged, or lost copies cannot be issued.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {!selectedBook ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 p-4 text-xs text-zinc-500">
              <Layers className="w-4 h-4 shrink-0 text-zinc-400" />
              <span>Select a book in Step 2 to view and allocate one of its physical copies.</span>
            </div>
          ) : selectedBook.copies.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 p-4 text-xs text-zinc-500">
              No physical copies are registered for &ldquo;{selectedBook.title}&rdquo;. Add physical copies in Inventory first.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {selectedBook.copies.map((copy) => {
                const available = copy.status === "available";
                const isSelected = selectedCopy?.id === copy.id;
                return (
                  <div
                    key={copy.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                      isSelected
                        ? "border-zinc-900 bg-zinc-100/90 dark:border-zinc-100 dark:bg-zinc-800/80 ring-1 ring-zinc-900 dark:ring-zinc-100"
                        : available
                        ? "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                        : "border-zinc-100 dark:border-zinc-800/60 bg-zinc-50/70 dark:bg-zinc-900/30 opacity-75"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                          ID: {copy.id.slice(0, 8)}
                        </span>
                        {copy.barcode ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                            <Barcode className="w-3 h-3" />
                            {copy.barcode}
                          </span>
                        ) : (
                          <span className="text-[11px] text-zinc-400 italic">No barcode</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" />
                          {copy.shelfLocation}
                        </span>
                        {copy.activeLoan && (
                          <span className="truncate">
                            · Held by {copy.activeLoan.borrowerName} ({copy.activeLoan.memberCode})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Badge
                        variant={available ? "success" : "secondary"}
                        className="text-[10px] capitalize"
                      >
                        {copy.status}
                      </Badge>
                      {available ? (
                        <Button
                          type="button"
                          size="sm"
                          variant={isSelected ? "secondary" : "default"}
                          onClick={() => {
                            setSelectedCopy(copy);
                            setActionError(null);
                          }}
                          className="h-7 px-2.5 text-xs"
                        >
                          {isSelected ? "Selected" : "Select"}
                        </Button>
                      ) : (
                        <span className="text-[10px] text-zinc-400 font-medium">Unavailable</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedCopy && !isCopyAvailable && (
            <div className="mt-3 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                This copy is currently &ldquo;{selectedCopy.status}&rdquo; and cannot be issued.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* STEP 4: Confirm Checkout */}
      <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xs bg-zinc-50/40 dark:bg-zinc-900/30">
        <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center text-[11px] font-bold">
                4
              </span>
              Confirm Checkout
            </h3>
            {selectedMember && selectedBook && selectedCopy ? (
              <div className="text-xs text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-7">
                <span>
                  Member: <strong className="text-zinc-900 dark:text-zinc-100">{selectedMember.fullName}</strong> ({selectedMember.memberCode})
                </span>
                <span>&bull;</span>
                <span>
                  Copy: <strong className="text-zinc-900 dark:text-zinc-100">{selectedBook.title}</strong>{" "}
                  (<span className="font-mono">{selectedCopy.barcode || selectedCopy.id.slice(0, 8)}</span>)
                </span>
                <span>&bull;</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  Due: <strong className="text-zinc-900 dark:text-zinc-100">{calculateDueDate()}</strong>
                </span>
              </div>
            ) : (
              <p className="text-xs text-zinc-500 pl-7">
                Complete Steps 1–3 to allocate a physical copy and issue immediately.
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
                Confirm Checkout
                <ArrowRight className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
