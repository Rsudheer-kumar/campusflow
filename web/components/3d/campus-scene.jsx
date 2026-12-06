"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { CampusGround } from "./campus-ground";
import { CampusPaths } from "./campus-paths";
import { CampusBuilding } from "./campus-building";
import { ResourceMarker } from "./resource-marker";
import { SceneEnvironment } from "./scene-environment";
import { WebGLErrorBoundary } from "./error-boundary";
import { SceneFallback } from "./scene-fallback";
import { VERIFIED_CAMPUS_BUILDINGS } from "@/lib/campus-data";
import { getBuildingStateMeta } from "@/lib/status-precedence";
import { useIsDarkTheme } from "@/lib/use-theme";

if (typeof window !== "undefined" && !window.__CAMPUSFLOW_LOG_INIT__) {
  window.__CAMPUSFLOW_LOG_INIT__ = true;
  const originalWarn = console.warn;
  console.warn = function (...args) {
    if (
      typeof args[0] === "string" &&
      (args[0].includes("THREE.Clock: This module has been deprecated") ||
       args[0].includes("Clock: This module has been deprecated"))
    ) {
      return;
    }
    originalWarn.apply(console, args);
  };
}

export function CampusScene({
  onSelectBuilding,
  selectedBuildingId,
  buildingAvailabilityMap = {},
  buildings = VERIFIED_CAMPUS_BUILDINGS,
  restrictedBuildingIds = [],
  dashboard = true,
}) {
  const containerRef = useRef(null);
  const controlsRef = useRef(null);
  const isDark = useIsDarkTheme();
  const [detailsReady, setDetailsReady] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setDetailsReady(true);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleSelect = useCallback(
    (id) => {
      onSelectBuilding?.(id === selectedBuildingId ? null : id);
    },
    [onSelectBuilding, selectedBuildingId]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleWheel = (e) => {
      if (controlsRef.current) {
        controlsRef.current.enableZoom = e.ctrlKey || e.metaKey;
      }
    };
    container.addEventListener("wheel", handleWheel, { capture: true, passive: true });
    return () => container.removeEventListener("wheel", handleWheel, { capture: true });
  }, []);

  return (
    <div
      ref={containerRef}
      className={
        dashboard
          ? "w-full h-full relative group bg-[var(--dash-canvas)] transition-colors duration-200"
          : "w-full h-full relative group bg-bg-primary transition-colors duration-200"
      }
    >
      {/* Desktop Interaction Hint */}
      <div className="absolute bottom-3.5 right-3.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none hidden sm:flex items-center gap-2 bg-[var(--dash-glass)] backdrop-blur-md px-3 py-1.5 rounded-lg border border-[var(--dash-border)] text-[var(--dash-text-secondary)] text-[11px] font-medium tracking-wide shadow-md">
        Drag to orbit &bull; Ctrl + scroll to zoom
      </div>

      <WebGLErrorBoundary fallback={<SceneFallback />}>
        <Canvas
          frameloop={dashboard ? "demand" : "always"}
          shadows="percentage"
          gl={{ powerPreference: "high-performance", antialias: true, stencil: false, alpha: true }}
          dpr={[1, 1.25]}
          camera={{ position: [24, 15, 30], fov: 42 }}
          style={{
            width: "100%",
            height: "100%",
            background: "transparent",
          }}
        >
          <Suspense fallback={null}>
            <SceneEnvironment isDark={isDark} dashboard={dashboard} />
            <CampusGround isDark={isDark} dashboard={dashboard} />
            <CampusPaths isDark={isDark} dashboard={dashboard} />

            {/* Verified Campus Buildings */}
            {buildings.map((b) => {
              const isSelected = selectedBuildingId === b.id;
              const avail = buildingAvailabilityMap[b.name];
              const visualState = avail?.summary?.buildingVisualState || "unavailable";
              const statusMeta = getBuildingStateMeta(visualState);
              const availableCount = avail?.summary?.counts?.available ?? 0;
              const totalCount = avail?.summary?.total ?? b.resources.length;
              const badgeLabel = avail?.summary?.displayBadge || `${totalCount} Facilities`;

              const isMaintenance = visualState === "maintenance_blocked";

              return (
                <group key={b.id}>
                  <CampusBuilding
                    buildingId={b.id}
                    buildingCode={b.code}
                    position={b.position}
                    size={b.size}
                    type={b.architecturalType || "lab"}
                    statusColor={statusMeta.hex}
                    isMaintenance={isMaintenance}
                    selected={isSelected}
                    onSelect={handleSelect}
                  />
                  {detailsReady && (
                    <ResourceMarker
                      buildingId={b.id}
                      position={[
                        b.position[0],
                        b.position[1] + b.size[1] / 2 + 1.8,
                        b.position[2],
                      ]}
                      label={b.name}
                      count={availableCount}
                      restricted={restrictedBuildingIds.includes(b.id)}
                      totalCount={totalCount}
                      availabilityKnown={Boolean(avail?.summary) && (avail.summary.counts?.unknown ?? 0) === 0}
                      badgeText={badgeLabel}
                      status={visualState}
                      selected={isSelected}
                      onSelect={handleSelect}
                    />
                  )}
                </group>
              );
            })}

            <OrbitControls
              ref={controlsRef}
              makeDefault
              enableDamping
              dampingFactor={0.07}
              minDistance={12}
              maxDistance={65}
              maxPolarAngle={Math.PI / 2.25}
              enablePan={true}
              enableZoom={false}
              target={[0, 0, 0]}
            />
          </Suspense>
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}
