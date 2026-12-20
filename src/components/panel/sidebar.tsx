"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Menu, X, LogOut, ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import { Icon } from "@/components/ui/icon";
import { signOut } from "@/app/login/actions";

type Item = { href: string; label: string; icon: string; badge?: number };
type Group = { label: string; icon: string; single: boolean; items: Item[] };

const KEY = "eco_sidebar_narrow";
const listeners = new Set<() => void>();
const narrowStore = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  get: () => (typeof window !== "undefined" && localStorage.getItem(KEY) === "1"),
  set(v: boolean) {
    localStorage.setItem(KEY, v ? "1" : "0");
    listeners.forEach((l) => l());
  },
};

const isActive = (path: string, href: string) => path === href || path.startsWith(href + "/");
const sum = (items: Item[]) => items.reduce((a, i) => a + (i.badge ?? 0), 0);

export function Sidebar({ groups, user, isDemo, collapseLabel }: { groups: Group[]; user: { name: string; role: string }; isDemo: boolean; collapseLabel: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  // undefined = faol bo'lim turgan guruh ochiq; string/null = foydalanuvchi tanlovi
  const [manual, setManual] = useState<string | null | undefined>(undefined);
  if (lastPath !== pathname) { setLastPath(pathname); setOpen(false); setManual(undefined); }
  const activeGroup = groups.find((g) => !g.single && g.items.some((i) => isActive(pathname, i.href)))?.label ?? null;
  const openKey = manual === undefined ? activeGroup : manual;

  const narrow = useSyncExternalStore(narrowStore.subscribe, narrowStore.get, () => false);
  useEffect(() => {
    document.documentElement.style.setProperty("--sb-w", narrow ? "84px" : "264px");
  }, [narrow]);

  const badge = (n: number, on: boolean) =>
    n > 0 && <span className={cn("rounded-full px-1.5 text-[10px] font-extrabold", on ? "bg-brand-800 text-lime" : "bg-danger text-white")}>{n}</span>;

  const row = (active: boolean) =>
    cn(
      "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold transition",
      active ? "bg-lime text-brand-900 shadow-[0_6px_20px_-8px_rgba(169,232,108,0.7)]" : "text-white/70 hover:bg-white/[0.06] hover:text-white",
    );
  const ico = (active: boolean) => cn("size-[18px] shrink-0", active ? "text-brand-800" : "text-white/50 group-hover:text-lime");

  // Keng menyu (kompyuter va telefon)
  const wide = (
    <ul className="space-y-1">
      {groups.map((g) => {
        if (g.single) {
          const i = g.items[0];
          const on = isActive(pathname, i.href);
          return (
            <li key={g.label}>
              <Link href={i.href} className={row(on)}>
                <Icon name={i.icon} className={ico(on)} />
                <span className="flex-1">{i.label}</span>
                {badge(i.badge ?? 0, on)}
              </Link>
            </li>
          );
        }
        const isOpen = openKey === g.label;
        const hasActive = activeGroup === g.label;
        return (
          <li key={g.label}>
            <button
              type="button"
              onClick={() => setManual(isOpen ? null : g.label)}
              aria-expanded={isOpen}
              className={cn(row(false), (isOpen || hasActive) && "bg-white/[0.06] text-white")}
            >
              <Icon name={g.icon} className={cn(ico(false), hasActive && "text-lime")} />
              <span className="flex-1 text-left">{g.label}</span>
              {!isOpen && badge(sum(g.items), false)}
              <ChevronRight className={cn("size-4 text-white/40 transition-transform", isOpen && "rotate-90")} />
            </button>
            {isOpen && (
              <ul className="mb-1 ml-[22px] mt-1 space-y-0.5 border-l border-lime/20 pl-2.5">
                {g.items.map((i) => {
                  const on = isActive(pathname, i.href);
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        className={cn(
                          "flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold transition",
                          on ? "bg-lime/15 text-lime" : "text-white/60 hover:bg-white/[0.05] hover:text-white",
                        )}
                      >
                        <span className="flex-1">{i.label}</span>
                        {badge(i.badge ?? 0, false)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );

  // Tor menyu: faqat ikonkalar, guruh ustiga borsa ro'yxat chiqadi
  const slim = (
    <ul className="flex flex-col items-center gap-1.5">
      {groups.map((g) => {
        const on = g.items.some((i) => isActive(pathname, i.href));
        const n = sum(g.items);
        return (
          <li key={g.label} className="group/fly relative">
            <Link
              href={g.items[0].href}
              title={g.label}
              className={cn(
                "relative grid size-12 place-items-center rounded-xl transition",
                on ? "bg-lime text-brand-900" : "text-white/60 hover:bg-white/[0.08] hover:text-lime",
              )}
            >
              <Icon name={g.single ? g.items[0].icon : g.icon} className="size-5" />
              {n > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-danger ring-2 ring-brand-800" />}
            </Link>
            <div className="invisible absolute left-full top-0 z-50 pl-3 opacity-0 transition group-hover/fly:visible group-hover/fly:opacity-100">
              <div className="w-56 rounded-2xl bg-brand-700 p-2 shadow-2xl ring-1 ring-white/10">
                <p className="px-3 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/40">{g.label}</p>
                {g.items.map((i) => {
                  const a = isActive(pathname, i.href);
                  return (
                    <Link key={i.href} href={i.href} className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold", a ? "bg-lime/15 text-lime" : "text-white/75 hover:bg-white/[0.06]")}>
                      <span className="flex-1">{i.label}</span>
                      {badge(i.badge ?? 0, false)}
                    </Link>
                  );
                })}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );

  const footer = (compact: boolean) => (
    <div className="border-t border-white/10 p-3">
      <div className={cn("flex items-center gap-3 rounded-xl px-2 py-2", compact && "flex-col px-0")}>
        <div className="grid size-9 place-items-center rounded-xl bg-lime/15 text-sm font-extrabold text-lime" title={user.name}>{user.name.slice(0, 1)}</div>
        {!compact && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-white">{user.name}</p>
            <p className="truncate text-[11px] text-white/50">{user.role}</p>
          </div>
        )}
        <form action={signOut}>
          <button className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Logout"><LogOut className="size-4" /></button>
        </form>
      </div>
    </div>
  );

  const toggle = (
    <button
      onClick={() => narrowStore.set(!narrow)}
      className="hidden rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white lg:block"
      aria-label={collapseLabel}
      title={collapseLabel}
    >
      {narrow ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
    </button>
  );

  const wideNav = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Logo light />
        {toggle}
        <button className="rounded-lg p-1.5 text-white/70 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
      </div>
      {isDemo && <div className="mx-4 mb-2 rounded-lg bg-warn/20 px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-wider text-warn ring-1 ring-warn/30">Demo muhit</div>}
      <nav className="flex-1 overflow-y-auto px-3 pb-6 pt-2">{wide}</nav>
      {footer(false)}
    </div>
  );

  return (
    <>
      <button className="fixed left-3 top-3 z-40 grid size-10 place-items-center rounded-xl bg-brand-800 text-white shadow-lg lg:hidden" onClick={() => setOpen(true)} aria-label="Menu">
        <Menu className="size-5" />
      </button>
      {narrow ? (
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[84px] flex-col bg-brand-800 lg:flex">
          <div className="flex h-16 items-center justify-center">{toggle}</div>
          {isDemo && <div className="mx-auto mb-2 rounded-md bg-warn/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-warn">Demo</div>}
          <nav className="flex-1 px-2 pt-2">{slim}</nav>
          {footer(true)}
        </aside>
      ) : (
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] bg-brand-800 lg:block">{wideNav}</aside>
      )}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-brand-800 shadow-2xl animate-fade-up">{wideNav}</aside>
        </div>
      )}
    </>
  );
}
