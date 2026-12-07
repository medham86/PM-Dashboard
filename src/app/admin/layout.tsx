import AppShell from "@/components/AppShell";
import AdminTabs from "@/components/AdminTabs";
import { getT } from "@/lib/i18n/server";
import { requireAdmin } from "@/lib/auth";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const { t } = await getT();
  return (
    <AppShell>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-extrabold text-ink">{t("settings_title")}</h1>
        </div>
        <AdminTabs />
        {children}
      </div>
    </AppShell>
  );
}
