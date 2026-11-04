"use client";

import { CalendarDays } from "lucide-react";
import { format, parseISO } from "date-fns";
import type { DateRange } from "react-day-picker";
import { id } from "react-day-picker/locale";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type DateRangePickerProps = {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
};

const toDate = (value: string) => (value ? parseISO(value) : undefined);
const toDateValue = (value?: Date) => (value ? format(value, "yyyy-MM-dd") : "");

function DateRangePicker({ from, to, onChange }: DateRangePickerProps) {
  const selected: DateRange | undefined = from || to
    ? { from: toDate(from), to: toDate(to) }
    : undefined;

  const label = selected?.from
    ? selected.to
      ? `${format(selected.from, "dd MMM yyyy", { locale: id })} – ${format(selected.to, "dd MMM yyyy", { locale: id })}`
      : format(selected.from, "dd MMM yyyy", { locale: id })
    : "Pilih rentang tanggal";

  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="outline" className="w-full justify-start font-normal" />}
      >
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        <span className={selected?.from ? "text-foreground" : "text-muted-foreground"}>{label}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <Calendar
          mode="range"
          selected={selected}
          onSelect={(nextRange) =>
            onChange({
              from: toDateValue(nextRange?.from),
              to: toDateValue(nextRange?.to),
            })
          }
          defaultMonth={selected?.from}
          locale={id}
          fixedWeeks
        />
      </PopoverContent>
    </Popover>
  );
}

export { DateRangePicker };
