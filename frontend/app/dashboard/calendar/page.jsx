"use client";
import { useState, useEffect, useCallback, useMemo, Suspense, useRef } from "react";
import { createPortal } from "react-dom";
import { MiniMonth } from "@/components/calendar/mini-month";
import { useCalendarSidebar } from "@/components/layout/calendar-sidebar-context";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Lock,
  CalendarCheck,
  Clock,
  Building2,
  Users,
  RefreshCw,
  Eye,
  Wrench,
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Sparkles,
} from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout";
import { Card, Badge, Button, Select, Skeleton, EmptyState, ErrorState, Modal } from "@/components/ui";
import { BookingModal } from "@/components/calendar/booking-modal";
import { TimetableDetailModal } from "@/components/calendar/timetable-detail-modal";
import { BookingDetailModal } from "@/components/calendar/booking-detail-modal";
import { CheckInModal } from "@/components/bookings/check-in-modal";
import { DoorPlaqueModal } from "@/components/bookings/door-plaque-modal";
import { bookingStatusAt, bookingStatusLabel, useBookingClock } from "@/lib/booking-time";
import { HolidayNoticeModal } from "@/components/calendar/holiday-notice-modal";
import { DeclareHolidayModal } from "@/components/calendar/declare-holiday-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  cn,
  isRecurringCampusHoliday,
  resolveReservationTimezone,
  localToUtc,
  utcToLocalParts,
  isFacultyOrHodRoom,
} from "@/lib/utils";

const calendarLegend = [
  ["My Booking", "bg-blue-600"],
  ["Class / Lecture", "bg-sky-400"],
  ["Event / Seminar", "bg-emerald-500"],
  ["Holiday", "bg-amber-400"],
  ["Maintenance", "bg-red-500"],
  ["Other Booking", "bg-violet-400"],
];

function ownsBooking(booking, user) {
  const owner = booking?.user?._id ?? booking?.user?.id ?? booking?.user;
  return Boolean(owner && owner === (user?._id ?? user?.id));
}

function bookingColor(booking, user) {
  return ownsBooking(booking, user)
    ? "bg-blue-600 border-blue-700 text-white"
    : "bg-violet-500/15 border-violet-400/50 text-violet-950 dark:text-violet-100";
}

function isEvent(entry) {
  return /\b(event|seminar)\b/i.test(entry.courseTitle);
}

const WEEKDAY_NAMES = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

function timeToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return 0;
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getZonedDateAndMinutes(dateObj, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dateObj);
  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hour = Number(map.hour === "24" ? 0 : map.hour);
  const minute = Number(map.minute || 0);
  const dateString = `${map.year}-${map.month}-${map.day}`;
  const weekdayMap = {
    Sun: "SUNDAY",
    Mon: "MONDAY",
    Tue: "TUESDAY",
    Wed: "WEDNESDAY",
    Thu: "THURSDAY",
    Fri: "FRIDAY",
    Sat: "SATURDAY",
  };
  return {
    dateString,
    dayOfWeek: weekdayMap[map.weekday] || WEEKDAY_NAMES[dateObj.getUTCDay()],
    minutes: hour * 60 + minute,
  };
}

function getActiveRuleForResourceDate(rules, resourceId, startUtc) {
  if (!Array.isArray(rules) || rules.length === 0 || !resourceId) return null;
  const matching = rules.filter((r) => {
    const rid = typeof r.resource === "object" ? r.resource?._id : r.resource;
    return rid === resourceId && r.isActive !== false;
  });
  for (const rule of matching) {
    const { dateString } = getZonedDateAndMinutes(startUtc, rule.timezone || "UTC");
    if (rule.effectiveFrom && rule.effectiveFrom > dateString) continue;
    if (rule.effectiveTo && rule.effectiveTo < dateString) continue;
    return rule;
  }
  return null;
}

function isWithinOperatingHours(rule, startUtc, endUtc, nowMs) {
  if (!rule) return true;
  const tz = rule.timezone || "UTC";
  const startInfo = getZonedDateAndMinutes(startUtc, tz);
  const endInfo = getZonedDateAndMinutes(endUtc, tz);

  // Check booking policy bounds
  const policy = rule.bookingPolicy;
  if (policy) {
    const durationMin = Math.round((endUtc.getTime() - startUtc.getTime()) / 60000);
    if (policy.minDurationMinutes && durationMin < policy.minDurationMinutes) return false;
    if (policy.maxDurationMinutes && durationMin > policy.maxDurationMinutes) return false;
    if (policy.minLeadTimeMinutes && startUtc.getTime() - nowMs < policy.minLeadTimeMinutes * 60000) {
      return false;
    }
    if (policy.maxAdvanceBookingDays) {
      const todayInTz = getZonedDateAndMinutes(new Date(nowMs), tz).dateString;
      const maxDate = new Date(`${todayInTz}T00:00:00Z`);
      maxDate.setUTCDate(maxDate.getUTCDate() + policy.maxAdvanceBookingDays);
      if (startInfo.dateString > maxDate.toISOString().slice(0, 10)) return false;
    }
  }

  const windows = (rule.windows || []).filter((w) => w.dayOfWeek === startInfo.dayOfWeek);
  if (windows.length === 0) return false;

  const startMin = startInfo.minutes;
  let endMin = endInfo.minutes;
  if (endInfo.dateString > startInfo.dateString && endMin === 0) {
    endMin = 1440;
  } else if (endInfo.dateString !== startInfo.dateString) {
    return false;
  }

  return windows.some(
    (w) => timeToMinutes(w.startTime) <= startMin && endMin <= timeToMinutes(w.endTime)
  );
}

