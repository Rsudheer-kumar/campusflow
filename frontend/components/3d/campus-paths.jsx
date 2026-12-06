"use client";

import { memo } from "react";
import * as THREE from "three";
import { Edges } from "@react-three/drei";

// Reusable static geometries
const mainPathGeometry = new THREE.PlaneGeometry(3.2, 34);
const crossPathNorthGeometry = new THREE.PlaneGeometry(26, 3.2);
const crossPathSouthGeometry = new THREE.PlaneGeometry(24, 3.2);
const diagonalPathWestGeometry = new THREE.PlaneGeometry(16, 2.4);
const diagonalPathEastGeometry = new THREE.PlaneGeometry(16, 2.4);
const plazaGeometry = new THREE.PlaneGeometry(9, 9);
const innerPlazaGeometry = new THREE.PlaneGeometry(4.8, 4.8);

// Lawn Island Geometries
const lawnNorthWestGeometry = new THREE.PlaneGeometry(7.5, 9);
const lawnNorthEastGeometry = new THREE.PlaneGeometry(7.5, 9);
const lawnSouthWestGeometry = new THREE.PlaneGeometry(7.5, 9);
const lawnSouthEastGeometry = new THREE.PlaneGeometry(7.5, 9);

// Theme-matched warm stone, travertine, umber, and olive materials (zero cool blues/greys)
const PALETTES = {
  light: {
    edgeColor: "#D6CFC4",
    lawnEdgeColor: "#BFC6B3",
    innerEmblemEdgeColor: "#B8AEA4",
    pathMaterial: new THREE.MeshStandardMaterial({
      color: "#E5E0D8",
      roughness: 0.88,
      metalness: 0.08,
    }),
    lawnMaterial: new THREE.MeshStandardMaterial({
      color: "#DDE1D2",
      roughness: 0.94,
      metalness: 0.04,
    }),
    innerPlazaMaterial: new THREE.MeshBasicMaterial({ color: "#EAE4DB" }),
    treeTrunkMaterial: new THREE.MeshStandardMaterial({ color: "#57534E", roughness: 0.9 }),
    treeFoliageMaterial: new THREE.MeshStandardMaterial({
      color: "#4B6346",
      roughness: 0.85,
      metalness: 0.06,
    }),
    treeFoliageAccentMaterial: new THREE.MeshStandardMaterial({
      color: "#5E7958",
      roughness: 0.82,
      metalness: 0.08,
    }),
    bollardPoleMaterial: new THREE.MeshStandardMaterial({
      color: "#57534E",
      roughness: 0.6,
      metalness: 0.65,
    }),
  },
  dark: {
    edgeColor: "#382F29",
    lawnEdgeColor: "#2D3B2B",
    innerEmblemEdgeColor: "#574A40",
    pathMaterial: new THREE.MeshStandardMaterial({
      color: "#241E1A",
      roughness: 0.88,
      metalness: 0.16,
    }),
    lawnMaterial: new THREE.MeshStandardMaterial({
      color: "#1B261A",
      roughness: 0.95,
      metalness: 0.05,
    }),
    innerPlazaMaterial: new THREE.MeshBasicMaterial({ color: "#2C241F" }),
    treeTrunkMaterial: new THREE.MeshStandardMaterial({ color: "#382F29", roughness: 0.9 }),
    treeFoliageMaterial: new THREE.MeshStandardMaterial({
      color: "#1F3321",
      roughness: 0.85,
      metalness: 0.08,
    }),
    treeFoliageAccentMaterial: new THREE.MeshStandardMaterial({
      color: "#2B452D",
      roughness: 0.82,
      metalness: 0.1,
    }),
    bollardPoleMaterial: new THREE.MeshStandardMaterial({
      color: "#382F29",
      roughness: 0.6,
      metalness: 0.75,
    }),
  },
  dashLight: {
    edgeColor: "#D4D4D8",
    lawnEdgeColor: "#BBF7D0",
    innerEmblemEdgeColor: "#A1A1AA",
    pathMaterial: new THREE.MeshStandardMaterial({
      color: "#E4E4E7",
      roughness: 0.88,
      metalness: 0.06,
    }),
    lawnMaterial: new THREE.MeshStandardMaterial({
      color: "#DCFCE7",
      roughness: 0.94,
      metalness: 0.04,
    }),
    innerPlazaMaterial: new THREE.MeshBasicMaterial({ color: "#F4F4F5" }),
    treeTrunkMaterial: new THREE.MeshStandardMaterial({ color: "#52525B", roughness: 0.9 }),
    treeFoliageMaterial: new THREE.MeshStandardMaterial({
      color: "#3F624D",
      roughness: 0.85,
      metalness: 0.06,
    }),
    treeFoliageAccentMaterial: new THREE.MeshStandardMaterial({
      color: "#4D7C5E",
      roughness: 0.82,
      metalness: 0.08,
    }),
    bollardPoleMaterial: new THREE.MeshStandardMaterial({
      color: "#52525B",
      roughness: 0.6,
      metalness: 0.65,
    }),
  },
  obsidian: {
    edgeColor: "#27272A",
    lawnEdgeColor: "#14261B",
    innerEmblemEdgeColor: "#3F3F46",
    pathMaterial: new THREE.MeshStandardMaterial({
      color: "#121216",
      roughness: 0.88,
      metalness: 0.18,
    }),
    lawnMaterial: new THREE.MeshStandardMaterial({
      color: "#0D1A12",
      roughness: 0.95,
      metalness: 0.06,
    }),
    innerPlazaMaterial: new THREE.MeshBasicMaterial({ color: "#16161B" }),
    treeTrunkMaterial: new THREE.MeshStandardMaterial({ color: "#27272A", roughness: 0.9 }),
    treeFoliageMaterial: new THREE.MeshStandardMaterial({
      color: "#14261B",
      roughness: 0.85,
      metalness: 0.08,
    }),
    treeFoliageAccentMaterial: new THREE.MeshStandardMaterial({
      color: "#1B3424",
      roughness: 0.82,
      metalness: 0.1,
    }),
    bollardPoleMaterial: new THREE.MeshStandardMaterial({
      color: "#27272A",
      roughness: 0.6,
      metalness: 0.75,
    }),
  },
};

