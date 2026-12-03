import { requireAuthUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export const metadata = {
  title: "My Profile | Library Management System",
  description: "View and update your account profile, borrowing tier, and password.",
};

export default async function ProfileLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { appUser } = await requireAuthUser();

  return (
    <AppShell
      user={appUser}
      title="My Profile"
      subtitle="Account Details, Security & Borrowing Privileges"
    >
      {children}
    </AppShell>
  );
}
