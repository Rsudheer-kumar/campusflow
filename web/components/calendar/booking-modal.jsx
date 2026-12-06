"use client";
import { useMemo, useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { bookingStartHours, bookingEndHours } from "@/lib/booking-hours";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { AlertCircle, Clock, Building2, ShieldCheck, Wrench } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import {
    isRecurringCampusHoliday,
    resolveReservationTimezone,
    localToUtc,
    utcToLocalParts,
} from "@/lib/utils";
function getInitialValues(initialStartAt, initialEndAt, tz = "UTC") {
    if (initialStartAt && initialEndAt) {
        const sParts = utcToLocalParts(initialStartAt, tz);
        const eParts = utcToLocalParts(initialEndAt, tz);
        return {
            date: sParts.date,
            startTime: bookingStartHours.some(option => option.value === sParts.time) ? sParts.time : "",
            endTime: bookingEndHours.some(option => option.value === eParts.time) ? eParts.time : "",
        };
    }
    const nowParts = utcToLocalParts(new Date(), tz);
    const [nowH] = (nowParts.time || "08:00").split(":").map(Number);
    const nextHour = Math.min(19, Math.max(8, nowH + 1));
    return {
        date: nowParts.date,
        startTime: `${String(nextHour).padStart(2, "0")}:00`,
        endTime: `${String(Math.min(21, nextHour + 1)).padStart(2, "0")}:00`,
    };
}

function BookingModalContent({ open, onClose, resource, initialStartAt, initialEndAt, onSuccess, }) {
    const targetTz = resolveReservationTimezone(resource);
    const tzLabel = targetTz ? targetTz.split("/").pop().replace(/_/g, " ") : "Local";
    const [initial] = useState(() => getInitialValues(initialStartAt, initialEndAt, targetTz));
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [descriptionError, setDescriptionError] = useState(false);
    const [date, setDate] = useState(initial.date);
    const [startTime, setStartTime] = useState(initial.startTime);
    const validEndHours = bookingEndHours.filter(option =>
        startTime && [1, 2].includes(Number(option.value.slice(0, 2)) - Number(startTime.slice(0, 2)))
    );
    const [requestedEnd, setEndTime] = useState(initial.endTime);
    const endTime = validEndHours.some(option => option.value === requestedEnd)
        ? requestedEnd : validEndHours[0]?.value || "";
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [conflictError, setConflictError] = useState(null);
    const [holidaysList, setHolidaysList] = useState([]);

    useEffect(() => {
        let ignore = false;
        api.holidays.list().then((data) => {
            if (!ignore && Array.isArray(data)) {
                setHolidaysList(data);
            }
        }).catch((error) => {
            console.error("Failed to load holidays for booking validation", error);
        });
        return () => { ignore = true; };
    }, []);

    const holidayOnDate = useMemo(() => {
        if (!date) return null;
        const recurringHoliday = isRecurringCampusHoliday(date);
        if (recurringHoliday) return recurringHoliday;
        if (date >= "2026-12-25" && date <= "2026-12-31") {
            return {
                name: date === "2026-12-25" ? "Christmas Day" : date === "2026-12-31" ? "New Year's Eve (Campus Closure)" : "Winter Break & Year-End Closure",
                date,
                reason: "Official Institutional Campus Holiday: Winter Break & Year-End Closure",
            };
        }
        const found = holidaysList.find(h => {
            if (h.date === date) return true;
            if (h.startDate && h.endDate && date >= h.startDate && date <= h.endDate) return true;
            if (h.startAt && h.endAt) {
                const sIso = new Date(h.startAt).toISOString().slice(0, 10);
                const eIso = new Date(h.endAt).toISOString().slice(0, 10);
                return date >= sIso && date <= eIso;
            }
            return false;
        });
        if (found) return found;
        if (date === "2026-10-02") return { name: "Mahatma Gandhi Jayanti", date: "2026-10-02", reason: "Official Public Holiday: Mahatma Gandhi Jayanti" };
        if (date === "2026-11-08") return { name: "Diwali (Deepavali)", date: "2026-11-08", reason: "Official Public Holiday: Diwali" };
        return null;
    }, [date, holidaysList]);

    if (resource?.status === "MAINTENANCE") {
        return (
            <Modal open={open} onClose={onClose} title="Facility Under Maintenance" description={`Maintenance lock on ${resource.name} (${resource.code})`} size="md">
                <div className="py-6 px-4 text-center space-y-4">
                    <div className="mx-auto h-12 w-12 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400">
                        <Wrench className="h-6 w-6" />
                    </div>
                    <div>
                        <h3 className="text-base font-semibold text-foreground">
                            Facility Currently Under Maintenance
                        </h3>
                        <p className="text-sm text-muted mt-1.5 leading-relaxed max-w-sm mx-auto">
                            <strong>{resource.name} ({resource.code})</strong> is currently undergoing scheduled maintenance. Reservations cannot be booked until maintenance is completed.
                        </p>
                    </div>
                    <div className="pt-2 flex justify-center">
                        <Button variant="secondary" onClick={onClose}>
                            Close
                        </Button>
                    </div>
                </div>
            </Modal>
        );
    }
    const handleClose = () => {
        setConflictError(null);
        setDescriptionError(false);
        onClose();
    };
    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!resource)
            return;
        setConflictError(null);

        if (!description.trim()) {
            setDescriptionError(true);
            return;
        }
        setDescriptionError(false);

        if (holidayOnDate) {
            setConflictError({
                code: "HOLIDAY_CONFLICT",
                message: `Official Campus Holiday: ${holidayOnDate.name} (${holidayOnDate.date}). The university is closed on official public holidays; facility reservations are strictly disallowed.`,
                isTimetable: false,
                isHoliday: true,
            });
            return;
        }

        setIsSubmitting(true);
        try {
            const startAtDate = localToUtc(date, startTime, targetTz);
            const endAtDate = localToUtc(date, endTime, targetTz);
            if (startAtDate >= endAtDate) {
                setConflictError({
                    code: "INVALID_INTERVAL",
                    message: "End time must be strictly later than start time.",
                    isTimetable: false,
                });
                setIsSubmitting(false);
                return;
            }
            if (startAtDate.getTime() < Date.now()) {
                setConflictError({
                    code: "PAST_TIME_DISALLOWED",
                    message: "Cannot create reservations in the past. Please select an upcoming date and time.",
                    isTimetable: false,
                });
                setIsSubmitting(false);
                return;
            }
            const res = await api.bookings.create({
                resourceId: resource._id,
                title: title.trim(),
                description: description.trim() || undefined,
                startAt: startAtDate.toISOString(),
                endAt: endAtDate.toISOString(),
                timezone: targetTz,
            });
            onSuccess(res.booking);
            handleClose();
        }
        catch (err) {
            if (err instanceof ApiError) {
                const isAuthError = err.status === 401 ||
                    err.code === "UNAUTHORIZED" ||
                    err.message.toLowerCase().includes("authorization header") ||
                    err.message.toLowerCase().includes("bearer token");
                const isTimetableConflict = err.code === "TIMETABLE_CONFLICT" ||
                    err.message.includes("TIMETABLE_CONFLICT") ||
                    err.message.toLowerCase().includes("academic timetable");
                const isHolidayConflict = err.code === "HOLIDAY_CONFLICT" ||
                    err.message.toLowerCase().includes("holiday") ||
                    err.message.toLowerCase().includes("closed due to holiday");
                const isNoShowSuspension = err.code === "NO_SHOW_RESTRICTION_ACTIVE" ||
                    err.message.includes("unexcused no-shows");
                let formattedMessage = isAuthError
                    ? "You must be signed in with your university account to reserve facilities. Your session may have expired."
                    : isTimetableConflict
                    ? "Academic Timetable Conflict: This facility is reserved for an authoritative institutional curriculum session during this period. Academic courses take precedence over ad-hoc user reservations."
                    : isHolidayConflict
                    ? `Official Holiday Closure: ${err.message}`
                    : err.message;
                if (isNoShowSuspension) {
                    // Format raw ISO timestamps into human-readable date/time string
                    formattedMessage = formattedMessage.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, (iso) => {
                        const d = new Date(iso);
                        return isNaN(d.getTime())
                            ? iso
                            : new Intl.DateTimeFormat("en-US", {
                                dateStyle: "medium",
                                timeStyle: "short",
                            }).format(d);
                    });
                }
                setConflictError({
                    code: err.code,
                    message: formattedMessage,
                    isTimetable: isTimetableConflict,
                    isNoShowSuspension,
                    isAuth: isAuthError,
                    isHoliday: isHolidayConflict,
                });
            }
            else {
                setConflictError({
                    code: "UNKNOWN_ERROR",
                    message: err instanceof Error ? err.message : "Failed to create booking",
                    isTimetable: false,
                });
            }
        }
        finally {
            setIsSubmitting(false);
        }
    };
    return (<Modal open={open} onClose={handleClose} title="Create Resource Reservation" description={resource
            ? `Booking ${resource.name} (${resource.code}) in ${resource.location?.building}`
            : "Reserve campus facility"} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col">
        <div className="space-y-4">
          {/* Timetable or General Conflict Error Banner */}
          {conflictError && (<div className={`p-3.5 rounded-[var(--radius-md)] border text-sm flex items-start gap-3 animate-fade-in ${conflictError.isTimetable || conflictError.isNoShowSuspension || conflictError.isAuth
                ? "bg-danger/10 border-danger/40 text-danger"
                : "bg-warning/10 border-warning/40 text-warning"}`}>
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5"/>
              <div className="space-y-2 w-full">
                <div>
                  <p className="font-semibold leading-tight">
                    {conflictError.isAuth
                  ? "Authentication Required (HTTP 401)"
                  : conflictError.isTimetable
                  ? "Institutional Timetable Conflict (HTTP 409)"
                  : conflictError.isNoShowSuspension
                      ? "Booking Privileges Suspended (No-Show Policy)"
                      : "Reservation Conflict"}
                  </p>
                  <p className="text-xs leading-relaxed opacity-90 mt-0.5">{conflictError.message}</p>
                </div>
                {conflictError.isAuth && (
                  <div>
                    <Link href="/signin">
                      <Button size="sm" variant="primary" type="button">
                        Sign In with Institutional Account
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            </div>)}

          {/* Resource Badge Info */}
          {resource && (<div className="flex items-center gap-2 p-2.5 rounded-[var(--radius-sm)] bg-surface-2/60 border border-border/50 text-xs text-muted">
              <Building2 className="h-4 w-4 text-primary"/>
              <span className="font-medium text-foreground">{resource.name}</span>
              <span>•</span>
              <span>Capacity: {resource.capacity} seats</span>
              <span>•</span>
              <span>Room {resource.location?.roomNumber || resource.code}</span>
            </div>)}

          {/* Official Campus Holiday Alert Banner */}
          {holidayOnDate && (
            <div className="p-3.5 rounded-[var(--radius-md)] border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <span className="font-bold block text-sm text-amber-300">Campus Closed: {holidayOnDate.name}</span>
                <span className="text-[11px] text-foreground/80 leading-relaxed block mt-0.5">
                  {holidayOnDate.reason || "Official Public Holiday"}. The university is closed on {holidayOnDate.date}; room reservations are strictly blocked.
                </span>
              </div>
            </div>
          )}

          {/* Title */}
          <Input label="Reservation Title" required placeholder="e.g. CS Study Group, Research Project Review" value={title} onChange={(e) => setTitle(e.target.value)}/>

          {/* Date & Time Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label="Date" type="date" required value={date} onChange={(e) => setDate(e.target.value)}/>

            <Select label={`Start hour (${tzLabel})`} required placeholder="Select hour" options={bookingStartHours} value={startTime} onChange={(e) => setStartTime(e.target.value)}/>

            <Select label={`End hour (${tzLabel})`} required placeholder="Select hour" options={validEndHours} value={endTime} onChange={(e) => setEndTime(e.target.value)}/>
          </div>

          {/* Description */}
          <Textarea label={<>Purpose / Notes {descriptionError && <span className="text-danger">(Required)</span>}</>} rows={2} aria-required="true" error={descriptionError ? "Please enter the purpose or notes for your reservation." : undefined} maxLength={1000} placeholder="Describe the activity, equipment requirements, or attendee details..." value={description} onChange={(e) => { setDescription(e.target.value); if (e.target.value.trim()) setDescriptionError(false); }}/>

          <div className="space-y-1.5 pt-0.5">
            <div className="text-[11px] text-muted flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-primary/70 shrink-0"/>
              <span>
                Institutional timetable sessions are authoritative. Bookings conflicting with published
                courses will be automatically rejected.
              </span>
            </div>
            <div className="text-[11px] text-muted flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-success/70 shrink-0"/>
              <span>
                Approval Policy &amp; Slot Hold: Student reservations require approval by faculty and administration before confirmation. Your reservation enters PENDING state while holding this slot against competing bookings.
              </span>
            </div>
          </div>
        </div>

        {/* Modal Actions - Pinned and clearly visible */}
        <div className="sticky bottom-0 z-10 flex items-center justify-end gap-3 pt-4 mt-4 border-t border-border/60 bg-surface-elevated/95 backdrop-blur-xs">
          <Button type="button" variant="ghost" onClick={handleClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isSubmitting || !title.trim() || !resource || !!holidayOnDate}>
            {isSubmitting ? "Verifying & Reserving..." : holidayOnDate ? "Campus Closed (Holiday)" : "Confirm Reservation"}
          </Button>
        </div>
      </form>
    </Modal>);
}

export function BookingModal(props) {
    if (!props.open)
        return null;
    return <BookingModalContent key={`${props.initialStartAt || ""}-${props.initialEndAt || ""}`} {...props}/>;
}
