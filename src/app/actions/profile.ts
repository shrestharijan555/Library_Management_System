"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit/logger";
import {
  AVATAR_BUCKET,
  buildSafeAvatarPath,
  isOwnedAvatarPath,
  validateAvatarUpload,
} from "@/lib/profile/avatar";
import { sanitizeAndValidateBio, upsertUserBio } from "@/lib/profile/bio";

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  department: z.string().trim().max(80).optional().or(z.literal("")),
  gradeClass: z.string().trim().max(80).optional().or(z.literal("")),
});

const changePasswordSchema = z
  .object({
    newPassword: z.string().min(8, "Password must be at least 8 characters.").max(72),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export interface ProfileActionResult {
  success?: boolean;
  message?: string;
  error?: string;
  avatarUrl?: string | null;
  bio?: string | null;
}

/**
 * Update or clear the authenticated user's own public reader bio.
 * Users can strictly only modify their own bio.
 */
export async function updateOwnBioAction(
  _prevState: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  const { appUser } = await requireAuthUser();

  const rawBio = formData.get("bio")?.toString() ?? "";
  const validated = sanitizeAndValidateBio(rawBio);
  if (!validated.valid) {
    return { error: validated.error || "Invalid bio." };
  }

  const saved = await upsertUserBio(appUser.id, validated.value);
  if (!saved.ok) {
    return { error: saved.error || "Unable to save bio right now." };
  }

  await logAudit(db, {
    userId: appUser.id,
    action: validated.value ? "bio_updated" : "bio_removed",
    entityType: "user",
    entityId: appUser.id,
    details: { length: validated.value?.length ?? 0 },
  });

  revalidatePath("/profile");
  revalidatePath(`/profile/${appUser.id}`);
  revalidatePath("/dashboard");

  return {
    success: true,
    message: validated.value ? "Bio saved successfully." : "Bio removed.",
    bio: validated.value,
  };
}

export async function updateOwnProfileAction(
  _prevState: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  const { appUser } = await requireAuthUser();

  const parsed = updateProfileSchema.safeParse({
    fullName: formData.get("fullName")?.toString() ?? "",
    phone: formData.get("phone")?.toString() ?? "",
    department: formData.get("department")?.toString() ?? "",
    gradeClass: formData.get("gradeClass")?.toString() ?? "",
  });

  if (!parsed.success) {
    const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
    return { error: firstErr || "Invalid profile details." };
  }

  try {
    await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        department: parsed.data.department || null,
        gradeClass: parsed.data.gradeClass || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, appUser.id));

    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/settings");

    return { success: true, message: "Profile updated successfully." };
  } catch (err) {
    console.error("updateOwnProfileAction error:", err);
    return { error: "Unable to update profile right now." };
  }
}

export async function changeOwnPasswordAction(
  _prevState: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  await requireAuthUser();

  const parsed = changePasswordSchema.safeParse({
    newPassword: formData.get("newPassword")?.toString() ?? "",
    confirmPassword: formData.get("confirmPassword")?.toString() ?? "",
  });

  if (!parsed.success) {
    const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
    return { error: firstErr || "Invalid password input." };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({
      password: parsed.data.newPassword,
    });

    if (error) {
      return { error: error.message || "Failed to update password." };
    }

    return { success: true, message: "Password updated successfully." };
  } catch (err) {
    console.error("changeOwnPasswordAction error:", err);
    return { error: "Unable to update password right now." };
  }
}

/**
 * Upload or replace the authenticated user's own profile picture in the private `avatars` bucket.
 * Ownership is strictly bound to session.appUser.id — client-supplied user IDs are ignored.
 */
export async function uploadAvatarAction(
  _prevState: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  const { appUser } = await requireAuthUser();

  const file = formData.get("avatar");
  if (!(file instanceof File)) {
    return { error: "Please choose an image file to upload." };
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { error: "Unable to read the uploaded file." };
  }

  const validation = validateAvatarUpload(
    { type: file.type, size: file.size },
    bytes
  );
  if (!validation.valid || !validation.mime || !validation.ext) {
    return { error: validation.error || "Invalid profile picture." };
  }

  const newPath = buildSafeAvatarPath(appUser.id, validation.ext);
  const previousPath = appUser.avatarUrl;

  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return { error: "Avatar storage service is not configured." };
    }
    const { error: uploadError } = await supabase.storage
      .from(AVATAR_BUCKET)
      .upload(newPath, Buffer.from(bytes), {
        contentType: validation.mime,
        upsert: false,
        cacheControl: "300",
      });

    if (uploadError) {
      console.error("uploadAvatarAction storage error:", uploadError);
      return { error: "Failed to store profile picture. Please try again." };
    }

    try {
      await db
        .update(users)
        .set({ avatarUrl: newPath, updatedAt: new Date() })
        .where(eq(users.id, appUser.id));
    } catch (dbErr) {
      console.error("uploadAvatarAction DB update failed; rolling back storage object:", dbErr);
      try {
        await supabase.storage.from(AVATAR_BUCKET).remove([newPath]);
      } catch (cleanupErr) {
        console.error("uploadAvatarAction rollback cleanup failed:", cleanupErr);
      }
      return { error: "Unable to save profile picture right now. Your previous picture was preserved." };
    }

    // Clean up previous owned avatar file if one existed
    if (previousPath && isOwnedAvatarPath(appUser.id, previousPath)) {
      await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]).catch(() => {});
    }

    await logAudit(db, {
      userId: appUser.id,
      action: "avatar_updated",
      entityType: "user",
      entityId: appUser.id,
      details: { mime: validation.mime, sizeBytes: bytes.length },
    });

    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/settings");
    revalidatePath(`/members/${appUser.id}`);

    return {
      success: true,
      message: "Profile picture updated successfully.",
      avatarUrl: newPath,
    };
  } catch (err) {
    console.error("uploadAvatarAction error:", err);
    return { error: "Unable to update profile picture right now." };
  }
}

/**
 * Remove the authenticated user's own profile picture from private storage and clear users.avatarUrl.
 */
export async function removeAvatarAction(): Promise<ProfileActionResult> {
  const { appUser } = await requireAuthUser();
  const previousPath = appUser.avatarUrl;

  try {
    if (previousPath && isOwnedAvatarPath(appUser.id, previousPath)) {
      const supabase = createAdminClient();
      if (supabase) {
        await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]).catch(() => {});
      }
    }

    await db
      .update(users)
      .set({ avatarUrl: null, updatedAt: new Date() })
      .where(eq(users.id, appUser.id));

    await logAudit(db, {
      userId: appUser.id,
      action: "avatar_removed",
      entityType: "user",
      entityId: appUser.id,
      details: { hadPrevious: Boolean(previousPath) },
    });

    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/settings");
    revalidatePath(`/members/${appUser.id}`);

    return {
      success: true,
      message: "Profile picture removed.",
      avatarUrl: null,
    };
  } catch (err) {
    console.error("removeAvatarAction error:", err);
    return { error: "Unable to remove profile picture right now." };
  }
}
