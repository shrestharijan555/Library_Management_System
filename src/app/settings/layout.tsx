import { requireAuthUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export const metadata = {
  title: "Settings | Library Management System",
  description: "Personalize appearance, interface, notifications, accessibility, and library policies.",
};

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { appUser } = await requireAuthUser();

  return (
    <AppShell
      user={appUser}
      title="Settings"
      subtitle="Personal Preferences & Account Configuration"
    >
      {children}
    </AppShell>
  );
}
