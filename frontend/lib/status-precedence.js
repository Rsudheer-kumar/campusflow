/**
 * CampusFlow - Centralized Digital Twin Status Precedence & Accessible Mappings
 */

export const STATUS_META = {
  maintenance: {
    key: "maintenance",
    label: "Under Maintenance",
    hex: "#EF4444",
    threeColor: "#EF4444",
    badgeClass: "bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30",
    dotClass: "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]",
    description: "Facility is closed for scheduled maintenance work.",
    accessibleText: "Under Maintenance. Not bookable.",
    bookable: false,
  },
  unavailable: {
    key: "unavailable",
    label: "Unavailable",
    hex: "#71717A",
    threeColor: "#71717A",
    badgeClass: "bg-bg-surface text-text-secondary border border-border-subtle",
    dotClass: "bg-text-secondary",
    description: "Facility is closed, outside operating hours, or reserved by academic timetable.",
    accessibleText: "Unavailable for the selected time window.",
    bookable: false,
  },
  occupied: {
    key: "occupied",
    label: "Occupied",
    hex: "#F59E0B",
    threeColor: "#F59E0B",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30",
    dotClass: "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]",
    description: "In active use by another confirmed reservation.",
    accessibleText: "Currently occupied during this time.",
    bookable: false,
  },
  occupied_soon: {
    key: "occupied_soon",
    label: "Available (Occupied Soon)",
    hex: "#3B82F6",
    borderHex: "#F59E0B",
    threeColor: "#0284C7",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-amber-500/50",
    dotClass: "bg-blue-500 ring-2 ring-amber-400",
    description: "Open for the requested slot; a subsequent booking begins shortly after.",
    accessibleText: "Available now, but occupied soon after.",
    bookable: true,
  },
  available: {
    key: "available",
    label: "Available",
    hex: "#10B981",
    threeColor: "#10B981",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30",
    dotClass: "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.55)]",
    description: "Open for immediate reservation.",
    accessibleText: "Available and ready to book.",
    bookable: true,
  },
  unknown: {
    key: "unknown",
    label: "Status Unknown",
    hex: "#71717A",
    threeColor: "#71717A",
    badgeClass: "bg-bg-surface text-text-secondary border border-dashed border-border-ghost",
    dotClass: "bg-text-secondary",
    description: "Availability could not be verified due to a technical error or missing schedule rule.",
    accessibleText: "Status unknown. Verification failed.",
    bookable: false,
  },
};

export const BUILDING_STATE_META = {
  fully_available: {
    label: "Fully Available",
    hex: "#10B981",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30",
    description: "All facilities in this building are available.",
  },
  partially_available: {
    label: "Partially Available",
    hex: "#3B82F6",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30",
    description: "Some facilities are open; others are reserved or offline.",
  },
  fully_occupied: {
    label: "Fully Occupied",
    hex: "#F59E0B",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30",
    description: "All facilities in this building are currently in use.",
  },
  maintenance_blocked: {
    label: "Under Maintenance",
    hex: "#EF4444",
    badgeClass: "bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30",
    description: "All facilities in this building are offline for maintenance.",
  },
  unavailable: {
    label: "Closed / Unavailable",
    hex: "#71717A",
    badgeClass: "bg-bg-surface text-text-secondary border border-border-subtle",
    description: "Building is currently closed outside operating hours.",
  },
  indeterminate_warning: {
    label: "Verification Alert",
    hex: "#F59E0B",
    badgeClass: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-dashed border-amber-500/40",
    description: "Some facilities could not be verified.",
  },
};

export function getFacilityStatusMeta(visualStatus) {
  return STATUS_META[visualStatus] || STATUS_META.unknown;
}

export function getBuildingStateMeta(visualState) {
  return BUILDING_STATE_META[visualState] || BUILDING_STATE_META.unavailable;
}
