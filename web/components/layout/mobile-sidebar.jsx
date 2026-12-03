"use client";
import { useEffect, useRef, useCallback } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SidebarContent } from "./sidebar-content";

export function MobileSidebar({ open, onClose }) {
  const panelRef = useRef(null);

  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === "Escape") onClose();
    },
    [onClose]
  );

  useEffect(() => {
    if (!open) return;
    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, handleKeyDown]);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    const focusable = panelRef.current.querySelector(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    focusable?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Mobile Navigation">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        aria-hidden="true"
        onClick={onClose}
        style={{ animation: "overlay-show var(--transition-fast) ease-out forwards" }}
      />

      <div
        ref={panelRef}
        className={cn(
          "fixed bottom-0 left-0 top-0 flex w-[280px] max-w-[85vw] flex-col overflow-hidden bg-[var(--dash-chrome)] border-r border-[var(--dash-chrome-border)] shadow-2xl",
          "focus:outline-none"
        )}
        style={{
          animation: "slide-right var(--transition-base) ease-out forwards",
        }}
      >
        <SidebarContent onItemClick={onClose} />

        <button
          onClick={onClose}
          aria-label="Close navigation menu"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[var(--dash-text-secondary)] outline-none transition-colors hover:bg-[var(--dash-card-hover)] hover:text-[var(--dash-text)] focus-visible:ring-2 focus-visible:ring-[var(--dash-text)]/40"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
          @keyframes slide-right {
            from { transform: translateX(-100%); }
            to { transform: translateX(0); }
          }
        `,
        }}
      />
    </div>
  );
}
