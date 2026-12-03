"use client";

import React, { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { Bell, Heart, Home, PlusCircle, User } from "lucide-react";

/**
 * Tiny internal class-name joiner so this component remains 100% self-contained.
 */
function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

/**
 * Self-contained DOM theme observer so SpotlightNavbar seamlessly tracks
 * light ("Warm Alabaster & Linen") and dark ("Warm Obsidian & Umber") modes
 * when tone="auto".
 */
function getIsDarkFromDom() {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  if (root.classList.contains("dark") || root.getAttribute("data-theme") === "dark") {
    return true;
  }
  if (root.classList.contains("light") || root.getAttribute("data-theme") === "light") {
    return false;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return false;
}

function subscribeDomTheme(callback) {
  if (typeof document === "undefined") return () => {};
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "data-theme"],
  });
  const media =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
  if (media) media.addEventListener("change", callback);
  return () => {
    observer.disconnect();
    if (media) media.removeEventListener("change", callback);
  };
}

/**
 * Converts a 3- or 6-digit hex color string into an "r, g, b" triplet string.
 * Falls back gracefully to warm amber (#d97706 -> "217, 119, 6").
 */
function hexToRgb(hex, fallback = "217, 119, 6") {
  if (typeof hex !== "string") return fallback;
  const normalized = hex.trim().replace(/^#/, "");

  if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
    const r = parseInt(normalized[0] + normalized[0], 16);
    const g = parseInt(normalized[1] + normalized[1], 16);
    const b = parseInt(normalized[2] + normalized[2], 16);
    return `${r}, ${g}, ${b}`;
  }

  if (/^[0-9a-fA-F]{6}$/.test(normalized)) {
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  }

  return fallback;
}

/**
 * Default 5 navigation items with clean outline lucide-react icons stacked
 * directly above crisp labels.
 */
export const DEFAULT_SPOTLIGHT_ITEMS = [
  { id: "home", label: "Home", icon: Home },
  { id: "likes", label: "Likes", icon: Heart },
  { id: "create", label: "Create", icon: PlusCircle },
  { id: "profile", label: "Profile", icon: User },
  { id: "alerts", label: "Alerts", icon: Bell },
];

/**
 * SpotlightNavbar
 *
 * Self-contained Apple/Stripe-inspired warm editorial glassmorphism pill
 * navigation bar with a glowing top emitter bar and volumetric light cone
 * that glide fluidly across items on hover and selection.
 *
 * @param {object} props
 * @param {Array<{ id: string, label: string, icon?: React.ComponentType | React.ReactNode, href?: string, disabled?: boolean }>} [props.items]
 * @param {string} [props.activeId] - Controlled active tab id.
 * @param {string} [props.defaultActiveId] - Initial active tab id when uncontrolled.
 * @param {(id: string, item: object, event: React.SyntheticEvent) => void} [props.onChange] - Callback fired when active item changes.
 * @param {"auto" | "dark" | "light"} [props.tone="dark"] - Theme behavior ("auto" follows Warm Alabaster/Obsidian root theme).
 * @param {string} [props.accentColor] - Optional hex override for top emitter bar and beam.
 * @param {string} [props.secondaryColor] - Optional secondary hex tint blended into the volumetric cone.
 * @param {string} [props.layoutId="spotlight-indicator"] - Unique Framer Motion layoutId for shared-element glide.
 * @param {boolean} [props.embedded=false] - When true, sits flush inside a parent navbar capsule without extra pill borders.
 * @param {string} [props.ariaLabel="Primary navigation"] - Accessible label for the tablist.
 * @param {string} [props.className] - Extra classes applied to the outer container.
 */
