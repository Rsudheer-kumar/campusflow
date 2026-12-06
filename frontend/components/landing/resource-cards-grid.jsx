"use client";

import React, { useState, useEffect, useCallback } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function ResourceCardsGrid({
  items = [],
  meta = "01 / Unified Platform",
  title = "Unified platform for all resources",
  subtitle = "Replace fragmented systems with one intuitive, modern ecosystem designed to optimize space and equipment utilization.",
  className,
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState(null);
  // Keep the first client render identical to the server render. The viewport is
  // only available after hydration, so read it from an effect instead of render.
  const [viewportWidth, setViewportWidth] = useState(null);
  const totalItems = items.length;

  useEffect(() => {
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);
    updateViewportWidth();
    window.addEventListener("resize", updateViewportWidth);
    return () => window.removeEventListener("resize", updateViewportWidth);
  }, []);

  const nextCard = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % totalItems);
  }, [totalItems]);

  const prevCard = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + totalItems) % totalItems);
  }, [totalItems]);

  useEffect(() => {
    if (isPaused || totalItems <= 1) return;
    const interval = setInterval(nextCard, 5000);
    return () => clearInterval(interval);
  }, [isPaused, totalItems, nextCard]);

  const handleTouchStart = (e) => {
    setTouchStartX(e.touches[0].clientX);
    setIsPaused(true);
  };

  const handleTouchEnd = (e) => {
    if (touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const deltaX = touchEndX - touchStartX;
    if (Math.abs(deltaX) > 40) {
      if (deltaX < 0) {
        nextCard();
      } else {
        prevCard();
      }
    }
    setTouchStartX(null);
    setIsPaused(false);
  };

  return (
    <div
      className={cn(
        "relative w-full py-16 md:py-20 overflow-hidden select-none",
        className
      )}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-label="Campus Resources Capabilities Carousel"
    >
      {/* Header Info */}
      <div className="container mx-auto px-4 md:px-6 relative z-30 text-center max-w-3xl mx-auto mb-10 md:mb-12 pointer-events-auto">
        <span className="text-xs font-mono font-semibold tracking-widest text-text-secondary uppercase mb-3 block">
          {meta}
        </span>

        <h2 className="text-3xl md:text-5xl font-extrabold tracking-tight text-text-primary mb-4 leading-[1.12]">
          {title}
        </h2>

        <p className="text-base md:text-lg text-text-secondary max-w-2xl mx-auto leading-relaxed">
          {subtitle}
        </p>
      </div>

      {/* 3D Orbit Carousel Stage */}
      <div className="relative w-full max-w-6xl mx-auto h-[460px] sm:h-[480px] md:h-[500px] flex items-center justify-center">
        {/* Navigation Arrow Left */}
        <button
          type="button"
          onClick={prevCard}
          className="absolute left-2 sm:left-4 md:left-8 z-40 p-2.5 rounded-full bg-btn-primary-bg border border-border-ghost text-btn-primary-text hover:bg-transparent hover:text-text-primary shadow-md transition-all duration-200 active:scale-95 cursor-pointer focus-visible:outline-1.5 focus-visible:outline-text-primary"
          aria-label="Previous capability card"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        {/* Navigation Arrow Right */}
        <button
          type="button"
          onClick={nextCard}
          className="absolute right-2 sm:right-4 md:right-8 z-40 p-2.5 rounded-full bg-btn-primary-bg border border-border-ghost text-btn-primary-text hover:bg-transparent hover:text-text-primary shadow-md transition-all duration-200 active:scale-95 cursor-pointer focus-visible:outline-1.5 focus-visible:outline-text-primary"
          aria-label="Next capability card"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        {/* Cards Carousel Container */}
        <div className="relative w-full h-full flex items-center justify-center perspective-[1200px]">
          {items.map((item, idx) => {
            const rawDiff = idx - activeIndex;
            let diff = rawDiff;
            if (rawDiff > totalItems / 2) diff = rawDiff - totalItems;
            if (rawDiff < -totalItems / 2) diff = rawDiff + totalItems;

            const isFront = diff === 0;
            const angle = (diff * (2 * Math.PI)) / totalItems;

            const isFlank = Math.abs(diff) === 1;
            const isFar = Math.abs(diff) === 2;
            const isBack = Math.abs(diff) >= 3;

            const z = Math.cos(angle);
            const depth = (z + 1) / 2;

            const Rx = viewportWidth !== null && viewportWidth < 640
              ? 150
              : viewportWidth !== null && viewportWidth < 1024
                ? 250
                : 350;
            const x = Math.sin(angle) * Rx;
            const y = (1 - depth) * -16;
            const scale = isFront ? 1 : isFlank ? 0.88 : isFar ? 0.76 : 0.65;
            const opacity = isFront ? 1 : isFlank ? 0.86 : isFar ? 0.52 : 0.14;
            const blur = isFront ? 0 : isFlank ? 0 : isFar ? 0.5 : 1;
            const zIndex = Math.round(depth * 50);
            const rotateY = diff * -9;

            return (
              <div
                key={item.title || idx}
                onClick={() => {
                  if (!isFront) {
                    setActiveIndex(idx);
                  }
                }}
                className={cn(
                  "group absolute flex flex-col justify-between rounded-2xl p-6 sm:p-7 md:p-8",
                  "w-[300px] sm:w-[340px] md:w-[380px] h-[330px] sm:h-[350px]",
                  "cursor-pointer transition-[transform,opacity,filter,background-color,border-color,box-shadow] duration-300 ease-out select-none overflow-hidden",
                  "bg-bg-surface text-text-primary",
                  isFront
                    ? "border border-border-ghost shadow-[0_24px_56px_-14px_rgba(28,23,20,0.18)] dark:shadow-[0_25px_60px_-15px_rgba(8,5,3,0.65)] ring-1 ring-text-primary/15"
                    : isFlank
                    ? "border border-border-subtle hover:border-border-ghost shadow-[0_14px_32px_rgba(28,23,20,0.08)] dark:shadow-[0_15px_35px_rgba(8,5,3,0.45)]"
                    : "border border-border-subtle shadow-sm"
                )}
                style={{
                  transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)}) rotateY(${rotateY.toFixed(1)}deg)`,
                  left: "50%",
                  top: "50%",
                  opacity: opacity.toFixed(2),
                  filter: blur > 0 ? `blur(${blur.toFixed(1)}px)` : "none",
                  zIndex,
                  pointerEvents: isBack ? "none" : "auto",
                }}
              >
                {/* Warm Editorial Top Highlight */}
                <div
                  className={cn(
                    "absolute inset-x-0 top-0 h-[1.5px] pointer-events-none transition-opacity duration-200",
                    isFront ? "bg-text-primary/65 opacity-100" : "bg-border-subtle opacity-50"
                  )}
                />

                {/* Top Info: Index & Icon */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-mono font-bold tracking-widest text-text-secondary">
                      0{idx + 1}
                    </span>
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-bg-primary border border-border-subtle text-text-primary shadow-xs transition-transform duration-200 group-hover:scale-105">
                      {item.icon}
                    </div>
                  </div>

                  {/* Card Title */}
                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-text-primary mb-1.5 leading-snug">
                    {item.title}
                  </h3>

                  {/* Category Tag */}
                  <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-text-secondary mb-3">
                    {item.tag || "Core Capability"}
                  </p>

                  {/* Description */}
                  <p className="text-xs sm:text-sm leading-relaxed text-text-secondary font-normal">
                    {item.desc}
                  </p>
                </div>

                {/* Bottom CTA Bar */}
                <div className="pt-4 mt-auto border-t border-border-subtle flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wider uppercase text-text-primary flex items-center gap-2 transition-colors">
                    {item.linkText || "View Capability"}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </span>
                  <div className="h-1.5 w-1.5 rounded-full bg-text-primary" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pagination Indicators / Direct Selection Dots */}
      <div className="relative z-30 flex items-center justify-center gap-2 mt-4">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-bg-surface border border-border-subtle shadow-sm backdrop-blur-md">
          {items.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActiveIndex(i)}
              className={cn(
                "h-1.5 rounded-full transition-all duration-200 cursor-pointer",
                activeIndex === i
                  ? "w-6 bg-text-primary"
                  : "w-1.5 bg-text-secondary/35 hover:bg-text-secondary"
              )}
              aria-label={`Jump to resource card ${i + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default ResourceCardsGrid;
