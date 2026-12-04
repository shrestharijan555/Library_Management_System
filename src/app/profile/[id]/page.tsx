import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft, BookOpen, Shield, UserCheck, Trophy } from "lucide-react";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { isValidUuid } from "@/lib/profile/avatar";
import { getUserBio } from "@/lib/profile/bio";
import { getUserHonourSummary } from "@/lib/rewards/honour";
import { getUserLeaderboardRank } from "@/lib/rewards/leaderboard";
import { UserAvatar } from "@/components/ui/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { HonourSummaryCard } from "@/components/rewards/honour-summary-card";

export const dynamic = "force-dynamic";

interface PublicReaderProfilePageProps {
  params: Promise<{ id: string }>;
}

/**
 * Public Reader Profile Page (/profile/[id]).
 * Accessible to all authenticated active users (Admin, Librarian, Staff, Student).
 * Strictly exposes ONLY public reader information:
 *   - Profile picture, full name, role label, bio, Honour Score, books returned,
 *     on-time returns, and reading milestones.
 * Strictly hides email, phone, member code, auth IDs, fines, loans, and edit controls.
 */
export default async function PublicReaderProfilePage({
  params,
}: PublicReaderProfilePageProps) {
  const { appUser } = await requireAuthUser();
  const { id: targetUserId } = await params;

  if (!isValidUuid(targetUserId)) {
    notFound();
  }

  // Select ONLY public-safe columns (never email, phone, memberCode, or supabaseAuthId)
  const [reader] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      role: users.role,
      status: users.status,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!reader) {
    notFound();
  }

  // Respect account status: suspended/inactive profiles are not publicly visible to other readers
  const isSelf = appUser.id === reader.id;
  if (!isSelf && reader.status !== "active") {
    notFound();
  }

  const [bio, honourSummary, leaderboardRank] = await Promise.all([
    getUserBio(reader.id),
    getUserHonourSummary(reader.id, 0),
    reader.status === "active" ? getUserLeaderboardRank(reader.id) : Promise.resolve(null),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={isSelf ? "/profile" : "/dashboard"}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="size-3.5" />
          <span>{isSelf ? "Back to Profile Settings" : "Back to Dashboard"}</span>
        </Link>

        {isSelf && (
          <Link href="/profile">
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
              <UserCheck className="size-3.5" />
              Edit My Profile
            </Button>
          </Link>
        )}
      </div>

      {/* Public Reader Header & Bio Card */}
      <Card className="border-zinc-200 dark:border-zinc-800 shadow-xs">
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <UserAvatar
              userId={reader.id}
              fullName={reader.fullName}
              avatarUrl={reader.avatarUrl}
              size="xl"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
                  {reader.fullName}
                </h1>
                <Badge variant="secondary" className="capitalize text-[11px]">
                  <Shield className="mr-1 size-3" />
                  {reader.role}
                </Badge>
                {leaderboardRank !== null && (
                  <Link href="/leaderboard">
                    <Badge variant="outline" className="gap-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800">
                      <Trophy className="size-3" />
                      Rank #{leaderboardRank}
                    </Badge>
                  </Link>
                )}
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                <BookOpen className="size-3.5" />
                EduLibrary Reader Profile
              </p>
            </div>
          </div>

          <div className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              About Reader
            </h2>
            {bio ? (
              <p
                data-testid="public-reader-bio"
                className="whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-300"
              >
                {bio}
              </p>
            ) : (
              <p className="text-xs italic text-zinc-400 dark:text-zinc-500">
                This reader hasn&apos;t added a bio yet.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Public Honour Score & Reading Achievements */}
      <HonourSummaryCard
        summary={honourSummary}
        heading="Honour Score & Reading Achievements"
      />
    </div>
  );
}
