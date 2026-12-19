"use client";
import * as React from "react";
import { useActionState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { ActionState } from "@/lib/action";
import { DialogContext } from "./dialog";
import { Button, type ButtonProps } from "./button";
import { Loader2 } from "lucide-react";

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: (s: ActionState) => void;
};

export function ActionForm({ action, children, className, resetOnSuccess = true, onSuccess }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const { close } = React.useContext(DialogContext);
  const ref = React.useRef<HTMLFormElement>(null);
  const router = useRouter();
  const lastTs = React.useRef<number | undefined>(undefined);

  React.useEffect(() => {
    if (!state.ts || state.ts === lastTs.current) return;
    lastTs.current = state.ts;
    if (state.ok) {
      toast.success(state.message ?? "OK");
      if (resetOnSuccess) ref.current?.reset();
      close();
      onSuccess?.(state);
      router.refresh();
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state, close, resetOnSuccess, onSuccess, router]);

  return (
    <form ref={ref} action={formAction} className={className} data-pending={pending ? "" : undefined}>
      <fieldset disabled={pending} className="contents">{children}</fieldset>
    </form>
  );
}

export function SubmitButton({ children, ...props }: ButtonProps) {
  return (
    <Button type="submit" {...props}>
      <PendingSpinner />
      {children}
    </Button>
  );
}

function PendingSpinner() {
  // the parent <form data-pending> drives the spinner via CSS
  return <Loader2 className="hidden animate-spin [form[data-pending]_&]:inline-block" />;
}
