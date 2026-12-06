"use client";
import { memo, useMemo } from "react";
import * as THREE from "three";
import { Edges } from "@react-three/drei";

const plinthGeometry = new THREE.PlaneGeometry(40, 40);
const baseGeometry = new THREE.PlaneGeometry(220, 220);

const lightPlinthMaterial = new THREE.MeshStandardMaterial({
  color: "#F2EFE9",
  roughness: 0.92,
  metalness: 0.04,
});
const darkPlinthMaterial = new THREE.MeshStandardMaterial({
  color: "#1C1714",
  roughness: 0.9,
  metalness: 0.08,
});
const dashLightPlinthMaterial = new THREE.MeshStandardMaterial({
  color: "#F4F4F5",
  roughness: 0.92,
  metalness: 0.04,
});
const dashDarkPlinthMaterial = new THREE.MeshStandardMaterial({
  color: "#09090B",
  roughness: 0.94,
  metalness: 0.12,
});

const lightBaseMaterial = new THREE.MeshBasicMaterial({ color: "#FAF8F5" });
const darkBaseMaterial = new THREE.MeshBasicMaterial({ color: "#120F0D" });
const dashLightBaseMaterial = new THREE.MeshBasicMaterial({ color: "#FFFFFF" });
const dashDarkBaseMaterial = new THREE.MeshBasicMaterial({ color: "#000000" });

export const CampusGround = memo(function CampusGround({
  isDark = false,
  dashboard = false,
}) {
  const shadowMaterial = useMemo(
    () =>
      new THREE.ShadowMaterial({
        color: dashboard ? (isDark ? "#000000" : "#09090B") : isDark ? "#080604" : "#1C1714",
        transparent: true,
        opacity: dashboard ? (isDark ? 0.55 : 0.06) : isDark ? 0.42 : 0.06,
      }),
    [isDark, dashboard]
  );

  const plinthMaterial = dashboard
    ? isDark
      ? dashDarkPlinthMaterial
      : dashLightPlinthMaterial
    : isDark
    ? darkPlinthMaterial
    : lightPlinthMaterial;

  const baseMaterial = dashboard
    ? isDark
      ? dashDarkBaseMaterial
      : dashLightBaseMaterial
    : isDark
    ? darkBaseMaterial
    : lightBaseMaterial;

  const edgeColor = dashboard
    ? isDark
      ? "#27272A"
      : "#E4E4E7"
    : isDark
    ? "#2E2621"
    : "#D6CFC4";

  return (
    <group>
      {/* Inner Campus Plinth */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.015, 0]}
        geometry={plinthGeometry}
        material={plinthMaterial}
        receiveShadow
      >
        <Edges linewidth={1.25} threshold={15} color={edgeColor} />
      </mesh>

      {/* Transparent shadow catcher blending cleanly over the exact theme canvas */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.019, 0]}
        geometry={baseGeometry}
        material={shadowMaterial}
        receiveShadow
      />

      {/* Seamless unlit outer floor plane matching exact canvas & fog */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.022, 0]}
        geometry={baseGeometry}
        material={baseMaterial}
      />
    </group>
  );
});
