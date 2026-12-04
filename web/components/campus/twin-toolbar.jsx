"use client";

import { useId } from "react";
import { Inter } from "next/font/google";
import { Box, Calendar, ChevronDown, Clock, Grid2X2, MapPin, RefreshCw } from "lucide-react";
import { bookingStartHours } from "@/lib/booking-hours";
import { useIsDarkTheme } from "@/lib/use-theme";
import styles from "./twin-toolbar.module.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
});

function zoneLabel(timezone, startAt) {
  const namePart = (style) => new Intl.DateTimeFormat("en-IN", {
    timeZone: timezone, timeZoneName: style,
  }).formatToParts(new Date(startAt)).find(part => part.type === "timeZoneName").value;
  return `${namePart("short")} (${namePart("longOffset").replace("GMT", "UTC")})`;
}

export function TwinToolbar({
  headerAction, date, start, minutes, interval, timezone, confirmed,
  loading, view, onDate, onStart, onDuration, onRefresh, onView,
}) {
  const id = useId();
  const dark = useIsDarkTheme();
  const hours = minutes / 60;
  const dateText = date ? dateFormat.format(new Date(`${date}T00:00:00Z`)) : "Select date";
  const status = loading ? "Checking availability" : confirmed ? "Availability confirmed" : "Availability unconfirmed";

  return (
    <section className={`${styles.toolbar} ${inter.variable}`} data-dark={dark} aria-labelledby={id}>
      <header className={styles.header}>
        <div className={styles.cube}><Box size={25} strokeWidth={1.5} /></div>
        <div>
          <h2 id={id}>Campus Digital Twin</h2>
          <p><MapPin size={14} />North Campus · Central Campus</p>
        </div>
        {headerAction && <div className={styles.action}>{headerAction}</div>}
      </header>

      <div className={styles.filters}>
        <label className={styles.field}>
          <span>Date</span>
          <span className={styles.control}>
            <Calendar size={16} /><span aria-hidden="true">{dateText}</span><ChevronDown size={14} />
            <input type="date" aria-label="Date" value={date}
              onClick={event => event.currentTarget.showPicker?.()}
              onChange={event => { if (event.target.value) onDate(event.target.value); }} />
          </span>
        </label>
        <label className={styles.field}>
          <span>Start time</span>
          <span className={styles.control}>
            <Clock size={16} />
            <select aria-label="Start time" value={start} onChange={event => onStart(event.target.value)}>
              {bookingStartHours.map(({ value }) => <option key={value}>{value}</option>)}
            </select>
            <ChevronDown size={14} />
          </span>
        </label>
        <div className={styles.field} role="group" aria-labelledby={id + "-duration"}>
          <span id={id + "-duration"}>Duration</span>
          <div className={styles.durations}>
            {[1, 2, 3].map(length => (
              <button key={length} type="button" aria-pressed={hours === length}
                disabled={Number(start.slice(0, 2)) + length > 20}
                onClick={() => onDuration(length * 60)}>
                {length} {length === 1 ? "hour" : "hours"}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className={styles.refresh} onClick={onRefresh} disabled={loading}
          aria-label="Refresh availability data" aria-busy={loading}>
          <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />Refresh
        </button>
        <span className={styles.divider} aria-hidden="true" />
        <div className={styles.view} role="group" aria-labelledby={id + "-view"}>
          <span id={id + "-view"}>View mode</span>
          <div className={styles.switcher}>
            <button type="button" aria-pressed={view === "3d"} onClick={() => onView("3d")}><Box size={16} />3D Twin</button>
            <button type="button" aria-pressed={view === "2d"} onClick={() => onView("2d")}><Grid2X2 size={16} />2D Grid</button>
          </div>
        </div>
      </div>
      <div className={styles.strip} role="status">
        <span className={styles.window}>
          <span className={styles.dot} data-confirmed={confirmed && !loading} title={status} />
          <span className="sr-only">{status}. </span>
          Availability window:
          <strong>{interval.isValid ? `${start} – ${interval.endTime}` : "—"}</strong>
          <span>· {hours} {hours === 1 ? "hour" : "hours"}</span>
        </span>
        <span>{interval.isValid && zoneLabel(timezone, interval.startAt)}</span>
      </div>
    </section>
  );
}
