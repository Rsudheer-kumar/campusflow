"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  Clock,
  Compass,
  Filter,
  Layers,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  TableProperties,
  Users,
  ArrowRight,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useIsDarkTheme } from "@/lib/use-theme";
import { isFacultyOrHodRoom } from "@/lib/utils";
import {
  VERIFIED_CAMPUS_BUILDINGS,
  getBuildingArchitecturalPalette,
} from "@/lib/campus-data";
import { getFacilityStatusMeta } from "@/lib/status-precedence";
import { CampusScene } from "@/components/3d/campus-scene";

const BUILDING_TAB_LABELS = {
  "bld-turing": "Block A",
  "bld-hopper": "Block B",
  "bld-innovation": "Block D",
  "bld-central": "Auditorium",
};

function formatLocalDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function CampusWorkspace({
  standalone = false,
  onMetricsUpdate,
  refreshKey = 0,
  headerAction = null,
  asideContent = null,
  leftFooterContent = null,
  className = "",
}) {
  const { user } = useAuth();
  const isDark = useIsDarkTheme();
  const isStudent = Boolean(
    user?.roles?.includes("STUDENT") &&
      !user?.roles?.some((r) =>
        ["FACULTY", "ADMIN", "DEPARTMENT_HEAD", "FACILITY_MANAGER"].includes(r)
      )
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState("bld-turing");
  const [selectedDate, setSelectedDate] = useState(() => formatLocalDate(new Date()));
  const [startTime, setStartTime] = useState(() => {
    const now = new Date();
    if (now.getUTCHours() >= 21) {
      return "09:00";
    }
    const currentUtcHour = now.getUTCHours();
    const targetHour = Math.min(20, Math.max(8, currentUtcHour));
    return `${String(targetHour).padStart(2, "0")}:00`;
  });
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [viewMode, setViewMode] = useState("3d"); // "3d" | "2d"
  const [selectedFloor, setSelectedFloor] = useState("ALL");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [availabilityMap, setAvailabilityMap] = useState({});

  // Compute requested ISO timestamps
  const queryInterval = useMemo(() => {
    try {
      const [y, m, d] = selectedDate.split("-").map(Number);
      const [hours, minutes] = startTime.split(":").map(Number);
      const start = new Date(Date.UTC(y, m - 1, d, hours, minutes, 0, 0));
      const end = new Date(start.getTime() + durationMinutes * 60000);
      const endHours = String(end.getUTCHours()).padStart(2, "0");
      const endMinutes = String(end.getUTCMinutes()).padStart(2, "0");
      return {
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        startLocalStr: `${selectedDate} ${startTime} UTC`,
        endLocalStr: `${endHours}:${endMinutes} UTC`,
        isValid: start.getTime() < end.getTime(),
      };
    } catch {
      return { isValid: false };
    }
  }, [selectedDate, startTime, durationMinutes]);

  // Fetch building availability in parallel for all verified campus buildings
  const fetchAvailability = useCallback(async () => {
    if (!queryInterval.isValid) return;

    setLoading(true);
    setError(null);

    try {
      const results = await Promise.allSettled(
        VERIFIED_CAMPUS_BUILDINGS.map((b) =>
          api.bookings.getBuildingAvailability({
            building: b.name,
            startAt: queryInterval.startAt,
            endAt: queryInterval.endAt,
          })
        )
      );

      const nextMap = {};
      let totalAvailable = 0;
      let totalOccupied = 0;
      let totalMaintenance = 0;
      let totalUnknown = 0;
      let totalFacilitiesCount = 0;

      results.forEach((res, index) => {
        const b = VERIFIED_CAMPUS_BUILDINGS[index];
        const payload = res.status === "fulfilled" ? (res.value?.data || res.value) : null;
        if (payload?.summary) {
          const data = payload;
          nextMap[b.name] = data;

          const counts = data.summary?.counts || {};
          totalAvailable += counts.available || 0;
          totalOccupied += counts.occupied || 0;
          totalMaintenance += counts.maintenance || 0;
          totalUnknown += counts.unknown || 0;
          totalFacilitiesCount += data.summary?.total || b.resources.length;
        } else {
          const fallbackCount = b.resources.length;
          totalUnknown += fallbackCount;
          totalFacilitiesCount += fallbackCount;

          nextMap[b.name] = {
            building: b.name,
            summary: {
              total: fallbackCount,
              counts: {
                available: 0,
                occupied: 0,
                maintenance: 0,
                unavailable: 0,
                unknown: fallbackCount,
              },
              hasAvailability: false,
              availabilityRatio: `0/${fallbackCount}`,
              displayBadge: `${fallbackCount} Facilities (Unverified)`,
              buildingVisualState: "indeterminate_warning",
            },
            resources: b.resources.map((r) => ({
              id: r.code,
              name: r.name,
              code: r.code,
              floor: r.floor,
              roomNumber: r.roomNumber,
              capacity: r.capacity,
              resourceType: { name: r.type, code: r.type },
              generalStatus: "ACTIVE",
              availability: {
                available: false,
                visualStatus: "unknown",
                reason: "CALCULATION_ERROR",
                message: "Unable to verify live schedule for this facility",
                occupiedSoon: false,
                nextBookingAt: null,
                quota: null,
              },
            })),
          };
        }
      });

      setAvailabilityMap(nextMap);

      onMetricsUpdate?.({
        available: totalAvailable,
        occupied: totalOccupied,
        maintenance: totalMaintenance,
        unknown: totalUnknown,
        total: totalFacilitiesCount,
      });
    } catch (err) {
      setError(err?.message || "Failed to load building availability data");
    } finally {
      setLoading(false);
    }
  }, [queryInterval, onMetricsUpdate]);

  useEffect(() => {
    let ignore = false;
    const timer = setTimeout(() => {
      if (!ignore) {
        fetchAvailability();
      }
    }, 0);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [fetchAvailability, refreshKey]);

  const activeBuilding = useMemo(() => {
    if (!selectedBuildingId) return null;
    return VERIFIED_CAMPUS_BUILDINGS.find((b) => b.id === selectedBuildingId) || null;
  }, [selectedBuildingId]);

  const activePalette = useMemo(() => {
    if (!activeBuilding) return null;
    return getBuildingArchitecturalPalette(activeBuilding.code);
  }, [activeBuilding]);

  const activeBuildingAvail = useMemo(() => {
    if (!activeBuilding) return null;
    return availabilityMap[activeBuilding.name] || null;
  }, [activeBuilding, availabilityMap]);

  const studentVisibleResources = useMemo(() => {
    if (!activeBuildingAvail?.resources) return [];
    if (!isStudent) return activeBuildingAvail.resources;
    return activeBuildingAvail.resources.filter((r) => !isFacultyOrHodRoom(r));
  }, [activeBuildingAvail, isStudent]);

  const buildingFloors = useMemo(() => {
    if (!studentVisibleResources.length) return [];
    const floors = new Set(studentVisibleResources.map((r) => r.floor || "1"));
    return Array.from(floors).sort();
  }, [studentVisibleResources]);

  const filteredFacilities = useMemo(() => {
    let list = studentVisibleResources;
    if (selectedFloor !== "ALL") {
      list = list.filter((r) => (r.floor || "1") === selectedFloor);
    }
    if (onlyAvailable) {
      list = list.filter((r) => r.availability?.available);
    }
    return list;
  }, [studentVisibleResources, selectedFloor, onlyAvailable]);

  const displayCounts = useMemo(() => {
    if (!activeBuildingAvail?.resources) {
      return { available: 0, occupied: 0, maintenance: 0, unknown: 0 };
    }
    if (!isStudent) {
      return activeBuildingAvail.summary?.counts || { available: 0, occupied: 0, maintenance: 0, unknown: 0 };
    }
    return {
      available: studentVisibleResources.filter((r) => r.availability?.available).length,
      occupied: studentVisibleResources.filter((r) => r.availability?.visualStatus === "occupied").length,
      maintenance: studentVisibleResources.filter((r) => r.availability?.visualStatus === "maintenance").length,
      unknown: studentVisibleResources.filter((r) => !r.availability?.visualStatus || r.availability?.visualStatus === "unknown").length,
    };
  }, [activeBuildingAvail, isStudent, studentVisibleResources]);

  const sceneAvailabilityMap = useMemo(() => {
    if (!isStudent) return availabilityMap;
    const adjusted = { ...availabilityMap };
    for (const b of VERIFIED_CAMPUS_BUILDINGS) {
      if (b.block === "BLOCK_D" && adjusted[b.name]) {
        const avail = adjusted[b.name];
        const visibleRes = (avail.resources || []).filter((r) => !isFacultyOrHodRoom(r));
        const availCount = visibleRes.filter((r) => r.availability?.available).length;
        adjusted[b.name] = {
          ...avail,
          summary: {
            ...avail.summary,
            counts: {
              ...avail.summary?.counts,
              available: availCount,
            },
            total: visibleRes.length,
            displayBadge: `${availCount} Available`,
          },
        };
      }
    }
    return adjusted;
  }, [availabilityMap, isStudent]);

  const renderControlsToolbar = () => (
    <div className="flex flex-wrap items-center gap-2">
      {/* Date Picker */}
      <div className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-[var(--dash-card)] border border-[var(--dash-border)] text-xs text-[var(--dash-text)]">
        <Calendar className="h-3.5 w-3.5 text-[var(--dash-text-secondary)] shrink-0" />
        <input
          type="date"
          aria-label="Reservation Date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className={`bg-transparent text-[var(--dash-text)] text-xs font-mono outline-none cursor-pointer ${
            isDark ? "[color-scheme:dark]" : "[color-scheme:light]"
          }`}
        />
      </div>

      {/* Time Picker */}
      <div className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-[var(--dash-card)] border border-[var(--dash-border)] text-xs text-[var(--dash-text)]">
        <Clock className="h-3.5 w-3.5 text-[var(--dash-text-secondary)] shrink-0" />
        <input
          type="time"
          aria-label="Start Time"
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          className={`bg-transparent text-[var(--dash-text)] text-xs font-mono outline-none cursor-pointer ${
            isDark ? "[color-scheme:dark]" : "[color-scheme:light]"
          }`}
        />
      </div>

      {/* Duration Dropdown */}
      <div className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-[var(--dash-card)] border border-[var(--dash-border)] text-xs text-[var(--dash-text-secondary)]">
        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--dash-text-meta)] shrink-0" />
        <select
          aria-label="Booking Duration"
          value={durationMinutes}
          onChange={(e) => setDurationMinutes(Number(e.target.value))}
          className="bg-transparent text-[var(--dash-text)] outline-none cursor-pointer text-xs font-medium"
        >
          <option value={30} className="bg-[var(--dash-card)] text-[var(--dash-text)]">30m</option>
          <option value={60} className="bg-[var(--dash-card)] text-[var(--dash-text)]">1 hour</option>
          <option value={120} className="bg-[var(--dash-card)] text-[var(--dash-text)]">2 hours</option>
          <option value={180} className="bg-[var(--dash-card)] text-[var(--dash-text)]">3 hours</option>
          <option value={240} className="bg-[var(--dash-card)] text-[var(--dash-text)]">4 hours</option>
        </select>
      </div>

      {/* Compact Refresh */}
      <button
        type="button"
        onClick={fetchAvailability}
        disabled={loading}
        aria-label="Refresh availability data"
        title="Recalculate availability"
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--dash-card)] hover:bg-[var(--dash-card-hover)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] border border-[var(--dash-border)] transition-colors disabled:opacity-50 cursor-pointer"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
      </button>

      {/* View Mode Switcher */}
      <div className="h-8 flex items-center bg-[var(--dash-card)] p-0.5 rounded-lg border border-[var(--dash-border)]">
        <button
          type="button"
          onClick={() => setViewMode("3d")}
          className={`h-full flex items-center gap-1.5 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
            viewMode === "3d"
              ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] font-semibold shadow-sm"
              : "text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)]"
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>3D Twin</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode("2d")}
          className={`h-full flex items-center gap-1.5 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
            viewMode === "2d"
              ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] font-semibold shadow-sm"
              : "text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)]"
          }`}
        >
          <TableProperties className="h-3.5 w-3.5" />
          <span>2D Grid</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className={`flex flex-col gap-5 ${className}`}>
      {/* ─── UNIFIED INTERACTIVE 3D CAMPUS TWIN CARD ─── */}
      <div className="dash-card rounded-2xl overflow-hidden">
        {/* Single Merged Header Row */}
        <div className="px-5 py-3.5 border-b border-[var(--dash-chrome-border)] bg-[var(--dash-chrome)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-200">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[var(--dash-text)] shrink-0">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-[var(--dash-text)]">
                  Interactive Campus Digital Twin
                </h2>
                {standalone && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[10px] font-mono uppercase tracking-wider text-[var(--dash-text-secondary)]">
                    Full View
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--dash-text-meta)] mt-0.5">
                Click any building model or tab below to inspect live availability and reserve slots.
              </p>
            </div>
          </div>

          {headerAction && (
            <div className="flex items-center gap-2.5 self-start sm:self-auto">
              {headerAction}
            </div>
          )}
        </div>

        {/* Dedicated Non-Overlapping Controls & Evaluation Window Bar */}
        <div className="px-5 py-2.5 border-b border-[var(--dash-chrome-border)] bg-[var(--dash-card-subtle)] flex flex-wrap items-center justify-between gap-3 transition-colors duration-200">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 items-center px-2.5 rounded-lg bg-[var(--dash-card)] border border-[var(--dash-border)] text-[11px] font-medium text-[var(--dash-text-secondary)] tracking-wide">
              North Campus &bull; Central Campus
            </span>
            <div className="inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg bg-[var(--dash-card)] border border-[var(--dash-border)] text-[11px] text-[var(--dash-text-secondary)]">
              <span className="text-[var(--dash-text-meta)]">Window:</span>
              <span className="font-mono font-medium text-[var(--dash-text)]">
                {queryInterval.startLocalStr} – {queryInterval.endLocalStr}
              </span>
            </div>
            {loading && (
              <span className="inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg bg-[var(--dash-card)] border border-[var(--dash-border)] text-[11px] font-medium text-[var(--dash-text)]">
                <RefreshCw className="h-3 w-3 animate-spin" />
                <span>Syncing availability...</span>
              </span>
            )}
          </div>

          {renderControlsToolbar()}
        </div>

        {error && (
          <div className="mx-5 mt-4 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-xs">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Viewport / 2D Matrix */}
        {viewMode === "3d" ? (
          <>
            <div className="relative h-[380px] sm:h-[420px] lg:h-[460px] w-full bg-[var(--dash-canvas)] transition-colors duration-200">
              <CampusScene
                dashboard
                selectedBuildingId={selectedBuildingId}
                onSelectBuilding={(id) => {
                  if (id) setSelectedBuildingId(id);
                  setSelectedFloor("ALL");
                }}
                buildingAvailabilityMap={sceneAvailabilityMap}
              />
            </div>

            {/* Building Selector Tabs Horizontal Pill Bar */}
            <div className="px-4 sm:px-5 py-3 border-t border-[var(--dash-chrome-border)] bg-[var(--dash-chrome)] flex flex-wrap items-center justify-between gap-2.5 transition-colors duration-200">
              <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Campus Buildings">
                {VERIFIED_CAMPUS_BUILDINGS.map((b) => {
                  const isActive = selectedBuildingId === b.id;
                  const label = BUILDING_TAB_LABELS[b.id] || b.name;
                  const bAvail = availabilityMap[b.name];
                  const counts = bAvail?.summary?.counts;
                  const totalRes =
                    isStudent && b.block === "BLOCK_D"
                      ? (bAvail?.resources || []).filter((r) => !isFacultyOrHodRoom(r)).length
                      : bAvail?.summary?.total ?? b.resources.length;
                  const openCount =
                    isStudent && b.block === "BLOCK_D"
                      ? (bAvail?.resources || []).filter((r) => !isFacultyOrHodRoom(r) && r.availability?.available).length
                      : counts?.available ?? 0;

                  return (
                    <button
                      key={b.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setSelectedBuildingId(b.id);
                        setSelectedFloor("ALL");
                      }}
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all duration-150 cursor-pointer ${
                        isActive
                          ? "bg-[var(--dash-nav-active-bg)] border border-[var(--dash-nav-active-border)] text-[var(--dash-nav-active-text)] shadow-xs font-semibold"
                          : "bg-transparent border border-[var(--dash-border)] text-[var(--dash-text-secondary)] hover:bg-[var(--dash-card-hover)] hover:border-[var(--dash-border-hover)] hover:text-[var(--dash-text)]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          openCount > 0 ? "bg-emerald-500" : "bg-[var(--dash-text-meta)]"
                        }`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                          isActive
                            ? "bg-[var(--dash-card)] text-[var(--dash-text-secondary)] border-[var(--dash-border)]"
                            : "bg-[var(--dash-card-subtle)] text-[var(--dash-text-meta)] border-transparent"
                        }`}
                      >
                        {b.code}
                        {bAvail ? ` · ${openCount}/${totalRes}` : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeBuilding && (
                <div className="hidden md:flex items-center gap-2 text-[11px] text-[var(--dash-text-meta)] font-mono">
                  <span>Selected:</span>
                  <span className="text-[var(--dash-text)] font-medium">{activeBuilding.name}</span>
                </div>
              )}
            </div>
          </>
        ) : (
          /* ─── 2D SCHEDULE MATRIX ─── */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[var(--dash-text)]">
              <thead className="bg-[var(--dash-chrome)] text-[11px] uppercase tracking-wider text-[var(--dash-text-meta)] border-b border-[var(--dash-border)]">
                <tr>
                  <th className="px-5 py-3 font-medium">Building</th>
                  <th className="px-4 py-3 font-medium">Facility</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Floor &amp; Room</th>
                  <th className="px-4 py-3 font-medium">Capacity</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dash-border)]">
                {VERIFIED_CAMPUS_BUILDINGS.flatMap((b) => {
                  const bAvail = availabilityMap[b.name];
                  const bPalette = getBuildingArchitecturalPalette(b.code);
                  let resources =
                    bAvail?.resources ||
                    b.resources.map((r) => ({
                      id: r.code,
                      code: r.code,
                      name: r.name,
                      type: r.type,
                      floor: r.floor,
                      roomNumber: r.roomNumber,
                      capacity: r.capacity,
                      roomCategory: r.roomCategory,
                      allowedRoles: r.allowedRoles,
                      availability: { visualStatus: "unknown", available: false },
                    }));

                  if (isStudent) {
                    resources = resources.filter((r) => !isFacultyOrHodRoom(r));
                  }

                  return resources.map((r) => {
                    const statusMeta = getFacilityStatusMeta(r.availability?.visualStatus);
                    const isAvailable = r.availability?.available;
                    const bookUrl = `/dashboard/calendar?resourceId=${r.code}&startAt=${encodeURIComponent(
                      queryInterval.startAt
                    )}&endAt=${encodeURIComponent(queryInterval.endAt)}`;

                    return (
                      <tr key={`${b.code}-${r.code}`} className="hover:bg-[var(--dash-card-hover)] transition-colors">
                        <td className="px-5 py-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold mr-2 ${bPalette.badgeClass}`}>
                            {b.code}
                          </span>
                          <span className="font-medium text-[var(--dash-text)]">{b.name}</span>
                        </td>
                        <td className="px-4 py-3 font-medium text-[var(--dash-text)]">
                          {r.name} <span className="font-mono text-[var(--dash-text-meta)] text-[11px]">({r.code})</span>
                        </td>
                        <td className="px-4 py-3 text-[var(--dash-text-secondary)]">
                          {r.type || r.resourceType?.name || "Facility"}
                        </td>
                        <td className="px-4 py-3 text-[var(--dash-text-secondary)]">
                          Floor {r.floor || "1"} &bull; Room {r.roomNumber || r.code}
                        </td>
                        <td className="px-4 py-3 text-[var(--dash-text-secondary)] tabular-nums">{r.capacity} seats</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${statusMeta.badgeClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {isAvailable ? (
                            <Link
                              href={bookUrl}
                              className="dash-btn-primary inline-flex items-center gap-1 px-3 py-1 rounded-lg font-semibold text-xs"
                            >
                              Book
                            </Link>
                          ) : (
                            <span className="text-[var(--dash-text-meta)] text-[11px] italic">Unavailable</span>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── 2-COLUMN SPLIT: BUILDING ROOM INSPECTOR (65%) | SCHEDULE & QUICK FINDER (35%) ─── */}
      {viewMode === "3d" && (
        <div
          className={
            asideContent
              ? "grid grid-cols-1 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] gap-5 items-stretch"
              : "grid grid-cols-1"
          }
        >
          {/* Left Column (65%): Building Room Inspector + Optional Footer */}
          <div className="min-w-0 flex flex-col gap-5 h-full">
            {activeBuilding ? (
              <div className="dash-card rounded-2xl p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-4">
                {/* Inspector Header + Breakdown Chips */}
                <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4 border-b border-[var(--dash-border)] pb-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-mono font-semibold ${
                          activePalette?.badgeClass ||
                          "bg-[var(--dash-card-subtle)] text-[var(--dash-text)] border border-[var(--dash-border)]"
                        }`}
                      >
                        {activeBuilding.code}
                      </span>
                      <span className="text-xs text-[var(--dash-text-secondary)]">{activeBuilding.campus}</span>
                      {activePalette?.theme && (
                        <span className="text-[11px] text-[var(--dash-text-meta)] border-l border-[var(--dash-border)] pl-2">
                          {activePalette.theme}
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-semibold tracking-tight text-[var(--dash-text)]">
                      {activeBuilding.name}
                    </h3>
                    <p className="text-xs text-[var(--dash-text-secondary)] max-w-2xl leading-relaxed">
                      {activeBuilding.description}
                    </p>
                  </div>

                  {/* Compact Status Telemetry */}
                  {activeBuildingAvail?.summary?.counts && (
                    <div className="grid grid-cols-4 gap-2 shrink-0 min-w-[260px]">
                      <div className="px-3 py-2 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-center">
                        <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {displayCounts.available}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-[var(--dash-text-meta)] mt-0.5 font-medium">
                          Available
                        </div>
                      </div>
                      <div className="px-3 py-2 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-center">
                        <div className="text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                          {displayCounts.occupied}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-[var(--dash-text-meta)] mt-0.5 font-medium">
                          Occupied
                        </div>
                      </div>
                      <div className="px-3 py-2 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-center">
                        <div className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          {displayCounts.maintenance}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-[var(--dash-text-meta)] mt-0.5 font-medium">
                          Maint.
                        </div>
                      </div>
                      <div className="px-3 py-2 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-center">
                        <div className="text-base font-bold text-[var(--dash-text-secondary)] tabular-nums">
                          {displayCounts.unknown}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-[var(--dash-text-meta)] mt-0.5 font-medium">
                          Unverified
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Floor Filter Pills & Available-Only Quick Filter */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {buildingFloors.length > 1 && (
                      <>
                        <span className="text-[11px] text-[var(--dash-text-meta)] mr-1 flex items-center gap-1 shrink-0">
                          <Layers className="h-3 w-3" /> Floor:
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedFloor("ALL")}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                            selectedFloor === "ALL"
                              ? "bg-[var(--dash-nav-active-bg)] border border-[var(--dash-nav-active-border)] text-[var(--dash-nav-active-text)] font-semibold"
                              : "text-[var(--dash-text-secondary)] border border-transparent hover:text-[var(--dash-text)] hover:bg-[var(--dash-card-hover)]"
                          }`}
                        >
                          All ({studentVisibleResources.length})
                        </button>
                        {buildingFloors.map((floor) => {
                          const count = studentVisibleResources.filter((r) => (r.floor || "1") === floor).length;
                          return (
                            <button
                              key={floor}
                              type="button"
                              onClick={() => setSelectedFloor(floor)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                                selectedFloor === floor
                                  ? "bg-[var(--dash-nav-active-bg)] border border-[var(--dash-nav-active-border)] text-[var(--dash-nav-active-text)] font-semibold"
                                  : "text-[var(--dash-text-secondary)] border border-transparent hover:text-[var(--dash-text)] hover:bg-[var(--dash-card-hover)]"
                              }`}
                            >
                              Floor {floor} ({count})
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>

                  {/* Quick Open Rooms Filter */}
                  <button
                    type="button"
                    onClick={() => setOnlyAvailable((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                      onlyAvailable
                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
                        : "bg-[var(--dash-card-subtle)] border-[var(--dash-border)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)]"
                    }`}
                  >
                    <Filter className="h-3 w-3" />
                    <span>Available Only</span>
                  </button>
                </div>

                {/* Facility Room Cards Grid */}
                {filteredFacilities.length > 0 ? (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                    {filteredFacilities.map((r) => {
                      const statusMeta = getFacilityStatusMeta(r.availability?.visualStatus);
                      const isAvailable = r.availability?.available;
                      const bookUrl = `/dashboard/calendar?resourceId=${r.code}&startAt=${encodeURIComponent(
                        queryInterval.startAt
                      )}&endAt=${encodeURIComponent(queryInterval.endAt)}`;

                      return (
                        <div
                          key={r.code}
                          className="p-4 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] hover:bg-[var(--dash-card-hover)] hover:border-[var(--dash-border-hover)] transition-all duration-200 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[var(--dash-text)] text-sm truncate">
                                  {r.name}
                                </span>
                                <span className="font-mono text-[10px] text-[var(--dash-text-secondary)] px-1.5 py-0.5 rounded bg-[var(--dash-card)] border border-[var(--dash-border)]">
                                  {r.code}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--dash-text-secondary)] mt-1.5">
                                <span className="flex items-center gap-1">
                                  <MapPin className="h-3 w-3 text-[var(--dash-text-meta)]" /> Floor {r.floor || "1"} &bull; Room {r.roomNumber || r.code}
                                </span>
                                <span className="flex items-center gap-1 tabular-nums">
                                  <Users className="h-3 w-3 text-[var(--dash-text-meta)]" /> {r.capacity} seats
                                </span>
                              </div>
                            </div>

                            <span
                              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${statusMeta.badgeClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                              {statusMeta.label}
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-2.5 border-t border-[var(--dash-border)] text-xs">
                            <span className="text-[11px] text-[var(--dash-text-meta)]">
                              {r.resourceType?.name || r.type || "Academic Facility"}
                            </span>

                            {isAvailable ? (
                              <Link
                                href={bookUrl}
                                className="dash-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs"
                              >
                                <span>Book Slot</span>
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            ) : (
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="text-[11px] text-[var(--dash-text-meta)] italic"
                                  title={r.availability?.message || statusMeta.description}
                                >
                                  {r.availability?.visualStatus === "occupied"
                                    ? "Occupied"
                                    : r.availability?.visualStatus === "maintenance"
                                    ? "Maintenance"
                                    : r.availability?.reason === "TIMETABLE_CONFLICT"
                                    ? "Class Session"
                                    : "Unavailable"}
                                </span>
                                <Link
                                  href={`/dashboard/calendar?resourceId=${r.code}&date=${encodeURIComponent(queryInterval.startAt)}`}
                                  className="text-[11px] text-[var(--dash-text)] hover:underline font-medium inline-flex items-center gap-0.5"
                                >
                                  Schedule <ArrowRight className="h-3 w-3" />
                                </Link>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl border border-dashed border-[var(--dash-border)] bg-[var(--dash-card-subtle)] text-center text-xs text-[var(--dash-text-secondary)]">
                    No facilities match the current filter criteria.{" "}
                    {onlyAvailable && (
                      <button
                        type="button"
                        onClick={() => setOnlyAvailable(false)}
                        className="underline font-medium text-[var(--dash-text)] cursor-pointer ml-1"
                      >
                        Show all rooms
                      </button>
                    )}
                  </div>
                )}
                </div>

                {/* Balanced Inspector Footer */}
                <div className="pt-3 border-t border-[var(--dash-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--dash-text-meta)]">
                  <span>
                    Showing{" "}
                    <strong className="font-medium text-[var(--dash-text)] tabular-nums">
                      {filteredFacilities.length}
                    </strong>{" "}
                    of {studentVisibleResources.length}{" "}
                    {studentVisibleResources.length === 1 ? "facility" : "facilities"}
                  </span>
                  <Link
                    href="/dashboard/resources"
                    className="inline-flex items-center gap-1 font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] transition-colors"
                  >
                    <span>Explore all resources</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="dash-card rounded-2xl border-dashed p-8 flex-1 flex flex-col items-center justify-center text-center text-[var(--dash-text-secondary)]">
                <Compass className="h-10 w-10 text-[var(--dash-text-meta)] mb-3" />
                <p className="text-sm font-medium text-[var(--dash-text)]">Select a Building</p>
                <p className="text-xs text-[var(--dash-text-meta)] max-w-xs mt-1">
                  Click any 3D building model or tab above to inspect facilities and operational availability.
                </p>
              </div>
            )}

            {leftFooterContent}
          </div>

          {/* Right Column (35%): My Schedule & Quick Room Finder */}
          {asideContent && <div className="min-w-0 flex flex-col gap-5 h-full">{asideContent}</div>}
        </div>
      )}
    </div>
  );
}
