"use client";
import Link from "next/link";
import { Fragment } from "react";
import { usePathname } from "next/navigation";
import { useCalendarSidebar } from "./calendar-sidebar-context";
import { Menu } from "lucide-react";
import { mainNavItems, bottomNavItems } from "@/lib/navigation";
import { NavItem } from "./nav-item";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";

export function SidebarContent({ onItemClick, onCloseDesktop, className }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const { setMobileSlot, setDesktopSlot, setCalendarExpanded } = useCalendarSidebar();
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
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--dash-chrome-border)] px-4">
        {onCloseDesktop && (
          <button
            type="button"
            onClick={onCloseDesktop}
            title="Close menu"
            aria-label="Close sidebar menu"
            className={cn(
              "hidden md:flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--dash-border)] bg-[var(--dash-card)] text-[var(--dash-text-secondary)] transition-colors outline-none",
              "hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)] active:scale-95",
              "focus-visible:ring-1 focus-visible:ring-[var(--dash-text)]/40"
            )}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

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
        {visibleMainItems.map((item) => {
          const calendar = item.href === "/dashboard/calendar";
          return (
            <Fragment key={item.href}>
              <NavItem item={item} onClick={calendar ? () => setCalendarExpanded(true) : onItemClick} />
              {calendar && pathname === item.href && (
                <div ref={onItemClick ? setMobileSlot : setDesktopSlot} />
              )}
            </Fragment>
          );
        })}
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
