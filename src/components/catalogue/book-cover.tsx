// src/components/catalogue/book-cover.tsx
/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState } from "react";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";

interface BookCoverProps {
  src: string | null | undefined;
  title: string;
  priority?: boolean;
  className?: string;
  fallbackSize?: "sm" | "md" | "lg";
}

export function BookCover({
  src,
  title,
  priority = false,
  className,
  fallbackSize = "md",
}: BookCoverProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={title}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        onError={() => setFailed(true)}
        className={cn("h-full w-full object-cover", className)}
      />
    );
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center">
      <div
        className={cn(
          "flex items-center justify-center rounded-xl bg-zinc-800/90 text-zinc-200 shadow-inner",
          fallbackSize === "sm" ? "size-8" : fallbackSize === "lg" ? "size-12" : "size-10"
        )}
      >
        <BookOpen
          className={
            fallbackSize === "sm" ? "size-4" : fallbackSize === "lg" ? "size-6" : "size-5"
          }
        />
      </div>
      <span
        className={cn(
          "line-clamp-2 font-semibold leading-snug text-zinc-200",
          fallbackSize === "sm" ? "text-[11px]" : "text-xs"
        )}
      >
        {title}
      </span>
    </div>
  );
}
