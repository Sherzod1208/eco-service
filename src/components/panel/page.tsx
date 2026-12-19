import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  green: "from-ok/15 text-ok",
  lime: "from-lime/30 text-brand-700 dark:text-lime",
  yellow: "from-warn/15 text-warn",
  red: "from-danger/15 text-danger",
  blue: "from-info/15 text-info",
  dark: "from-brand-800/15 text-brand-800 dark:text-lime",
} as const;

export function StatCard({
  label, value, icon: IconC, tone = "green", sub, href, delay = 0,
}: { label: string; value: React.ReactNode; icon: LucideIcon; tone?: keyof typeof TONES; sub?: React.ReactNode; href?: string; delay?: number }) {
  const inner = (
    <Card className="group relative h-full overflow-hidden p-4 transition hover:-translate-y-0.5 hover:shadow-lg animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      <div className={cn("pointer-events-none absolute -right-8 -top-8 size-28 rounded-full bg-gradient-to-br to-transparent opacity-80", TONES[tone])} />
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-muted">{label}</p>
        <span className={cn("grid size-9 place-items-center rounded-xl bg-gradient-to-br to-transparent", TONES[tone])}>
          <IconC className="size-[18px]" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums">{value}</p>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </Card>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function Tabs({ items, active }: { items: { href: string; label: string; key: string; count?: number }[]; active: string }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          className={cn(
            "whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition",
            active === i.key ? "bg-brand-800 text-white dark:bg-lime dark:text-brand-900" : "text-muted hover:bg-surface-2",
          )}
        >
          {i.label}
          {i.count !== undefined && <span className="ml-1.5 opacity-70">{i.count}</span>}
        </Link>
      ))}
    </div>
  );
}

export function Pagination({ page, total, pageSize, baseHref }: { page: number; total: number; pageSize: number; baseHref: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
      <span className="text-muted">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} / {total}</span>
      <div className="flex gap-1">
        {page > 1 && <Link className="rounded-lg border border-line px-3 py-1 hover:bg-surface-2" href={baseHref(page - 1)}>←</Link>}
        <span className="px-3 py-1 font-semibold">{page} / {pages}</span>
        {page < pages && <Link className="rounded-lg border border-line px-3 py-1 hover:bg-surface-2" href={baseHref(page + 1)}>→</Link>}
      </div>
    </div>
  );
}

/** Builds a URL keeping current search params. */
export function withParams(path: string, params: Record<string, string | undefined>, patch: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...patch })) if (v !== undefined && v !== "") sp.set(k, String(v));
  const q = sp.toString();
  return q ? `${path}?${q}` : path;
}
