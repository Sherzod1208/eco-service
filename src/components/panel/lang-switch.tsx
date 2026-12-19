"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setLang } from "@/app/login/actions";
import { cn } from "@/lib/utils";

export function LangSwitch({ lang }: { lang: "uz" | "ru" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className={cn("inline-flex rounded-xl border border-line bg-surface p-0.5 text-xs font-bold", pending && "opacity-60")}>
      {(["uz", "ru"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => start(async () => { await setLang(l); router.refresh(); })}
          className={cn("rounded-lg px-2.5 py-1 uppercase transition", lang === l ? "bg-brand-800 text-white dark:bg-lime dark:text-brand-900" : "text-muted hover:text-ink")}
        >
          {l === "uz" ? "O‘z" : "Ру"}
        </button>
      ))}
    </div>
  );
}
