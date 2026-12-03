import { UserButton } from "@clerk/nextjs";
import { getViewer } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import LangToggle from "./LangToggle";
import NavLinks from "./NavLinks";

export default async function AppShell({ children }: { children: React.ReactNode }) {
  const v = await getViewer();
  const { t } = await getT();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl text-sm font-extrabold text-white" style={{ background: "linear-gradient(135deg,#0f6e8c,#0a3f52)" }}>PM</span>
            <div className="leading-tight">
              <b className="block text-sm font-extrabold">{t("app_title")}</b>
              <span className="text-xs text-mut">{t("app_sub")}</span>
            </div>
          </div>
          <NavLinks showImport={v.role === "admin"} />
          <div className="ms-auto flex items-center gap-3">
            <span className="hidden text-end text-xs leading-tight sm:block">
              <b className="block">{v.name}</b>
              <span className="text-mut">{t(`role_${v.role}`)}</span>
            </span>
            <LangToggle />
            <UserButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] p-4">{children}</main>
    </div>
  );
}
