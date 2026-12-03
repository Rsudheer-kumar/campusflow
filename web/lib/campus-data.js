/**
 * CampusFlow - Campus Digital Twin Data & Architectural Identity Palettes
 *
 * Authoritative campus building catalogue aligned with verified database entities.
 *
 * DISCLAIMER:
 * 3D positions, dimensions, and visual meshes are illustrative procedural representations
 * for spatial exploration. Real-world indoor navigation, CAD floorplans, and walking distances
 * require verified geospatial survey data.
 */

export const CAMPUS_GEOMETRY_DISCLAIMER =
  "Campus map 3D geometry and coordinates are illustrative procedural representations for digital twin navigation. Physical layouts, room positions, and walking distances must be verified on-site.";

/**
 * Coordinated architectural color palettes for each verified building.
 *
 * Palette Assignments:
 * - Turing Science Center (TSC): Sapphire blue with cool glass accents
 * - Hopper Engineering Complex (HEC): Teal with graphite accents
 * - Innovation Center (IC): Violet with silver accents
 * - Central Campus Center (CCC): Warm amber with sandstone accents
 *
 * IMPORTANT DESIGN INVARIANT:
 * Architectural identity colors identify the physical structure and are strictly
 * decoupled from live operational availability states (represented by resource markers,
 * edge highlights, and status badges).
 */
export const BUILDING_ARCHITECTURAL_PALETTES = Object.freeze({
  TSC: Object.freeze({
    code: "TSC",
    id: "bld-turing",
    name: "Block A (Comp Labs)",
    alias: "Turing Science Center",
    theme: "Sapphire Blue",
    architecturalStyle: "Flagship Research Tower & Computing Lab",
    // 3D Three.js Material Colors
    bodyColor: "#1B2A4A",         // Deep sapphire slate for structural walls
    selectedBodyColor: "#243B6B", // Lifted sapphire upon selection
    glassColor: "#60A5FA",        // Cool sapphire reflective glass
    glassEmissive: "#1E3A8A",     // Subtle interior luminescence
    glassOpacity: 0.8,
    roofColor: "#1C1714",         // Dark warm obsidian crown
    accentColor: "#38BDF8",       // Bright sapphire/cyan canopy and louvers
    trimColor: "#2E2621",         // Warm umber framing
    // 2D Accessible UI tokens
    primaryHex: "#3B82F6",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30",
    borderClass: "border-blue-500/40",
    textClass: "text-blue-600 dark:text-blue-400",
    chipBg: "bg-blue-500/10",
  }),
  HEC: Object.freeze({
    code: "HEC",
    id: "bld-hopper",
    name: "Block B (ECE/EE Labs)",
    alias: "Block B - ECE & EEE Laboratories",
    theme: "Teal with Graphite",
    architecturalStyle: "Multi-tier ECE & EEE Engineering Complex & Laboratories",
    // 3D Three.js Material Colors
    bodyColor: "#132E35",         // Deep teal-graphite walls
    selectedBodyColor: "#1B434D", // Lifted teal upon selection
    glassColor: "#2DD4BF",        // Cool cyan/teal glass ribbons
    glassEmissive: "#115E59",     // Subtle teal interior luminescence
    glassOpacity: 0.8,
    roofColor: "#0B1D22",         // Dark graphite-teal industrial roof
    accentColor: "#14B8A6",       // Crisp teal entrance canopy & ventilation fins
    trimColor: "#1A2E35",         // Graphite framing
    // 2D Accessible UI tokens
    primaryHex: "#14B8A6",
    badgeClass: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30",
    borderClass: "border-teal-500/40",
    textClass: "text-teal-600 dark:text-teal-400",
    chipBg: "bg-teal-500/10",
  }),
  IC: Object.freeze({
    code: "IC",
    id: "bld-innovation",
    name: "Block D (Faculty & HOD)",
    alias: "Innovation Center",
    theme: "Violet with Silver",
    architecturalStyle: "Contemporary Conference Center & Atrium",
    // 3D Three.js Material Colors
    bodyColor: "#261E3E",         // Rich violet-slate walls
    selectedBodyColor: "#392D5E", // Lifted violet upon selection
    glassColor: "#C084FC",        // Violet/silver crystalline glass
    glassEmissive: "#581C87",     // Subtle violet interior glow
    glassOpacity: 0.8,
    roofColor: "#171226",         // Dark violet-carbon sloped roof
    accentColor: "#A855F7",       // Silver-violet canopy & architectural mullions
    trimColor: "#2E244A",         // Silver-graphite framing
    // 2D Accessible UI tokens
    primaryHex: "#A855F7",
    badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30",
    borderClass: "border-purple-500/40",
    textClass: "text-purple-600 dark:text-purple-400",
    chipBg: "bg-purple-500/10",
  }),
  CCC: Object.freeze({
    code: "CCC",
    id: "bld-central",
    name: "Main Campus Auditorium",
    alias: "Central Campus Center",
    theme: "Warm Amber with Sandstone",
    architecturalStyle: "Civic University Assembly Hall & Barrel Vault",
    // 3D Three.js Material Colors
    bodyColor: "#362719",         // Warm sandstone-amber masonry
    selectedBodyColor: "#4D3723", // Lifted warm sandstone upon selection
    glassColor: "#FBBF24",        // Warm amber cathedral glass
    glassEmissive: "#78350F",     // Warm lantern luminescence
    glassOpacity: 0.8,
    roofColor: "#1F160E",         // Dark roasted sandstone barrel roof
    accentColor: "#F59E0B",       // Sandstone trim & grand arch cap
    trimColor: "#3B2A1C",         // Warm sandstone framing
    // 2D Accessible UI tokens
    primaryHex: "#F59E0B",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30",
    borderClass: "border-amber-500/40",
    textClass: "text-amber-600 dark:text-amber-400",
    chipBg: "bg-amber-500/10",
  }),
});

