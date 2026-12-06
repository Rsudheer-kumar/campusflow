"use client";
import { Suspense, useRef, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useReducedMotion, useInView } from "framer-motion";
import { CampusGround } from "@/components/3d/campus-ground";
import { CampusPaths } from "@/components/3d/campus-paths";
import { CampusBuilding } from "@/components/3d/campus-building";
import { SceneEnvironment } from "@/components/3d/scene-environment";
import { WebGLErrorBoundary } from "@/components/3d/error-boundary";
import { SceneFallback } from "@/components/3d/scene-fallback";
import { VERIFIED_CAMPUS_BUILDINGS } from "@/lib/campus-data";
import { useIsDarkTheme } from "@/lib/use-theme";

export function LandingScene() {
  const containerRef = useRef(null);
  const controlsRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const isInView = useInView(containerRef, { margin: "50px" });
  const isDark = useIsDarkTheme();
  const [isMounted, setIsMounted] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);

  // Progressive mount: allows HTML and hero text to paint on frame 1
  useEffect(() => {
    let active = true;
    const raf = requestAnimationFrame(() => {
      if (active) setIsMounted(true);
    });
    return () => {
      active = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  // Scroll detection: pause 3D render loop during active page scroll to ensure silky 60fps scrolling
  useEffect(() => {
    let scrollTimeout = null;
    const handleScroll = () => {
      setIsScrolling(true);
      if (scrollTimeout) clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        setIsScrolling(false);
      }, 120);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (scrollTimeout) clearTimeout(scrollTimeout);
    };
  }, []);

  const shouldRender = isInView && !prefersReducedMotion && !isScrolling;

  return (
    <div ref={containerRef} className="w-full h-full relative group bg-bg-primary transition-colors duration-200">
      {/* Desktop Interaction Hint */}
      <div className="absolute bottom-32 right-6 md:bottom-8 md:right-8 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none hidden sm:flex items-center gap-2 bg-bg-glass backdrop-blur-md px-3 py-1.5 rounded-md border border-border-subtle text-text-secondary text-[11px] font-mono tracking-wide shadow-sm">
        Drag to orbit &bull; 3D Interactive Campus
      </div>

      <WebGLErrorBoundary
        fallback={
          <div className="flex h-full w-full items-center justify-end pr-10 bg-bg-primary text-text-primary transition-colors duration-200">
            <div className="max-w-xs">
              <SceneFallback />
            </div>
          </div>
        }
      >
        <div
          className={`w-full h-full transition-opacity duration-500 ease-out ${
            sceneReady ? "opacity-100" : "opacity-0"
          }`}
        >
          {isMounted && (
            <Canvas
              shadows="basic"
              dpr={[1, 1.25]}
              gl={{
                powerPreference: "high-performance",
                antialias: true,
                alpha: true,
                stencil: false,
                depth: true,
              }}
              camera={{ position: [20, 16, 26], fov: 40 }}
              style={{ width: "100%", height: "100%", background: "transparent" }}
              frameloop={shouldRender ? "always" : "never"}
              onCreated={() => {
                setSceneReady(true);
              }}
            >
              <Suspense fallback={null}>
                <SceneEnvironment isDark={isDark} />
                <CampusGround isDark={isDark} />
                <CampusPaths isDark={isDark} />
                {VERIFIED_CAMPUS_BUILDINGS.map((b) => (
                  <CampusBuilding
                    key={b.id}
                    buildingId={b.id}
                    buildingCode={b.code}
                    position={b.position || [0, 0, 0]}
                    size={b.size || [7, 5, 7]}
                    type={b.architecturalType || "lab"}
                  />
                ))}
                <OrbitControls
                  ref={controlsRef}
                  makeDefault
                  enableDamping
                  dampingFactor={0.06}
                  minDistance={15}
                  maxDistance={45}
                  maxPolarAngle={Math.PI / 2.2}
                  enablePan={false}
                  enableZoom={false}
                  autoRotate={shouldRender}
                  autoRotateSpeed={0.5}
                  target={[0, 0, 0]}
                />
              </Suspense>
            </Canvas>
          )}
        </div>
      </WebGLErrorBoundary>
    </div>
  );
}
export default LandingScene;
