"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import { Icon } from "@/components/ui/icon";
import { signOut } from "@/app/login/actions";

type Group = { label: string; items: { href: string; label: string; icon: string; badge?: number }[] };

export function Sidebar({ groups, user, isDemo }: { groups: Group[]; user: { name: string; role: string }; isDemo: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) { setLastPath(pathname); setOpen(false); }

  const nav = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Logo light />
        <button className="rounded-lg p-1.5 text-white/70 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
      </div>
      {isDemo && <div className="mx-4 mb-2 rounded-lg bg-warn/20 px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-wider text-warn ring-1 ring-warn/30">Demo muhit</div>}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6 pt-2">
        {groups.map((g) => (
          <div key={g.label}>
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{g.label}</p>
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const active = pathname === i.href || pathname.startsWith(i.href + "/");
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      className={cn(
                        "group flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-semibold transition",
                        active ? "bg-lime text-brand-900 shadow-[0_6px_20px_-8px_rgba(169,232,108,0.7)]" : "text-white/70 hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      <Icon name={i.icon} className={cn("size-[18px]", active ? "text-brand-800" : "text-white/50 group-hover:text-lime")} />
                      <span className="flex-1">{i.label}</span>
                      {!!i.badge && <span className={cn("rounded-full px-1.5 text-[10px] font-extrabold", active ? "bg-brand-800 text-lime" : "bg-danger text-white")}>{i.badge}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="grid size-9 place-items-center rounded-xl bg-lime/15 text-sm font-extrabold text-lime">{user.name.slice(0, 1)}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-white">{user.name}</p>
            <p className="truncate text-[11px] text-white/50">{user.role}</p>
          </div>
          <form action={signOut}>
            <button className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Logout"><LogOut className="size-4" /></button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button className="fixed left-3 top-3 z-40 grid size-10 place-items-center rounded-xl bg-brand-800 text-white shadow-lg lg:hidden" onClick={() => setOpen(true)} aria-label="Menu">
        <Menu className="size-5" />
      </button>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] bg-brand-800 lg:block">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-brand-800 shadow-2xl animate-fade-up">{nav}</aside>
        </div>
      )}
    </>
  );
}
