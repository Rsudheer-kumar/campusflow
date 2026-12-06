import { useEffect, useState } from "react";

export function bookingStatusAt(booking, now) {
  if (booking.status === "CONFIRMED" && !booking.checkInAt && now >= checkInDeadline(booking)) {
    return "NO_SHOW";
  }
  if (booking.status === "CHECKED_IN" && Date.parse(booking.endAt) <= now) {
    return "COMPLETED";
  }
  return booking.status;
}

function checkInDeadline(booking) {
  return Date.parse(booking.startAt) + (booking.checkInGraceMinutes ?? 30) * 60_000;
}

export function bookingStatusLabel(booking, now) {
  const status = bookingStatusAt(booking, now);
  if (status === "NO_SHOW") return "Missed";
  if (status === "CHECKED_IN") return now < Date.parse(booking.startAt) ? "Check-in verified" : "Class in progress";
  if (status === "COMPLETED") return "Completed";
  if (status === "PENDING" && now >= Date.parse(booking.endAt)) return "Ended without approval";
  return status;
}

export function completionLabel(booking) {
  return booking.checkInAt || booking.status === "CHECKED_IN" ? "Class completed" : "Booking ended";
}

// Wake at the next reservation boundary, including when a suspended tab resumes.
export function useBookingClock(bookings) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer;
    function update() {
      clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      let delay = 60_000;
      for (const booking of bookings) {
        for (const boundary of [Date.parse(booking.startAt), checkInDeadline(booking), Date.parse(booking.endAt)]) {
          if (boundary > time) delay = Math.min(delay, boundary - time);
        }
      }
      timer = setTimeout(update, delay);
    }
    update();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [bookings]);
  return now;
}
