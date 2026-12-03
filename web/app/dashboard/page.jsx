"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  Building2,
  Calendar,
  CalendarCheck,
  CalendarDays,
  Clock,
  Compass,
  RefreshCw,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { PageContainer } from "@/components/layout";
import { Badge, Skeleton } from "@/components/ui";
import { CampusWorkspace } from "@/components/campus/campus-workspace";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const ACTIVE_RESERVATION_STATES = Object.freeze(["CONFIRMED", "PENDING", "CHECKED_IN"]);
const REVIEWER_ROLES = Object.freeze(["ADMIN", "FACILITY_MANAGER", "DEPARTMENT_HEAD", "FACULTY"]);

function resolveInstitutionalTimezone(user) {
  if (user?.preferences?.timezone && typeof user.preferences.timezone === "string") {
    return user.preferences.timezone.trim();
  }
  if (
    typeof process !== "undefined" &&
    process.env?.NEXT_PUBLIC_DEFAULT_TIMEZONE &&
    typeof process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE === "string"
  ) {
    return process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE.trim();
  }
  try {
    if (typeof window !== "undefined") {
      const clientTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (clientTz && typeof clientTz === "string" && (clientTz.includes("/") || clientTz === "UTC" || clientTz === "GMT")) {
        return clientTz;
      }
    }
  } catch {
    // Intl timezone resolution unavailable
  }
  return "UTC";
}

function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const find = (type) => parts.find((p) => p.type === type)?.value;
  return {
    year: Number(find("year")),
    month: Number(find("month")),
    day: Number(find("day")),
    hour: Number(find("hour") === "24" ? 0 : find("hour")),
    minute: Number(find("minute")),
    second: Number(find("second")),
  };
}

function zonedTimeToUtc(dateStr, timeStr, timeZone) {
  const [origYear, origMonth, origDay] = dateStr.split("-").map(Number);
  let year = origYear;
  let month = origMonth;
  let day = origDay;
  let hours;
  let minutes;

  if (timeStr === "24:00") {
    const nextDay = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0));
    year = nextDay.getUTCFullYear();
    month = nextDay.getUTCMonth() + 1;
    day = nextDay.getUTCDate();
    hours = 0;
    minutes = 0;
  } else {
    const [h, m] = timeStr.split(":").map(Number);
    hours = h;
    minutes = m;
  }

  const guess = new Date(Date.UTC(year, month - 1, day, hours, minutes, 0));
  const parts = getZonedParts(guess, timeZone);
  const diff =
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) -
    Date.UTC(year, month - 1, day, hours, minutes);
  const result = new Date(guess.getTime() - diff);

  const verifyParts = getZonedParts(result, timeZone);
  const verifyDiff =
    Date.UTC(verifyParts.year, verifyParts.month - 1, verifyParts.day, verifyParts.hour, verifyParts.minute) -
    Date.UTC(year, month - 1, day, hours, minutes);

  return new Date(result.getTime() - verifyDiff);
}

function getTodayBoundsInTimezone(now = new Date(), timeZone = "UTC") {
  const parts = getZonedParts(now, timeZone);
  const dateStr = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  const startInstant = zonedTimeToUtc(dateStr, "00:00", timeZone);
  const endInstant = zonedTimeToUtc(dateStr, "24:00", timeZone);
  return { dateStr, startInstant, endInstant };
}

function formatRole(role) {
  const map = {
    STUDENT: "Student",
    FACULTY: "Faculty Member",
    ADMIN: "System Administrator",
    FACILITY_MANAGER: "Facility Manager",
    DEPARTMENT_HEAD: "Department Head",
    DEAN: "Academic Dean",
    STAFF: "Campus Staff",
    CUSTODIAN: "Facility Custodian",
  };
  return map[role] || role;
}

function formatHeaderDate(date = new Date(), timeZone = "UTC") {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(date);
}

