import React from "react";
import { requireAuthUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export default async function LeaderboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { appUser } = await requireAuthUser();

  return (
    <AppShell
      user={appUser}
      title="Honour Leaderboard"
      subtitle="Top readers, completed books, and reading milestones across EduLibrary"
    >
      {children}
    </AppShell>
  );
}