export function SpotlightNavbar({
  items = DEFAULT_SPOTLIGHT_ITEMS,
  activeId,
  defaultActiveId,
  onChange,
  tone = "dark",
  accentColor,
  secondaryColor,
  layoutId = "spotlight-indicator",
  embedded = false,
  ariaLabel = "Primary navigation",
  className,
}) {
  const prefersReducedMotion = useReducedMotion();
  const isDomDark = useSyncExternalStore(
    subscribeDomTheme,
    getIsDarkFromDom,
    () => false
  );
  const tabRefs = useRef([]);

  const [internalActiveId, setInternalActiveId] = useState(
    () => defaultActiveId ?? items[0]?.id ?? ""
  );
  const [hoveredId, setHoveredId] = useState(null);

  const isDarkSurface =
    tone === "dark" ? true : tone === "light" ? false : isDomDark;

  // Warm amber/honey editorial light source (zero blue undertones)
  const resolvedAccent =
    accentColor ?? (isDarkSurface ? "#f59e0b" : "#b45309");
  const resolvedSecondary =
    secondaryColor ?? (isDarkSurface ? "#fbbf24" : "#d97706");
  const emitterCore = isDarkSurface ? "#FAF8F5" : "#FFFBEB";

  const accentRgb = hexToRgb(
    resolvedAccent,
    isDarkSurface ? "245, 158, 11" : "180, 83, 9"
  );
  const secondaryRgb = hexToRgb(
    resolvedSecondary,
    isDarkSurface ? "251, 191, 36" : "217, 119, 6"
  );

  const isControlled = activeId !== undefined;
  const resolvedActiveId = isControlled ? activeId : internalActiveId;
  const hasActiveMatch = items.some((item) => item.id === resolvedActiveId);
  const spotlightTargetId = hoveredId ?? (hasActiveMatch ? resolvedActiveId : null);

  const indicatorTransition = prefersReducedMotion
    ? { duration: 0.14, ease: [0.22, 1, 0.36, 1] }
    : { type: "spring", stiffness: 420, damping: 32, mass: 0.85 };

  const selectItem = useCallback(
    (item, event) => {
      if (!item || item.disabled) return;
      if (!isControlled) {
        setInternalActiveId(item.id);
      }
      onChange?.(item.id, item, event);
    },
    [isControlled, onChange]
  );

  /**
   * Full ARIA tablist keyboard navigation (ArrowLeft, ArrowRight, Home, End).
   */
  const handleKeyDown = useCallback(
    (event) => {
      if (!items.length) return;
      const focusedIndex = tabRefs.current.findIndex(
        (el) => el === document.activeElement
      );
      const activeIndex = items.findIndex((item) => item.id === resolvedActiveId);
      const currentIndex =
        focusedIndex >= 0 ? focusedIndex : Math.max(0, activeIndex);

      let nextIndex = currentIndex;

      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        nextIndex = (currentIndex + 1) % items.length;
        while (items[nextIndex]?.disabled && nextIndex !== currentIndex) {
          nextIndex = (nextIndex + 1) % items.length;
        }
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        nextIndex = (currentIndex - 1 + items.length) % items.length;
        while (items[nextIndex]?.disabled && nextIndex !== currentIndex) {
          nextIndex = (nextIndex - 1 + items.length) % items.length;
        }
      } else if (event.key === "Home") {
        event.preventDefault();
        nextIndex = items.findIndex((item) => !item.disabled);
      } else if (event.key === "End") {
        event.preventDefault();
        const revIndex = [...items].reverse().findIndex((item) => !item.disabled);
        nextIndex = revIndex >= 0 ? items.length - 1 - revIndex : -1;
      } else {
        return;
      }

      if (nextIndex >= 0 && nextIndex < items.length && !items[nextIndex]?.disabled) {
        const nextItem = items[nextIndex];
        tabRefs.current[nextIndex]?.focus();
        selectItem(nextItem, event);
      }
    },
    [items, resolvedActiveId, selectItem]
  );

  const pillSurfaceStyle = embedded
    ? { "--spotlight-ring": `rgba(${accentRgb}, 0.72)` }
    : isDarkSurface
    ? {
        "--spotlight-ring": `rgba(${accentRgb}, 0.72)`,
        backgroundColor: "rgba(28, 23, 20, 0.78)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        border: "1px solid #2E2621",
        boxShadow:
          "0 16px 40px -12px rgba(8, 5, 3, 0.65), 0 4px 16px -4px rgba(8, 5, 3, 0.4), inset 0 1px 0 rgba(245, 240, 235, 0.08)",
      }
    : {
        "--spotlight-ring": `rgba(${accentRgb}, 0.72)`,
        backgroundColor: "rgba(242, 239, 233, 0.78)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        border: "1px solid #E5E0D8",
        boxShadow:
          "0 14px 36px -10px rgba(28, 23, 20, 0.14), 0 4px 12px -4px rgba(28, 23, 20, 0.08), inset 0 1px 0 rgba(250, 248, 245, 0.65)",
      };

  const renderIcon = (icon, isLit) => {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    const IconComponent = icon;
    return (
      <IconComponent
        className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px] transition-transform duration-200"
        strokeWidth={isLit ? 2 : 1.65}
        aria-hidden="true"
      />
    );
  };

  return (
    <LayoutGroup id={`${layoutId}-group`}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={handleKeyDown}
        onMouseLeave={() => setHoveredId(null)}
        style={pillSurfaceStyle}
        className={cx(
          "relative inline-flex items-stretch select-none transition-colors duration-200",
          embedded
            ? "h-full bg-transparent"
            : "rounded-full overflow-hidden px-2.5 sm:px-3.5 max-w-full",
          className
        )}
      >
        {/* Subtle top rim reflection hairline for standalone glass pill */}
        {!embedded && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-px"
            style={{
              background: isDarkSurface
                ? "linear-gradient(90deg, transparent, rgba(245, 240, 235, 0.16), transparent)"
                : "linear-gradient(90deg, transparent, rgba(28, 25, 23, 0.12), transparent)",
            }}
          />
        )}

        {items.map((item, index) => {
          const isActive = item.id === resolvedActiveId;
          const isLit = item.id === spotlightTargetId;
          const isHovered = item.id === hoveredId;
          const isFocusFallback = !hasActiveMatch && index === 0;
          const MotionElement = item.href ? motion.a : motion.button;

          // Theme-locked foreground tones (Zero cool grey, WCAG AA/AAA compliant)
          const labelColor = isDarkSurface
            ? isLit
              ? "#F5F0EB"
              : isActive
              ? "rgba(245, 240, 235, 0.92)"
              : isHovered
              ? "rgba(245, 240, 235, 0.85)"
              : "#B8AEA4"
            : isLit
            ? "#1C1917"
            : isActive
            ? "#1C1917"
            : isHovered
            ? "#1C1917"
            : "#57534E";

          const dropGlow = isLit
            ? isDarkSurface
              ? `drop-shadow(0 0 8px rgba(${accentRgb}, 0.55))`
              : `drop-shadow(0 0 6px rgba(${accentRgb}, 0.25))`
            : "none";

          return (
            <MotionElement
              key={item.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`${layoutId}-tab-${item.id}`}
              role="tab"
              href={item.href || undefined}
              type={item.href ? undefined : "button"}
              disabled={!item.href && item.disabled ? true : undefined}
              aria-disabled={item.disabled || undefined}
              aria-selected={isActive}
              aria-current={item.href && isActive ? "page" : undefined}
              tabIndex={isActive || isFocusFallback ? 0 : -1}
              whileTap={
                prefersReducedMotion || item.disabled ? undefined : { scale: 0.96 }
              }
              onMouseEnter={() => {
                if (!item.disabled) setHoveredId(item.id);
              }}
              onClick={(event) => {
                if (item.disabled) {
                  event.preventDefault();
                  return;
                }
                selectItem(item, event);
              }}
              className={cx(
                "group relative flex flex-col items-center justify-center gap-1 outline-none transition-colors duration-200",
                "min-h-[48px] sm:min-h-[54px] min-w-[58px] sm:min-w-[74px] px-2.5 sm:px-4 pt-2.5 pb-2",
                "focus-visible:shadow-[inset_0_0_0_2px_var(--spotlight-ring)] focus-visible:rounded-xl",
                item.disabled
                  ? "cursor-not-allowed opacity-40"
                  : "cursor-pointer"
              )}
            >
              {/* Animated Spotlight Indicator (Top Emitter Bar + Volumetric Cone) */}
              {isLit && (
                <motion.span
                  layoutId={layoutId}
                  layout="position"
                  aria-hidden="true"
                  transition={indicatorTransition}
                  className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center"
                >
                  {/* Crisp glowing top emitter bar pinned to top: 0 */}
                  <span
                    className="relative z-20 block h-[2px] w-8 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, ${resolvedAccent} 0%, ${emitterCore} 50%, ${resolvedAccent} 100%)`,
                      boxShadow: isDarkSurface
                        ? `0 0 8px 1px rgba(${accentRgb}, 0.78), 0 0 18px 3px rgba(${accentRgb}, 0.42), 0 1px 4px rgba(245, 240, 235, 0.55)`
                        : `0 0 8px 1px rgba(${accentRgb}, 0.45), 0 0 14px 2px rgba(${secondaryRgb}, 0.25)`,
                    }}
                  />

                  {/* Downward-flaring volumetric light cone */}
                  <span
                    className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-full w-[72px]"
                    style={{
                      clipPath: "polygon(25% 0%, 75% 0%, 100% 100%, 0% 100%)",
                      background: isDarkSurface
                        ? `linear-gradient(180deg, rgba(${accentRgb}, 0.34) 0%, rgba(${secondaryRgb}, 0.14) 55%, rgba(${accentRgb}, 0) 100%)`
                        : `linear-gradient(180deg, rgba(${accentRgb}, 0.22) 0%, rgba(${secondaryRgb}, 0.08) 58%, rgba(${accentRgb}, 0) 100%)`,
                    }}
                  />

                  {/* Soft radial atmospheric bloom directly under emitter */}
                  <span
                    className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[72%] w-16"
                    style={{
                      background: isDarkSurface
                        ? `radial-gradient(ellipse 68% 75% at 50% 0%, rgba(${accentRgb}, 0.24) 0%, transparent 100%)`
                        : `radial-gradient(ellipse 68% 75% at 50% 0%, rgba(${accentRgb}, 0.16) 0%, transparent 100%)`,
                    }}
                  />
                </motion.span>
              )}

              {/* Icon & Label Content */}
              <span
                className="relative z-10 flex flex-col items-center justify-center gap-1 transition-[color,filter,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  color: labelColor,
                  filter: dropGlow,
                }}
              >
                {renderIcon(item.icon, isLit || isActive)}
                <span className="text-[11px] sm:text-[12px] font-medium tracking-[0.01em] leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </span>
            </MotionElement>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

export default SpotlightNavbar;
