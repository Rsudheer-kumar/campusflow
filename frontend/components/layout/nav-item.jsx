"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function NavItem({ item, onClick, className }) {
  const pathname = usePathname();
  const isActive =
    pathname === item.href ||
    (item.href !== "/dashboard" &&
      (pathname === item.href || pathname.startsWith(`${item.href}/`)));

  return (
    <Link
      href={item.href}
      prefetch={item.href === "/dashboard"}
      onClick={onClick}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "relative flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-all duration-150 outline-none cursor-pointer",
        "focus-visible:ring-1 focus-visible:ring-[var(--dash-text)]/40",
        isActive
          ? "bg-[var(--dash-nav-active-bg)] border border-[var(--dash-nav-active-border)] text-[var(--dash-nav-active-text)] font-semibold shadow-xs"
          : "border border-transparent text-[var(--dash-text-secondary)] hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)] hover:border-[var(--dash-border)]",
        className
      )}
    >
      {/* Subtle left accent bar on active pill */}
      {isActive && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-[3px] rounded-r-full bg-[var(--dash-nav-active-text)]"
        />
      )}

      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "shrink-0 transition-colors",
            isActive ? "text-[var(--dash-nav-active-text)]" : "text-[var(--dash-text-secondary)]"
          )}
          aria-hidden="true"
        >
          {item.icon}
        </span>
        <span className="tracking-tight">{item.label}</span>
      </div>

      {item.badge && (
        <span
          className={cn(
            "flex h-5 items-center justify-center rounded-full px-2 text-[10px] font-mono font-semibold border border-[var(--dash-border)] bg-[var(--dash-card)]",
            isActive ? "text-[var(--dash-text)]" : "text-[var(--dash-text-meta)]"
          )}
        >
          {item.badge}
        </span>
      )}
    </Link>
  );
}
