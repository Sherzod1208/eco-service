"use client";
import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const DialogContext = React.createContext<{ close: () => void }>({ close: () => {} });

export function Dialog({
  trigger, title, description, children, wide,
}: { trigger: React.ReactNode; title: string; description?: string; children: React.ReactNode; wide?: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger asChild>{trigger}</D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-brand-900/50 backdrop-blur-sm data-[state=open]:animate-fade-up" />
        <D.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[calc(100vw-1.5rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl",
            wide ? "max-w-3xl" : "max-w-lg",
          )}
        >
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-lg font-bold tracking-tight">{title}</D.Title>
              {description ? <D.Description className="mt-1 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close className="rounded-lg p-1.5 text-muted hover:bg-surface-2" aria-label="Close"><X className="size-4" /></D.Close>
          </div>
          <DialogContext.Provider value={{ close: () => setOpen(false) }}>{children}</DialogContext.Provider>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
