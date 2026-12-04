// src/components/auth/login-form-client.tsx
"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  AlertCircle,
  Loader2,
  CheckCircle2,
  MailWarning,
} from "lucide-react";
import { loginAction, type AuthActionResult } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function LoginFormClient() {
  const [state, formAction, isPending] = useActionState<
    AuthActionResult | null,
    FormData
  >(loginAction, null);

  const searchParams = useSearchParams();
  const resetSuccess = searchParams.get("reset") === "success";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  return (
    <Card className="border-zinc-200/80 dark:border-zinc-800 shadow-sm">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-xl">Sign In</CardTitle>
        <CardDescription>
          Enter your library account credentials below
        </CardDescription>
      </CardHeader>

      <form action={formAction}>
        <CardContent className="space-y-4">
          {/* Password Reset Success Banner */}
          {resetSuccess && !state?.error && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50/90 p-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <CheckCircle2 className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                Your password has been updated successfully. Please sign in with your new password.
              </span>
            </div>
          )}

          {/* Global Error Banner */}
          {state?.error && !state?.emailUnverified && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50/80 p-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="size-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{state.error}</span>
            </div>
          )}

          {/* Email Unverified Banner */}
          {state?.emailUnverified && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-900 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <div className="flex items-center gap-2 font-semibold">
                <MailWarning className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Email Verification Required</span>
              </div>
              <p className="text-xs leading-relaxed">{state.error}</p>
              <Link
                href="/verify-email"
                className="mt-1 inline-flex items-center justify-center rounded-md bg-amber-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-900 transition-colors"
              >
                Go to Email Verification
              </Link>
            </div>
          )}

          {/* Email Input */}
          <div className="space-y-2">
            <label
              htmlFor="email"
              className="text-sm font-medium leading-none text-zinc-900 dark:text-zinc-100"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 size-4 text-zinc-400" />
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="name@school.edu"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={isPending}
                className="pl-9"
                aria-describedby={
                  state?.fieldErrors?.email ? "email-error" : undefined
                }
              />
            </div>
            {state?.fieldErrors?.email && (
              <p id="email-error" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {state.fieldErrors.email[0]}
              </p>
            )}
          </div>

          {/* Password Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="text-sm font-medium leading-none text-zinc-900 dark:text-zinc-100"
              >
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-zinc-500 underline underline-offset-4 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 size-4 text-zinc-400" />
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={isPending}
                className="pl-9 pr-10"
                aria-describedby={
                  state?.fieldErrors?.password ? "password-error" : undefined
                }
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                disabled={isPending}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 focus:outline-none cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>
            {state?.fieldErrors?.password && (
              <p id="password-error" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {state.fieldErrors.password[0]}
              </p>
            )}
          </div>
        </CardContent>

        <CardFooter className="flex flex-col gap-4 pt-2">
          <Button
            type="submit"
            disabled={isPending || !email || !password}
            className="w-full font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {isPending ? (
              <>
                <Loader2 className="size-4 animate-spin mr-2" />
                <span>Signing in...</span>
              </>
            ) : (
              "Sign In"
            )}
          </Button>

          <div className="text-center text-xs text-zinc-500 dark:text-zinc-400">
            Need an account?{" "}
            <Link
              href="/register"
              className="font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 hover:text-zinc-700 dark:hover:text-zinc-300"
            >
              Create a student account
            </Link>
          </div>
        </CardFooter>
      </form>
    </Card>
  );
}