// Stylized Campus Tree & Bollard Geometries
const treeTrunkGeometry = new THREE.CylinderGeometry(0.08, 0.14, 0.85, 8);
const treeFoliageLowerGeometry = new THREE.ConeGeometry(0.7, 1.1, 8);
const treeFoliageUpperGeometry = new THREE.ConeGeometry(0.5, 0.9, 8);
const bollardPoleGeometry = new THREE.CylinderGeometry(0.04, 0.05, 0.85, 8);
const bollardCapGeometry = new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8);

const bollardLightMaterial = new THREE.MeshStandardMaterial({
  color: "#FEF08A",
  emissive: "#F59E0B",
  emissiveIntensity: 0.95,
  roughness: 0.2,
  metalness: 0.1,
});

const TREE_COORDINATES = [
  [-4.2, 0, -2.4],
  [4.2, 0, -2.4],
  [-4.2, 0, 2.4],
  [4.2, 0, 2.4],
  [-2.4, 0, -9.2],
  [2.4, 0, -9.2],
  [-2.4, 0, 9.2],
  [2.4, 0, 9.2],
  [-12.2, 0, 2.8],
  [12.2, 0, 2.8],
  [-12.2, 0, -8.2],
  [12.2, 0, -8.2],
];

const LIGHT_BOLLARD_COORDINATES = [
  [-1.9, 0, -7.0],
  [1.9, 0, -7.0],
  [-1.9, 0, -3.2],
  [1.9, 0, -3.2],
  [-1.9, 0, 3.2],
  [1.9, 0, 3.2],
  [-1.9, 0, 7.0],
  [1.9, 0, 7.0],
  [-6.5, 0, -3.0],
  [-6.5, 0, -6.0],
  [6.5, 0, -3.0],
  [6.5, 0, -6.0],
  [-5.8, 0, 4.8],
  [-5.8, 0, 7.6],
  [5.8, 0, 4.8],
  [5.8, 0, 7.6],
  [-4.8, 0, -4.8],
  [4.8, 0, -4.8],
  [-4.8, 0, 4.8],
  [4.8, 0, 4.8],
];

