"use client";
import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";

export function AuthGuard({ children }) {
  const { user, isLoading } = useAuth();
  const [mounted, setMounted] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted && !isLoading && !user) {
      router.replace(`/signin?redirect=${encodeURIComponent(pathname || "/dashboard")}`);
    }
  }, [mounted, user, isLoading, router, pathname]);

  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen bg-[var(--dash-canvas,var(--background))] text-[var(--dash-text,var(--foreground))] flex flex-col items-center justify-center">
        <div className="h-9 w-9 rounded-full border-2 border-current border-t-transparent animate-spin mb-4 opacity-80" />
        <p className="text-xs text-[var(--dash-text-secondary,var(--muted))] tracking-wide animate-pulse">
          Authenticating university session...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[var(--dash-canvas,var(--background))] text-[var(--dash-text,var(--foreground))] flex flex-col items-center justify-center">
        <div className="h-9 w-9 rounded-full border-2 border-current border-t-transparent animate-spin mb-4 opacity-80" />
        <p className="text-xs text-[var(--dash-text-secondary,var(--muted))] tracking-wide">
          Redirecting to Sign In...
        </p>
      </div>
    );
  }

  return children;
}
