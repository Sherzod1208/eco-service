import { requireStaff } from "@/lib/auth";
import { redirect } from "next/navigation";
import { navFor } from "@/lib/nav";
import { getT } from "@/lib/i18n/server";
import { Sidebar } from "@/components/panel/sidebar";
import { ThemeToggle } from "@/components/panel/theme-toggle";
import { LangSwitch } from "@/components/panel/lang-switch";
import { Notifications } from "@/components/panel/notifications";
import { createClient } from "@/lib/supabase/server";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireStaff();
  if (profile.role === "worker") redirect("/worker");
  const { t, lang } = await getT();
  const supabase = await createClient();

  const [{ count: pendingPayments }, { count: openComplaints }, { count: newAddresses }] = await Promise.all([
    supabase.from("payment_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("complaints").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("buildings").select("id", { count: "exact", head: true }).eq("needs_review", true),
  ]);
  const badges: Record<string, number | undefined> = {
    "/payments": pendingPayments ?? undefined,
    "/complaints": openComplaints ?? undefined,
    "/buildings": newAddresses || undefined,
  };
  const groups = navFor(profile.role).map((g) => ({
    label: t(g.key),
    icon: g.icon ?? g.items[0].icon,
    single: !!g.single,
    items: g.items.map((i) => ({ href: i.href, label: t(i.key), icon: i.icon, badge: badges[i.href] })),
  }));

  return (
    <div className="min-h-dvh">
      <Sidebar groups={groups} user={{ name: profile.full_name, role: t(`role.${profile.role}`) }} isDemo={process.env.APP_ENV !== "production"} collapseLabel={t("nav.collapse")} />
      <div className="transition-[padding] lg:pl-[var(--sb-w,264px)]">
        <header className="glass sticky top-0 z-20 flex h-16 items-center justify-end gap-2 border-b border-line px-4 sm:px-8">
          <LangSwitch lang={lang} />
          <ThemeToggle />
          <Notifications userId={profile.id} />
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
