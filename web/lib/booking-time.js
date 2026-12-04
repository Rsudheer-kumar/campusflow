import { useEffect, useState } from "react";

export function bookingStatusAt(booking, now) {
  if (["CONFIRMED", "CHECKED_IN"].includes(booking.status) && Date.parse(booking.endAt) <= now) {
    return "COMPLETED";
  }
  return booking.status;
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
        const remaining = Date.parse(booking.endAt) - time;
        if (remaining > 0) delay = Math.min(delay, remaining);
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
