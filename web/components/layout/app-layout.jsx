"use client";
import { useState } from "react";
import { Sidebar } from "./sidebar";
import { MobileSidebar } from "./mobile-sidebar";
import { Navbar } from "./navbar";

export function AppLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--dash-canvas)] text-[var(--dash-text)] transition-colors duration-200">
      {/* Desktop Sidebar */}
      <Sidebar />

      {/* Mobile Drawer Navigation */}
      <MobileSidebar open={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--dash-canvas)] transition-colors duration-200">
        <Navbar onOpenMobileMenu={() => setIsMobileMenuOpen(true)} />

        <main className="flex-1 overflow-y-auto outline-none bg-[var(--dash-canvas)] transition-colors duration-200" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
