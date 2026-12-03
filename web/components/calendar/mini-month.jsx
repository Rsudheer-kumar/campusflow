"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";

export function MiniMonth({ date, today, onSelect }) {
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
          return (
            <button type="button" key={iso} aria-label={day.toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" })}
              aria-pressed={selected} aria-current={iso === today ? "date" : undefined} onClick={() => onSelect(day)}
              className={cn("mx-auto grid size-7 place-items-center rounded-full text-xs hover:bg-surface-2",
                i % 7 >= 5 && "bg-surface-2/60", day.getUTCMonth() !== index && "text-muted",
                iso === today && "ring-1 ring-blue-500", selected && "bg-blue-600 font-bold text-white hover:bg-blue-700")}>
              {day.getUTCDate()}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
