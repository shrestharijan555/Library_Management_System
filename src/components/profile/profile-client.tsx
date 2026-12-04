"use client";

import React, { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User as UserIcon,
  Mail,
  CreditCard,
  Shield,
  Lock,
  Settings,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Camera,
  Trash2,
  Pencil,
  ExternalLink,
  BookOpen,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/ui/user-avatar";
import { ImageCropModal } from "@/components/ui/image-crop-modal";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  AVATAR_MAX_RAW_INPUT_BYTES,
  type OptimizedAvatarOutput,
} from "@/lib/profile/client-image";
import { AVATAR_ALLOWED_MIMES, type AllowedAvatarMime } from "@/lib/profile/avatar";
import {
  updateOwnProfileAction,
  updateOwnBioAction,
  changeOwnPasswordAction,
  uploadAvatarAction,
  removeAvatarAction,
  type ProfileActionResult,
} from "@/app/actions/profile";
import { HonourSummaryCard } from "@/components/rewards/honour-summary-card";
import type { UserHonourSummary } from "@/lib/rewards/honour";
import { BIO_MAX_LENGTH } from "@/lib/profile/bio-validation";
import type { LibraryPolicy } from "@/config/site";

interface ProfileClientProps {
  user: {
    id: string;
    fullName: string;
    email: string;
    memberCode: string;
    role: string;
    status: string;
    phone: string;
    department: string;
    gradeClass: string;
    avatarUrl: string | null;
    bio?: string;
    createdAt: string;
  };
  policy: LibraryPolicy;
  honourSummary: UserHonourSummary;
}

