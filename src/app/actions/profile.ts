"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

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
