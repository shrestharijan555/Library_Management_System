import React from "react";
import { requireAuthUser } from "@/lib/auth/session";
import { DEFAULT_LIBRARY_POLICIES } from "@/config/site";
import type { UserRole } from "@/config/roles";
import { getUserBio } from "@/lib/profile/bio";
import { getUserHonourSummary } from "@/lib/rewards/honour";
import { ProfileClient } from "@/components/profile/profile-client";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { appUser } = await requireAuthUser();
  const role = appUser.role as UserRole;
  const policy = DEFAULT_LIBRARY_POLICIES[role] || DEFAULT_LIBRARY_POLICIES.student;

  const [bio, honourSummary] = await Promise.all([
    getUserBio(appUser.id),
    getUserHonourSummary(appUser.id, 20),
  ]);

  return (
    <ProfileClient
      user={{
        id: appUser.id,
        fullName: appUser.fullName,
        email: appUser.email,
        memberCode: appUser.memberCode,
        role: appUser.role,
        status: appUser.status,
        phone: appUser.phone ?? "",
        department: appUser.department ?? "",
        gradeClass: appUser.gradeClass ?? "",
        avatarUrl: appUser.avatarUrl ?? null,
        bio: bio ?? "",
        createdAt: appUser.createdAt.toISOString(),
      }}
      policy={policy}
      honourSummary={honourSummary}
    />
  );
}
