"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Globe, User, Settings, GraduationCap, UserCheck, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export function UserMenu() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef(null);
  const { user, logout, switchRole, isLoading } = useAuth();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Close on click outside (unconditionally at top level)
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Handle escape key (unconditionally at top level)
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e) {
      if (e.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Conditional returns AFTER all hooks have executed
  if (!mounted || isLoading) {
    return <div className="h-9 w-9 rounded-full bg-surface-2 animate-pulse" />;
  }

  if (!user) {
    return (
      <Link href="/signin">
        <Button size="sm" variant="primary" className="text-xs font-medium">
          Sign In
        </Button>
      </Link>
    );
  }

  const initials = user?.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "CF";

  const primaryRole = user?.roles?.[0] || "STUDENT";

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-label="Open user menu"
        className={cn(
          "flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dash-card)] border border-[var(--dash-border)] shadow-sm outline-none transition-all duration-150",
          "focus-visible:ring-1 focus-visible:ring-[var(--dash-text)]/40",
          isOpen
            ? "ring-1 ring-[var(--dash-border-hover)] bg-[var(--dash-card-hover)]"
            : "hover:bg-[var(--dash-card-hover)] hover:border-[var(--dash-border-hover)]"
        )}
      >
        <span className="text-xs font-bold text-[var(--dash-text)] font-mono">{initials}</span>
      </button>

      {isOpen && (
        <div
          className="absolute right-0 top-full mt-2 w-72 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-card)] py-1.5 shadow-[var(--dash-card-shadow)] z-50 origin-top-right focus:outline-none"
          role="menu"
          aria-orientation="vertical"
          style={{ animation: "fade-in var(--transition-fast) ease-out forwards" }}
        >
          {/* User Info Header */}
          <div className="border-b border-[var(--dash-chrome-border)] px-4 py-2.5">
            <p className="text-sm font-semibold text-[var(--dash-text)] tracking-tight">{user?.name || "CampusFlow User"}</p>
            <p className="truncate text-xs text-[var(--dash-text-secondary)] font-mono">{user?.email || "student@campusflow.edu"}</p>
            <span className="mt-1.5 inline-flex items-center rounded-md border border-[var(--dash-border)] bg-[var(--dash-card-subtle)] px-2 py-0.5 text-[10px] font-mono font-medium text-[var(--dash-text)] uppercase tracking-wider">
              {primaryRole}
            </span>
          </div>

          {/* Switch Demo Identity */}
          <div className="border-b border-[var(--dash-chrome-border)] p-2">
            <p className="text-[10px] font-semibold text-[var(--dash-text-meta)] uppercase tracking-wider mb-1.5 px-1">
              Switch Demo Identity
            </p>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={async () => {
                  await switchRole("STUDENT");
                  setIsOpen(false);
                }}
                className={cn(
                  "flex flex-col items-center justify-center p-2 rounded-lg text-xs transition-colors",
                  primaryRole === "STUDENT"
                    ? "bg-[var(--dash-nav-active-bg)] text-[var(--dash-nav-active-text)] border border-[var(--dash-nav-active-border)] font-semibold"
                    : "text-[var(--dash-text-secondary)] hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)]"
                )}
              >
                <GraduationCap className="h-4 w-4 mb-1" />
                <span className="text-[11px]">Student</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await switchRole("FACULTY");
                  setIsOpen(false);
                }}
                className={cn(
                  "flex flex-col items-center justify-center p-2 rounded-lg text-xs transition-colors",
                  primaryRole === "FACULTY"
                    ? "bg-[var(--dash-nav-active-bg)] text-[var(--dash-nav-active-text)] border border-[var(--dash-nav-active-border)] font-semibold"
                    : "text-[var(--dash-text-secondary)] hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)]"
                )}
              >
                <UserCheck className="h-4 w-4 mb-1" />
                <span className="text-[11px]">Faculty</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await switchRole("ADMIN");
                  setIsOpen(false);
                }}
                className={cn(
                  "flex flex-col items-center justify-center p-2 rounded-lg text-xs transition-colors",
                  primaryRole === "ADMIN" || primaryRole === "FACILITY_MANAGER"
                    ? "bg-[var(--dash-nav-active-bg)] text-[var(--dash-nav-active-text)] border border-[var(--dash-nav-active-border)] font-semibold"
                    : "text-[var(--dash-text-secondary)] hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)]"
                )}
              >
                <Shield className="h-4 w-4 mb-1" />
                <span className="text-[11px]">Admin</span>
              </button>
            </div>
          </div>

          {/* Menu Items */}
          <div className="p-1 space-y-0.5">
            <Link
              href="/dashboard/settings"
              prefetch={true}
              onClick={() => setIsOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--dash-text-secondary)] outline-none transition-colors hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)] focus:bg-[var(--dash-card-hover)] focus:text-[var(--dash-text)]"
              role="menuitem"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              Settings & Profile
            </Link>
            <Link
              href="/"
              prefetch={true}
              onClick={() => setIsOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--dash-text-secondary)] outline-none transition-colors hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)] focus:bg-[var(--dash-card-hover)] focus:text-[var(--dash-text)]"
              role="menuitem"
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
              Landing Page
            </Link>
          </div>

          <div className="border-t border-[var(--dash-chrome-border)] p-1">
            <button
              onClick={async () => {
                setIsOpen(false);
                await logout();
                router.push("/dashboard");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-rose-500 outline-none transition-colors hover:bg-rose-500/10 focus:bg-rose-500/10"
              role="menuitem"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
