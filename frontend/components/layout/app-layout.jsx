"use client";
import { useState } from "react";
import { Sidebar } from "./sidebar";
import { MobileSidebar } from "./mobile-sidebar";
import { Navbar } from "./navbar";
import { CalendarSidebarContext } from "./calendar-sidebar-context";

export function AppLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [desktopSlot, setDesktopSlot] = useState(null);
  const [mobileSlot, setMobileSlot] = useState(null);
  const [calendarExpanded, setCalendarExpanded] = useState(true);
  function toggleCalendar() {
    if (window.matchMedia("(min-width: 768px)").matches) {
      setCalendarExpanded(!isDesktopSidebarOpen || !calendarExpanded);
      setIsDesktopSidebarOpen(true);
    } else {
      setCalendarExpanded(true);
      setIsMobileMenuOpen(true);
    }
  }
  return (
    <CalendarSidebarContext.Provider value={{
      target: mobileSlot || desktopSlot, setDesktopSlot, setMobileSlot,
      calendarExpanded, setCalendarExpanded, toggleCalendar,
      closeMobile: () => setIsMobileMenuOpen(false),
    }}>
    <div className="flex h-screen w-full overflow-hidden bg-[var(--dash-canvas)] text-[var(--dash-text)] transition-colors duration-200">
      {/* Desktop Sidebar */}
      <Sidebar open={isDesktopSidebarOpen} onClose={() => setIsDesktopSidebarOpen(false)} />

      {/* Mobile Drawer Navigation */}
      <MobileSidebar open={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--dash-canvas)] transition-colors duration-200">
        <Navbar
          isDesktopSidebarOpen={isDesktopSidebarOpen}
          onOpenDesktopSidebar={() => setIsDesktopSidebarOpen(true)}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

        <main className="flex-1 overflow-y-auto outline-none bg-[var(--dash-canvas)] transition-colors duration-200" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
    </CalendarSidebarContext.Provider>
  );
}
