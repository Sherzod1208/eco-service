import { cn } from "@/lib/utils";

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 64 64" className="size-9 shrink-0" aria-hidden>
        <rect width="64" height="64" rx="16" fill={light ? "#A9E86C" : "#102C25"} />
        <path d="M20 40c0-11 8-19 24-21-1 15-9 24-20 24-1.5 0-2.8-.2-4-.6" fill={light ? "#102C25" : "#A9E86C"} />
        <path d="M18 46c5-8 11-13 19-17" stroke={light ? "#A9E86C" : "#102C25"} strokeWidth="3" strokeLinecap="round" fill="none" />
      </svg>
      <div className="leading-none">
        <div className={cn("text-[15px] font-extrabold tracking-tight", light ? "text-white" : "text-ink")}>ECO SERVICE</div>
        <div className={cn("mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]", light ? "text-lime/80" : "text-muted")}>Waste pickup</div>
      </div>
    </div>
  );
}