export const CampusPaths = memo(function CampusPaths({
  isDark = false,
  dashboard = false,
}) {
  const theme = dashboard
    ? isDark
      ? PALETTES.obsidian
      : PALETTES.dashLight
    : isDark
    ? PALETTES.dark
    : PALETTES.light;

  return (
    <group position={[0, -0.012, 0]}>
      {/* ─── Landscaped Campus Lawn Islands ─── */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-7.5, -0.003, -9.5]} geometry={lawnNorthWestGeometry} material={theme.lawnMaterial} receiveShadow>
        <Edges linewidth={1} threshold={15} color={theme.lawnEdgeColor} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[7.5, -0.003, -9.5]} geometry={lawnNorthEastGeometry} material={theme.lawnMaterial} receiveShadow>
        <Edges linewidth={1} threshold={15} color={theme.lawnEdgeColor} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-7.5, -0.003, 11.5]} geometry={lawnSouthWestGeometry} material={theme.lawnMaterial} receiveShadow>
        <Edges linewidth={1} threshold={15} color={theme.lawnEdgeColor} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[7.5, -0.003, 11.5]} geometry={lawnSouthEastGeometry} material={theme.lawnMaterial} receiveShadow>
        <Edges linewidth={1} threshold={15} color={theme.lawnEdgeColor} />
      </mesh>

      {/* ─── Main North-South Central Spine Promenade ─── */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} geometry={mainPathGeometry} material={theme.pathMaterial} receiveShadow>
        <Edges linewidth={1.2} threshold={15} color={theme.edgeColor} />
      </mesh>

      {/* ─── North & South Cross Paths ─── */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -4.5]} geometry={crossPathNorthGeometry} material={theme.pathMaterial} receiveShadow>
        <Edges linewidth={1.2} threshold={15} color={theme.edgeColor} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 6.2]} geometry={crossPathSouthGeometry} material={theme.pathMaterial} receiveShadow>
        <Edges linewidth={1.2} threshold={15} color={theme.edgeColor} />
      </mesh>

      {/* ─── Diagonal Approach Walkways ─── */}
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 4]} position={[-5.5, 0, 1.2]} geometry={diagonalPathWestGeometry} material={theme.pathMaterial} receiveShadow>
        <Edges linewidth={1} threshold={15} color={theme.edgeColor} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 4]} position={[5.5, 0, 1.2]} geometry={diagonalPathEastGeometry} material={theme.pathMaterial} receiveShadow>
        <Edges linewidth={1} threshold={15} color={theme.edgeColor} />
      </mesh>

      {/* ─── Campus Central Quad Plaza ─── */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} geometry={plazaGeometry} material={theme.pathMaterial} receiveShadow>
        <Edges linewidth={1.6} threshold={15} color={theme.edgeColor} />

        <mesh position={[0, 0.005, 0]} geometry={innerPlazaGeometry} material={theme.innerPlazaMaterial}>
          <Edges linewidth={1.1} threshold={15} color={theme.innerEmblemEdgeColor} />
        </mesh>
      </mesh>

      {/* ─── Glowing Pathway Light Bollards ─── */}
      {LIGHT_BOLLARD_COORDINATES.map(([bx, by, bz], idx) => (
        <group key={`bollard-${idx}`} position={[bx, by, bz]}>
          <mesh position={[0, 0.42, 0]} geometry={bollardPoleGeometry} material={theme.bollardPoleMaterial} castShadow />
          <mesh position={[0, 0.88, 0]} geometry={bollardCapGeometry} material={bollardLightMaterial} />
        </group>
      ))}

      {/* ─── Stylized Campus Greenery & Trees ─── */}
      {TREE_COORDINATES.map(([tx, ty, tz], idx) => (
        <group key={`tree-${idx}`} position={[tx, ty, tz]}>
          <mesh position={[0, 0.42, 0]} geometry={treeTrunkGeometry} material={theme.treeTrunkMaterial} castShadow />
          <mesh position={[0, 1.2, 0]} geometry={treeFoliageLowerGeometry} material={theme.treeFoliageMaterial} castShadow />
          <mesh position={[0, 1.85, 0]} geometry={treeFoliageUpperGeometry} material={theme.treeFoliageAccentMaterial} castShadow />
        </group>
      ))}
    </group>
  );
});
