"use client";

import React, { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  BookOpen,
  Plus,
  Loader2,
  AlertCircle,
  X,
  Layers,
  ArrowLeft,
  Camera,
  Trash2,
  ChevronDown,
  ChevronUp,
  ImageIcon,
} from "lucide-react";
import {
  createBookAction,
  updateBookAction,
  uploadBookCoverAction,
  cleanupUnsavedBookCoverAction,
  type CatalogueActionResult,
} from "@/app/actions/catalogue";
import type { Category, Author, Publisher, BookWithRelations } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BookCover } from "@/components/catalogue/book-cover";
import { ImageCropModal } from "@/components/ui/image-crop-modal";
import {
  AVATAR_MAX_RAW_INPUT_BYTES,
  type OptimizedAvatarOutput,
} from "@/lib/profile/client-image";
import { AVATAR_ALLOWED_MIMES, type AllowedAvatarMime } from "@/lib/profile/avatar";

interface BookFormProps {
  mode: "create" | "edit";
  initialData?: BookWithRelations;
  categories: Category[];
  authors: Author[];
  publishers: Publisher[];
}

export function BookForm({
  mode,
  initialData,
  categories,
  authors,
  publishers,
}: BookFormProps) {
  const actionHandler =
    mode === "create"
      ? createBookAction
      : updateBookAction.bind(null, initialData?.id || "");

  const [state, formAction, isPending] = useActionState<
    CatalogueActionResult | null,
    FormData
  >(actionHandler, null);

  const initialAuthorIds =
    initialData?.authors?.map((a) => a.id) ||
    (initialData?.id ? [] : authors.length > 0 ? [authors[0].id] : []);

  const [selectedAuthorIds, setSelectedAuthorIds] =
    useState<string[]>(initialAuthorIds);

  // Inline quick-create states
  const [showNewAuthorInput, setShowNewAuthorInput] = useState(false);
  const [newAuthorName, setNewAuthorName] = useState("");
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [showNewPublisherInput, setShowNewPublisherInput] = useState(false);
  const [newPublisherName, setNewPublisherName] = useState("");

  // Collapsible optional details (open by default in edit mode if populated)
  const hasAdditionalData = Boolean(
    initialData?.subtitle ||
      initialData?.description ||
      initialData?.edition ||
      initialData?.pages ||
      initialData?.callNumber
  );
  const [showAdditional, setShowAdditional] = useState(mode === "edit" && hasAdditionalData);

  // Book cover upload + Instagram-style 2:3 crop state
  const coverInputRef = useRef<HTMLInputElement>(null);
  // Tracks managed cover URLs uploaded during this unsaved form session so replacing
  // or clearing them before Save does not leave orphaned Storage objects.
  const sessionUploadedCoversRef = useRef<Set<string>>(new Set());
  const [coverImageUrl, setCoverImageUrl] = useState(initialData?.coverImageUrl || "");
  const [cropCoverFile, setCropCoverFile] = useState<File | null>(null);
  const [coverNotice, setCoverNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isUploadingCover, startUploadCover] = useTransition();

  const [initialCopiesCount, setInitialCopiesCount] = useState(1);

  const toggleAuthor = (id: string) => {
    setSelectedAuthorIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCoverFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCoverNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type && !AVATAR_ALLOWED_MIMES.includes(file.type as AllowedAvatarMime)) {
      setCoverNotice({
        type: "error",
        text: "Only JPEG, PNG, and WebP images are supported.",
      });
      e.target.value = "";
      return;
    }
    if (file.size > AVATAR_MAX_RAW_INPUT_BYTES) {
      setCoverNotice({
        type: "error",
        text: "Selected cover image exceeds 20 MB maximum input size.",
      });
      e.target.value = "";
      return;
    }
    setCropCoverFile(file);
  };

  const releaseSessionUploadIfUnsaved = (url: string) => {
    if (url && sessionUploadedCoversRef.current.has(url)) {
      sessionUploadedCoversRef.current.delete(url);
      void cleanupUnsavedBookCoverAction(url);
    }
  };

  const handleConfirmCoverCrop = (optimized: OptimizedAvatarOutput) => {
    setCoverNotice(null);
    startUploadCover(async () => {
      const fd = new FormData();
      fd.set("cover", optimized.file);
      const res = await uploadBookCoverAction(fd);
      if (res.error || !res.url) {
        setCoverNotice({ type: "error", text: res.error || "Cover upload failed." });
      } else {
        releaseSessionUploadIfUnsaved(coverImageUrl);
        sessionUploadedCoversRef.current.add(res.url);
        setCoverImageUrl(res.url);
        setCropCoverFile(null);
        if (coverInputRef.current) coverInputRef.current.value = "";
        setCoverNotice({
          type: "success",
          text: `Cover optimized (${(optimized.originalBytes / 1024).toFixed(0)} KB → ${(optimized.optimizedBytes / 1024).toFixed(1)} KB) and ready.`,
        });
      }
    });
  };

  const selectClass =
    "h-9 w-full rounded-md border border-zinc-300 bg-white px-3 text-xs text-zinc-800 shadow-xs focus:border-zinc-950 focus:outline-none cursor-pointer dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:focus:border-zinc-400";

  const labelClass = "text-xs font-semibold text-zinc-900 dark:text-zinc-100";

  return (
    <form action={formAction} className="space-y-5">
      {/* Hidden coverImageUrl synced with upload/URL input */}
      <input type="hidden" name="coverImageUrl" value={coverImageUrl} />
      {selectedAuthorIds.map((id) => (
        <input key={id} type="hidden" name="authorIds" value={id} />
      ))}

      {/* Top Sticky-Friendly Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-3">
          <Link
            href={initialData ? `/catalogue/${initialData.id}` : "/catalogue"}
            aria-label="Back to catalogue"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-zinc-50"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-zinc-900 sm:text-xl dark:text-zinc-50">
              {mode === "create" ? "Add New Book" : "Edit Book"}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {mode === "create"
                ? "Enter essential book details, upload an optional cover, and register physical copies."
                : `Update metadata for "${initialData?.title}".`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link href={initialData ? `/catalogue/${initialData.id}` : "/catalogue"}>
            <Button type="button" variant="outline" size="sm" disabled={isPending || isUploadingCover}>
              Cancel
            </Button>
          </Link>
          <Button
            type="submit"
            size="sm"
            disabled={isPending || isUploadingCover}
            className="gap-1.5"
          >
            {isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : mode === "create" ? (
              <>
                <Plus className="size-3.5" />
                <span>Save Book</span>
              </>
            ) : (
              <span>Update Book</span>
            )}
          </Button>
        </div>
      </div>

      {/* Global Error Banner */}
      {state?.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <AlertCircle className="size-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{state.error}</span>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Left 2 Columns: Essential Details + Collapsible Additional Details */}
        <div className="space-y-5 lg:col-span-2">
          {/* Section 1: Essential Book Information */}
          <Card className="border-zinc-200 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <BookOpen className="size-4 text-zinc-600 dark:text-zinc-400" />
                Essential Book Information
              </CardTitle>
              <CardDescription className="text-xs">
                Required fields are marked with *. ISBN is optional.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Book Title */}
              <div className="space-y-1.5">
                <label htmlFor="title" className={labelClass}>
                  Book Title <span className="text-rose-500">*</span>
                </label>
                <Input
                  id="title"
                  name="title"
                  defaultValue={initialData?.title || ""}
                  placeholder="e.g. Muna Madan"
                  required
                  disabled={isPending}
                />
                {state?.fieldErrors?.title && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {state.fieldErrors.title[0]}
                  </p>
                )}
              </div>

              {/* Authors Selector + Quick Add */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={labelClass}>
                    Author(s) <span className="text-rose-500">*</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewAuthorInput((v) => !v)}
                    className="text-[11px] font-medium text-zinc-700 hover:underline dark:text-zinc-300 cursor-pointer"
                  >
                    {showNewAuthorInput ? "Cancel new author" : "+ Add new author"}
                  </button>
                </div>

                {showNewAuthorInput && (
                  <Input
                    name="newAuthorName"
                    value={newAuthorName}
                    onChange={(e) => setNewAuthorName(e.target.value)}
                    placeholder="Type new author full name..."
                    disabled={isPending}
                    className="text-xs"
                  />
                )}

                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50/70 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                  {authors.length === 0 ? (
                    <span className="text-xs text-zinc-500">
                      No authors yet. Use &ldquo;+ Add new author&rdquo; above.
                    </span>
                  ) : (
                    authors.map((a) => {
                      const active = selectedAuthorIds.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleAuthor(a.id)}
                          disabled={isPending}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                              : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          }`}
                        >
                          {a.name}
                        </button>
                      );
                    })
                  )}
                </div>
                {state?.fieldErrors?.authorIds && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {state.fieldErrors.authorIds[0]}
                  </p>
                )}
              </div>

              {/* Category & Publisher */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="categoryId" className={labelClass}>
                      Category
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewCategoryInput((v) => !v)}
                      className="text-[11px] font-medium text-zinc-600 hover:underline dark:text-zinc-400 cursor-pointer"
                    >
                      {showNewCategoryInput ? "Use existing" : "+ New"}
                    </button>
                  </div>
                  {showNewCategoryInput ? (
                    <Input
                      name="newCategoryName"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="e.g. Nepali Literature"
                      disabled={isPending}
                      className="text-xs"
                    />
                  ) : (
                    <select
                      id="categoryId"
                      name="categoryId"
                      defaultValue={initialData?.categoryId || ""}
                      disabled={isPending}
                      className={selectClass}
                    >
                      <option value="">Select category (optional)</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="publisherId" className={labelClass}>
                      Publisher
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewPublisherInput((v) => !v)}
                      className="text-[11px] font-medium text-zinc-600 hover:underline dark:text-zinc-400 cursor-pointer"
                    >
                      {showNewPublisherInput ? "Use existing" : "+ New"}
                    </button>
                  </div>
                  {showNewPublisherInput ? (
                    <Input
                      name="newPublisherName"
                      value={newPublisherName}
                      onChange={(e) => setNewPublisherName(e.target.value)}
                      placeholder="e.g. Sajha Prakashan"
                      disabled={isPending}
                      className="text-xs"
                    />
                  ) : (
                    <select
                      id="publisherId"
                      name="publisherId"
                      defaultValue={initialData?.publisherId || ""}
                      disabled={isPending}
                      className={selectClass}
                    >
                      <option value="">Select publisher (optional)</option>
                      {publishers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Publication Year & Optional ISBN */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="publishYear" className={labelClass}>
                    Publication Year
                  </label>
                  <Input
                    id="publishYear"
                    name="publishYear"
                    type="number"
                    min={1000}
                    max={new Date().getFullYear() + 1}
                    defaultValue={initialData?.publishYear || ""}
                    placeholder="e.g. 2024"
                    disabled={isPending}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="isbn" className={labelClass}>
                      ISBN
                    </label>
                    <span className="text-[10px] text-zinc-400">Optional</span>
                  </div>
                  <Input
                    id="isbn"
                    name="isbn"
                    defaultValue={initialData?.isbn || ""}
                    placeholder="978-0-00-000000-0"
                    disabled={isPending}
                    className="font-mono text-xs"
                  />
                  {state?.fieldErrors?.isbn && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {state.fieldErrors.isbn[0]}
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Collapsible Additional Information */}
          <Card className="border-zinc-200 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setShowAdditional((v) => !v)}
              aria-expanded={showAdditional}
              className="flex w-full items-center justify-between p-4 text-left hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 rounded-xl transition-colors cursor-pointer"
            >
              <div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Additional Information{" "}
                  <span className="text-xs font-normal text-zinc-500">(optional)</span>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Subtitle, description, language, edition, page count, and call number.
                </p>
              </div>
              {showAdditional ? (
                <ChevronUp className="size-4 text-zinc-500 shrink-0" />
              ) : (
                <ChevronDown className="size-4 text-zinc-500 shrink-0" />
              )}
            </button>

            <CardContent className={showAdditional ? "space-y-4 border-t border-zinc-100 pt-4 dark:border-zinc-800" : "hidden"}>
              <div className="space-y-1.5">
                <label htmlFor="subtitle" className={labelClass}>
                  Subtitle
                </label>
                <Input
                  id="subtitle"
                  name="subtitle"
                  defaultValue={initialData?.subtitle || ""}
                  placeholder="Optional subtitle"
                  disabled={isPending}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="description" className={labelClass}>
                  Description / Synopsis
                </label>
                <textarea
                  id="description"
                  name="description"
                  rows={3}
                  defaultValue={initialData?.description || ""}
                  placeholder="Brief overview of the book..."
                  disabled={isPending}
                  className="w-full rounded-md border border-zinc-300 bg-white p-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="language" className={labelClass}>
                    Language
                  </label>
                  <Input
                    id="language"
                    name="language"
                    defaultValue={initialData?.language || "English"}
                    placeholder="English, Nepali..."
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="edition" className={labelClass}>
                    Edition
                  </label>
                  <Input
                    id="edition"
                    name="edition"
                    defaultValue={initialData?.edition || ""}
                    placeholder="e.g. 3rd Edition"
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="pages" className={labelClass}>
                    Pages
                  </label>
                  <Input
                    id="pages"
                    name="pages"
                    type="number"
                    min={1}
                    defaultValue={initialData?.pages || ""}
                    placeholder="e.g. 320"
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="callNumber" className={labelClass}>
                    Shelf / Call Number
                  </label>
                  <Input
                    id="callNumber"
                    name="callNumber"
                    defaultValue={initialData?.callNumber || ""}
                    placeholder="e.g. QA76.6 .C66"
                    disabled={isPending}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right 1 Column: Book Cover Upload/Crop + Physical Copies */}
        <div className="space-y-5">
          {/* Book Cover Card */}
          <Card className="border-zinc-200 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <ImageIcon className="size-4 text-zinc-600 dark:text-zinc-400" />
                Book Cover
              </CardTitle>
              <CardDescription className="text-xs">
                Upload &amp; crop a cover image (auto-optimized 2:3) or paste a URL.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="flex flex-col items-center gap-3">
                <div className="relative h-52 w-36 overflow-hidden rounded-xl border border-zinc-200 bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 shadow-xs dark:border-zinc-700">
                  <BookCover
                    src={coverImageUrl || null}
                    title={initialData?.title || "Book Cover"}
                    fallbackSize="md"
                  />
                </div>

                <input
                  ref={coverInputRef}
                  id="book-cover-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleCoverFileSelect}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isPending || isUploadingCover}
                    onClick={() => coverInputRef.current?.click()}
                    className="h-8 gap-1.5 text-xs"
                  >
                    {isUploadingCover ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Camera className="size-3.5" />
                    )}
                    {coverImageUrl ? "Replace Cover" : "Upload Cover"}
                  </Button>

                  {coverImageUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending || isUploadingCover}
                      onClick={() => {
                        releaseSessionUploadIfUnsaved(coverImageUrl);
                        setCoverImageUrl("");
                        setCoverNotice(null);
                      }}
                      className="h-8 gap-1 text-xs text-zinc-500 hover:text-rose-600"
                    >
                      <Trash2 className="size-3.5" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>

              {coverNotice && (
                <p
                  role={coverNotice.type === "error" ? "alert" : "status"}
                  className={`rounded-lg border p-2 text-[11px] ${
                    coverNotice.type === "error"
                      ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                      : "border-zinc-200 bg-zinc-100 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  }`}
                >
                  {coverNotice.text}
                </p>
              )}

              <div className="space-y-1 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                <label htmlFor="coverUrlInput" className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Or paste external Cover URL
                </label>
                <div className="relative">
                  <Input
                    id="coverUrlInput"
                    type="url"
                    value={coverImageUrl}
                    onChange={(e) => setCoverImageUrl(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    disabled={isPending || isUploadingCover}
                    className="pr-8 text-xs"
                  />
                  {coverImageUrl && (
                    <button
                      type="button"
                      aria-label="Clear cover URL"
                      onClick={() => {
                        releaseSessionUploadIfUnsaved(coverImageUrl);
                        setCoverImageUrl("");
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Physical Copies Card (Create Mode) */}
          {mode === "create" && (
            <Card className="border-zinc-200 shadow-xs bg-zinc-50/50 dark:border-zinc-800 dark:bg-zinc-900">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Layers className="size-4 text-zinc-600 dark:text-zinc-400" />
                  Physical Copies
                </CardTitle>
                <CardDescription className="text-xs">
                  Each physical copy receives a unique tracked Copy ID. Barcodes are optional and can be added later in inventory.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="initialCopies" className={labelClass}>
                    Copies to Register
                  </label>
                  <Input
                    id="initialCopies"
                    name="initialCopies"
                    type="number"
                    min={0}
                    max={100}
                    value={initialCopiesCount}
                    onChange={(e) =>
                      setInitialCopiesCount(Math.max(0, Math.min(100, parseInt(e.target.value || "0", 10))))
                    }
                    disabled={isPending}
                    className="bg-white dark:bg-zinc-950 font-mono"
                  />
                  {state?.fieldErrors?.initialCopies && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {state.fieldErrors.initialCopies[0]}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="shelfLocation" className={labelClass}>
                    Default Shelf Location
                  </label>
                  <Input
                    id="shelfLocation"
                    name="shelfLocation"
                    defaultValue="General Stacks - Shelf A1"
                    placeholder="e.g. Fiction Section A-3"
                    disabled={isPending}
                    className="bg-white dark:bg-zinc-950 text-xs"
                  />
                </div>

                <div className="rounded-lg border border-zinc-200 bg-white p-2.5 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 space-y-1">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[10px]">
                      Auto-Tracked Inventory
                    </Badge>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {initialCopiesCount} {initialCopiesCount === 1 ? "copy" : "copies"}
                    </span>
                  </div>
                  <p>
                    Each copy is assigned a unique Copy ID and marked available on the shelf. Physical barcodes are optional and can be added per copy from book inventory after saving.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Instagram-style 2:3 Book Cover Crop Modal */}
      <ImageCropModal
        file={cropCoverFile}
        title="Crop Book Cover"
        variant="cover"
        isSaving={isUploadingCover}
        onCancel={() => {
          setCropCoverFile(null);
          if (coverInputRef.current) coverInputRef.current.value = "";
        }}
        onConfirm={handleConfirmCoverCrop}
      />
    </form>
  );
}
