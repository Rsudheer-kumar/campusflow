"use client";
import { useState, useEffect, useCallback, useMemo, Suspense, useRef } from "react";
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
  ListChecks,
} from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout";
import { Card, Badge, Button, Select, Skeleton, EmptyState, ErrorState, Modal } from "@/components/ui";
import { BookingModal } from "@/components/calendar/booking-modal";
import { TimetableDetailModal } from "@/components/calendar/timetable-detail-modal";
import { BookingDetailModal } from "@/components/calendar/booking-detail-modal";
import { CheckInModal } from "@/components/bookings/check-in-modal";
import { HolidayNoticeModal } from "@/components/calendar/holiday-notice-modal";
import { DeclareHolidayModal } from "@/components/calendar/declare-holiday-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  cn,
  isRecurringCampusHoliday,
  resolveReservationTimezone,
  localToUtc,
  isFacultyOrHodRoom,
} from "@/lib/utils";

function CalendarView() {
  const { user } = useAuth();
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
  const [nowMs, setNowMs] = useState(() => new Date("2026-11-14T00:00:00.000Z").getTime());

  // View Mode: "week" | "month" | "day" (defaults to Week view matching the 7-day schedule layout)
  const [viewMode, setViewMode] = useState(() => {
    const qView = searchParams.get("view");
    return qView === "day" || qView === "month" || qView === "week" ? qView : "week";
  });

  // Left-side 1..30 mini-calendar drawer visibility (toggled by clicking the Calendar button on main toolbar)
  const [isLeftDrawerOpen, setIsLeftDrawerOpen] = useState(false);

  // Filter & Holiday states
  const [selectedBlock, setSelectedBlock] = useState("ALL");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [holidays, setHolidays] = useState([]);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [noticeHoliday, setNoticeHoliday] = useState(null);
  const [isDeclareHolidayOpen, setIsDeclareHolidayOpen] = useState(false);

  // Data state
  const [timetables, setTimetables] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingResources, setIsLoadingResources] = useState(true);
  const [resourceError, setResourceError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Modal interaction states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalSlot, setModalSlot] = useState(null);
  const [selectedTimetable, setSelectedTimetable] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [checkInModalBooking, setCheckInModalBooking] = useState(null);
  const [maintenanceNoticeFacility, setMaintenanceNoticeFacility] = useState(null);

  // Fast In-Memory Client Cache Ref
  const scheduleCacheRef = useRef(new Map());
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
    setNowMs(Date.now());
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
    if (viewMode === "month") {
      const startAt = monthDays[0].toISOString();
      const endAt = new Date(monthDays[41].getTime() + 86400000 - 1).toISOString();
      return { startAt, endAt };
    }
    if (viewMode === "week") {
      const startAt = weekDays[0].toISOString();
      const endAt = new Date(weekDays[6].getTime() + 86400000 - 1).toISOString();
      return { startAt, endAt };
    }
    // Day view
    const d = new Date(selectedDate);
    d.setUTCHours(0, 0, 0, 0);
    const startAt = d.toISOString();
    const endAt = new Date(d.getTime() + 86400000 - 1).toISOString();
    return { startAt, endAt };
  }, [viewMode, monthDays, weekDays, selectedDate]);

  // 2. Fetch Timetable Entries, Bookings, and Holidays for the visible range
  const loadScheduleData = useCallback(
    async (forceRefresh = false) => {
      if (!selectedResourceId) return;

      const { startAt, endAt } = visibleRange;
      const cacheKey = `${selectedResourceId}_${viewMode}_${startAt.slice(0, 10)}`;

      if (!forceRefresh && scheduleCacheRef.current.has(cacheKey)) {
        const cached = scheduleCacheRef.current.get(cacheKey);
        setTimetables(cached.timetables || []);
        setBookings(cached.bookings || []);
        if (cached.holidays?.length) setHolidays(cached.holidays);
        setIsLoading(false);
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const selectedYear = new Date(startAt).getUTCFullYear();
        const [ttRes, bkRes, holRes] = await Promise.all([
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
          api.holidays
            .list({
              year: selectedYear,
            })
            .catch(() => []),
        ]);

        const newTimetables = ttRes.entries || [];
        const newBookings = (bkRes.bookings || []).filter(
          (b) => b.status === "CONFIRMED" || b.status === "PENDING" || b.status === "CHECKED_IN"
        );
        const newHolidays = Array.isArray(holRes) ? holRes : [];

        setTimetables(newTimetables);
        setBookings(newBookings);
        if (newHolidays.length > 0) {
          setHolidays(newHolidays);
        }

        scheduleCacheRef.current.set(cacheKey, {
          timetables: newTimetables,
          bookings: newBookings,
          holidays: newHolidays.length > 0 ? newHolidays : holidays,
        });
      } catch (err) {
        console.error("Failed to load schedule data", err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [selectedResourceId, visibleRange, viewMode, holidays]
  );

  useEffect(() => {
    if (!selectedResourceId) return;
    loadScheduleData();
  }, [selectedResourceId, visibleRange, loadScheduleData]);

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
  const handleOpenBooking = useCallback((dayDate, hour) => {
    const currentTime = Date.now();
    if (activeResource?.status === "MAINTENANCE") {
      setMaintenanceNoticeFacility(activeResource);
      return;
    }
    const dayDateStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: facilityTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dayDate);

    const start = localToUtc(dayDateStr, `${String(hour).padStart(2, "0")}:00`, facilityTz);
    const end = localToUtc(dayDateStr, `${String(hour + 1).padStart(2, "0")}:00`, facilityTz);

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
  }, [activeResource, facilityTz]);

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

  // Helper to test if a given dayDateStr is a holiday
  const getHolidayForDate = (dateStr) => {
    const recurringHoliday = isRecurringCampusHoliday(dateStr);
    if (recurringHoliday) return recurringHoliday;

    const matched = holidays.find((h) => {
      if (h.date === dateStr) return true;
      if (h.startDate && h.endDate && dateStr >= h.startDate && dateStr <= h.endDate) return true;
      if (h.startAt && h.endAt) {
        const sIso = new Date(h.startAt).toISOString().slice(0, 10);
        const eIso = new Date(h.endAt).toISOString().slice(0, 10);
        return dateStr >= sIso && dateStr <= eIso;
      }
      return false;
    });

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
    return null;
  };

  // Helper to compute daily availability breakdown for any day
  const getDayAvailability = (dateObj) => {
    const dateStr = dateObj.toISOString().slice(0, 10);
    const holiday = getHolidayForDate(dateStr);
    const isMaintenance = activeResource?.status === "MAINTENANCE";
    const isPastDay = dateStr < todayStr;

    // Filter sessions overlapping this day
    const dayTt = timetables.filter((tt) => {
      const s = new Date(tt.startAt).toISOString().slice(0, 10);
      const e = new Date(tt.endAt).toISOString().slice(0, 10);
      return dateStr >= s && dateStr <= e;
    });

    const dayBk = bookings.filter((bk) => {
      const s = new Date(bk.startAt).toISOString().slice(0, 10);
      const e = new Date(bk.endAt).toISOString().slice(0, 10);
      return dateStr >= s && dateStr <= e;
    });

    // Approximate booked hours count across operating window (8am-8pm = 12h)
    let bookedHours = 0;
    for (const h of hours) {
      const slotStartUtc = localToUtc(dateStr, `${String(h).padStart(2, "0")}:00`, facilityTz);
      const slotEndUtc = localToUtc(dateStr, `${String(h + 1).padStart(2, "0")}:00`, facilityTz);
      const hasTt = dayTt.some((tt) => new Date(tt.startAt) < slotEndUtc && new Date(tt.endAt) > slotStartUtc);
      const hasBk = dayBk.some((bk) => new Date(bk.startAt) < slotEndUtc && new Date(bk.endAt) > slotStartUtc);
      if (hasTt || hasBk) bookedHours++;
    }

    const availableHours = Math.max(0, 12 - bookedHours);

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

  const selectedAvail = useMemo(() => getDayAvailability(selectedDate), [selectedDate, timetables, bookings, holidays, activeResource, facilityTz, todayStr]);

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
                  <option value="BLOCK_D" className="bg-surface text-foreground">Block D (Faculty & HOD)</option>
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
                onClick={() => setIsLeftDrawerOpen((prev) => !prev)}
                aria-expanded={isLeftDrawerOpen}
                title="Toggle 1–30 Mini Calendar & Details"
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 text-xs font-semibold transition-colors border-x border-border cursor-pointer",
                  isLeftDrawerOpen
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

            {holidays.length > 0 && (
              <button
                type="button"
                onClick={() => setHolidaysOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                title="View Campus Holidays"
              >
                <span>Holidays ({holidays.length})</span>
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", holidaysOpen && "rotate-180")} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                scheduleCacheRef.current.clear();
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
        {holidaysOpen && holidays.length > 0 && (
          <div className="rounded-xl border border-border bg-surface px-4 py-3 shadow-xs max-h-52 overflow-y-auto divide-y divide-border/40 text-xs">
            {holidays.map((h) => (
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

        {/* Main Workspace: Left Toggleable 1..30 Mini-Calendar Panel + Middle 1..7 Weekly/Month/Day Grid */}
        <div className="flex flex-col lg:flex-row items-start gap-4">
          {isLeftDrawerOpen && (
            <aside className="w-full lg:w-[272px] shrink-0 space-y-3">
              {/* 1. Mini Month Calendar (1 to 30/31 dates) */}
              <Card className="p-3.5 border border-border bg-surface shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(selectedDate);
                      d.setUTCMonth(d.getUTCMonth() - 1);
                      setSelectedDate(d);
                    }}
                    className="p-1 rounded hover:bg-surface-2 text-muted hover:text-foreground transition-colors"
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-sm font-bold text-foreground">{monthYearLabel}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(selectedDate);
                      d.setUTCMonth(d.getUTCMonth() + 1);
                      setSelectedDate(d);
                    }}
                    className="p-1 rounded hover:bg-surface-2 text-muted hover:text-foreground transition-colors"
                    aria-label="Next month"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-muted mb-1.5">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((dn) => (
                    <div key={dn} className="py-1">{dn}</div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-xs">
                  {monthDays.map((d, idx) => {
                    const dayStr = d.toISOString().slice(0, 10);
                    const inMonth = d.getUTCMonth() === selectedDate.getUTCMonth();
                    const isSel = dayStr === selectedDateStr;
                    const isTod = dayStr === todayStr;
                    const isWeekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedDate(d)}
                        className={cn(
                          "h-8 w-8 mx-auto rounded-full flex items-center justify-center font-medium transition-colors cursor-pointer",
                          isSel
                            ? "bg-[#2563EB] text-white font-bold shadow-xs"
                            : isTod
                            ? "ring-1 ring-[#2563EB] text-[#2563EB] font-bold"
                            : inMonth
                            ? isWeekend
                              ? "text-foreground/80 bg-surface-2/50 hover:bg-surface-2"
                              : "text-foreground hover:bg-surface-2"
                            : "text-muted/40 hover:bg-surface-2/40"
                        )}
                      >
                        {d.getUTCDate()}
                      </button>
                    );
                  })}
                </div>
              </Card>

              {/* 2. Legend */}
              <Card className="p-3.5 border border-border bg-surface shadow-xs">
                <h3 className="text-xs font-bold text-foreground mb-2.5">Legend</h3>
                <div className="grid grid-cols-2 gap-y-2 gap-x-2 text-[11px] text-muted">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#2563EB] shrink-0" />
                    <span className="text-foreground/90">My Booking</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-sky-400 shrink-0" />
                    <span className="text-foreground/90">Class / Lecture</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 shrink-0" />
                    <span className="text-foreground/90">Reservation</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-amber-400 shrink-0" />
                    <span className="text-foreground/90">Holiday / Maint.</span>
                  </div>
                  <div className="flex items-center gap-2 col-span-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-violet-400 shrink-0" />
                    <span className="text-foreground/90">Other Booking</span>
                  </div>
                </div>
              </Card>

              {/* 3. Active Resource Availability Card */}
              <Card className="p-3.5 border border-border bg-surface shadow-xs">
                <h3 className="text-xs font-bold text-foreground mb-2">
                  {activeResource?.code || "Facility"} Availability{" "}
                  <span className="font-normal text-muted">({selectedShortDateLabel})</span>
                </h3>
                {activeResource?.status === "MAINTENANCE" ? (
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
                  <div className="flex items-center gap-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span>Available Slots: {selectedAvail.availableHours}</span>
                  </div>
                )}
              </Card>

              {/* 4. Quick Actions */}
              <Card className="p-3.5 border border-border bg-surface shadow-xs">
                <h3 className="text-xs font-bold text-foreground mb-2.5">Quick Actions</h3>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={!activeResource || activeResource?.status === "MAINTENANCE"}
                    onClick={() => {
                      setModalSlot(null);
                      setIsModalOpen(true);
                    }}
                    className="w-full flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-surface-2 transition-colors disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                      Book a Room
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-muted" />
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/dashboard/bookings")}
                    className="w-full flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-surface-2 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <ListChecks className="h-3.5 w-3.5 text-primary" />
                      Manage Bookings
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-muted" />
                  </button>
                </div>
              </Card>
            </aside>
          )}

          {/* Middle Calendar Grid Area */}
          <div className="flex-1 min-w-0 w-full">

        {/* Schedule Grid Area */}
        {isLoadingResources || (isLoading && !isRefreshing && timetables.length === 0 && bookings.length === 0) ? (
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
                    <div className="divide-y divide-border/40">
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
                              const dayDateStr = new Intl.DateTimeFormat("en-CA", {
                                timeZone: facilityTz,
                                year: "numeric",
                                month: "2-digit",
                                day: "2-digit",
                              }).format(dayDate);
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
                                      setSelectedBooking(matchingBk);
                                    } else if (isMaintenanceFacility) {
                                      setMaintenanceNoticeFacility(activeResource);
                                    } else if (matchingHoliday) {
                                      setNoticeHoliday({
                                        name: matchingHoliday.name,
                                        date: matchingHoliday.date || dayDateStr,
                                        reason: matchingHoliday.reason || "Official Institutional Campus Holiday",
                                        scope: matchingHoliday.scope || "CAMPUS_WIDE",
                                      });
                                    } else if (!isPastCell) {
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
                                        isCurrentCell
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
                                        matchingBk.user?._id === user?._id || matchingBk.user === user?._id
                                          ? "bg-[#2563EB] border-[#1D4ED8] text-white"
                                          : isCurrentCell
                                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-950 dark:text-emerald-100 ring-1 ring-emerald-400/40"
                                          : "bg-violet-500/15 border-violet-400/50 text-violet-950 dark:text-violet-100"
                                      )}
                                      title={`Reservation: ${matchingBk.title} (Click for details)`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedBooking(matchingBk);
                                      }}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-[11px] font-semibold truncate">
                                          {matchingBk.title}
                                        </span>
                                        <CalendarCheck className="h-3 w-3 shrink-0 opacity-90" />
                                      </div>
                                      <div className="flex items-center justify-between text-[9px] opacity-85">
                                        <span className="font-medium">{matchingBk.status}</span>
                                        <span className="font-mono">
                                          {new Date(matchingBk.startAt).getUTCHours()}:
                                          {String(new Date(matchingBk.startAt).getUTCMinutes()).padStart(2, "0")}
                                        </span>
                                      </div>
                                    </div>
                                  )}

                                  {/* 3. Official Campus Holiday Closure */}
                                  {matchingHoliday && !matchingTt && !matchingBk && (
                                    <div
                                      className="h-full w-full rounded-lg p-1.5 border border-amber-400/50 bg-amber-500/15 text-amber-800 dark:text-amber-200 flex flex-col justify-center items-center text-center shadow-xs cursor-not-allowed select-none"
                                      title={`Campus Closed: ${matchingHoliday.name} (${
                                        matchingHoliday.reason || "Official Holiday"
                                      })`}
                                    >
                                      <span className="text-[10px] font-bold tracking-wide uppercase">
                                        Holiday
                                      </span>
                                      <span className="text-[9px] opacity-85 truncate max-w-full">
                                        {matchingHoliday.name}
                                      </span>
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

                  <div className="space-y-2">
                    {hours.map((hour) => {
                      const selectedDateStr = new Intl.DateTimeFormat("en-CA", {
                        timeZone: facilityTz,
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit",
                      }).format(selectedDate);
                      const cellStartUtc = localToUtc(selectedDateStr, `${String(hour).padStart(2, "0")}:00`, facilityTz);
                      const cellEndUtc = localToUtc(selectedDateStr, `${String(hour + 1).padStart(2, "0")}:00`, facilityTz);
                      const isPastCell = cellEndUtc.getTime() <= now.getTime();
                      const isCurrentCell = cellStartUtc.getTime() <= now.getTime() && now.getTime() < cellEndUtc.getTime();
                      const matchingTt =
                        timetables.find((tt) => new Date(tt.startAt) < cellEndUtc && new Date(tt.endAt) > cellStartUtc) ??
                        null;
                      const matchingBk =
                        bookings.find((bk) => new Date(bk.startAt) < cellEndUtc && new Date(bk.endAt) > cellStartUtc) ??
                        null;
                      const matchingHoliday = getHolidayForDate(selectedDateStr);
                      const isMaintenanceFacility = activeResource?.status === "MAINTENANCE";

                      return (
                        <div
                          key={hour}
                          className={cn(
                            "p-3 rounded-[var(--radius-md)] border flex items-center justify-between gap-4 transition-colors",
                            matchingHoliday
                              ? "bg-amber-950/20 border-amber-500/30 text-amber-200"
                              : matchingTt
                              ? "bg-primary/10 border-primary/40 text-foreground cursor-pointer hover:border-primary/80"
                              : matchingBk
                              ? "bg-emerald-500/10 border-emerald-500/30 text-foreground cursor-pointer hover:border-emerald-400"
                              : isMaintenanceFacility
                              ? "bg-red-950/15 border-red-500/30 text-foreground cursor-pointer hover:bg-red-950/25"
                              : isPastCell
                              ? "bg-surface-2/10 border-border/40 opacity-60 cursor-not-allowed"
                              : "bg-surface border-border/60 hover:border-primary/40"
                          )}
                          onClick={() => {
                            if (matchingHoliday) {
                              setNoticeHoliday({
                                name: matchingHoliday.name,
                                date: matchingHoliday.date || selectedDateStr,
                                reason: matchingHoliday.reason || "Official Institutional Campus Holiday",
                                scope: matchingHoliday.scope || "CAMPUS_WIDE",
                              });
                            } else if (matchingTt) {
                              setSelectedTimetable(matchingTt);
                            } else if (matchingBk) {
                              setSelectedBooking(matchingBk);
                            } else if (isMaintenanceFacility) {
                              setMaintenanceNoticeFacility(activeResource);
                            }
                          }}
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-xs font-semibold text-muted w-14">
                              {String(hour).padStart(2, "0")}:00
                            </span>

                            {matchingHoliday ? (
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-amber-300 text-sm">
                                    🏛️ {matchingHoliday.name}
                                  </span>
                                  <Badge variant="warning">Campus Closed</Badge>
                                </div>
                                <p className="text-xs text-amber-200/80 mt-0.5">
                                  {matchingHoliday.reason || "Official campus holiday closure"}
                                </p>
                              </div>
                            ) : matchingTt ? (
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-primary-bright text-sm">
                                    {matchingTt.courseCode} — {matchingTt.courseTitle}
                                  </span>
                                  <Badge variant={isCurrentCell ? "occupied" : "neutral"} dot={isCurrentCell}>
                                    {isCurrentCell ? "In Progress" : isPastCell ? "Completed" : "Institutional Session"}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted mt-0.5">
                                  Instructor: {matchingTt.instructorName || "Faculty"} • Click to view class details
                                </p>
                              </div>
                            ) : matchingBk ? (
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-emerald-400 text-sm">{matchingBk.title}</span>
                                  <Badge variant="available" dot={isCurrentCell}>
                                    {matchingBk.status}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted mt-0.5">
                                  Active Reservation • Click to view reservation details
                                </p>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                {isMaintenanceFacility ? (
                                  <span className="text-xs text-red-400/50 font-mono">— Maintenance Lock</span>
                                ) : (
                                  <>
                                    <span className="text-sm font-medium text-muted">
                                      {isPastCell ? "Past time slot" : "Available for booking"}
                                    </span>
                                    <Badge variant={isPastCell ? "neutral" : "available"}>
                                      {isPastCell ? "Expired" : "Open"}
                                    </Badge>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          <div>
                            {matchingHoliday ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setNoticeHoliday({
                                    name: matchingHoliday.name,
                                    date: matchingHoliday.date || selectedDateStr,
                                    reason: matchingHoliday.reason || "Official Institutional Campus Holiday",
                                    scope: matchingHoliday.scope || "CAMPUS_WIDE",
                                  });
                                }}
                                className="text-xs text-amber-300 border-amber-500/40"
                              >
                                View Notice
                              </Button>
                            ) : matchingTt ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTimetable(matchingTt);
                                }}
                                className="text-xs"
                              >
                                <Eye className="h-3.5 w-3.5 mr-1" /> View Class
                              </Button>
                            ) : matchingBk ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedBooking(matchingBk);
                                }}
                                className="text-xs text-emerald-400"
                              >
                                <Eye className="h-3.5 w-3.5 mr-1" /> View Booking
                              </Button>
                            ) : isMaintenanceFacility ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setMaintenanceNoticeFacility(activeResource)}
                                className="text-xs text-red-400/60 border-red-500/20 hover:bg-red-500/10 hover:text-red-300"
                              >
                                <Lock className="h-3.5 w-3.5 mr-1" /> Slot Locked
                              </Button>
                            ) : isPastCell ? (
                              <Button size="sm" variant="secondary" disabled className="text-xs opacity-50">
                                Unbookable
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handleOpenBooking(selectedDate, hour)}
                              >
                                Reserve Slot
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>
            )}
          </div>
        )}
          </div>
        </div>

        {/* Timetable Class Detail Modal */}
        <TimetableDetailModal
          open={!!selectedTimetable}
          onClose={() => setSelectedTimetable(null)}
          timetable={selectedTimetable}
        />

        {/* User Reservation Detail Modal */}
        <BookingDetailModal
          open={!!selectedBooking}
          onClose={() => setSelectedBooking(null)}
          booking={selectedBooking}
          onCheckIn={(bk) => {
            setSelectedBooking(null);
            setCheckInModalBooking(bk);
          }}
        />

        {/* Check-In Modal with camera scanner */}
        <CheckInModal
          open={!!checkInModalBooking}
          onClose={() => setCheckInModalBooking(null)}
          booking={checkInModalBooking}
          onSuccess={loadScheduleData}
        />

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
