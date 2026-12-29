"use client";

import Link from "next/link";
import { dayNumber, longDate, weekday, type Day } from "@/lib/dates";

const center = (el: HTMLElement | null) => {
  const strip = el?.closest("nav");
  if (el && strip) strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
};

/** Régua de dias. Rola de lado quando a viagem é longa, já parada no dia escolhido. */
export function Regua({ days, day, path }: { days: Day[]; day: Day; path: string }) {
  const all = days.includes(day) ? days : [...days, day].sort();
  return (
    <nav aria-label="Dias" className="relative overflow-x-auto px-3.5 [scrollbar-width:none]">
      <ul className="flex gap-1.5">
        {all.map((d) => (
          <li key={d} ref={d === day ? center : undefined} className="min-w-18 flex-1">
            <Link
              href={`${path}?dia=${d}`}
              replace
              scroll={false}
              aria-label={longDate(d)}
              aria-current={d === day ? "date" : undefined}
              className={`flex min-h-12 items-center justify-center gap-1.5 rounded-xs whitespace-nowrap ${d === day ? "bg-etiqueta font-bold" : ""}`}
            >
              <span>{weekday(d)}</span>
              <span>{dayNumber(d)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
