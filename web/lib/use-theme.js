"use client";

import { useSyncExternalStore } from "react";

/**
 * Resolves the active dark-mode state synchronously from the DOM root
 * and system color-scheme preference.
 */
function getIsDarkFromDom() {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  if (
    root.classList.contains("dark") ||
    root.getAttribute("data-theme") === "dark"
  ) {
    return true;
  }
  if (
    root.classList.contains("light") ||
    root.getAttribute("data-theme") === "light"
  ) {
    return false;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return false;
}

function subscribeTheme(callback) {
  if (typeof document === "undefined") return () => {};

  const observer = new MutationObserver(() => {
    callback();
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "data-theme"],
  });

  const mediaQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  if (mediaQuery) {
    mediaQuery.addEventListener("change", callback);
  }

  return () => {
    observer.disconnect();
    if (mediaQuery) {
      mediaQuery.removeEventListener("change", callback);
    }
  };
}

/**
 * Reactive theme hook synchronized with ThemeToggle DOM updates and OS preferences.
 * @returns {boolean} True when Dark Mode ("Warm Obsidian & Umber") is active.
 */
export function useIsDarkTheme() {
  return useSyncExternalStore(
    subscribeTheme,
    getIsDarkFromDom,
    () => false
  );
}
