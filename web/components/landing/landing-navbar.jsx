"use client";

import Link from "next/link";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Menu,
  X,
  ArrowRight,
  Home,
  Layers,
  Compass,
  Sparkles,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { SpotlightNavbar } from "@/components/ui/spotlight-navbar";
import { cn } from "@/lib/utils";

const HOME_NAV_ITEMS = [
  { id: "hero", href: "#hero", label: "Home", icon: Home },
  { id: "features", href: "#features", label: "Features", icon: Layers },
  { id: "how-it-works", href: "#how-it-works", label: "How It Works", icon: Compass },
  { id: "get-started", href: "#get-started", label: "Start", icon: Sparkles },
];

export function LandingNavbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("hero");
  const scrollLockUntilRef = useRef(0);

  // Scroll listener: updates scrolled backdrop density and tracks active section
  useEffect(() => {
    let ticking = false;

    const updateScrollState = () => {
      const isScrolled = window.scrollY > 20;
      setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));

      if (Date.now() < scrollLockUntilRef.current) {
        ticking = false;
        return;
      }

      const featuresEl = document.getElementById("features");
      const howItWorksEl = document.getElementById("how-it-works");
      const getStartedEl = document.getElementById("get-started");
      const probeY = window.scrollY + 200;
      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 40;

      if (
        (getStartedEl && probeY >= getStartedEl.offsetTop) ||
        nearBottom
      ) {
        setActiveSection("get-started");
      } else if (howItWorksEl && probeY >= howItWorksEl.offsetTop) {
        setActiveSection("how-it-works");
      } else if (featuresEl && probeY >= featuresEl.offsetTop) {
        setActiveSection("features");
      } else {
        setActiveSection("hero");
      }

      ticking = false;
    };

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(updateScrollState);
        ticking = true;
      }
    };

    window.requestAnimationFrame(updateScrollState);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const handleNavChange = useCallback((id, item, event) => {
    if (event && typeof event.preventDefault === "function") {
      event.preventDefault();
    }

    scrollLockUntilRef.current = Date.now() + 700;
    setActiveSection(id);
    setMobileMenuOpen(false);

    if (id === "hero") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const target = document.getElementById(id);
    if (target) {
      const y = Math.max(
        0,
        target.getBoundingClientRect().top + window.scrollY - 12
      );
      window.scrollTo({ top: y, behavior: "smooth" });
    } else if (item?.href) {
      window.location.hash = item.href;
    }
  }, []);

  return (
    <header className="fixed inset-x-0 top-3 md:top-4 z-50 flex flex-col items-center px-4 md:px-6 pointer-events-none transition-all duration-200">
      {/* ─── Main Floating Warm Glass Pill Capsule ─── */}
      <div
        className={cn(
          "pointer-events-auto relative w-full max-w-5xl floating-glass-navbar px-4 sm:px-6",
          scrolled && "is-scrolled"
        )}
      >
        {/* Navbar Inner Row: items-stretch allows the center spotlight bar to sit flush with top: 0 */}
        <div className="relative z-10 flex items-stretch justify-between min-h-[56px]">
          {/* ─── LEFT: Logo & Brand Name ─── */}
          <Link
            href="/"
            onClick={(e) => {
              if (window.location.pathname === "/") {
                handleNavChange("hero", HOME_NAV_ITEMS[0], e);
              }
            }}
            className="flex items-center gap-2.5 py-2.5 shrink-0 group outline-none rounded-lg focus-visible:outline-1.5 focus-visible:outline-text-primary"
            aria-label="CampusFlow Home"
          >
            <div className="h-7 w-7 rounded-lg bg-btn-primary-bg text-btn-primary-text border border-btn-primary-bg flex items-center justify-center font-bold text-xs tracking-tight shadow-xs transition-all duration-200 group-hover:scale-105">
              CF
            </div>
            <span className="font-bold text-sm tracking-tight text-text-primary transition-colors">
              CampusFlow
            </span>
          </Link>

          {/* ─── CENTER: Animated Spotlight Glass Navigation Track ─── */}
          <nav
            className="hidden md:flex items-stretch justify-center"
            aria-label="Primary Navigation"
          >
            <SpotlightNavbar
              embedded
              tone="auto"
              items={HOME_NAV_ITEMS}
              activeId={activeSection}
              onChange={handleNavChange}
              layoutId="home-navbar-spotlight"
              ariaLabel="Primary Navigation"
            />
          </nav>

          {/* ─── RIGHT: Actions ─── */}
          <div className="hidden md:flex items-center gap-2.5 py-2 shrink-0">
            <ThemeToggle className="!w-7 !h-7 !bg-bg-surface !border-border-subtle !text-text-primary hover:!bg-btn-primary-bg hover:!text-btn-primary-text hover:!border-btn-primary-bg shadow-xs transition-all duration-200" />

            <Link
              href="/signin"
              className={cn(
                "px-3.5 py-1.5 rounded-full text-xs uppercase tracking-wider font-medium text-text-secondary hover:text-text-primary border border-transparent hover:border-border-ghost transition-all duration-200 outline-none",
                "focus-visible:outline-1.5 focus-visible:outline-text-primary"
              )}
            >
              Sign In
            </Link>

            <Link href="/signin?tab=register">
              <button
                type="button"
                className={cn(
                  "group relative h-8 px-4 rounded-full cursor-pointer",
                  "bg-btn-primary-bg text-btn-primary-text border border-btn-primary-bg font-semibold text-xs tracking-wide",
                  "transition-all duration-200 ease-out shadow-sm",
                  "hover:bg-transparent hover:text-text-primary hover:border-border-ghost hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.96]",
                  "flex items-center gap-1.5 outline-none focus-visible:outline-2 focus-visible:outline-text-primary"
                )}
              >
                <span>Explore Campus</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </Link>
          </div>

          {/* ─── Mobile Controls ─── */}
          <div className="flex items-center gap-2 py-2.5 md:hidden">
            <ThemeToggle className="!w-7 !h-7 !bg-bg-surface !border-border-subtle !text-text-primary shadow-xs" />

            <button
              type="button"
              className={cn(
                "p-1.5 rounded-full text-text-primary hover:bg-bg-surface border border-border-ghost transition-colors duration-200 cursor-pointer",
                "outline-none focus-visible:outline-1.5 focus-visible:outline-text-primary"
              )}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* ─── Mobile Warm Glass Menu Card ─── */}
      {mobileMenuOpen && (
        <div
          className={cn(
            "pointer-events-auto relative mt-2.5 w-full max-w-5xl rounded-3xl p-4 shadow-xl",
            "border border-border-subtle bg-bg-glass backdrop-blur-xl md:hidden",
            "flex flex-col gap-3 transition-all duration-200 animate-fade-in"
          )}
        >
          {/* Mobile Spotlight Pill */}
          <div className="flex justify-center">
            <SpotlightNavbar
              tone="auto"
              items={HOME_NAV_ITEMS}
              activeId={activeSection}
              onChange={handleNavChange}
              layoutId="home-navbar-mobile-spotlight"
              ariaLabel="Mobile Navigation"
            />
          </div>

          <div className="h-px w-full bg-border-subtle" aria-hidden="true" />

          <div className="flex flex-col gap-2">
            <Link
              href="/signin"
              className="px-3 py-2 text-center rounded-full text-xs uppercase tracking-wider font-medium text-text-secondary hover:text-text-primary border border-border-ghost transition-colors duration-200"
              onClick={() => setMobileMenuOpen(false)}
            >
              Sign In
            </Link>

            <Link href="/signin?tab=register" onClick={() => setMobileMenuOpen(false)}>
              <button
                type="button"
                className="w-full h-9 px-4 rounded-full bg-btn-primary-bg text-btn-primary-text border border-btn-primary-bg font-semibold text-xs tracking-wide shadow-sm hover:bg-transparent hover:text-text-primary hover:border-border-ghost transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.96]"
              >
                <span>Explore Campus</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export default LandingNavbar;