export function ProfileClient({ user, policy, honourSummary }: ProfileClientProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [profileState, profileAction, isProfilePending] = useActionState<
    ProfileActionResult | null,
    FormData
  >(updateOwnProfileAction, null);

  const [passwordState, passwordAction, isPasswordPending] = useActionState<
    ProfileActionResult | null,
    FormData
  >(changeOwnPasswordAction, null);

  // Avatar state (Instagram-style drag & zoom crop modal -> optimized WebP/JPEG upload)
  const [currentAvatarUrl, setCurrentAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [avatarNotice, setAvatarNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isUploadingAvatar, startUploadAvatar] = useTransition();
  const [isRemovingAvatar, startRemoveAvatar] = useTransition();

  // Editable Reader Bio state
  const [savedBio, setSavedBio] = useState<string>(user.bio ?? "");
  const [bioDraft, setBioDraft] = useState<string>(user.bio ?? "");
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioNotice, setBioNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isSavingBio, startSaveBio] = useTransition();

  const handleSaveBio = (nextBioValue: string) => {
    setBioNotice(null);
    startSaveBio(async () => {
      const fd = new FormData();
      fd.set("bio", nextBioValue);
      const res = await updateOwnBioAction(null, fd);
      if (res.error) {
        setBioNotice({ type: "error", text: res.error });
      } else {
        const clean = res.bio ?? "";
        setSavedBio(clean);
        setBioDraft(clean);
        setIsEditingBio(false);
        setBioNotice({
          type: "success",
          text: res.message || (clean ? "Bio saved successfully." : "Bio removed."),
        });
        router.refresh();
      }
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAvatarNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type && !AVATAR_ALLOWED_MIMES.includes(file.type as AllowedAvatarMime)) {
      setAvatarNotice({
        type: "error",
        text: "Only JPEG, PNG, and WebP images are supported.",
      });
      e.target.value = "";
      return;
    }

    if (file.size > AVATAR_MAX_RAW_INPUT_BYTES) {
      setAvatarNotice({
        type: "error",
        text: "Selected image exceeds 20 MB maximum raw input size.",
      });
      e.target.value = "";
      return;
    }

    setCropFile(file);
  };

  const handleCancelCrop = () => {
    setCropFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleConfirmCrop = (optimized: OptimizedAvatarOutput) => {
    setAvatarNotice(null);
    startUploadAvatar(async () => {
      const fd = new FormData();
      fd.set("avatar", optimized.file);
      const res = await uploadAvatarAction(null, fd);
      if (res.error) {
        setAvatarNotice({ type: "error", text: res.error });
      } else {
        setCurrentAvatarUrl(res.avatarUrl ?? null);
        setCropFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        setAvatarNotice({
          type: "success",
          text: `Profile picture updated (${(optimized.originalBytes / 1024).toFixed(0)} KB → ${(optimized.optimizedBytes / 1024).toFixed(1)} KB).`,
        });
        router.refresh();
      }
    });
  };

  const handleRemoveAvatar = () => {
    setAvatarNotice(null);
    startRemoveAvatar(async () => {
      const res = await removeAvatarAction();
      if (res.error) {
        setAvatarNotice({ type: "error", text: res.error });
      } else {
        setCurrentAvatarUrl(null);
        handleCancelCrop();
        setAvatarNotice({
          type: "success",
          text: res.message || "Profile picture removed.",
        });
        router.refresh();
      }
    });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Profile Header Card + Avatar Management */}
      <Card className="border-zinc-200 dark:border-zinc-800">
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingAvatar || isRemovingAvatar}
                title="Click to change profile picture"
                aria-label="Change profile picture"
                className="group relative rounded-2xl focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 cursor-pointer"
              >
                <UserAvatar
                  userId={user.id}
                  fullName={user.fullName}
                  avatarUrl={currentAvatarUrl}
                  size="xl"
                />
                <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="size-5 text-white" />
                </span>
              </button>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
                    {user.fullName}
                  </h1>
                  <Badge variant="default" className="capitalize text-[11px]">
                    <Shield className="size-3 mr-1" />
                    {user.role}
                  </Badge>
                  <Badge variant="outline" className="capitalize text-[11px]">
                    {user.status}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    <Mail className="size-3.5" />
                    {user.email}
                  </span>
                  <span className="flex items-center gap-1.5 font-mono">
                    <CreditCard className="size-3.5" />
                    {user.memberCode}
                  </span>
                  <span>Joined {formatDate(user.createdAt)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link href={`/profile/${user.id}`}>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                  <ExternalLink className="size-3.5" />
                  Public Profile
                </Button>
              </Link>
              <Link href="/settings">
                <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                  <Settings className="size-3.5" />
                  Preferences
                </Button>
              </Link>
            </div>
          </div>

          {/* Profile Picture Controls */}
          <div className="flex flex-col gap-2.5 border-t border-zinc-100 pt-3.5 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-zinc-800 dark:text-zinc-200">Profile Picture:</span>{" "}
                Any JPEG, PNG, or WebP photo — automatically resized &amp; compressed before saving. Stored privately.
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  id="avatar-file-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUploadingAvatar || isRemovingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 gap-1.5 text-xs"
                >
                  {isUploadingAvatar ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Camera className="size-3.5" />
                  )}
                  {currentAvatarUrl ? "Replace Picture" : "Upload Picture"}
                </Button>

                {currentAvatarUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingAvatar || isRemovingAvatar}
                    onClick={handleRemoveAvatar}
                    className="h-8 gap-1.5 text-xs text-zinc-600 hover:text-rose-600 dark:text-zinc-400"
                  >
                    {isRemovingAvatar ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" />
                    )}
                    Remove
                  </Button>
                )}
              </div>
            </div>

            <ImageCropModal
              file={cropFile}
              title="Crop Profile Picture"
              variant="circle"
              isSaving={isUploadingAvatar}
              onCancel={handleCancelCrop}
              onConfirm={handleConfirmCrop}
            />

            {avatarNotice && (
              <div
                role={avatarNotice.type === "error" ? "alert" : "status"}
                className={`flex items-center gap-2 rounded-lg border p-2.5 text-xs ${
                  avatarNotice.type === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                    : "border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                }`}
              >
                {avatarNotice.type === "error" ? (
                  <AlertCircle className="size-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="size-4 shrink-0" />
                )}
                <span>{avatarNotice.text}</span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        {/* Edit Permitted Profile Details */}
        <Card className="border-zinc-200 dark:border-zinc-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <UserIcon className="size-4 text-zinc-500" />
              Personal Information
            </CardTitle>
            <CardDescription className="text-xs">
              Update your display name, contact number, or department/class.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={profileAction} className="space-y-3">
              {profileState?.message && (
                <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-100 p-2.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                  <CheckCircle2 className="size-4 shrink-0" />
                  {profileState.message}
                </div>
              )}
              {profileState?.error && (
                <div className="flex items-center gap-2 rounded-lg border border-zinc-900 bg-zinc-900 p-2.5 text-xs text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900">
                  <AlertCircle className="size-4 shrink-0" />
                  {profileState.error}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="fullName">
                  Full Name
                </label>
                <Input id="fullName" name="fullName" defaultValue={user.fullName} required />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="phone">
                  Phone Number
                </label>
                <Input id="phone" name="phone" defaultValue={user.phone} placeholder="Optional contact number" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="department">
                    Department
                  </label>
                  <Input id="department" name="department" defaultValue={user.department} placeholder="e.g. Science" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="gradeClass">
                    Grade / Class
                  </label>
                  <Input id="gradeClass" name="gradeClass" defaultValue={user.gradeClass} placeholder="e.g. Grade 12" />
                </div>
              </div>

              <Button type="submit" size="sm" disabled={isProfilePending} className="w-full">
                {isProfilePending && <Loader2 className="size-3.5 mr-1.5 animate-spin" />}
                Save Profile Changes
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Change Password + Borrowing Policy */}
        <div className="space-y-5">
          <Card className="border-zinc-200 dark:border-zinc-800">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Lock className="size-4 text-zinc-500" />
                Security & Password
              </CardTitle>
              <CardDescription className="text-xs">
                Update your account password (minimum 8 characters).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form action={passwordAction} className="space-y-3">
                {passwordState?.message && (
                  <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-100 p-2.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                    <CheckCircle2 className="size-4 shrink-0" />
                    {passwordState.message}
                  </div>
                )}
                {passwordState?.error && (
                  <div className="flex items-center gap-2 rounded-lg border border-zinc-900 bg-zinc-900 p-2.5 text-xs text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900">
                    <AlertCircle className="size-4 shrink-0" />
                    {passwordState.error}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="newPassword">
                    New Password
                  </label>
                  <Input id="newPassword" name="newPassword" type="password" minLength={8} required />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="confirmPassword">
                    Confirm New Password
                  </label>
                  <Input id="confirmPassword" name="confirmPassword" type="password" minLength={8} required />
                </div>

                <Button type="submit" variant="outline" size="sm" disabled={isPasswordPending} className="w-full">
                  {isPasswordPending && <Loader2 className="size-3.5 mr-1.5 animate-spin" />}
                  Update Password
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-zinc-200 dark:border-zinc-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Borrowing Tier Limits</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <span className="text-zinc-500 block">Max Active Loans</span>
                <span className="font-semibold">{policy.maxActiveLoans} books</span>
              </div>
              <div>
                <span className="text-zinc-500 block">Loan Duration</span>
                <span className="font-semibold">{policy.loanDurationDays} days</span>
              </div>
              <div>
                <span className="text-zinc-500 block">Max Renewals</span>
                <span className="font-semibold">{policy.maxRenewals}</span>
              </div>
              <div>
                <span className="text-zinc-500 block">Overdue Fine</span>
                <span className="font-semibold">{formatCurrency(policy.finePerDayCents)}/day</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Editable Public Reader Bio */}
      <Card className="border-zinc-200 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <BookOpen className="size-4 text-zinc-600 dark:text-zinc-400" />
                Reader Bio
              </CardTitle>
              <CardDescription className="text-xs">
                Visible on your public reader profile alongside your Honour Score.
              </CardDescription>
            </div>
            {!isEditingBio && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="edit-bio-button"
                onClick={() => {
                  setBioDraft(savedBio);
                  setBioNotice(null);
                  setIsEditingBio(true);
                }}
                className="h-8 gap-1.5 text-xs"
              >
                <Pencil className="size-3.5" />
                {savedBio ? "Edit Bio" : "Add Bio"}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {bioNotice && (
            <div
              role={bioNotice.type === "error" ? "alert" : "status"}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                bioNotice.type === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  : "border-zinc-200 bg-zinc-100 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              }`}
            >
              {bioNotice.type === "error" ? (
                <AlertCircle className="size-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="size-3.5 shrink-0" />
              )}
              <span>{bioNotice.text}</span>
            </div>
          )}

          {isEditingBio ? (
            <div className="space-y-2.5">
              <textarea
                id="reader-bio-input"
                name="bio"
                rows={3}
                maxLength={BIO_MAX_LENGTH}
                value={bioDraft}
                onChange={(e) => setBioDraft(e.target.value)}
                disabled={isSavingBio}
                placeholder="Tell other readers a little about yourself, your interests, and the books you enjoy."
                className="w-full rounded-lg border border-zinc-300 bg-white p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  data-testid="bio-char-count"
                  className={`text-xs tabular-nums ${
                    bioDraft.length > BIO_MAX_LENGTH
                      ? "font-semibold text-rose-600 dark:text-rose-400"
                      : "text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  {bioDraft.length} / {BIO_MAX_LENGTH} characters
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {savedBio && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSavingBio}
                      onClick={() => handleSaveBio("")}
                      className="h-8 gap-1 text-xs text-zinc-500 hover:text-rose-600 dark:text-zinc-400"
                    >
                      <Trash2 className="size-3.5" />
                      Remove Bio
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSavingBio}
                    onClick={() => {
                      setBioDraft(savedBio);
                      setBioNotice(null);
                      setIsEditingBio(false);
                    }}
                    className="h-8 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSavingBio || bioDraft.length > BIO_MAX_LENGTH}
                    onClick={() => handleSaveBio(bioDraft)}
                    className="h-8 text-xs"
                  >
                    {isSavingBio && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                    Save Bio
                  </Button>
                </div>
              </div>
            </div>
          ) : savedBio ? (
            <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              {savedBio}
            </p>
          ) : (
            <p className="text-xs italic text-zinc-400 dark:text-zinc-500">
              Tell other readers a little about yourself, your interests, and the books you enjoy.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Honour Points & Auditable Reward History */}
      <HonourSummaryCard summary={honourSummary} showHistory />
    </div>
  );
}
