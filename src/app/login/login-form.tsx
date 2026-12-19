"use client";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { signIn } from "./actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { LangSwitch } from "@/components/panel/lang-switch";

export function LoginForm({ next, lang }: { next?: string; lang: "uz" | "ru" }) {
  const [state, action, pending] = useActionState(signIn, {});
  useEffect(() => { if (state.error) toast.error(state.error); }, [state]);
  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email"><Input name="email" type="email" autoComplete="username" required placeholder="name@ecoservice.uz" /></Field>
      <Field label={lang === "ru" ? "Пароль" : "Parol"}><Input name="password" type="password" autoComplete="current-password" required /></Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} {lang === "ru" ? "Войти" : "Kirish"}
      </Button>
      <div className="flex justify-center pt-4"><LangSwitch lang={lang} /></div>
    </form>
  );
}
