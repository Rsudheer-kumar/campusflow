"use client";
import Link from "next/link";
import { mainNavItems, bottomNavItems } from "@/lib/navigation";
import { NavItem } from "./nav-item";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";

export function SidebarContent({ onItemClick, className }) {
  const { user } = useAuth();
  const filterItems = (items) => {
    return items.filter((item) => {
      if (item.enabled === false) return false;
      if (!item.roles || item.roles.length === 0) return true;
      if (!user) return false;
      return item.roles.some((role) => user.roles.includes(role));
    });
  };
  const visibleMainItems = filterItems(mainNavItems);
  const visibleBottomItems = filterItems(bottomNavItems);

  return (
    <div className={cn("flex h-full flex-col bg-[var(--dash-chrome)] text-[var(--dash-text)] transition-colors duration-200", className)}>
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center border-b border-[var(--dash-chrome-border)] px-5">
        <Link
          href="/"
          prefetch={true}
          className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-[var(--dash-text)] outline-none rounded-lg focus-visible:ring-1 focus-visible:ring-[var(--dash-text)]/40 group"
          aria-label="Return to CampusFlow Home"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] font-bold text-xs tracking-tight shadow-sm transition-transform duration-200 group-hover:scale-105">
            CF
          </div>
          <span>CampusFlow</span>
        </Link>
      </div>

      {/* Main Nav */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main Navigation">
        {visibleMainItems.map((item) => (
          <NavItem key={item.label} item={item} onClick={onItemClick} />
        ))}
      </nav>

      {/* Bottom Nav */}
      {visibleBottomItems.length > 0 && (
        <div className="shrink-0 border-t border-[var(--dash-chrome-border)] p-3 space-y-1" aria-label="Secondary Navigation">
          {visibleBottomItems.map((item) => (
            <NavItem key={item.label} item={item} onClick={onItemClick} />
          ))}
        </div>
      )}
    </div>
  );
}
