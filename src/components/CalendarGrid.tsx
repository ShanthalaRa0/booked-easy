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
import { ja, enUS } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import type { Tables } from "@/integrations/supabase/types";
import { useLanguage, useWeekdays } from "@/i18n/useLanguage";

interface CalendarGridProps {
  currentMonth: Date;
  onMonthChange: (date: Date) => void;
  onDateClick: (date: Date) => void;
  bookings: Tables<"bookings">[];
  userId: string;
  roomIndex?: number;
}

const COMPANY_COLORS = [
  { bg: "hsl(172 66% 90%)", text: "hsl(172 66% 25%)" },
  { bg: "hsl(220 70% 90%)", text: "hsl(220 70% 25%)" },
  { bg: "hsl(340 65% 90%)", text: "hsl(340 65% 25%)" },
  { bg: "hsl(45 80% 88%)", text: "hsl(45 80% 25%)" },
  { bg: "hsl(280 55% 90%)", text: "hsl(280 55% 25%)" },
  { bg: "hsl(15 75% 90%)", text: "hsl(15 75% 28%)" },
  { bg: "hsl(140 50% 88%)", text: "hsl(140 50% 22%)" },
  { bg: "hsl(200 60% 90%)", text: "hsl(200 60% 25%)" },
];

function getCompanyColorIndex(company: string, map: Map<string, number>): number {
  if (!map.has(company)) map.set(company, map.size % COMPANY_COLORS.length);
  return map.get(company)!;
}

const CalendarGrid = ({
  currentMonth,
  onMonthChange,
  onDateClick,
  bookings,
  userId,
  roomIndex = 1,
}: CalendarGridProps) => {
  const today = startOfDay(new Date());
  const { t, language } = useLanguage();
  const weekdays = useWeekdays();
  const dateLocale = language === "ja" ? ja : enUS;

  const companyColorMap = useMemo(() => {
    const map = new Map<string, number>();
    bookings.forEach((b) => {
      const c = b.booked_by_company || "Unknown";
      if (!map.has(c)) map.set(c, map.size % COMPANY_COLORS.length);
    });
    return map;
  }, [bookings]);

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
          {format(currentMonth, "MMMM yyyy", { locale: dateLocale })}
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
            {t("calendar.today")}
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
        {weekdays.map((day) => (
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
                {dayBookings.slice(0, 3).map((b) => {
                  const isOwn = b.user_id === userId;
                  const company = b.booked_by_company || "Unknown";
                  const colorIdx = getCompanyColorIndex(company, companyColorMap);
                  const color = roomIndex === 2
                    ? { bg: "hsl(var(--room2))", text: "hsl(var(--room2-foreground))" }
                    : { bg: "hsl(var(--room1))", text: "hsl(var(--room1-foreground))" };
                  void colorIdx;

                  return (
                    <Tooltip key={b.id}>
                      <TooltipTrigger asChild>
                        <div
                          className={`truncate rounded px-1.5 ${isOwn ? "border-l-2 border-current" : ""} py-0.5 text-[10px] font-medium leading-tight`}
                          style={{ backgroundColor: color.bg, color: color.text }}
                        >
                          <div>{b.start_time.slice(0, 5)} – {b.end_time.slice(0, 5)}</div>
                          <div className="truncate">
                            {isOwn ? t("calendar.you") : b.booked_by_name || b.booked_by_email}
                            {b.booked_by_company ? ` (${b.booked_by_company})` : ""}
                          </div>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs">
                        <p className="font-semibold">{b.booked_by_name || b.booked_by_email}</p>
                        {b.booked_by_company && <p>{b.booked_by_company}</p>}
                        <p>{b.start_time.slice(0, 5)} – {b.end_time.slice(0, 5)}</p>
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
                {dayBookings.length > 3 && (
                  <div className="text-[10px] text-muted-foreground font-medium pl-1.5">
                    {t("calendar.more", { count: dayBookings.length - 3 })}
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
