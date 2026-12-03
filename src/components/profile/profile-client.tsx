"use client";

import React, { useActionState } from "react";
import Link from "next/link";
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
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  updateOwnProfileAction,
  changeOwnPasswordAction,
  type ProfileActionResult,
} from "@/app/actions/profile";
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
    createdAt: string;
  };
  policy: LibraryPolicy;
}

export function ProfileClient({ user, policy }: ProfileClientProps) {
  const [profileState, profileAction, isProfilePending] = useActionState<
    ProfileActionResult | null,
    FormData
  >(updateOwnProfileAction, null);

  const [passwordState, passwordAction, isPasswordPending] = useActionState<
    ProfileActionResult | null,
    FormData
  >(changeOwnPasswordAction, null);

  const initials = user.fullName
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Profile Header Card */}
      <Card className="border-zinc-200 dark:border-zinc-800">
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-lg font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
              {initials}
            </div>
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

          <Link href="/settings">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <Settings className="size-3.5" />
              Preferences
            </Button>
          </Link>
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
    </div>
  );
}
