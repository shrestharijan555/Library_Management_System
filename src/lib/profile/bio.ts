// src/lib/profile/bio.ts
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userProfiles } from "@/db/schema";

export { BIO_MAX_LENGTH, sanitizeAndValidateBio, type BioValidationResult } from "./bio-validation";

function isMissingProfileTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; cause?: { code?: string }; message?: string };
  return (
    e.code === "42P01" ||
    e.cause?.code === "42P01" ||
    Boolean(e.message && e.message.includes('relation "user_profiles" does not exist'))
  );
}

export async function getUserBio(userId: string): Promise<string | null> {
  try {
    const [row] = await db
      .select({ bio: userProfiles.bio })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return row?.bio ?? null;
  } catch (err) {
    if (!isMissingProfileTableError(err)) {
      console.error("getUserBio failed:", err);
    }
    return null;
  }
}

export async function upsertUserBio(
  userId: string,
  bio: string | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    await db
      .insert(userProfiles)
      .values({ userId, bio, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: { bio, updatedAt: new Date() },
      });
    return { ok: true };
  } catch (err) {
    if (isMissingProfileTableError(err)) {
      return {
        ok: false,
        error: "Profile bio storage is pending database migration approval.",
      };
    }
    console.error("upsertUserBio failed:", err);
    return { ok: false, error: "Unable to save bio right now." };
  }
}
