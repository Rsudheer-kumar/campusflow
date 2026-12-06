"use client";
import { useRef } from "react";
import { useInView } from "framer-motion";

export function SceneViewport({ children }) {
  const ref = useRef(null);
  const nearViewport = useInView(ref, { once: true, margin: "160px" });
  return <div ref={ref} className="h-full w-full">{nearViewport && children}</div>;
}
