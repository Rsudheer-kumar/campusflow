"use client";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

/* ─── Warm Editorial Variant Maps ───
   Light: Primary #1C1714 with #FAF8F5 text; Ghost border 1px solid #D6CFC4 with #1C1917 text
   Dark:  Primary #F5F0EB with #120F0D text; Ghost border 1px solid #382F29 with #F5F0EB text
*/
const variantStyles = {
    primary: [
        "bg-btn-primary-bg text-btn-primary-text border border-btn-primary-bg",
        "hover:bg-transparent hover:text-text-primary hover:border-border-ghost",
        "shadow-sm active:scale-[0.98]",
    ].join(" "),
    secondary: [
        "bg-bg-surface text-text-primary border border-border-subtle",
        "hover:bg-btn-primary-bg hover:text-btn-primary-text hover:border-btn-primary-bg",
        "active:scale-[0.98]",
    ].join(" "),
    ghost: [
        "bg-transparent text-text-primary border border-border-ghost",
        "hover:bg-bg-surface hover:border-text-primary/40 active:scale-[0.98]",
    ].join(" "),
    danger: [
        "bg-btn-primary-bg text-btn-primary-text border border-btn-primary-bg",
        "hover:opacity-90 active:scale-[0.98]",
    ].join(" "),
    outline: [
        "bg-transparent text-text-primary border border-border-ghost",
        "hover:bg-btn-primary-bg hover:text-btn-primary-text hover:border-btn-primary-bg",
        "active:scale-[0.98]",
    ].join(" "),
};

const sizeStyles = {
    sm: "h-8 px-3 text-xs rounded-[var(--radius-sm)] gap-1.5",
    md: "h-10 px-4 text-sm rounded-[var(--radius-md)] gap-2",
    lg: "h-12 px-6 text-base rounded-[var(--radius-md)] gap-2.5",
};

/* ─── Component ─── */
const Button = forwardRef(({ className, variant = "primary", size = "md", loading = false, disabled, icon, children, ...props }, ref) => {
    const isDisabled = disabled || loading;
    return (
        <button
            ref={ref}
            className={cn(
                "inline-flex items-center justify-center font-medium whitespace-nowrap cursor-pointer",
                "transition-[background-color,color,border-color,box-shadow,transform] duration-200 ease-out",
                "focus-visible:outline-1.5 focus-visible:outline-offset-2 focus-visible:outline-text-primary",
                "disabled:pointer-events-none disabled:opacity-40",
                variantStyles[variant],
                sizeStyles[size],
                className
            )}
            disabled={isDisabled}
            aria-disabled={isDisabled}
            {...props}
        >
            {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : icon ? (
                <span className="shrink-0" aria-hidden="true">
                    {icon}
                </span>
            ) : null}
            {children}
        </button>
    );
});
Button.displayName = "Button";
export { Button };
