"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";

const dayColors = {
  Saturday: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  Sunday: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
  Holiday: "bg-amber-200 text-amber-950 dark:bg-amber-900 dark:text-amber-100",
  "Admin holiday": "bg-violet-200 text-violet-950 dark:bg-violet-900 dark:text-violet-100",
};

export function MiniMonth({ date, today, getHoliday, onSelect }) {
  const [month, setMonth] = useState(() => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)));
  const year = month.getUTCFullYear();
  const index = month.getUTCMonth();
  const offset = (month.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const move = (delta) => setMonth(new Date(Date.UTC(year, index + delta, 1)));
  return (
    <Card className="p-2.5">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold">
        <button type="button" aria-label="Previous month" onClick={() => move(-1)} className="rounded p-1 hover:bg-surface-2"><ChevronLeft size={16} /></button>
        {month.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}
        <button type="button" aria-label="Next month" onClick={() => move(1)} className="rounded p-1 hover:bg-surface-2"><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {["Mo","Tu","We","Th","Fr","Sa","Su"].map(day => <span key={day} className="pb-1 text-[10px] font-semibold text-muted">{day}</span>)}
        {Array.from({ length: 7 * Math.ceil((offset + length) / 7) }, (_, i) => {
          const day = new Date(Date.UTC(year, index, i - offset + 1));
          const iso = day.toISOString().slice(0, 10);
          const selected = iso === date.toISOString().slice(0, 10);
          const holiday = getHoliday(iso);
          const weekend = ["Sunday", null, null, null, null, null, "Saturday"][day.getUTCDay()];
          let category = weekend;
          if (holiday && !holiday.recurring) {
            category = holiday.source === "ADMIN_DECLARED" ? "Admin holiday" : "Holiday";
          }
          const scope = holiday?.scope === "SPECIFIC_BLOCKS" ? "Selected blocks only"
            : holiday?.scope === "SPECIFIC_RESOURCES" ? "Selected rooms only" : null;
          const description = [category, holiday?.name, scope].filter(Boolean).join(" · ");
          return (
            <button type="button" key={iso} aria-label={day.toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" })}
              title={description || undefined} aria-description={description || undefined}
              aria-pressed={selected} aria-current={iso === today ? "date" : undefined} onClick={() => onSelect(day)}
              className={cn("mx-auto grid size-7 place-items-center rounded-full text-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-2",
                dayColors[category], day.getUTCMonth() !== index && "opacity-65",
                iso === today && "underline decoration-blue-500 underline-offset-2",
                selected && "font-bold ring-2 ring-blue-600 dark:ring-blue-400")}>
              {day.getUTCDate()}
            </button>
          );
        })}
      </div>
      <ul aria-label="Date colors" className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-border pt-2 text-[10px]">
        {Object.entries(dayColors).map(([label, color]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-2.5 rounded-full border border-current/30", color)} />
            {label}
          </li>
        ))}
      </ul>
    </Card>
  );
}
