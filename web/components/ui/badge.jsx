import { cn } from "@/lib/utils";

/* ─── Warm Editorial Status Variants ───
   High-contrast warm alabaster/linen & obsidian/umber badges (zero cool greys).
*/
const variants = {
    available: "bg-bg-surface text-text-primary border-border-subtle",
    occupied: "bg-btn-primary-bg text-btn-primary-text border-btn-primary-bg",
    pending: "bg-bg-surface text-text-secondary border-border-ghost",
    approved: "bg-bg-surface text-text-primary border-border-subtle",
    rejected: "bg-btn-primary-bg text-btn-primary-text border-btn-primary-bg",
    maintenance: "bg-bg-surface text-text-primary border-border-ghost",
    cancelled: "bg-bg-surface text-text-secondary/80 border-border-subtle",
    success: "bg-bg-surface text-text-primary border-border-subtle",
    warning: "bg-bg-surface text-text-secondary border-border-ghost",
    danger: "bg-btn-primary-bg text-btn-primary-text border-btn-primary-bg",
    neutral: "bg-bg-surface text-text-secondary border-border-subtle",
};

const dotColors = {
    available: "bg-text-primary",
    occupied: "bg-btn-primary-text",
    pending: "bg-text-secondary",
    approved: "bg-text-primary",
    rejected: "bg-btn-primary-text",
    maintenance: "bg-text-secondary",
    cancelled: "bg-text-secondary/70",
    success: "bg-text-primary",
    warning: "bg-text-secondary",
    danger: "bg-btn-primary-text",
    neutral: "bg-text-secondary",
};

/* ─── Component ─── */
export function Badge({ className, variant = "neutral", dot = false, children, ...props }) {
    return (
        <span
            className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight",
                "transition-colors duration-200",
                variants[variant] || variants.neutral,
                className
            )}
            {...props}
        >
            {dot && (
                <span
                    className={cn("h-1.5 w-1.5 rounded-full", dotColors[variant] || dotColors.neutral)}
                    aria-hidden="true"
                />
            )}
            {children}
        </span>
    );
}
