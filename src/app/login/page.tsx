// src/app/login/page.tsx
import { Suspense } from "react";
import { BookOpen, Loader2 } from "lucide-react";
import { DEMO_ACCOUNTS } from "@/config/demo-accounts";
import { siteConfig } from "@/config/site";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoginFormClient } from "@/components/auth/login-form-client";

export default function LoginPage() {
  const showDemoControls = process.env.NODE_ENV !== "production";
  const demoAccounts = showDemoControls ? DEMO_ACCOUNTS : [];

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-zinc-50 via-white to-zinc-50 dark:from-zinc-950 dark:via-zinc-900 dark:to-zinc-950 px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-6">
        {/* Header & Branding */}
        <div className="flex flex-col items-center text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-zinc-900 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-900 shadow-md">
            <BookOpen className="size-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
            {siteConfig.name}
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Sign in to access your library console and account
          </p>
        </div>

        <Suspense
          fallback={
            <Card className="border-zinc-200/80 shadow-sm">
              <CardHeader className="space-y-1 pb-4">
                <CardTitle className="text-xl">Sign In</CardTitle>
                <CardDescription>
                  Enter your organizational credentials below
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-center py-8">
                <Loader2 className="size-6 animate-spin text-zinc-400" />
              </CardContent>
            </Card>
          }
        >
          <LoginFormClient
            demoAccounts={demoAccounts}
            showDemoControls={showDemoControls}
          />
        </Suspense>

        {/* Footer info */}
        <p className="text-center text-xs text-zinc-400">
          EduLibrary Management System &bull; Secure Supabase Authentication
        </p>
      </div>
    </main>
  );
}
