// src/app/api/avatar/[userId]/route.ts
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getAppUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS, type UserRole } from "@/config/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  AVATAR_BUCKET,
  isOwnedAvatarPath,
  isValidUuid,
} from "@/lib/profile/avatar";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const session = await getAppUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { userId } = await context.params;
  if (!isValidUuid(userId)) {
    return NextResponse.json({ error: "Invalid user identifier" }, { status: 400 });
  }

  const target = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { avatarUrl: true, status: true },
  });

  // Ownership & RBAC enforcement:
  // - Users may always view their own avatar.
  // - Roles with VIEW_MEMBERS (Admin/Librarian) may view any member's avatar.
  // - Other authenticated active users may view avatars of active public reader profiles only.
  const isSelf = session.appUser.id === userId;
  const canViewMembers = hasPermission(
    session.appUser.role as UserRole,
    PERMISSIONS.VIEW_MEMBERS
  );
  if (!isSelf && !canViewMembers && target?.status !== "active") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!target?.avatarUrl || !isOwnedAvatarPath(userId, target.avatarUrl)) {
    return NextResponse.json({ error: "Avatar not found" }, { status: 404 });
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }
  const { data, error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .download(target.avatarUrl);

  if (error || !data) {
    return NextResponse.json({ error: "Avatar file unavailable" }, { status: 404 });
  }

  const ext = target.avatarUrl.split(".").pop()?.toLowerCase();
  const contentType =
    ext === "png"
      ? "image/png"
      : ext === "webp"
      ? "image/webp"
      : "image/jpeg";

  const arrayBuffer = await data.arrayBuffer();

  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
