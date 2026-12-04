"use client";

import { memo, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

function FixedSunEffect({ isDark }) {
  const sunColor = isDark ? "#FCD34D" : "#FFFBEB";
  const haloColor = isDark ? "#F59E0B" : "#FDE68A";

  return (
    <group position={[18, 21, -22]}>
      <mesh>
        <sphereGeometry args={[1.5, 24, 24]} />
        <meshBasicMaterial color={sunColor} fog={false} toneMapped={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[3.2, 24, 24]} />
        <meshBasicMaterial
          color={haloColor}
          transparent
          opacity={isDark ? 0.16 : 0.28}
          depthWrite={false}
          fog={false}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[5.2, 24, 24]} />
        <meshBasicMaterial
          color={haloColor}
          transparent
          opacity={isDark ? 0.06 : 0.12}
          depthWrite={false}
          fog={false}
        />
      </mesh>
    </group>
  );
}

export const SceneEnvironment = memo(function SceneEnvironment({
  isDark = false,
  dashboard = false,
}) {
  const { scene } = useThree();
  const targetHex = dashboard
    ? isDark
      ? "#000000"
      : "#FFFFFF"
    : isDark
    ? "#120F0D"
    : "#FAF8F5";
  const targetColor = useMemo(() => new THREE.Color(targetHex), [targetHex]);

  // Smooth 200ms color interpolation when toggling theme
  useFrame((_, delta) => {
    const step = Math.min(1, delta * 12);
    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(targetColor, step);
    }
    if (scene.fog && scene.fog.color instanceof THREE.Color) {
      scene.fog.color.lerp(targetColor, step);
    }
  });

  if (dashboard && isDark) {
    return (
      <>
        <color attach="background" args={["#000000"]} />
        <ambientLight intensity={0.82} color="#FAFAFA" />
        <hemisphereLight
          skyColor="#18181B"
          groundColor="#000000"
          intensity={0.85}
        />
        <directionalLight
          position={[24, 28, 20]}
          intensity={2.25}
          color="#FFF7EA"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-far={85}
          shadow-camera-left={-35}
          shadow-camera-right={35}
          shadow-camera-top={35}
          shadow-camera-bottom={-35}
          shadow-bias={-0.0003}
          shadow-radius={3}
        />
        <directionalLight
          position={[-24, 18, 12]}
          intensity={0.95}
          color="#E4E4E7"
        />
        <directionalLight
          position={[0, 16, -28]}
          intensity={0.5}
          color="#F59E0B"
        />
        <directionalLight position={[0, -4, 0]} intensity={0.18} color="#A1A1AA" />
        <FixedSunEffect isDark={true} />
        <fog attach="fog" args={["#000000", 38, 86]} />
      </>
    );
  }

  return (
    <>
      <color attach="background" args={[targetHex]} />

      <ambientLight
        intensity={isDark ? 0.85 : 1.1}
        color={dashboard ? "#FFFFFF" : "#FFF7ED"}
      />

      <hemisphereLight
        skyColor={dashboard ? "#FFFFFF" : isDark ? "#2E2621" : "#FAF8F5"}
        groundColor={dashboard ? "#E4E4E7" : isDark ? "#120F0D" : "#E5E0D8"}
        intensity={isDark ? 0.85 : 0.95}
      />

      <directionalLight
        position={[24, 28, 20]}
        intensity={isDark ? 2.2 : 1.85}
        color="#FFF4E0"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-far={85}
        shadow-camera-left={-35}
        shadow-camera-right={35}
        shadow-camera-top={35}
        shadow-camera-bottom={-35}
        shadow-bias={-0.0003}
        shadow-radius={3}
      />

      <directionalLight
        position={[-24, 18, 12]}
        intensity={isDark ? 0.95 : 0.85}
        color={dashboard ? "#F4F4F5" : "#E7D8C9"}
      />

      <directionalLight
        position={[0, 16, -28]}
        intensity={isDark ? 0.65 : 0.42}
        color="#FB923C"
      />

      <directionalLight
        position={[0, -4, 0]}
        intensity={0.22}
        color={dashboard ? "#E4E4E7" : "#D6CFC4"}
      />

      <FixedSunEffect isDark={isDark} />

      <fog attach="fog" args={[targetHex, 40, 88]} />
    </>
  );
});
