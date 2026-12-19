import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide whitespace-nowrap",
  {
    variants: {
      tone: {
        green: "bg-ok/12 text-ok ring-1 ring-ok/25",
        yellow: "bg-warn/12 text-warn ring-1 ring-warn/25",
        red: "bg-danger/12 text-danger ring-1 ring-danger/25",
        blue: "bg-info/12 text-info ring-1 ring-info/25",
        lime: "bg-lime/25 text-brand-800 ring-1 ring-lime/50 dark:text-lime",
        gray: "bg-muted/12 text-muted ring-1 ring-muted/20",
      },
    },
    defaultVariants: { tone: "gray" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export function Badge({ className, tone, dot, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants> & { dot?: boolean }) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {props.children}
    </span>
  );
}

export const STATUS_TONE: Record<string, BadgeTone> = {
  active: "green", pending_payment: "yellow", expired: "red", paused: "gray", cancelled: "gray",
  pending: "yellow", approved: "green", rejected: "red",
  done: "blue", not_placed: "yellow", problem: "yellow", blocked: "red",
  open: "red", in_progress: "yellow", resolved: "green",
  present: "green", late: "yellow", absent: "red", excused: "gray",
  draft: "gray", paid: "blue", void: "gray",
  new: "blue", negotiating: "yellow", contract_preparing: "yellow", contract_signed: "lime",
};
