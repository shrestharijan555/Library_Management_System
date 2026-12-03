// src/app/settings/page.tsx
import { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS } from "@/config/roles";
import { DEFAULT_LIBRARY_POLICIES } from "@/config/site";
import { PolicySettingsForm } from "@/components/settings/policy-settings-form";
import { GeneralSettingsForm } from "@/components/settings/general-settings-form";
import { UserPreferencesPanel } from "@/components/settings/user-preferences-panel";
import { Settings } from "lucide-react";

export const metadata: Metadata = {
  title: "Settings | EduLibrary",
  description: "Personalize appearance, preferences, accessibility, and system policies.",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { appUser } = await requireAuthUser();
  const canManageSystemSettings = hasPermission(appUser.role, PERMISSIONS.MANAGE_SETTINGS);

  let policies = {
    student: DEFAULT_LIBRARY_POLICIES.student,
    staff: DEFAULT_LIBRARY_POLICIES.staff,
  };

  let generalInfo = {
    institutionName: "EduLibrary",
    contactEmail: "library@school.edu",
    contactPhone: "+977-01-5550192",
    operatingHours: "Sun - Fri: 8:00 AM - 5:00 PM",
    address: "Academic Library Building",
  };

  if (canManageSystemSettings) {
    const [policyRow, generalRow] = await Promise.all([
      db.query.systemSettings.findFirst({
        where: eq(systemSettings.key, "library_policies"),
      }),
      db.query.systemSettings.findFirst({
        where: eq(systemSettings.key, "general_info"),
      }),
    ]);

    if (policyRow?.value) {
      try {
        const parsed = JSON.parse(policyRow.value);
        if (parsed.student && parsed.staff) {
          policies = parsed;
        }
      } catch (e) {
        console.error("Error parsing policy JSON:", e);
      }
    }

    if (generalRow?.value) {
      try {
        const parsed = JSON.parse(generalRow.value);
        generalInfo = { ...generalInfo, ...parsed };
      } catch (e) {
        console.error("Error parsing general info JSON:", e);
      }
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-zinc-900 text-white flex items-center justify-center dark:bg-zinc-100 dark:text-zinc-900">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Settings & Personalization
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {canManageSystemSettings
              ? "Manage your personal preferences as well as institutional borrowing policies."
              : "Customize your theme, interface density, notifications, and accessibility."}
          </p>
        </div>
      </div>

      {/* Role-neutral Personalization Settings */}
      <UserPreferencesPanel />

      {/* Admin-Only Institutional Settings */}
      {canManageSystemSettings && (
        <div className="space-y-5 pt-4 border-t border-zinc-200 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Institutional Policies & Configuration
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Administrator-only borrowing quotas, fine rates (NPR), and library contact details.
            </p>
          </div>
          <PolicySettingsForm policies={policies} />
          <GeneralSettingsForm initialData={generalInfo} />
        </div>
      )}
    </div>
  );
}
