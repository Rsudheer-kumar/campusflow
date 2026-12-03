import Link from "next/link";
import { Bell, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "./user-menu";

export function Navbar({ onOpenMobileMenu, isDesktopSidebarOpen = true, onOpenDesktopSidebar, className, ...props }) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-[var(--dash-chrome-border)] bg-[var(--dash-chrome)]/95 px-4 backdrop-blur-md md:px-6 transition-colors duration-200",
        className
      )}
      {...props}
    >
      {/* Left Branding / Menu triggers */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileMenu}
          aria-label="Open mobile navigation"
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg text-[var(--dash-text-secondary)] transition-colors outline-none md:hidden",
            "hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)] border border-[var(--dash-border)] active:scale-95",
            "focus-visible:ring-1 focus-visible:ring-[var(--dash-text)]/40"
          )}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Mobile Logo Only */}
        <Link
          href="/"
          prefetch={true}
          className="flex items-center gap-2 md:hidden outline-none rounded focus-visible:ring-1 focus-visible:ring-[var(--dash-text)]/40"
          aria-label="Return to CampusFlow Home"
        >
          <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] font-bold text-xs shadow-sm">
            CF
          </div>
          <span className="text-base font-semibold tracking-tight text-[var(--dash-text)]">
            CampusFlow
          </span>
        </Link>

        {/* Desktop Re-open Menu Button + Branding (shown when sidebar is closed) */}
        {!isDesktopSidebarOpen && (
          <div className="hidden md:flex items-center gap-3">
            {onOpenDesktopSidebar && (
              <button
                type="button"
                onClick={onOpenDesktopSidebar}
                title="Open menu"
                aria-label="Open sidebar menu"
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--dash-border)] bg-[var(--dash-card)] text-[var(--dash-text-secondary)] transition-colors outline-none",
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
              className="flex items-center gap-2 outline-none rounded focus-visible:ring-1 focus-visible:ring-[var(--dash-text)]/40 group"
              aria-label="Return to CampusFlow Home"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] font-bold text-xs shadow-sm">
                CF
              </div>
              <span className="text-base font-semibold tracking-tight text-[var(--dash-text)]">
                CampusFlow
              </span>
            </Link>
          </div>
        )}
      </div>

      {/* Right side actions */}
      <div className="ml-auto flex items-center gap-2 sm:gap-3.5">
        <ThemeToggle className="!h-8 !w-8 !bg-[var(--dash-card)] !border-[var(--dash-border)] !text-[var(--dash-text-secondary)] hover:!bg-[var(--dash-card-hover)] hover:!border-[var(--dash-border-hover)] hover:!text-[var(--dash-text)]" />

        <div
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dash-card)] border border-[var(--dash-border)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] hover:border-[var(--dash-border-hover)] cursor-default select-none transition-colors"
          title="No unread notifications"
          aria-label="Notifications (No unread notifications)"
          role="status"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
        </div>

        <div className="mx-0.5 h-4 w-px bg-[var(--dash-chrome-border)]" aria-hidden="true" />

        <UserMenu />
      </div>
    </header>
  );
}