/**
 * Returns the architectural color palette for a building by its code or ID.
 *
 * @param {string} codeOrId - Building code (e.g. "TSC") or ID (e.g. "bld-turing").
 * @returns {typeof BUILDING_ARCHITECTURAL_PALETTES.TSC} Architectural palette definition.
 */
export function getBuildingArchitecturalPalette(codeOrId) {
  if (!codeOrId) return BUILDING_ARCHITECTURAL_PALETTES.TSC;
  if (BUILDING_ARCHITECTURAL_PALETTES[codeOrId]) {
    return BUILDING_ARCHITECTURAL_PALETTES[codeOrId];
  }
  const str = String(codeOrId).toLowerCase();
  const byId = Object.values(BUILDING_ARCHITECTURAL_PALETTES).find((p) => {
    if (p.id.toLowerCase() === str || p.code.toLowerCase() === str || p.name.toLowerCase() === str) return true;
    if (p.alias && p.alias.toLowerCase() === str) return true;
    if ((str.includes("block a") || str.includes("turing") || str.includes("comp")) && p.code === "TSC") return true;
    if ((str.includes("block b") || str.includes("ece") || str.includes("eee") || str.includes("hopper")) && p.code === "HEC") return true;
    if ((str.includes("block d") || str.includes("faculty") || str.includes("hod") || str.includes("innovation")) && p.code === "IC") return true;
    if ((str.includes("central") || str.includes("auditorium")) && p.code === "CCC") return true;
    return false;
  });
  return byId || BUILDING_ARCHITECTURAL_PALETTES.TSC;
}

