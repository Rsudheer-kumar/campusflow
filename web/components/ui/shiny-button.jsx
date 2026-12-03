"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

const animationProps = {
  initial: { "--x": "100%", scale: 1 },
  animate: { "--x": "-100%", scale: 1 },
  whileTap: { scale: 0.98 },
  transition: {
    repeat: Infinity,
    repeatType: "loop",
    repeatDelay: 2,
    type: "spring",
    stiffness: 20,
    damping: 15,
    mass: 2,
    scale: {
      type: "spring",
      stiffness: 200,
      damping: 5,
      mass: 0.5,
    },
  },
};

export const ShinyButton = React.forwardRef(
  ({ children, className, ...props }, ref) => {
    return (
      <motion.button
        ref={ref}
        className={cn(
          "relative inline-flex items-center justify-center cursor-pointer rounded-lg px-8 py-3.5 font-medium tracking-wide",
          "bg-btn-primary-bg text-btn-primary-text border border-btn-primary-bg",
          "hover:bg-transparent hover:text-text-primary hover:border-border-ghost",
          "transition-colors duration-200 ease-out shadow-sm active:scale-[0.98]",
          className
        )}
        {...animationProps}
        {...props}
      >
        <span
          className="relative z-10 flex items-center justify-center gap-2 text-base font-semibold"
          style={{
            WebkitMaskImage:
              "linear-gradient(-75deg, #1C1714 calc(var(--x) + 20%), rgba(28,23,20,0.6) calc(var(--x) + 30%), #1C1714 calc(var(--x) + 100%))",
            maskImage:
              "linear-gradient(-75deg, #1C1714 calc(var(--x) + 20%), rgba(28,23,20,0.6) calc(var(--x) + 30%), #1C1714 calc(var(--x) + 100%))",
          }}
        >
          {children}
        </span>
        <span
          style={{
            mask: "linear-gradient(#1C1714, #1C1714) content-box exclude, linear-gradient(#1C1714, #1C1714)",
            WebkitMask:
              "linear-gradient(#1C1714, #1C1714) content-box exclude, linear-gradient(#1C1714, #1C1714)",
            backgroundImage:
              "linear-gradient(-75deg, rgba(245,240,235,0.06) calc(var(--x) + 20%), rgba(245,240,235,0.42) calc(var(--x) + 25%), rgba(245,240,235,0.06) calc(var(--x) + 100%))",
          }}
          className="pointer-events-none absolute inset-0 z-20 block rounded-[inherit] p-px"
        />
      </motion.button>
    );
  }
);

ShinyButton.displayName = "ShinyButton";
export default ShinyButton;