function formatBookingInterval(startAt, endAt, timeZone = "UTC") {
  try {
    const s = new Date(startAt);
    const e = new Date(endAt);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return "Scheduled Interval";

    const dateStr = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone,
    }).format(s);

    const sTime = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    }).format(s);

    const eTime = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    }).format(e);

    const tzShort = timeZone === "UTC" ? "UTC" : `(${timeZone})`;
    return `${dateStr} • ${sTime} – ${eTime} ${tzShort}`;
  } catch {
    return "Scheduled Interval";
  }
}

function formatTimeOnly(date, timeZone = "UTC") {
  try {
    const d = new Date(date);
    if (isNaN(d.getTime())) return "--:--";
    return new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    }).format(d);
  } catch {
    return "--:--";
  }
}

export default function DashboardPage() {
  const { user } = useAuth();
  const timeZone = useMemo(() => resolveInstitutionalTimezone(user), [user]);

  const [rawBookings, setRawBookings] = useState([]);
  const [activeResourcesTotal, setActiveResourcesTotal] = useState(null);
  const [pendingApprovalsTotal, setPendingApprovalsTotal] = useState(null);
  const [campusMetrics, setCampusMetrics] = useState({
    available: null,
    occupied: null,
    maintenance: null,
    unknown: null,
    total: null,
  });
  const [workspaceRefreshKey, setWorkspaceRefreshKey] = useState(0);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const [sectionStatus, setSectionStatus] = useState({
    bookings: { isLoading: true, error: null },
    activeResources: { isLoading: true, error: null },
    maintenanceResources: { isLoading: true, error: null },
    approvals: { isLoading: true, error: null },
  });

  const [isRefreshing, setIsRefreshing] = useState(false);
  const requestIdRef = useRef(0);

  const isReviewer = useMemo(() => {
    return user?.roles?.some((r) => REVIEWER_ROLES.includes(r));
  }, [user]);

  const [lastFetchedAt, setLastFetchedAt] = useState(() => Date.now());
  const [scheduleTab, setScheduleTab] = useState("UPCOMING");

  const loadDashboardData = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    setSectionStatus({
      bookings: { isLoading: true, error: null },
      activeResources: { isLoading: true, error: null },
      maintenanceResources: { isLoading: true, error: null },
      approvals: { isLoading: true, error: null },
    });

    const bookingsPromise = api.bookings.list({ limit: 50 });
    const activeResPromise = api.resources.list({ status: "ACTIVE", limit: 1 });
    const maintResPromise = api.resources.list({ status: "MAINTENANCE", limit: 1 });
    const approvalsPromise = isReviewer
      ? api.approvals.getPending({ limit: 1 })
      : Promise.resolve(null);

    const [bookingsResult, activeResult, maintResult, approvalsResult] =
      await Promise.allSettled([
        bookingsPromise,
        activeResPromise,
        maintResPromise,
        approvalsPromise,
      ]);

    if (currentRequestId !== requestIdRef.current) return;

    if (bookingsResult.status === "fulfilled") {
      const list = bookingsResult.value?.bookings || bookingsResult.value?.items || [];
      setRawBookings(list);
      setSectionStatus((prev) => ({
        ...prev,
        bookings: { isLoading: false, error: null },
      }));
    } else {
      setRawBookings([]);
      setSectionStatus((prev) => ({
        ...prev,
        bookings: {
          isLoading: false,
          error: bookingsResult.reason?.message || "Failed to load reservations",
        },
      }));
    }

    if (activeResult.status === "fulfilled") {
      const total =
        typeof activeResult.value?.total === "number" ? activeResult.value.total : 0;
      setActiveResourcesTotal(total);
      setSectionStatus((prev) => ({
        ...prev,
        activeResources: { isLoading: false, error: null },
      }));
    } else {
      setActiveResourcesTotal(null);
      setSectionStatus((prev) => ({
        ...prev,
        activeResources: {
          isLoading: false,
          error: activeResult.reason?.message || "Failed to load facilities",
        },
      }));
    }

    if (maintResult.status === "fulfilled") {
      setSectionStatus((prev) => ({
        ...prev,
        maintenanceResources: { isLoading: false, error: null },
      }));
    } else {
      setSectionStatus((prev) => ({
        ...prev,
        maintenanceResources: {
          isLoading: false,
          error: maintResult.reason?.message || "Failed to load maintenance status",
        },
      }));
    }

    if (isReviewer) {
      if (approvalsResult.status === "fulfilled") {
        const total =
          typeof approvalsResult.value?.total === "number"
            ? approvalsResult.value.total
            : 0;
        setPendingApprovalsTotal(total);
        setSectionStatus((prev) => ({
          ...prev,
          approvals: { isLoading: false, error: null },
        }));
      } else {
        setPendingApprovalsTotal(null);
        setSectionStatus((prev) => ({
          ...prev,
          approvals: {
            isLoading: false,
            error: approvalsResult.reason?.message || "Failed to load approvals",
          },
        }));
      }
    } else {
      setSectionStatus((prev) => ({
        ...prev,
        approvals: { isLoading: false, error: null },
      }));
    }

    setLastFetchedAt(Date.now());
    setIsRefreshing(false);
  }, [isReviewer]);

  useEffect(() => {
    let ignore = false;
    const timer = setTimeout(() => {
      if (!ignore) {
        loadDashboardData();
      }
    }, 0);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [loadDashboardData]);

  const handleRefresh = () => {
    setBannerDismissed(false);
    setIsRefreshing(true);
    setWorkspaceRefreshKey((k) => k + 1);
    loadDashboardData();
  };

  const userBookings = useMemo(() => {
    const map = new Map();
    for (const b of rawBookings) {
      const id = b._id || b.id;
      if (id && !map.has(id)) {
        map.set(id, b);
      }
    }
    const deduped = Array.from(map.values());

    if (user?.id) {
      return deduped.filter((b) => {
        const bUserId =
          b.user?._id || b.user?.id || (typeof b.user === "string" ? b.user : null);
        return !bUserId || bUserId === user.id;
      });
    }
    return deduped;
  }, [rawBookings, user]);

  const todayScheduleData = useMemo(() => {
    const refDate = new Date(lastFetchedAt);
    const bounds = getTodayBoundsInTimezone(refDate, timeZone);
    const startMs = bounds.startInstant.getTime();
    const endMs = bounds.endInstant.getTime();

    const filtered = userBookings
      .filter((b) => {
        if (!ACTIVE_RESERVATION_STATES.includes(b.status)) return false;
        const bStartMs = new Date(b.startAt).getTime();
        const bEndMs = new Date(b.endAt).getTime();
        if (isNaN(bStartMs) || isNaN(bEndMs)) return false;
        return bStartMs < endMs && bEndMs > startMs;
      })
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

    return {
      todayDateStr: bounds.dateStr,
      items: filtered,
    };
  }, [userBookings, timeZone, lastFetchedAt]);

  const upcomingBookings = useMemo(() => {
    const nowMs = lastFetchedAt;
    return userBookings
      .filter((b) => {
        if (!ACTIVE_RESERVATION_STATES.includes(b.status)) return false;
        const bEndMs = new Date(b.endAt).getTime();
        if (isNaN(bEndMs)) return false;
        return bEndMs > nowMs;
      })
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  }, [userBookings, lastFetchedAt]);

  const displayedPendingCount = useMemo(() => {
    if (isReviewer) {
      return pendingApprovalsTotal;
    }
    if (sectionStatus.bookings.error) {
      return null;
    }
    return userBookings.filter((b) => b.status === "PENDING").length;
  }, [isReviewer, pendingApprovalsTotal, userBookings, sectionStatus.bookings.error]);

  const partialFailures = useMemo(() => {
    const errors = [];
    if (sectionStatus.bookings.error) {
      errors.push({ shortLabel: "Bookings", message: sectionStatus.bookings.error });
    }
    if (sectionStatus.activeResources.error) {
      errors.push({ shortLabel: "Facilities", message: sectionStatus.activeResources.error });
    }
    if (sectionStatus.maintenanceResources.error) {
      errors.push({ shortLabel: "Maintenance", message: sectionStatus.maintenanceResources.error });
    }
    if (isReviewer && sectionStatus.approvals.error) {
      errors.push({ shortLabel: "Approvals", message: sectionStatus.approvals.error });
    }
    return errors;
  }, [sectionStatus, isReviewer]);

  // Right column stack (35% width) aligned evenly beside Left Column (Building Room Inspector + Guidelines)
  const rightStackContent = (
    <>
      {/* 1. My Schedule & Bookings */}
      <div className="dash-card rounded-2xl p-5 flex-1 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[var(--dash-border)] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[var(--dash-text)] flex items-center justify-center shrink-0">
              <CalendarCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--dash-text)]">
                My Schedule &amp; Bookings
              </h2>
              <p className="text-[11px] text-[var(--dash-text-meta)]">
                Upcoming reservations &amp; agenda
              </p>
            </div>
          </div>

          <Link
            href="/dashboard/bookings"
            className="text-xs text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] font-medium inline-flex items-center gap-1 transition-colors"
          >
            <span>All ({userBookings.length})</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {/* Compact Switcher */}
        <div className="mt-3.5 flex items-center bg-[var(--dash-card-subtle)] p-1 rounded-xl border border-[var(--dash-border)] text-xs shrink-0">
          <button
            type="button"
            onClick={() => setScheduleTab("UPCOMING")}
            className={`flex-1 py-1.5 px-3 rounded-lg font-medium transition-all cursor-pointer ${
              scheduleTab === "UPCOMING"
                ? "bg-[var(--dash-nav-active-bg)] border border-[var(--dash-nav-active-border)] text-[var(--dash-nav-active-text)] font-semibold shadow-xs"
                : "text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)]"
            }`}
          >
            Upcoming ({upcomingBookings.length})
          </button>
          <button
            type="button"
            onClick={() => setScheduleTab("TODAY")}
            className={`flex-1 py-1.5 px-3 rounded-lg font-medium transition-all cursor-pointer ${
              scheduleTab === "TODAY"
                ? "bg-[var(--dash-nav-active-bg)] border border-[var(--dash-nav-active-border)] text-[var(--dash-nav-active-text)] font-semibold shadow-xs"
                : "text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)]"
            }`}
          >
            Today ({todayScheduleData.items.length})
          </button>
        </div>

        <div className="pt-3.5 flex-1 flex flex-col">
          {sectionStatus.bookings.isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          ) : sectionStatus.bookings.error ? (
            <div className="flex-1 flex flex-col justify-center">
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2 text-xs">
                <span className="truncate">{sectionStatus.bookings.error}</span>
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 font-medium text-[11px] shrink-0 transition-colors cursor-pointer"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : scheduleTab === "UPCOMING" ? (
            upcomingBookings.length > 0 ? (
              <div className="space-y-2.5">
                {upcomingBookings.slice(0, 4).map((b) => {
                  const resObj = typeof b.resource === "object" && b.resource ? b.resource : null;
                  const resName = resObj?.name || "Campus Facility";
                  const resCode = resObj?.code || "RES";
                  const intervalStr = formatBookingInterval(b.startAt, b.endAt, timeZone);

                  return (
                    <div
                      key={b._id || b.id}
                      className="p-3 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] hover:bg-[var(--dash-card-hover)] hover:border-[var(--dash-border-hover)] transition-all flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--dash-card)] border border-[var(--dash-border)] text-[var(--dash-text)]">
                            {resCode}
                          </span>
                          <span className="text-xs font-medium text-[var(--dash-text)] truncate">
                            {b.title || resName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--dash-text-meta)] font-mono">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span className="truncate">{intervalStr}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge
                          variant={
                            b.status === "CONFIRMED" || b.status === "CHECKED_IN"
                              ? "available"
                              : b.status === "PENDING"
                              ? "pending"
                              : "neutral"
                          }
                          dot
                        >
                          {b.status}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex-1 p-5 text-center rounded-xl bg-[var(--dash-card-subtle)] border border-dashed border-[var(--dash-border)] flex flex-col items-center justify-center">
                <CalendarDays className="h-5 w-5 text-[var(--dash-text-secondary)] mb-2" />
                <p className="text-xs font-semibold text-[var(--dash-text)]">No upcoming bookings</p>
                <p className="text-[11px] text-[var(--dash-text-meta)] mt-1 mb-3.5 max-w-[240px]">
                  Reserve a lab, lecture hall, or seminar room to see it listed here.
                </p>
                <Link
                  href="/dashboard/calendar"
                  className="dash-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Book a Room</span>
                </Link>
              </div>
            )
          ) : todayScheduleData.items.length > 0 ? (
            <div className="space-y-2.5">
              {todayScheduleData.items.map((b) => {
                const resObj = typeof b.resource === "object" && b.resource ? b.resource : null;
                const resName = resObj?.name || "Campus Facility";
                const resCode = resObj?.code || "RES";
                const sTime = formatTimeOnly(b.startAt, timeZone);
                const eTime = formatTimeOnly(b.endAt, timeZone);

                return (
                  <div
                    key={b._id || b.id}
                    className="p-3 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] hover:bg-[var(--dash-card-hover)] hover:border-[var(--dash-border-hover)] transition-all flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--dash-card)] border border-[var(--dash-border)] text-[var(--dash-text)]">
                          {resCode}
                        </span>
                        <span className="text-xs font-medium text-[var(--dash-text)] truncate">
                          {b.title || resName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--dash-text-meta)] font-mono">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>{sTime} – {eTime} ({timeZone})</span>
                      </div>
                    </div>

                    <Link
                      href={`/dashboard/calendar?resourceId=${resObj?._id || (typeof b.resource === "object" ? b.resource?._id : b.resource)}&date=${b.startAt}`}
                      className="px-2.5 py-1 rounded-lg bg-[var(--dash-card)] border border-[var(--dash-border)] hover:border-[var(--dash-border-hover)] text-[var(--dash-text)] text-[11px] font-medium shrink-0 transition-colors"
                    >
                      View
                    </Link>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 p-5 text-center rounded-xl bg-[var(--dash-card-subtle)] border border-dashed border-[var(--dash-border)] flex flex-col items-center justify-center">
              <CheckCircle2 className="h-5 w-5 text-emerald-500 mb-2" />
              <p className="text-xs font-semibold text-[var(--dash-text)]">Agenda clear today</p>
              <p className="text-[11px] text-[var(--dash-text-meta)] mt-1 mb-3.5">
                {todayScheduleData.todayDateStr} has no conflicting sessions.
              </p>
              <Link
                href="/dashboard/calendar"
                className="dash-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Book a Slot</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* 2. Quick Room Finder */}
      <div className="dash-card rounded-2xl p-5 shrink-0">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-sm font-semibold text-[var(--dash-text)]">
            Quick Room Finder
          </h2>
          <Link
            href="/dashboard/resources"
            className="text-xs text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] font-medium transition-colors"
          >
            View All &rarr;
          </Link>
        </div>
        <p className="text-[11px] text-[var(--dash-text-meta)] mb-3.5">
          Fast 1-click booking for popular campus spaces.
        </p>

        <div className="space-y-2.5">
          {[
            { code: "LAB-301", name: "AI & Robotics Lab", meta: "Turing Center • Floor 3 • 45 seats" },
            { code: "LH-102", name: "Hopper Lecture Hall", meta: "Hopper Complex • Floor 1 • 80 seats" },
            { code: "SEM-204", name: "Executive Seminar Room", meta: "Innovation Center • Floor 2 • 25 seats" },
          ].map((room) => (
            <div
              key={room.code}
              className="p-3 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] hover:bg-[var(--dash-card-hover)] hover:border-[var(--dash-border-hover)] transition-all flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--dash-card)] text-[var(--dash-text)] border border-[var(--dash-border)]">
                    {room.code}
                  </span>
                  <span className="text-xs font-medium text-[var(--dash-text)] truncate">
                    {room.name}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--dash-text-meta)] truncate">{room.meta}</div>
              </div>
              <Link
                href={`/dashboard/calendar?resourceId=${room.code}`}
                className="px-3 py-1.5 rounded-lg bg-[var(--dash-card)] hover:bg-[var(--dash-btn-bg)] text-[var(--dash-text)] hover:text-[var(--dash-btn-text)] border border-[var(--dash-border)] text-xs font-medium shrink-0 transition-all"
              >
                Book
              </Link>
            </div>
          ))}
        </div>
      </div>
    </>
  );

  // Left footer bar placed under Building Room Inspector so left (65%) & right (35%) columns finish level
  const leftFooterContent = isReviewer ? (
    <div className="dash-card rounded-2xl p-5 shrink-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[var(--dash-text)] shrink-0" />
            <h2 className="text-sm font-semibold text-[var(--dash-text)]">Approver Oversight</h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-400">
              {pendingApprovalsTotal !== null ? `${pendingApprovalsTotal} pending` : "0 pending"}
            </span>
          </div>
          <p className="text-xs text-[var(--dash-text-meta)]">
            Multi-tier reservation governance and departmental review queue.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/dashboard/approval-policies"
            className="px-3 py-1.5 rounded-lg bg-[var(--dash-card-subtle)] hover:bg-[var(--dash-card-hover)] border border-[var(--dash-border)] text-xs font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] transition-colors"
          >
            Policies
          </Link>
          <Link
            href="/dashboard/approvals"
            className="dash-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold text-xs"
          >
            <span>Open Queue</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  ) : (
    <div className="dash-card rounded-2xl p-5 shrink-0">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--dash-text-secondary)]" />
          <h2 className="text-sm font-semibold text-[var(--dash-text)]">Booking Guidelines</h2>
        </div>
        <Link
          href="/dashboard/bookings"
          className="text-xs text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] font-medium transition-colors"
        >
          My Bookings &rarr;
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[var(--dash-text-secondary)]">
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)]">
          <Clock className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
          <div>
            <div className="text-[var(--dash-text)] font-medium">15-Min QR Check-In</div>
            <p className="text-[11px] text-[var(--dash-text-meta)] mt-0.5 leading-relaxed">
              Scan at the door upon arrival to keep your reserved slot active.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--dash-card-subtle)] border border-[var(--dash-border)]">
          <ShieldCheck className="h-4 w-4 text-[var(--dash-text-secondary)] shrink-0 mt-0.5" />
          <div>
            <div className="text-[var(--dash-text)] font-medium">Two-Step Approval</div>
            <p className="text-[11px] text-[var(--dash-text-meta)] mt-0.5 leading-relaxed">
              Student facility requests route automatically for department sign-off.
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-full py-6 sm:py-7 bg-[var(--dash-canvas)] text-[var(--dash-text)] transition-colors duration-200">
      <PageContainer className="space-y-5 max-w-[1600px] mx-auto">
        {/* ─── 1. STREAMLINED TOP HEADER BAR ─── */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[var(--dash-chrome-border)]">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-[var(--dash-text)]">
                {user?.name ? `Welcome back, ${user.name}` : "Welcome to CampusFlow"}
              </h1>
              {user?.roles?.[0] && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[var(--dash-text-secondary)]">
                  {formatRole(user.roles[0])}
                </span>
              )}
            </div>
            <p className="text-sm text-[var(--dash-text-secondary)] mt-1">
              Manage your bookings, explore campus facilities, and check live room availability.
            </p>
          </div>

          {/* Right-Aligned Horizontal Action Cluster */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Date & UTC Pill */}
            <div
              className="flex items-center gap-2 h-9 px-3 rounded-xl bg-[var(--dash-card)] border border-[var(--dash-border)] text-xs font-mono text-[var(--dash-text-secondary)]"
              title={`Institutional display timezone: ${timeZone}`}
              suppressHydrationWarning
            >
              <Calendar className="h-3.5 w-3.5 text-[var(--dash-text-secondary)] shrink-0" />
              <span suppressHydrationWarning>{formatHeaderDate(new Date(), timeZone)}</span>
              <span
                suppressHydrationWarning
                className="px-1.5 py-0.5 rounded bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[10px] text-[var(--dash-text)] font-semibold"
              >
                {timeZone === "UTC" ? "UTC" : timeZone.split("/").pop().replace(/_/g, " ")}
              </span>
            </div>

            {/* + Book a Room Primary CTA */}
            <Link
              href="/dashboard/calendar"
              className="dash-btn-primary inline-flex items-center gap-1.5 h-9 px-4 rounded-xl font-semibold text-xs active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>Book a Room</span>
            </Link>

            {/* All Facilities Secondary CTA */}
            <Link
              href="/dashboard/resources"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--dash-card)] border border-[var(--dash-border)] hover:bg-[var(--dash-card-hover)] hover:border-[var(--dash-border-hover)] text-[var(--dash-text)] font-medium text-xs transition-all active:scale-[0.98]"
            >
              <Building2 className="h-3.5 w-3.5 text-[var(--dash-text-secondary)]" />
              <span>All Facilities</span>
            </Link>

            {/* Compact Refresh Icon Button */}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing || Object.values(sectionStatus).some((s) => s.isLoading)}
              aria-label="Refresh dashboard metrics"
              title="Refresh dashboard metrics"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dash-card)] hover:bg-[var(--dash-card-hover)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text)] border border-[var(--dash-border)] hover:border-[var(--dash-border-hover)] transition-all disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin text-[var(--dash-text)]" : ""}`} />
            </button>
          </div>
        </div>

        {/* ─── 2. COMPACT SINGLE-LINE CONNECTIVITY STATUS BAR ─── */}
        {partialFailures.length > 0 && !bannerDismissed && (
          <div
            role="status"
            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate text-amber-800 dark:text-amber-200/90">
                <strong className="font-medium text-amber-900 dark:text-amber-300">
                  {partialFailures.length} {partialFailures.length === 1 ? "service" : "services"} offline
                </strong>{" "}
                <span className="text-amber-700 dark:text-amber-200/70">
                  ({partialFailures.map((pf) => pf.shortLabel).join(", ")})
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleRefresh}
                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/25 text-amber-900 dark:text-amber-200 text-[11px] font-medium transition-colors cursor-pointer"
              >
                Retry All
              </button>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss status notice"
                className="p-1 rounded-md text-amber-700 dark:text-amber-300/70 hover:text-amber-950 dark:hover:text-amber-100 hover:bg-amber-500/15 transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ─── 3. 4-COLUMN KPI METRIC STRIP ─── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* KPI 1: Available Rooms */}
          <Link href="/dashboard/resources" className="block group">
            <div className="dash-card dash-card-interactive h-full min-h-[136px] rounded-2xl p-4 sm:p-5 flex flex-col justify-between group-hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium tracking-wider text-[var(--dash-text-secondary)] uppercase block">
                    Available Rooms
                  </span>
                  <div className="mt-2.5 text-[36px] leading-none font-bold tracking-tight tabular-nums text-[var(--dash-text)]">
                    {campusMetrics.available !== null ? (
                      campusMetrics.available
                    ) : (
                      <span className="text-[var(--dash-text-meta)]">—</span>
                    )}
                  </div>
                </div>
                <div className="h-8 w-8 rounded-lg bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-emerald-500 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text-secondary)] pt-3 mt-3 border-t border-[var(--dash-border)] transition-colors">
                <span>Open for reservation</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text)] group-hover:translate-x-0.5 transition-all" />
              </div>
            </div>
          </Link>

          {/* KPI 2: My Bookings */}
          <Link href="/dashboard/bookings" className="block group">
            <div className="dash-card dash-card-interactive h-full min-h-[136px] rounded-2xl p-4 sm:p-5 flex flex-col justify-between group-hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium tracking-wider text-[var(--dash-text-secondary)] uppercase block">
                    My Bookings
                  </span>
                  <div className="mt-2.5 text-[36px] leading-none font-bold tracking-tight tabular-nums text-[var(--dash-text)]">
                    {sectionStatus.bookings.isLoading ? (
                      <Skeleton className="h-9 w-12" />
                    ) : (
                      upcomingBookings.length
                    )}
                  </div>
                </div>
                <div className="h-8 w-8 rounded-lg bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[var(--dash-text)] flex items-center justify-center shrink-0">
                  <CalendarCheck className="h-4 w-4" />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text-secondary)] pt-3 mt-3 border-t border-[var(--dash-border)] transition-colors">
                <span>Active &amp; upcoming</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text)] group-hover:translate-x-0.5 transition-all" />
              </div>
            </div>
          </Link>

          {/* KPI 3: Awaiting Review */}
          <Link
            href={isReviewer ? "/dashboard/approvals" : "/dashboard/bookings?status=PENDING"}
            className="block group"
          >
            <div className="dash-card dash-card-interactive h-full min-h-[136px] rounded-2xl p-4 sm:p-5 flex flex-col justify-between group-hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium tracking-wider text-[var(--dash-text-secondary)] uppercase block truncate">
                    {isReviewer ? "Pending Queue" : "Awaiting Review"}
                  </span>
                  <div className="mt-2.5 text-[36px] leading-none font-bold tracking-tight tabular-nums text-[var(--dash-text)]">
                    {sectionStatus.approvals.isLoading || (sectionStatus.bookings.isLoading && !isReviewer) ? (
                      <Skeleton className="h-9 w-12" />
                    ) : (
                      displayedPendingCount ?? 0
                    )}
                  </div>
                </div>
                <div className="h-8 w-8 rounded-lg bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-amber-500 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-4 w-4" />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text-secondary)] pt-3 mt-3 border-t border-[var(--dash-border)] transition-colors">
                <span>{isReviewer ? "Faculty sign-offs" : "Pending sign-off"}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text)] group-hover:translate-x-0.5 transition-all" />
              </div>
            </div>
          </Link>

          {/* KPI 4: Campus Spaces */}
          <Link href="/dashboard/resources" className="block group">
            <div className="dash-card dash-card-interactive h-full min-h-[136px] rounded-2xl p-4 sm:p-5 flex flex-col justify-between group-hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium tracking-wider text-[var(--dash-text-secondary)] uppercase block">
                    Campus Spaces
                  </span>
                  <div className="mt-2.5 text-[36px] leading-none font-bold tracking-tight tabular-nums text-[var(--dash-text)]">
                    {sectionStatus.activeResources.isLoading ? (
                      <Skeleton className="h-9 w-12" />
                    ) : (
                      activeResourcesTotal ?? campusMetrics.total ?? 6
                    )}
                  </div>
                </div>
                <div className="h-8 w-8 rounded-lg bg-[var(--dash-card-subtle)] border border-[var(--dash-border)] text-[var(--dash-text-secondary)] flex items-center justify-center shrink-0">
                  <Building2 className="h-4 w-4" />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text-secondary)] pt-3 mt-3 border-t border-[var(--dash-border)] transition-colors">
                <span>Labs &amp; lecture halls</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--dash-text-meta)] group-hover:text-[var(--dash-text)] group-hover:translate-x-0.5 transition-all" />
              </div>
            </div>
          </Link>
        </div>

        {/* ─── 4. UNIFIED CAMPUS TWIN + 65/35 SPLIT (INSPECTOR | SCHEDULE & FINDER) ─── */}
        <section aria-label="3D Campus Digital Twin">
          <CampusWorkspace
            onMetricsUpdate={setCampusMetrics}
            refreshKey={workspaceRefreshKey}
            asideContent={rightStackContent}
            leftFooterContent={leftFooterContent}
            headerAction={
              <Link
                href="/dashboard/campus-map"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--dash-card)] hover:bg-[var(--dash-card-hover)] border border-[var(--dash-border)] hover:border-[var(--dash-border-hover)] text-xs font-medium text-[var(--dash-text)] transition-all"
              >
                <Compass className="h-3.5 w-3.5 text-[var(--dash-text-secondary)]" />
                <span>Dedicated View</span>
              </Link>
            }
          />
        </section>
      </PageContainer>
    </div>
  );
}