export const VERIFIED_CAMPUS_BUILDINGS = [
  {
    id: "bld-turing",
    name: "Block A (Comp Labs)",
    alias: "Turing Science Center",
    code: "TSC",
    campus: "North Campus",
    floors: 3,
    block: "BLOCK_A",
    architecturalType: "research",
    description:
      "Flagship computing and advanced computer science research facility with high-capacity lecture theaters and specialized GPU laboratories.",
    // Procedural 3D scene placement (illustrative)
    position: [-9, 2.5, -4],
    size: [7.5, 5, 8.5],
    accentColor: "#3B82F6",
    resources: [
      { code: "LH-101", name: "Turing Lecture Hall", floor: "1", roomNumber: "101", capacity: 120, type: "Lecture Hall", block: "BLOCK_A", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
      { code: "LAB-301", name: "AI & Robotics Laboratory", floor: "3", roomNumber: "301", capacity: 45, type: "Computer Laboratory", block: "BLOCK_A", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
      { code: "LAB-302", name: "Systems & Networks Laboratory", floor: "3", roomNumber: "302", capacity: 40, type: "Computer Laboratory", block: "BLOCK_A", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
    ],
  },
  {
    id: "bld-hopper",
    name: "Block B (ECE/EE Labs)",
    alias: "Block B - ECE & EEE Laboratories",
    code: "HEC",
    campus: "North Campus",
    floors: 4,
    block: "BLOCK_B",
    architecturalType: "lab",
    description:
      "Block B engineering complex housing Electronics & Communication (ECE) and Electrical & Electronics (EEE) design and testing laboratories.",
    // Procedural 3D scene placement (illustrative)
    position: [8, 3, -4.5],
    size: [7.5, 6, 8],
    accentColor: "#14B8A6",
    resources: [
      { code: "ECE-201", name: "ECE & VLSI Design Lab", floor: "2", roomNumber: "201", capacity: 35, type: "ECE & EE Laboratory", block: "BLOCK_B", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
      { code: "EEE-202", name: "Electrical Machines & Power Systems Lab", floor: "2", roomNumber: "202", capacity: 35, type: "ECE & EE Laboratory", block: "BLOCK_B", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
      { code: "LH-102", name: "Hopper Lecture Hall", floor: "1", roomNumber: "102", capacity: 80, type: "Lecture Hall", block: "BLOCK_B", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
    ],
  },
  {
    id: "bld-innovation",
    name: "Block D (Faculty & HOD)",
    alias: "Innovation Center",
    code: "IC",
    campus: "Central Campus",
    floors: 2,
    block: "BLOCK_D",
    architecturalType: "seminar",
    description:
      "Collaborative executive complex housing faculty collaborative rooms, departmental HOD suites, and seminar facilities.",
    // Procedural 3D scene placement (illustrative)
    position: [7, 2, 6.5],
    size: [6.5, 4, 8],
    accentColor: "#A855F7",
    resources: [
      { code: "SEM-204", name: "Executive Seminar Room", floor: "2", roomNumber: "204", capacity: 25, type: "Seminar Room", block: "BLOCK_D", roomCategory: "SEMINAR_ROOM", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
      { code: "FAC-301", name: "Faculty Collaborative Room Alpha", floor: "3", roomNumber: "301", capacity: 16, type: "Faculty Room", block: "BLOCK_D", roomCategory: "FACULTY_ROOM", allowedRoles: ["FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
      { code: "HOD-401", name: "CS Department Head Dedicated Suite", floor: "4", roomNumber: "401", capacity: 12, type: "HOD Room", block: "BLOCK_D", roomCategory: "HOD_ROOM", allowedRoles: ["DEPARTMENT_HEAD", "ADMIN"] },
      { code: "HOD-402", name: "ECE Department Head Dedicated Suite", floor: "4", roomNumber: "402", capacity: 10, type: "HOD Room", block: "BLOCK_D", roomCategory: "HOD_ROOM", allowedRoles: ["DEPARTMENT_HEAD", "ADMIN"] },
    ],
  },
  {
    id: "bld-central",
    name: "Main Campus Auditorium",
    alias: "Central Campus Center",
    code: "CCC",
    campus: "Central Campus",
    floors: 2,
    block: "CENTRAL",
    architecturalType: "sports",
    description:
      "Grand university auditorium designed for institutional assemblies, academic convocations, and guest lectures.",
    // Procedural 3D scene placement (illustrative)
    position: [-7.5, 2.2, 6],
    size: [8.5, 4.4, 7.5],
    accentColor: "#F59E0B",
    resources: [
      { code: "AUD-MAIN", name: "Main Campus Auditorium", floor: "1", roomNumber: "1", capacity: 500, type: "Auditorium", block: "CENTRAL", roomCategory: "AUDITORIUM", allowedRoles: ["STUDENT", "FACULTY", "DEPARTMENT_HEAD", "ADMIN"] },
    ],
  },
];