function CalendarView() {
  const { user, isLoading: authLoading } = useAuth();
  const isAdmin = user?.roles?.includes("ADMIN") || user?.role === "ADMIN";
  const isStudent = Boolean(
    user?.roles?.includes("STUDENT") &&
      !user?.roles?.some((r) =>
        ["FACULTY", "ADMIN", "DEPARTMENT_HEAD", "FACILITY_MANAGER"].includes(r)
      )
  );
  const searchParams = useSearchParams();
  const router = useRouter();

  // Selected state
  const [resources, setResources] = useState([]);
  const [selectedResourceId, setSelectedResourceId] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => {
    const qStart = searchParams.get("date") || searchParams.get("startAt");
    if (qStart) {
      const parsed = new Date(qStart);
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
    return new Date("2026-11-14T00:00:00.000Z");
  });

  // View Mode: "week" | "month" | "day" (defaults to Week view matching the 7-day schedule layout)
  const [viewMode, setViewMode] = useState(() => {
    const qView = searchParams.get("view");
    return qView === "day" || qView === "month" || qView === "week" ? qView : "week";
  });

  const { target, calendarExpanded, toggleCalendar, closeMobile } = useCalendarSidebar();

  // Filter & Holiday states
  const [selectedBlock, setSelectedBlock] = useState("ALL");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [holidays, setHolidays] = useState([]);
  const [availabilityRules, setAvailabilityRules] = useState([]);
  const [holidayRevision, setHolidayRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let loading = false;
    // The sidebar can browse a different month or year from the main schedule.
    async function refreshHolidays() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const records = await api.holidays.list();
        if (active && Array.isArray(records)) setHolidays(records);
      } catch (err) {
        console.error("Failed to load calendar holidays", err);
      } finally {
        loading = false;
      }
    }
    refreshHolidays();
    const timer = window.setInterval(refreshHolidays, 60_000);
    document.addEventListener("visibilitychange", refreshHolidays);
    window.addEventListener("focus", refreshHolidays);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshHolidays);
      window.removeEventListener("focus", refreshHolidays);
    };
  }, [holidayRevision]);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [noticeHoliday, setNoticeHoliday] = useState(null);
  const [isDeclareHolidayOpen, setIsDeclareHolidayOpen] = useState(false);

  // Data state
  const [timetables, setTimetables] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [selectedHour, setSelectedHour] = useState(null);
  const [bookingDuration, setBookingDuration] = useState(1);
  const nowMs = useBookingClock(bookings);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingResources, setIsLoadingResources] = useState(true);
  const [resourceError, setResourceError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Modal interaction states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalSlot, setModalSlot] = useState(null);
  const [selectedTimetable, setSelectedTimetable] = useState(null);
  const [selectedBookingId, setSelectedBookingId] = useState(null);
  const selectedBooking = bookings.find((booking) => booking._id === selectedBookingId);
  const [checkInModalBooking, setCheckInModalBooking] = useState(null);
  const [plaqueBooking, setPlaqueBooking] = useState(null);
  const [maintenanceNoticeFacility, setMaintenanceNoticeFacility] = useState(null);

  // Fast In-Memory Client Cache Ref
  const scheduleCacheRef = useRef(new Map());
  const scheduleRequest = useRef(0);
  const [scheduleError, setScheduleError] = useState(false);
  const initialResourceIdRef = useRef(null);
  const initialSlotHandledRef = useRef(false);

  // 1. Fetch Resources catalogue — runs once on mount
  const fetchResources = useCallback(async () => {
    setIsLoadingResources(true);
    setResourceError(null);
    try {
      const res = await api.resources.list({ limit: 50 });
      const fetched = res.resources || [];
      setResources(fetched);
      setResourceError(null);
      const queryResId = initialResourceIdRef.current;
      const matched = queryResId
        ? fetched.find((r) => r._id === queryResId || r.code === queryResId)
        : null;
      if (matched) {
        setSelectedResourceId(matched._id);
      } else if (fetched.length > 0) {
        setSelectedResourceId(fetched[0]._id);
      } else {
        setIsLoading(false);
      }
    } catch (err) {
      console.error("Failed to fetch resources", err);
      const msg = err instanceof Error ? err.message : "Unable to load campus facilities. Please check connectivity.";
      setResourceError(msg);
      setResources([]);
      setIsLoading(false);
    } finally {
      setIsLoadingResources(false);
    }
  }, []);

  useEffect(() => {
    initialResourceIdRef.current = searchParams.get("resourceId");
    const qStart = searchParams.get("date") || searchParams.get("startAt");
    const parsedDate = qStart ? new Date(qStart) : new Date();
    setSelectedDate(!isNaN(parsedDate.getTime()) ? parsedDate : new Date());
    const queryStartAt = searchParams.get("startAt");
    const queryEndAt = searchParams.get("endAt");
    let initialSlot = null;
    if (queryStartAt && queryEndAt) {
      const s = new Date(queryStartAt);
      const e = new Date(queryEndAt);
      if (!isNaN(s.getTime()) && !isNaN(e.getTime()) && s.getTime() < e.getTime()) {
        initialSlot = { start: s.toISOString(), end: e.toISOString() };
      }
    }

    let ignore = false;
    api.resources
      .list({ limit: 50 })
      .then((res) => {
        if (!ignore) {
          const fetched = res.resources || [];
          setResources(fetched);
          setResourceError(null);
          setIsLoadingResources(false);
          const queryResId = initialResourceIdRef.current;
          const matched = queryResId
            ? fetched.find((r) => r._id === queryResId || r.code === queryResId)
            : null;
          if (matched) {
            setSelectedResourceId(matched._id);
          } else if (fetched.length > 0) {
            setSelectedResourceId(fetched[0]._id);
          } else {
            setIsLoading(false);
          }

          const shouldOpenModal = searchParams.get("book") === "true" || searchParams.get("action") === "book";
          if (initialSlot && shouldOpenModal && !initialSlotHandledRef.current) {
            initialSlotHandledRef.current = true;
            setModalSlot(initialSlot);
            setIsModalOpen(true);
          }
        }
      })
      .catch((err) => {
        if (!ignore) {
          console.error("Failed to fetch resources", err);
          const msg = err instanceof Error ? err.message : "Unable to load campus facilities. Please check connectivity.";
          setResourceError(msg);
          setResources([]);
          setIsLoadingResources(false);
          setIsLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync selected resource with URL
  const handleResourceChange = (resId) => {
    setSelectedResourceId(resId);
    const params = new URLSearchParams(searchParams.toString());
    params.set("resourceId", resId);
    router.replace(`/dashboard/calendar?${params.toString()}`);
  };

  // Filter resources based on role (hide Faculty and HOD rooms from students)
  const allowedResources = useMemo(() => {
    if (!isStudent) return resources;
    return resources.filter((r) => !isFacultyOrHodRoom(r));
  }, [resources, isStudent]);

  // Find currently active resource object
  const activeResource = useMemo(() => {
    return allowedResources.find((r) => r._id === selectedResourceId) || null;
  }, [allowedResources, selectedResourceId]);

  useEffect(() => {
    if (allowedResources.length > 0) {
      const isSelectedAllowed = allowedResources.some((r) => r._id === selectedResourceId);
      if (!isSelectedAllowed) {
        setSelectedResourceId(allowedResources[0]._id);
      }
    }
  }, [allowedResources, selectedResourceId]);

  // Operating hours (08:00 to 20:00 in facility local timezone)
  const facilityTz = resolveReservationTimezone(activeResource);
  const hours = useMemo(() => Array.from({ length: 12 }, (_, i) => i + 8), []);

  // Calculate Monday of the active week
  const weekDays = useMemo(() => {
    const d = new Date(selectedDate);
    const day = d.getUTCDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() + diffToMonday);
    monday.setUTCHours(0, 0, 0, 0);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const nextDay = new Date(monday);
      nextDay.setUTCDate(monday.getUTCDate() + i);
      days.push(nextDay);
    }
    return days;
  }, [selectedDate]);

  // Calculate Month Grid Days (42 calendar cells = 6 weeks)
  const monthDays = useMemo(() => {
    const y = selectedDate.getUTCFullYear();
    const m = selectedDate.getUTCMonth();
    const firstDay = new Date(Date.UTC(y, m, 1));
    const dayOfWeek = firstDay.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const gridStart = new Date(firstDay);
    gridStart.setUTCDate(firstDay.getUTCDate() + diffToMonday);
    gridStart.setUTCHours(0, 0, 0, 0);

    const days = [];
    for (let i = 0; i < 42; i++) {
      const nextDay = new Date(gridStart);
      nextDay.setUTCDate(gridStart.getUTCDate() + i);
      days.push(nextDay);
    }
    return days;
  }, [selectedDate]);

  // Visible Date Range depending on current view mode
  const visibleRange = useMemo(() => {
    const dates = viewMode === "month" ? monthDays : viewMode === "week" ? weekDays : [selectedDate];
    const first = dates[0].toISOString().slice(0, 10);
    const next = new Date(dates.at(-1));
    next.setUTCDate(next.getUTCDate() + 1);
    const end = localToUtc(next.toISOString().slice(0, 10), "00:00", facilityTz);
    return {
      startAt: localToUtc(first, "00:00", facilityTz).toISOString(),
      endAt: new Date(end.getTime() - 1).toISOString(),
    };
  }, [viewMode, monthDays, weekDays, selectedDate, facilityTz]);

  // 2. Fetch Timetable Entries, Bookings, and Holidays for the visible range
  const loadScheduleData = useCallback(
    async (forceRefresh = false) => {
      if (!selectedResourceId || authLoading || !user) return;

      const request = ++scheduleRequest.current;
      setScheduleError(false);
      const { startAt, endAt } = visibleRange;
      const cacheKey = `${selectedResourceId}_${viewMode}_${startAt.slice(0, 10)}`;

      if (!forceRefresh && scheduleCacheRef.current.has(cacheKey)) {
        const cached = scheduleCacheRef.current.get(cacheKey);
        setTimetables(cached.timetables || []);
        setBookings(cached.bookings || []);
        setIsLoading(false);
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const [ttRes, bkRes, rulesRes] = await Promise.all([
          api.timetables.list({
            resourceId: selectedResourceId,
            startAt,
            endAt,
          }),
          api.bookings.list({
            resourceId: selectedResourceId,
            startAt,
            endAt,
            limit: 100,
          }),
          api.availabilityRules.list({ isActive: true }).catch(() => ({ rules: [] })),
        ]);

        if (request !== scheduleRequest.current) return;
        if (Array.isArray(rulesRes?.rules)) {
          setAvailabilityRules(rulesRes.rules);
        }
        const newTimetables = ttRes.entries || [];
        const scheduleBookings = [...bkRes.bookings];
        for (let page = 2; page <= bkRes.totalPages; page++) {
          const next = await api.bookings.list({ resourceId: selectedResourceId, startAt, endAt, page, limit: 100 });
          if (request !== scheduleRequest.current) return;
          scheduleBookings.push(...next.bookings);
        }
        const newBookings = scheduleBookings
          .filter(b => ["CONFIRMED", "PENDING", "CHECKED_IN", "COMPLETED", "NO_SHOW"].includes(b.status))
          .sort((a, b) => Number(["NO_SHOW", "COMPLETED"].includes(a.status)) - Number(["NO_SHOW", "COMPLETED"].includes(b.status)));

        setTimetables(newTimetables);
        setBookings(newBookings);

        scheduleCacheRef.current.set(cacheKey, {
          timetables: newTimetables,
          bookings: newBookings,
        });
      } catch (err) {
        if (request !== scheduleRequest.current) return;
        setScheduleError(true);
        if (err?.status !== 401) {
          console.error("Failed to load schedule data", err);
        }
      } finally {
        if (request === scheduleRequest.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [selectedResourceId, visibleRange, viewMode, authLoading, user]
  );

  useEffect(() => {
    if (!selectedResourceId || authLoading || !user) return;
    loadScheduleData();
  }, [selectedResourceId, visibleRange, authLoading, user, loadScheduleData]);

  useEffect(() => {
    if (!selectedResourceId || authLoading || !user) return;
    const refresh = () => { if (!document.hidden) loadScheduleData(); };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [selectedResourceId, authLoading, user, loadScheduleData]);

  // Date Navigation Handlers
  const handlePrev = () => {
    const nextDate = new Date(selectedDate);
    if (viewMode === "month") {
      nextDate.setUTCMonth(nextDate.getUTCMonth() - 1);
    } else if (viewMode === "week") {
      nextDate.setUTCDate(nextDate.getUTCDate() - 7);
    } else {
      nextDate.setUTCDate(nextDate.getUTCDate() - 1);
    }
    setSelectedDate(nextDate);
  };

  const handleNext = () => {
    const nextDate = new Date(selectedDate);
    if (viewMode === "month") {
      nextDate.setUTCMonth(nextDate.getUTCMonth() + 1);
    } else if (viewMode === "week") {
      nextDate.setUTCDate(nextDate.getUTCDate() + 7);
    } else {
      nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    }
    setSelectedDate(nextDate);
  };

  const handleToday = () => {
    setSelectedDate(new Date());
  };

  const handleJumpToDate = (e) => {
    if (!e.target.value) return;
    const [y, m, d] = e.target.value.split("-").map(Number);
    const jump = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    if (!isNaN(jump.getTime())) {
      setSelectedDate(jump);
    }
  };

  // Open booking modal for a specific day and hour
  const handleOpenBooking = useCallback((dayDate, hour, duration = 1) => {
    const currentTime = Date.now();
    if (activeResource?.status === "MAINTENANCE") {
      setMaintenanceNoticeFacility(activeResource);
      return;
    }
    const dayDateStr = dayDate.toISOString().slice(0, 10);

    const start = localToUtc(dayDateStr, `${String(hour).padStart(2, "0")}:00`, facilityTz);
    const end = localToUtc(dayDateStr, `${String(hour + duration).padStart(2, "0")}:00`, facilityTz);

    if (end.getTime() <= currentTime) {
      return;
    }

    if (start.getTime() < currentTime) {
      const nowObj = new Date(currentTime);
      const nextMin = Math.ceil((nowObj.getUTCMinutes() + 1) / 15) * 15;
      start.setUTCHours(nowObj.getUTCHours(), nextMin, 0, 0);
      if (end.getTime() <= start.getTime()) {
        end.setTime(start.getTime() + 60 * 60 * 1000);
      }
    }

    setModalSlot({
      start: start.toISOString(),
      end: end.toISOString(),
    });
    setIsModalOpen(true);
  }, [activeResource, facilityTz, setMaintenanceNoticeFacility]);

  const handleBookingSuccess = () => {
    scheduleCacheRef.current.clear();
    setIsRefreshing(true);
    loadScheduleData(true);
  };

  // Header Labels
  const monthYearLabel = useMemo(() => {
    const options = { month: "long", year: "numeric", timeZone: "UTC" };
    return new Intl.DateTimeFormat("en-US", options).format(selectedDate);
  }, [selectedDate]);

  const fullSelectedDateLabel = useMemo(() => {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(selectedDate);
  }, [selectedDate]);

  const weekRangeLabel = useMemo(() => {
    if (!weekDays || weekDays.length < 7) return monthYearLabel;
    const first = weekDays[0];
    const last = weekDays[6];
    const m1 = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(first);
    const m2 = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(last);
    const d1 = first.getUTCDate();
    const d2 = last.getUTCDate();
    const yr = last.getUTCFullYear();
    return m1 === m2 ? `${m1} ${d1} – ${d2}, ${yr}` : `${m1} ${d1} – ${m2} ${d2}, ${yr}`;
  }, [weekDays, monthYearLabel]);

  const selectedShortDateLabel = useMemo(() => {
    const wd = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(selectedDate);
    const mo = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(selectedDate);
    const dd = String(selectedDate.getUTCDate()).padStart(2, "0");
    return `${wd}, ${mo} ${dd}`;
  }, [selectedDate]);

  const filteredResources = useMemo(() => {
    return allowedResources.filter((r) => {
      const matchBlock =
        selectedBlock === "ALL" ||
        r.block === selectedBlock ||
        (r.location?.building && r.location.building.toLowerCase().includes(selectedBlock.replace("_", " ").toLowerCase()));
      const matchCategory = selectedCategory === "ALL" || r.roomCategory === selectedCategory;
      return matchBlock && matchCategory;
    });
  }, [allowedResources, selectedBlock, selectedCategory]);

  // Current timestamp snapshot
  const now = new Date(nowMs);
  const todayStr = now.toISOString().slice(0, 10);
  const selectedDateStr = selectedDate.toISOString().slice(0, 10);

  const roomHolidays = holidays.filter((h) => {
    if (h.scope === "SPECIFIC_RESOURCES") {
      return h.affectedResources?.some((id) => (id?._id ?? id) === activeResource?._id);
    }
    if (h.scope === "SPECIFIC_BLOCKS") {
      const block = activeResource?.block || activeResource?.location?.building;
      return block && h.affectedBlocks?.some((name) => name.toUpperCase() === block.toUpperCase());
    }
    return true;
  });
  const year = selectedDate.getUTCFullYear().toString();
  const yearHolidays = roomHolidays.filter((h) =>
    (h.startDate || h.date || h.startAt)?.slice(0, 4) <= year &&
    (h.endDate || h.endAt || h.date)?.slice(0, 4) >= year
  );
  const getHolidayForDate = (dateStr, records = roomHolidays) => {
    const matches = records.filter((h) => {
      if (h.date === dateStr) return true;
      if (h.startDate && h.endDate && dateStr >= h.startDate && dateStr <= h.endDate) return true;
      if (h.startAt && h.endAt) {
        const sIso = new Date(h.startAt).toISOString().slice(0, 10);
        const eIso = new Date(h.endAt).toISOString().slice(0, 10);
        return dateStr >= sIso && dateStr <= eIso;
      }
      return false;
    });

    const matched = matches.find((h) => h.source === "ADMIN_DECLARED") || matches[0];
    if (matched) return matched;

    // Default institutional winter recess fallback
    if (dateStr >= "2026-12-25" && dateStr <= "2026-12-31") {
      return {
        name:
          dateStr === "2026-12-25"
            ? "Christmas Day"
            : dateStr === "2026-12-31"
            ? "New Year's Eve (Campus Closure)"
            : "Winter Break & Year-End Closure",
        date: dateStr,
        reason: "Official Institutional Campus Holiday: Winter Break & Year-End Closure",
        scope: "CAMPUS_WIDE",
      };
    }
    const recurring = isRecurringCampusHoliday(dateStr);
    return recurring && { ...recurring, recurring: true };
  };

  // Helper to compute daily availability breakdown for any day
  const getDayAvailability = (dateObj) => {
    const dateStr = dateObj.toISOString().slice(0, 10);
    const holiday = getHolidayForDate(dateStr);
    const isMaintenance = activeResource?.status === "MAINTENANCE";
    const isPastDay = dateStr < todayStr;

    const start = localToUtc(dateStr, "08:00", facilityTz);
    const end = localToUtc(dateStr, "20:00", facilityTz);
    const overlapsDay = entry => new Date(entry.startAt) < end && new Date(entry.endAt) > start;
    const dayTt = timetables.filter(overlapsDay);
    const dayBk = bookings.filter(overlapsDay);
    let bookedHours = 0;
    let availableHours = 0;
    for (const h of hours) {
      const slotStartUtc = localToUtc(dateStr, `${String(h).padStart(2, "0")}:00`, facilityTz);
      const slotEndUtc = localToUtc(dateStr, `${String(h + 1).padStart(2, "0")}:00`, facilityTz);
      const hasTt = dayTt.some((tt) => new Date(tt.startAt) < slotEndUtc && new Date(tt.endAt) > slotStartUtc);
      const hasBk = dayBk.some((bk) => !["NO_SHOW", "COMPLETED"].includes(bookingStatusAt(bk, nowMs)) && new Date(bk.startAt) < slotEndUtc && new Date(bk.endAt) > slotStartUtc);
      if (hasTt || hasBk) bookedHours++;
      else if (!holiday && !isMaintenance && slotEndUtc.getTime() > nowMs) {
        const activeRule = getActiveRuleForResourceDate(availabilityRules, activeResource?._id, slotStartUtc);
        if (isWithinOperatingHours(activeRule, slotStartUtc, slotEndUtc, nowMs)) {
          availableHours++;
        }
      }
    }


    return {
      dateStr,
      holiday,
      isMaintenance,
      isPastDay,
      dayTt,
      dayBk,
      bookedHours,
      availableHours,
      isFullyBooked: bookedHours >= 12,
      isPartiallyBooked: bookedHours > 0 && bookedHours < 12,
      isAllAvailable: bookedHours === 0 && !holiday && !isMaintenance && !isPastDay,
    };
  };

  const selectedAvail = getDayAvailability(selectedDate);

  return (
    <div className="min-h-full py-6 bg-background">
      <PageContainer className="space-y-4 max-w-[1600px]">
        {/* Header with Title and Action Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 border border-primary/30 text-primary">
              <CalendarIcon className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Calendar</h1>
              <p className="text-xs sm:text-sm text-muted">
                View room availability, class schedules, and your bookings in one place.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <Button
                size="sm"
                variant="outline"
                icon={<CalendarCheck className="h-4 w-4 text-amber-500" />}
                onClick={() => setIsDeclareHolidayOpen(true)}
              >
                Declare Holiday
              </Button>
            )}
            <Button
              size="sm"
              className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white border-[#2563EB] shadow-sm px-4"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => {
                setModalSlot(null);
                setIsModalOpen(true);
              }}
              disabled={!activeResource}
            >
              New Booking
            </Button>
          </div>
        </div>

        {/* Compact Image-Style Filter & Date Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-surface p-2.5 shadow-xs">
          {/* Left Group: Facility, Block, View Dropdowns */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Facility Pill Select */}
            <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs">
              <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
              <div className="flex flex-col">
                <span className="text-[10px] leading-none text-muted">Facility</span>
                <select
                  aria-label="Selected Campus Facility"
                  value={selectedResourceId}
                  onChange={(e) => handleResourceChange(e.target.value)}
                  disabled={resources.length === 0}
                  className="bg-transparent text-xs font-semibold text-foreground outline-none cursor-pointer pr-2 max-w-[200px] sm:max-w-[240px] truncate"
                >
                  {(filteredResources.length > 0 ? filteredResources : resources).map((r) => (
                    <option key={r._id} value={r._id} className="bg-surface text-foreground">
                      {r.name} ({r.code}){r.status === "MAINTENANCE" ? " [Maintenance]" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Block Pill Select */}
            <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs">
              <Building2 className="h-3.5 w-3.5 text-muted shrink-0" />
              <div className="flex flex-col">
                <span className="text-[10px] leading-none text-muted">Block</span>
                <select
                  aria-label="Campus Block"
                  value={selectedBlock}
                  onChange={(e) => {
                    const nextBlk = e.target.value;
                    setSelectedBlock(nextBlk);
                    const nextRes = resources.find((r) => nextBlk === "ALL" || r.block === nextBlk);
                    if (nextRes) handleResourceChange(nextRes._id);
                  }}
                  className="bg-transparent text-xs font-semibold text-foreground outline-none cursor-pointer pr-2"
                >
                  <option value="ALL" className="bg-surface text-foreground">All Blocks</option>
                  <option value="BLOCK_A" className="bg-surface text-foreground">Block A (Comp Labs)</option>
                  <option value="BLOCK_B" className="bg-surface text-foreground">Block B (ECE/EE Labs)</option>
                  <option value="BLOCK_C" className="bg-surface text-foreground">Block C (Chemical Labs)</option>
                  {user?.roles?.some((r) => ["FACULTY", "ADMIN", "DEPARTMENT_HEAD"].includes(r)) && <option value="BLOCK_D" className="bg-surface text-foreground">Block D (Faculty & HOD)</option>}
                </select>
              </div>
            </div>

            {/* View Pill Select (Week / Month / Day) */}
            <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs">
              <CalendarIcon className="h-3.5 w-3.5 text-muted shrink-0" />
              <div className="flex flex-col">
                <span className="text-[10px] leading-none text-muted">View</span>
                <select
                  aria-label="Calendar View Mode"
                  value={viewMode}
                  onChange={(e) => setViewMode(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-foreground outline-none cursor-pointer pr-2"
                >
                  <option value="week" className="bg-surface text-foreground">Week</option>
                  <option value="month" className="bg-surface text-foreground">Month</option>
                  <option value="day" className="bg-surface text-foreground">Day</option>
                </select>
              </div>
            </div>
          </div>

          {/* Right Group: < Date Range [Calendar Button] >, Today, Refresh */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-border bg-background shadow-xs">
              <button
                type="button"
                onClick={handlePrev}
                className="p-2 text-muted hover:text-foreground hover:bg-surface-2 transition-colors rounded-l-lg"
                aria-label="Previous"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {/* Clicking this Calendar button toggles the left-side 1..30 calendar & sidebar panel */}
              <button
                type="button"
                onClick={toggleCalendar}
                aria-expanded={calendarExpanded && !!target}
                title="Toggle calendar sidebar"
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 text-xs font-semibold transition-colors border-x border-border cursor-pointer",
                  calendarExpanded
                    ? "bg-[#2563EB]/10 text-[#2563EB] dark:text-blue-400"
                    : "text-foreground hover:bg-surface-2"
                )}
              >
                <span>{viewMode === "week" ? weekRangeLabel : viewMode === "day" ? selectedShortDateLabel : monthYearLabel}</span>
                <CalendarIcon className="h-3.5 w-3.5 text-primary shrink-0" />
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="p-2 text-muted hover:text-foreground hover:bg-surface-2 transition-colors rounded-r-lg"
                aria-label="Next"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <Button variant="secondary" size="sm" onClick={handleToday} className="text-xs font-semibold h-8 px-3">
              Today
            </Button>

            {yearHolidays.length > 0 && (
              <button
                type="button"
                onClick={() => setHolidaysOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                title="View Campus Holidays"
              >
                <span>Holidays ({yearHolidays.length})</span>
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", holidaysOpen && "rotate-180")} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                scheduleCacheRef.current.clear();
                setHolidayRevision((r) => r + 1);
                setIsRefreshing(true);
                loadScheduleData(true);
              }}
              disabled={isRefreshing}
              className="p-2 rounded-lg border border-border bg-background text-muted hover:text-foreground hover:bg-surface-2 transition-colors"
              title="Refresh schedule"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
            </button>
          </div>
        </div>

        {/* Collapsible Holiday List (when toggled) */}
        {holidaysOpen && yearHolidays.length > 0 && (
          <div className="rounded-xl border border-border bg-surface px-4 py-3 shadow-xs max-h-52 overflow-y-auto divide-y divide-border/40 text-xs">
            {yearHolidays.map((h) => (
              <div key={h.date + h.name} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">{h.name}</span>
                  <span className="text-muted text-[11px]">({h.reason || "Official Institutional Closure"})</span>
                </div>
                <span className="font-mono text-primary font-bold bg-primary/10 px-2 py-0.5 rounded text-[11px] self-start sm:self-auto">
                  {h.date}
                </span>
              </div>
            ))}
          </div>
        )}

        {calendarExpanded && target && createPortal(
          <aside aria-label="Calendar tools" className="py-2">
            <MiniMonth key={selectedDateStr} date={selectedDate} today={todayStr} getHoliday={(day) => getHolidayForDate(day, holidays)} onSelect={(day) => {
              setSelectedDate(day);
              setViewMode("day");
              closeMobile();
            }} />
          </aside>, target
        )}

        <div className="rounded-xl border border-border bg-surface px-4 py-3 shadow-xs lg:flex lg:items-center lg:gap-5">
          <section aria-label="Room availability" className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:shrink-0">
            <div>
              <h2 className="text-xs font-semibold text-foreground">{activeResource?.code || "Facility"} Availability</h2>
              <p className="text-xs text-muted">{selectedShortDateLabel}</p>
            </div>
            <div role="status">
              {isLoadingResources || isLoading ? (
                <p className="text-xs text-muted">Loading availability…</p>
              ) : !activeResource || scheduleError ? (
                <p className="text-xs text-muted">Availability unavailable</p>
              ) : activeResource.status === "MAINTENANCE" ? (
                <div className="flex items-center gap-2 rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-500">
                  <Wrench className="h-4 w-4 shrink-0" />
                  <span>Under Maintenance</span>
                </div>
              ) : selectedAvail.holiday ? (
                <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs font-semibold text-amber-600 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="truncate">{selectedAvail.holiday.name}</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-foreground">
                  {selectedAvail.availableHours > 0 && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
                  <span>Available Slots: {selectedAvail.availableHours}</span>
                </div>
              )}
            </div>
          </section>
          <section aria-label="Calendar legend" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <h2 className="text-xs font-semibold text-foreground">Legend</h2>
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-foreground">
              {calendarLegend.map(([label, color]) => (
                <li key={label} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", color)} />
                  {label}
                </li>
              ))}
            </ul>
          </section>
        </div>
        {isLoadingResources || (activeResource && isLoading && !isRefreshing) ? (
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-primary animate-spin" />
                  <span className="text-sm font-semibold text-foreground">Loading Campus Schedule...</span>
                </div>
                <p className="text-xs text-muted">Retrieving institutional timetable constraints and reservations</p>
              </div>
              <Skeleton className="h-6 w-32" />
            </div>
            <div className="grid grid-cols-7 gap-2 pt-2">
              {Array.from({ length: 7 }).map((_, i) => (
                <Skeleton key={i} className="h-72 w-full" />
              ))}
            </div>
          </Card>
        ) : scheduleError && !resourceError ? (
          <ErrorState title="Schedule unavailable" description="Try loading the selected room and date again." action={<Button onClick={() => loadScheduleData(true)}>Retry</Button>} />
        ) : resourceError ? (
          <Card className="min-h-[350px] flex items-center justify-center border-danger/30 bg-danger/5">
            <ErrorState
              title="Failed to Load Facilities"
              description={resourceError}
              action={
                <Button variant="secondary" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={fetchResources}>
                  Retry Loading Facilities
                </Button>
              }
            />
          </Card>
        ) : resources.length === 0 ? (
          <Card className="min-h-[350px] flex items-center justify-center">
            <EmptyState
              icon={<Building2 className="h-8 w-8 text-primary" />}
              title="No Facilities Available"
              description="There are currently no campus facilities or laboratories registered in the institutional catalogue."
            />
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Facility Under Maintenance Warning Banner */}
            {activeResource && activeResource.status === "MAINTENANCE" && (
              <div className="p-5 md:p-6 rounded-2xl bg-gradient-to-r from-red-950/90 via-red-900/60 to-red-950/90 border-2 border-red-500/80 shadow-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-2xl bg-red-500/20 border-2 border-red-500/50 flex items-center justify-center text-red-400 shrink-0 shadow-inner">
                    <Wrench className="h-7 w-7 text-red-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <h2 className="font-extrabold text-red-200 text-lg md:text-2xl tracking-wide uppercase">
                        FACILITY UNDER MAINTENANCE
                      </h2>
                      <Badge
                        variant="warning"
                        className="bg-red-500/30 text-red-200 border-red-400 text-xs font-bold uppercase tracking-wider px-3 py-1"
                      >
                        ONLINE BOOKING PAUSED
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-sm md:text-base text-red-200/90 leading-relaxed max-w-3xl">
                      <strong>
                        {activeResource.name} ({activeResource.code})
                      </strong>{" "}
                      is temporarily closed for maintenance work. All dates and time slots in this calendar are locked and
                      cannot be booked until reactivated by campus administration.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════
                1. MONTH VIEW (Full Calendar Grid)
               ══════════════════════════════════════════════════════════ */}
            {viewMode === "month" && (
              <div className="space-y-4">
                <Card className="p-0 border-2 border-border/90 shadow-md rounded-[var(--radius-lg)] overflow-hidden bg-surface" noPadding>
                  {/* Days of Week Header */}
                  <div className="grid grid-cols-7 border-b-2 border-border bg-surface-2 text-center font-extrabold text-xs uppercase tracking-wider text-foreground py-3">
                    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((dayName, idx) => (
                      <div key={idx} className={cn("px-1", idx >= 5 ? "text-primary font-black" : "text-foreground font-extrabold")}>
                        {dayName}
                      </div>
                    ))}
                  </div>

                  {/* 42-Day Month Grid */}
                  <div className="grid grid-cols-7 divide-x divide-y divide-border bg-surface border-t border-border">
                    {monthDays.map((d, index) => {
                      const dayStr = d.toISOString().slice(0, 10);
                      const isCurrentMonth = d.getUTCMonth() === selectedDate.getUTCMonth();
                      const isToday = dayStr === todayStr;
                      const isSelected = dayStr === selectedDateStr;
                      const availability = getDayAvailability(d);

                      return (
                        <div
                          key={index}
                          onClick={() => {
                            setSelectedDate(d);
                            if (availability.holiday) {
                              setNoticeHoliday({
                                name: availability.holiday.name,
                                date: availability.holiday.date || dayStr,
                                reason: availability.holiday.reason || "Official Institutional Campus Holiday",
                                scope: availability.holiday.scope || "CAMPUS_WIDE",
                              });
                            }
                          }}
                          onDoubleClick={() => {
                            setSelectedDate(d);
                            setViewMode("day");
                          }}
                          className={cn(
                            "min-h-[108px] md:min-h-[124px] p-2.5 transition-all cursor-pointer relative flex flex-col justify-between group",
                            !isCurrentMonth && "bg-surface-2/40 text-muted/60",
                            isCurrentMonth && "hover:bg-primary/5 bg-surface",
                            isSelected && "ring-2.5 ring-primary ring-inset bg-primary/10 shadow-xs",
                            isToday && !isSelected && "bg-primary/5 font-semibold",
                            availability.holiday && "bg-amber-500/10 dark:bg-amber-950/20"
                          )}
                        >
                          {/* Top Row: Date Number and Status Badge */}
                          <div className="flex items-center justify-between">
                            <span
                              className={cn(
                                "h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold transition-transform",
                                isToday && "bg-primary text-white font-extrabold shadow-sm",
                                isSelected && !isToday && "ring-2 ring-primary bg-primary/15 text-primary font-black",
                                !isToday && !isSelected && (isCurrentMonth ? "text-foreground font-bold" : "text-muted/60 font-medium")
                              )}
                            >
                              {d.getUTCDate()}
                            </span>

                            {/* Status Pills */}
                            {availability.holiday ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/35 uppercase tracking-tight">
                                Holiday
                              </span>
                            ) : availability.isMaintenance ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/35 uppercase tracking-tight">
                                Locked
                              </span>
                            ) : availability.isFullyBooked ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/35 uppercase tracking-tight">
                                Full
                              </span>
                            ) : availability.isPartiallyBooked ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/35">
                                {availability.availableHours}h Free
                              </span>
                            ) : availability.isPastDay ? (
                              <span className="text-[10px] text-muted/60 font-mono font-medium">Past</span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35">
                                12h Open
                              </span>
                            )}
                          </div>

                          {/* Middle: Content Tags / Mini Dots */}
                          <div className="space-y-1 my-1.5">
                            {availability.holiday && (
                              <p className="text-[10px] text-amber-700 dark:text-amber-300 font-bold truncate">
                                🏛️ {availability.holiday.name}
                              </p>
                            )}

                            {availability.dayTt.length > 0 && (
                              <div className="flex items-center gap-1.5 text-[10px] text-primary font-bold truncate">
                                <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                                <span className="truncate">
                                  {availability.dayTt.length} Class Session
                                  {availability.dayTt.length > 1 ? "s" : ""}
                                </span>
                              </div>
                            )}

                            {availability.dayBk.length > 0 && (
                              <div className="flex items-center gap-1.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold truncate">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                <span className="truncate">
                                  {availability.dayBk.length} Reservation
                                  {availability.dayBk.length > 1 ? "s" : ""}
                                  {availability.dayBk.length === 1 && ` · ${bookingStatusLabel(availability.dayBk[0], nowMs)}`}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Bottom Row: Quick Action Pill */}
                          <div className="pt-1.5 flex items-center justify-between text-[11px] border-t border-border/30 mt-1">
                            <span className="text-[10px] text-muted font-medium">
                              {availability.bookedHours > 0 ? `${availability.bookedHours}h booked` : "Clear"}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDate(d);
                                setViewMode("day");
                              }}
                              className={cn(
                                "inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:text-primary-bright px-2 py-0.5 rounded hover:bg-primary/10 transition-all cursor-pointer shadow-xs",
                                isSelected ? "opacity-100 bg-primary/10" : "opacity-0 group-hover:opacity-100"
                              )}
                              title={`Inspect day time slots for ${dayStr}`}
                            >
                              Inspect →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                {/* Selected Day Quick Inspector & Actions Drawer */}
                <Card className="p-4 bg-surface-2/40 border-border">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <CalendarCheck className="h-4 w-4 text-primary" />
                        <h3 className="font-bold text-foreground text-sm">
                          Schedule Overview: {fullSelectedDateLabel}
                        </h3>
                      </div>
                      <p className="text-xs text-muted mt-1">
                        Facility: <strong>{activeResource?.name}</strong> • Timezone: {facilityTz}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setViewMode("day")}
                        className="text-xs font-bold"
                      >
                        <Clock className="h-3.5 w-3.5 mr-1 text-primary" />
                        Inspect Day Time Slots →
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          handleOpenBooking(selectedDate, 9);
                        }}
                        disabled={
                          activeResource?.status === "MAINTENANCE" ||
                          !!getHolidayForDate(selectedDateStr) ||
                          selectedDateStr < todayStr
                        }
                        className="text-xs font-semibold"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" />
                        Book on this Date
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════
                2. WEEK VIEW (7-Day Column Grid matching clean schedule UI)
               ══════════════════════════════════════════════════════════ */}
            {viewMode === "week" && (
              <div className="space-y-2">
                <Card className="overflow-x-auto p-0 border border-border bg-surface shadow-xs rounded-xl" noPadding>
                  <div className="min-w-[780px]">
                    {/* Day Header Row */}
                    <div className="grid grid-cols-8 border-b border-border bg-surface-2/40 text-xs font-semibold text-foreground">
                      <div className="p-3 text-center border-r border-border/50 text-muted uppercase tracking-wider text-[10px] flex items-center justify-center">
                        {facilityTz ? facilityTz.split("/").pop().replace(/_/g, " ") : "Local"}
                      </div>
                      {weekDays.map((d, i) => {
                        const dayStr = d.toISOString().slice(0, 10);
                        const isToday = dayStr === todayStr;
                        const isSelected = dayStr === selectedDateStr;
                        const dayName = new Intl.DateTimeFormat("en-US", {
                          weekday: "short",
                          timeZone: "UTC",
                        }).format(d);
                        const monName = new Intl.DateTimeFormat("en-US", {
                          month: "short",
                          timeZone: "UTC",
                        }).format(d);
                        const dayNum = String(d.getUTCDate()).padStart(2, "0");
                        return (
                          <div
                            key={i}
                            onClick={() => setSelectedDate(d)}
                            className="p-2 text-center border-r border-border/50 last:border-r-0 transition-colors cursor-pointer flex items-center justify-center"
                          >
                            <div
                              className={cn(
                                "w-full rounded-lg py-1.5 px-2 transition-colors",
                                isSelected
                                  ? "bg-[#2563EB] text-white shadow-xs"
                                  : isToday
                                  ? "bg-[#2563EB]/10 text-[#2563EB] dark:text-blue-400"
                                  : "hover:bg-surface-2 text-foreground"
                              )}
                            >
                              <div className="text-[11px] font-bold leading-tight">{dayName}</div>
                              <div className={cn("text-[11px] leading-tight mt-0.5", isSelected ? "text-blue-100" : "text-muted")}>
                                {monName} {dayNum}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Hourly Rows (08:00 to 20:00) */}
                    <div className="relative divide-y divide-border/40">
                      {hours.map((hour) => {
                        const timeLabel = `${String(hour).padStart(2, "0")}:00`;
                        const isNowHour = now.getHours() === hour;
                        return (
                          <div key={hour} className="grid grid-cols-8 min-h-[60px] relative">
                            {/* Hour Label */}
                            <div className="p-2 border-r border-border/50 text-[11px] font-mono text-muted text-center flex items-center justify-center bg-surface-2/15 relative">
                              {isNowHour ? (
                                <span className="px-2 py-0.5 rounded-full bg-[#2563EB] text-white font-bold text-[10px] shadow-xs">
                                  {timeLabel}
                                </span>
                              ) : (
                                timeLabel
                              )}
                            </div>

                            {/* 7 Day Columns */}
                            {weekDays.map((dayDate, dayIdx) => {
                              const dayColIso = dayDate.toISOString().slice(0, 10);
                              const isSelectedCol = dayColIso === selectedDateStr;
                              const dayDateStr = dayColIso;
                              const slotStartUtc = localToUtc(
                                dayDateStr,
                                `${String(hour).padStart(2, "0")}:00`,
                                facilityTz
                              );
                              const slotEndUtc = localToUtc(
                                dayDateStr,
                                `${String(hour + 1).padStart(2, "0")}:00`,
                                facilityTz
                              );
                              const isPastCell = slotEndUtc.getTime() <= now.getTime();
                              const isCurrentCell =
                                slotStartUtc.getTime() <= now.getTime() && now.getTime() < slotEndUtc.getTime();
                              const matchingTt =
                                timetables.find(
                                  (tt) => new Date(tt.startAt) < slotEndUtc && new Date(tt.endAt) > slotStartUtc
                                ) ?? null;
                              const matchingBk =
                                bookings.find(
                                  (bk) => new Date(bk.startAt) < slotEndUtc && new Date(bk.endAt) > slotStartUtc
                                ) ?? null;
                              const matchingHoliday = getHolidayForDate(dayDateStr);
                              const isMaintenanceFacility = activeResource?.status === "MAINTENANCE";
                              const cellRule = getActiveRuleForResourceDate(availabilityRules, activeResource?._id, slotStartUtc);
                              const isClosedHour = !isWithinOperatingHours(cellRule, slotStartUtc, slotEndUtc, nowMs);

                              return (
                                <div
                                  key={dayIdx}
                                  className={cn(
                                    "border-r border-border/40 last:border-r-0 p-1 relative transition-colors select-none",
                                    isSelectedCol && "bg-[#2563EB]/[0.05]",
                                    isMaintenanceFacility && !matchingTt && !matchingBk
                                      ? "bg-red-500/5 cursor-pointer hover:bg-red-500/10"
                                      : matchingHoliday && !matchingTt && !matchingBk
                                      ? "bg-amber-500/10 cursor-pointer"
                                      : isClosedHour && !matchingTt && !matchingBk
                                      ? "bg-surface-2/60 opacity-60 cursor-not-allowed"
                                      : isPastCell && !matchingTt && !matchingBk
                                      ? "opacity-65 cursor-not-allowed"
                                      : !matchingTt && !matchingBk
                                      ? "hover:bg-[#2563EB]/[0.06] cursor-pointer group"
                                      : "cursor-pointer"
                                  )}
                                  onClick={() => {
                                    if (matchingTt) {
                                      setSelectedTimetable(matchingTt);
                                    } else if (matchingBk) {
                                      setSelectedBookingId(matchingBk._id);
                                    } else if (isMaintenanceFacility) {
                                      setMaintenanceNoticeFacility(activeResource);
                                    } else if (matchingHoliday) {
                                      setNoticeHoliday({
                                        name: matchingHoliday.name,
                                        date: matchingHoliday.date || dayDateStr,
                                        reason: matchingHoliday.reason || "Official Institutional Campus Holiday",
                                        scope: matchingHoliday.scope || "CAMPUS_WIDE",
                                      });
                                    } else if (!isPastCell && !isClosedHour) {
                                      handleOpenBooking(dayDate, hour);
                                    }
                                  }}
                                >
                                  {/* 1. Academic Timetable Session */}
                                  {matchingTt && (
                                    <div
                                      data-timetable-entry={matchingTt.courseCode}
                                      className={cn(
                                        "h-full w-full rounded-lg p-1.5 border border-l-[3px] flex flex-col justify-between shadow-xs transition-all hover:scale-[1.01] cursor-pointer",
                                        isEvent(matchingTt)
                                          ? "bg-emerald-500/15 border-emerald-500/50 text-foreground"
                                          : isCurrentCell
                                          ? "bg-sky-500/20 border-sky-400 border-l-[#2563EB] text-sky-950 dark:text-sky-50 ring-1 ring-sky-400/40"
                                          : isPastCell
                                          ? "bg-sky-500/10 border-sky-300/60 dark:border-sky-500/30 border-l-sky-500/70 text-foreground/80 opacity-80"
                                          : "bg-sky-500/15 border-sky-300/80 dark:border-sky-500/40 border-l-[#0284C7] text-sky-950 dark:text-sky-100"
                                      )}
                                      title={`Academic Timetable: ${matchingTt.courseCode} - ${matchingTt.courseTitle} (Click for details)`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedTimetable(matchingTt);
                                      }}
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-[11px] font-bold truncate">
                                            {matchingTt.courseCode}
                                          </span>
                                          <div className="flex items-center gap-1">
                                            {isCurrentCell && (
                                              <span className="relative flex h-2 w-2">
                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#2563EB] opacity-75"></span>
                                                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2563EB]"></span>
                                              </span>
                                            )}
                                            <Lock className="h-3 w-3 text-[#0284C7] dark:text-sky-300 shrink-0" />
                                          </div>
                                        </div>
                                        <p className="text-[10px] opacity-90 truncate leading-tight font-medium">
                                          {matchingTt.courseTitle}
                                        </p>
                                      </div>
                                      <div className="flex items-center justify-between text-[9px] opacity-75 pt-0.5">
                                        <span className="truncate">{matchingTt.instructorName || "Curriculum"}</span>
                                        <span className="font-mono shrink-0">
                                          {new Date(matchingTt.startAt).getUTCHours()}:
                                          {String(new Date(matchingTt.startAt).getUTCMinutes()).padStart(2, "0")}
                                        </span>
                                      </div>
                                    </div>
                                  )}

                                  {/* 2. User Reservation */}
                                  {!matchingTt && matchingBk && (
                                    <div
                                      data-booking-entry={matchingBk._id}
                                      className={cn(
                                        "h-full w-full rounded-lg p-1.5 border flex flex-col justify-between transition-all hover:scale-[1.01] cursor-pointer shadow-xs",
                                        bookingColor(matchingBk, user)
                                      )}
                                      title={`Reservation: ${matchingBk.title} (Click for details)`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedBookingId(matchingBk._id);
                                      }}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-[11px] font-semibold truncate">
                                          {matchingBk.title}
                                        </span>
                                        <CalendarCheck className="h-3 w-3 shrink-0 opacity-90" />
                                      </div>
                                      <div className="flex items-center justify-between text-[9px] opacity-85">
                                        <span className="font-medium">{bookingStatusLabel(matchingBk, nowMs)}</span>
                                        <span className="font-mono">
                                          {utcToLocalParts(matchingBk.startAt, facilityTz).time} – {utcToLocalParts(matchingBk.endAt, facilityTz).time}
                                        </span>
                                      </div>
                                    </div>
                                  )}

                                  {/* 4. Empty Slot: Maintenance vs Past vs Future Bookable */}
                                  {!matchingTt && !matchingBk && !matchingHoliday && (
                                    isMaintenanceFacility ? (
                                      <div
                                        className="h-full w-full flex items-center justify-center select-none"
                                        title="Facility under maintenance — booking locked"
                                      >
                                        <span className="text-[10px] text-red-400/40 font-mono">—</span>
                                      </div>
                                    ) : isPastCell ? (
                                      <div className="h-full w-full flex items-center justify-center">
                                        <span className="text-[10px] text-muted/30 font-mono select-none">—</span>
                                      </div>
                                    ) : (
                                      <div className="h-full w-full opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                        <span className="text-[10px] text-primary flex items-center gap-0.5 font-medium">
                                          <Plus className="h-3 w-3" /> Book
                                        </span>
                                      </div>
                                    )
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                      <div className="absolute inset-0 grid grid-cols-8 pointer-events-none">
                        <div />
                        {weekDays.map((day) => {
                          const date = day.toISOString().slice(0, 10);
                          const holiday = getHolidayForDate(date);
                          return (
                            <div key={date} className="p-1">
                              {holiday && (
                                <button
                                  type="button"
                                  className="pointer-events-auto h-full w-full rounded-xl border border-amber-300 border-l-[5px] border-l-amber-600 bg-amber-50 text-amber-900 shadow-sm flex flex-col items-center justify-center gap-2 text-center px-2 cursor-pointer"
                                  onClick={() => setNoticeHoliday({
                                    name: holiday.name,
                                    date: holiday.date || date,
                                    reason: holiday.reason || "Official Institutional Campus Holiday",
                                    scope: holiday.scope || "CAMPUS_WIDE",
                                  })}
                                >
                                  <span className="text-base font-semibold">Holiday</span>
                                  <span className="text-sm text-amber-700">{holiday.name}</span>
                                  <span className="text-sm text-amber-800/70">All day</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════
                3. DAY VIEW (Detailed 12-Hour List)
               ══════════════════════════════════════════════════════════ */}
            {viewMode === "day" && (
              <div className="space-y-4">
                <Card className="p-4 bg-surface-2/20">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <Clock className="h-4 w-4 text-primary" />
                      Detailed Daily Schedule: {fullSelectedDateLabel}
                    </h3>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setViewMode("month")}
                      className="text-xs self-start sm:self-auto"
                    >
                      ← Back to Month Overview
                    </Button>
                  </div>

                  {selectedAvail.dayBk.map(booking => (
                    <button key={booking._id} type="button" onClick={() => setSelectedBookingId(booking._id)}
                      className="mb-2 flex w-full flex-wrap justify-between gap-2 rounded-lg border border-border p-3 text-left text-sm">
                      <span>{utcToLocalParts(booking.startAt, facilityTz).time} – {utcToLocalParts(booking.endAt, facilityTz).time} · {booking.title}</span>
                      <strong>{bookingStatusLabel(booking, nowMs)}</strong>
                    </button>
                  ))}
                  {getHolidayForDate(selectedDateStr) ? (() => {
                    const holiday = getHolidayForDate(selectedDateStr);
                    return (
                      <div>
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
                          <div className="flex items-center gap-3">
                            <div className="rounded-lg bg-amber-100 p-3 text-amber-800 dark:bg-amber-900 dark:text-amber-100"><CalendarIcon className="h-6 w-6" /></div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">All-day holiday</p>
                              <h4 className="mt-1 text-lg font-semibold">{holiday.name}</h4>
                              <p className="text-sm text-amber-800 dark:text-amber-200">{holiday.reason || "Official campus closure"}</p>
                            </div>
                            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900 dark:bg-amber-900 dark:text-amber-100">Campus closed</span>
                          </div>
                          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-amber-200 pt-5 dark:border-amber-800">
                            <div><p className="text-sm text-amber-800 dark:text-amber-200">Duration</p><p className="font-semibold">All day</p></div>
                            <div><p className="text-sm text-amber-800 dark:text-amber-200">Availability</p><p className="font-semibold">Bookings unavailable</p></div>
                          </div>
                          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-amber-800 dark:text-amber-200">Reservations are disabled during this closure.</p>
                            <Button variant="outline" size="sm" onClick={() => setNoticeHoliday({ name: holiday.name, date: holiday.date || selectedDateStr, reason: holiday.reason || "Official Institutional Campus Holiday", scope: holiday.scope || "CAMPUS_WIDE" })}>View notice</Button>
                          </div>
                        </div>
                        <div className="flex flex-col items-center gap-2 py-10 text-center">
                          <CalendarIcon className="h-8 w-8 text-muted" />
                          <p className="font-semibold text-foreground">No available time slots</p>
                          <p className="text-sm text-muted">Campus facilities are closed for the entire day.</p>
                          <Button variant="outline" size="sm" onClick={() => { const next = new Date(selectedDate); next.setUTCDate(next.getUTCDate() + 1); setSelectedDate(next); }}>Check next date →</Button>
                        </div>
                      </div>
                    );
                  })() : <>
                    {(() => {
                      const available = (hour) => {
                        if (!activeResource || scheduleError || activeResource.status === "MAINTENANCE" || hour + bookingDuration > 20) return false;
                        const start = localToUtc(selectedDateStr, `${String(hour).padStart(2, "0")}:00`, facilityTz);
                        const end = localToUtc(selectedDateStr, `${String(hour + bookingDuration).padStart(2, "0")}:00`, facilityTz);
                        const dayRule = getActiveRuleForResourceDate(availabilityRules, activeResource?._id, start);
                        if (!isWithinOperatingHours(dayRule, start, end, nowMs)) return false;
                        return start.getTime() > nowMs && ![...timetables, ...bookings.filter(b => ["PENDING", "CONFIRMED", "CHECKED_IN"].includes(bookingStatusAt(b, nowMs)))].some((entry) => new Date(entry.startAt) < end && new Date(entry.endAt) > start);
                      };
                      const valid = selectedHour !== null && available(selectedHour);
                      return <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
                        <div className="rounded-xl border border-border bg-surface p-4">
                          <div className="flex justify-between"><h4 className="font-semibold">Choose your time</h4><span className="text-xs text-emerald-700 dark:text-emerald-400">{hours.filter(available).length} available</span></div>
                          <div className="mt-3 grid grid-cols-2 gap-2">{[1, 2].map((duration) => <button key={duration} type="button" onClick={() => { setBookingDuration(duration); setSelectedHour(null); }} className={cn("rounded-md border px-2 py-2 text-sm", bookingDuration === duration ? "border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200" : "border-border text-muted")}>{duration} {duration === 1 ? "hour" : "hours"}</button>)}</div>
                          {[["Morning", 8, 12], ["Afternoon", 12, 16], ["Evening", 16, 20]].map(([label, from, to]) => <div key={label} className="mt-4"><p className="mb-2 text-sm font-medium text-muted">{label}</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{hours.filter((hour) => hour >= from && hour < to).map((hour) => {
                            const free = available(hour);
                            const selected = valid && hour >= selectedHour && hour < selectedHour + bookingDuration;
                            return <button key={hour} type="button" disabled={!free} onClick={() => setSelectedHour(hour)} className={cn("rounded-lg border px-2 py-2 text-center text-sm", selected ? "border-blue-600 bg-blue-600 text-white" : free ? "border-border bg-surface hover:border-blue-400" : "border-border bg-surface-2 text-muted opacity-60 cursor-not-allowed")}><span className="block font-semibold">{String(hour).padStart(2, "0")}:00</span><span className={cn("block text-xs", selected ? "text-white" : free ? "text-emerald-700 dark:text-emerald-400" : "text-muted")}>{selected ? "Selected" : free ? "Available" : "Unavailable"}</span></button>;
                          })}</div></div>)}
                        </div>
                        <div className="rounded-xl border border-border bg-surface p-4"><h4 className="font-semibold">Booking summary</h4><div className="mt-3 rounded-lg bg-surface-2 p-3"><p className="text-sm font-semibold">{activeResource?.name || "Select a facility"}</p><p className="mt-1 text-xs text-muted">{activeResource?.code}</p></div>
                          <dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-2"><dt className="text-muted">Date</dt><dd className="text-right">{fullSelectedDateLabel}</dd></div><div className="flex justify-between"><dt className="text-muted">Start time</dt><dd>{valid ? `${String(selectedHour).padStart(2, "0")}:00` : "Select a time"}</dd></div><div className="flex justify-between"><dt className="text-muted">End time</dt><dd>{valid ? `${String(selectedHour + bookingDuration).padStart(2, "0")}:00` : "—"}</dd></div><div className="flex justify-between"><dt className="text-muted">Duration</dt><dd>{bookingDuration} {bookingDuration === 1 ? "hour" : "hours"}</dd></div></dl>
                          <Button className="mt-5 w-full" disabled={!valid} onClick={() => handleOpenBooking(selectedDate, selectedHour, bookingDuration)}>Continue to booking →</Button><p className="mt-3 text-center text-xs text-muted">Subject to campus approval</p>
                        </div>
                      </div>;
                    })()}
                  </>}
                </Card>
              </div>
            )}
          </div>
        )}

        {/* Timetable Class Detail Modal */}
        <TimetableDetailModal
          open={!!selectedTimetable}
          onClose={() => setSelectedTimetable(null)}
          timetable={selectedTimetable}
        />

        {/* User Reservation Detail Modal */}
        <BookingDetailModal
          open={!!selectedBooking}
          onClose={() => setSelectedBookingId(null)}
          booking={selectedBooking}
          resource={activeResource}
          canManageBooking={ownsBooking(selectedBooking, user)}
          onOpenCheckIn={setCheckInModalBooking}
          onOpenPlaque={setPlaqueBooking}
        />

        {plaqueBooking && Date.parse(plaqueBooking.endAt) > nowMs && <DoorPlaqueModal
          open
          resource={plaqueBooking?.resource}
          onClose={() => setPlaqueBooking(null)}
          onLaunchCameraScan={() => setCheckInModalBooking(plaqueBooking)}
        />}

        {/* Check-In Modal with camera scanner */}
        {checkInModalBooking && Date.parse(checkInModalBooking.endAt) > nowMs && <CheckInModal
          open
          onClose={() => setCheckInModalBooking(null)}
          booking={checkInModalBooking}
          onSuccess={handleBookingSuccess}
        />}

        {/* Maintenance Advisory Notice Modal */}
        <Modal
          open={!!maintenanceNoticeFacility}
          onClose={() => setMaintenanceNoticeFacility(null)}
          title="Facility Maintenance Notice"
          size="sm"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-red-950/20 border border-red-500/30 text-red-400">
              <Wrench className="h-6 w-6 shrink-0" />
              <div>
                <h4 className="font-semibold text-sm text-red-300">Online Booking Temporarily Paused</h4>
                <p className="text-xs text-red-300/80 mt-0.5">
                  {maintenanceNoticeFacility?.name} ({maintenanceNoticeFacility?.code}) is undergoing scheduled
                  facility maintenance.
                </p>
              </div>
            </div>
            <div className="text-xs text-muted space-y-2">
              <p>
                During maintenance windows, room availability cannot be guaranteed and online slot reservations are
                disabled by campus administration.
              </p>
              <p>
                If you require urgent facility access or emergency laboratory space, please consult the Department Head
                (HOD) or use the Emergency Escalation workflow.
              </p>
            </div>
            <div className="pt-3 flex justify-center">
              <Button variant="secondary" onClick={() => setMaintenanceNoticeFacility(null)}>
                Understood
              </Button>
            </div>
          </div>
        </Modal>

        {/* Official Holiday Closure Notice Modal */}
        <HolidayNoticeModal
          open={!!noticeHoliday}
          onClose={() => setNoticeHoliday(null)}
          holiday={noticeHoliday}
        />

        {/* Administrator Declare Campus Holiday Modal */}
        <DeclareHolidayModal
          open={isDeclareHolidayOpen}
          onClose={() => setIsDeclareHolidayOpen(false)}
          onSuccess={() => {
            scheduleCacheRef.current.clear();
            setHolidayRevision((r) => r + 1);
            loadScheduleData(true);
          }}
        />

        {/* Booking Creation Modal */}
        <BookingModal
          open={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          resource={activeResource}
          initialStartAt={modalSlot?.start}
          initialEndAt={modalSlot?.end}
          onSuccess={handleBookingSuccess}
        />
      </PageContainer>
    </div>
  );
}

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-full py-8 bg-background">
          <PageContainer>
            <Skeleton className="h-10 w-48 mb-6" />
            <Skeleton className="h-96 w-full" />
          </PageContainer>
        </div>
      }
    >
      <CalendarView />
    </Suspense>
  );
}
