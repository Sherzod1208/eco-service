import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/70 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-brand-800 text-white hover:bg-brand-700 shadow-sm shadow-brand-900/20 dark:bg-lime dark:text-brand-900 dark:hover:bg-lime-600",
        lime: "bg-lime text-brand-900 hover:bg-lime-600 shadow-sm",
        outline: "border border-line bg-surface hover:bg-surface-2 text-ink",
        ghost: "hover:bg-surface-2 text-ink",
        danger: "bg-danger text-white hover:bg-danger/90",
        success: "bg-ok text-white hover:bg-ok/90",
        warn: "bg-warn text-white hover:bg-warn/90",
        info: "bg-info text-white hover:bg-info/90",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4",
        lg: "h-12 px-5 text-base",
        xl: "h-14 px-6 text-base rounded-2xl",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size }), className)} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";
