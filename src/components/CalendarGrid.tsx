import { useMemo } from "react";
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  isSameMonth,
  isToday,
  isBefore,
  startOfDay,
  addMonths,
  subMonths,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Tables } from "@/integrations/supabase/types";

interface CalendarGridProps {
  currentMonth: Date;
  onMonthChange: (date: Date) => void;
  onDateClick: (date: Date) => void;
  bookings: Tables<"bookings">[];
  userId: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const CalendarGrid = ({
  currentMonth,
  onMonthChange,
  onDateClick,
  bookings,
  userId,
}: CalendarGridProps) => {
  const today = startOfDay(new Date());

  const days = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const calStart = startOfWeek(monthStart);
    const calEnd = endOfWeek(monthEnd);
    return eachDayOfInterval({ start: calStart, end: calEnd });
  }, [currentMonth]);

  const bookingsByDate = useMemo(() => {
    const map: Record<string, Tables<"bookings">[]> = {};
    bookings.forEach((b) => {
      if (!map[b.date]) map[b.date] = [];
      map[b.date].push(b);
    });
    return map;
  }, [bookings]);

  const isPastDate = (date: Date) => isBefore(date, today);

  return (
    <div className="bg-card rounded-2xl shadow-sm border border-border/50 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border/50">
        <h2 className="font-display text-xl font-bold">
          {format(currentMonth, "MMMM yyyy")}
        </h2>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onMonthChange(subMonths(currentMonth, 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onMonthChange(new Date())}
            className="text-xs font-medium"
          >
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onMonthChange(addMonths(currentMonth, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 border-b border-border/50">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="px-2 py-2.5 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Days grid */}
      <div className="grid grid-cols-7">
        {days.map((day, idx) => {
          const dateStr = format(day, "yyyy-MM-dd");
          const dayBookings = bookingsByDate[dateStr] || [];
          const inMonth = isSameMonth(day, currentMonth);
          const past = isPastDate(day);
          const todayDate = isToday(day);

          return (
            <button
              key={idx}
              disabled={past || !inMonth}
              onClick={() => !past && inMonth && onDateClick(day)}
              className={`
                relative min-h-[100px] border-b border-r border-border/30 p-2 text-left transition-colors
                ${!inMonth ? "opacity-30" : ""}
                ${past && inMonth ? "bg-calendar-past cursor-not-allowed opacity-60" : ""}
                ${todayDate ? "bg-calendar-today" : ""}
                ${!past && inMonth ? "hover:bg-calendar-hover cursor-pointer" : ""}
              `}
            >
              <span
                className={`
                  inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium
                  ${todayDate ? "bg-primary text-primary-foreground" : ""}
                `}
              >
                {format(day, "d")}
              </span>
              <div className="mt-1 space-y-0.5">
                {dayBookings.slice(0, 3).map((b) => (
                  <div
                    key={b.id}
                    className={`
                      truncate rounded px-1.5 py-0.5 text-[10px] font-medium leading-tight
                      ${
                        b.user_id === userId
                          ? "bg-primary/15 text-primary"
                          : "bg-secondary text-muted-foreground"
                      }
                    `}
                    title={`${b.start_time.slice(0, 5)} - ${b.end_time.slice(0, 5)} • ${(b as any).booked_by_name || b.booked_by_email}${(b as any).booked_by_company ? ` (${(b as any).booked_by_company})` : ""}`}
                  >
                    {b.start_time.slice(0, 5)} {b.user_id === userId ? "(You)" : (b as any).booked_by_company || ""}
                  </div>
                ))}
                {dayBookings.length > 3 && (
                  <div className="text-[10px] text-muted-foreground font-medium pl-1.5">
                    +{dayBookings.length - 3} more
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CalendarGrid;
