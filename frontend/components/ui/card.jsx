import { forwardRef } from "react";
import { cn } from "@/lib/utils";

/* ─── Monochromatic Variant maps ─── */
const variantStyles = {
    default: "surface rounded-[var(--radius-lg)] border border-border shadow-sm",
    elevated: "surface-elevated rounded-[var(--radius-lg)] border border-border",
    interactive: [
        "surface rounded-[var(--radius-lg)] border border-border",
        "transition-all duration-200 ease-out",
        "hover:border-foreground/40 hover:shadow-md",
        "hover:-translate-y-0.5",
        "cursor-pointer",
    ].join(" "),
};

/* ─── Component ─── */
const Card = forwardRef(({ className, variant = "default", noPadding = false, children, ...props }, ref) => {
    return (
        <div ref={ref} className={cn(variantStyles[variant], !noPadding && "p-5", className)} {...props}>
            {children}
        </div>
    );
});
Card.displayName = "Card";

/* ─── Sub-components ─── */
const CardHeader = forwardRef(({ className, ...props }, ref) => (
    <div ref={ref} className={cn("mb-4", className)} {...props} />
));
CardHeader.displayName = "CardHeader";

const CardTitle = forwardRef(({ className, ...props }, ref) => (
    <h3 ref={ref} className={cn("text-base font-semibold text-foreground tracking-tight", className)} {...props} />
));
CardTitle.displayName = "CardTitle";

const CardDescription = forwardRef(({ className, ...props }, ref) => (
    <p ref={ref} className={cn("mt-1 text-sm text-muted leading-relaxed", className)} {...props} />
));
CardDescription.displayName = "CardDescription";

const CardContent = forwardRef(({ className, ...props }, ref) => (
    <div ref={ref} className={cn(className)} {...props} />
));
CardContent.displayName = "CardContent";

const CardFooter = forwardRef(({ className, ...props }, ref) => (
    <div ref={ref} className={cn("mt-4 flex items-center gap-3 border-t border-border/50 pt-3", className)} {...props} />
));
CardFooter.displayName = "CardFooter";

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter };
