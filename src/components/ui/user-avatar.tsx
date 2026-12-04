// src/components/ui/user-avatar.tsx
/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";
import { getAvatarProxyUrl } from "@/lib/profile/avatar";

export interface UserAvatarProps {
  userId: string;
  fullName: string;
  avatarUrl?: string | null;
  previewSrc?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps["size"]>, string> = {
  sm: "size-8 rounded-md text-xs",
  md: "size-10 rounded-lg text-sm",
  lg: "size-14 rounded-xl text-lg",
  xl: "size-20 rounded-2xl text-xl",
};

function getInitials(name: string): string {
  return (
    name
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  );
}

export function UserAvatar({
  userId,
  fullName,
  avatarUrl,
  previewSrc,
  size = "md",
  className,
}: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const src = previewSrc || getAvatarProxyUrl(userId, avatarUrl);
  const showImage = Boolean(src) && !imgError;

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden bg-zinc-900 font-bold text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-900",
        SIZE_CLASSES[size],
        className
      )}
    >
      {showImage && src ? (
        <img
          src={src}
          alt={`${fullName} profile picture`}
          decoding="async"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getInitials(fullName)}</span>
      )}
    </div>
  );
}
